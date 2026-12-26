const BaseAdapter = require('./baseAdapter');
const { spawn } = require('node:child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');
const { isYouTubeUrl, maskProxyHost, youtubeAttempts, markYouTubeProxyResult, youtubeFailure, logYouTubeFailure } = require('../youtube');
const { inspectCache } = require('../inspectCache');

const MAX_INSPECT_BUFFER = 8 * 1024 * 1024;
const INSPECT_LOOP_CAP_MS = 45000;

/**
 * Spawns a detached subprocess and kills the entire process group on timeout or buffer overflow
 * so child Node challenge solvers never orphan and exhaust container memory.
 */
function runDetachedCommand(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const detached = process.platform !== 'win32';
    const child = spawn(bin, args, { detached });
    const stdoutChunks = [];
    const stderrChunks = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;
    let killed = false;

    const killTree = () => {
      if (!child.pid) return;
      try {
        if (detached) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        try { child.kill('SIGKILL'); } catch {}
      }
    };

    const timer = setTimeout(() => {
      killed = true;
      killTree();
      if (!settled) {
        settled = true;
        const err = new Error('startup timeout');
        err.killed = true;
        err.stderr = Buffer.concat(stderrChunks).toString('utf8');
        reject(err);
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_INSPECT_BUFFER) {
        killed = true;
        killTree();
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('maxBuffer length exceeded'));
        }
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk) => {
      if (stderrBytes < MAX_INSPECT_BUFFER) {
        stderrChunks.push(chunk);
        stderrBytes += chunk.length;
      }
    });

    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.once('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (code === 0 && !killed) {
        resolve({ stdout, stderr });
      } else {
        const err = new Error(stderr || `Process exited with code ${code}`);
        err.killed = killed;
        err.stderr = stderr;
        reject(err);
      }
    });
  });
}

class YouTubeAdapter extends BaseAdapter {
  constructor() {
    super('youtube');
  }

  matches(url) {
    return isYouTubeUrl(url);
  }

  _getValidCachedInspect(url) {
    const cached = inspectCache.get(url, {
      isProxyAvailable: (p) => !config.proxyPool?.isCooledDown?.(p)
    });
    return cached?.metadata && cached.metadata.verified && !cached.metadata.isLive ? cached : null;
  }

  hasCachedInspect(url) {
    return Boolean(this._getValidCachedInspect(url));
  }

  async inspect(url) {
    const cached = this._getValidCachedInspect(url);
    if (cached) {
      console.log(`[YouTube inspect] cache hit via ${maskProxyHost(cached.proxy)}`);
      return { ...cached.metadata, url };
    }

    const parsedUrl = new URL(url);
    const isShorts = parsedUrl.pathname.startsWith('/shorts/');
    const metadata = { platform: 'YouTube', url };
    let failureCode;

    const inspectStart = Date.now();
    for (const { args, startupTimeout, proxy } of youtubeAttempts({ mode: 'inspect' })) {
      if (Date.now() - inspectStart >= INSPECT_LOOP_CAP_MS) break;
      const attemptStart = Date.now();
      if (proxy) config.proxyPool?.markInFlight(proxy);
      try {
        const { stdout } = await runDetachedCommand(config.ytdlpPath, [
          ...args, '--dump-single-json', '--no-playlist', '--socket-timeout', '10', '--retries', '0',
          '--extractor-retries', '0', '--', url
        ], startupTimeout);
        const data = JSON.parse(stdout);
        const mediaFormats = (data.formats || []).filter(format =>
          format.url && format.protocol !== 'mhtml' && format.ext !== 'mhtml'
        );
        if (mediaFormats.length === 0) throw new Error('No media formats returned');
        markYouTubeProxyResult(proxy, null);
        if (proxy) {
          console.log(`[YouTube inspect] ok via ${maskProxyHost(proxy)} (${Date.now() - attemptStart}ms)`);
        }

        const isLive = Boolean(data.is_live);
        const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } =
          normalizeFormats(mediaFormats, data);

        const result = {
          ...metadata,
          id: data.id,
          title: data.title || 'YouTube Broadcast',
          creator: data.uploader || data.channel || 'YouTube Creator',
          thumbnail: data.thumbnail || data.thumbnails?.[0]?.url || '',
          duration: data.duration || null,
          durationFormatted: formatDuration(data.duration),
          isVertical: isShorts || isVertical,
          hasAudio,
          audioNotice,
          estimatedSize,
          estimatedSizeFormatted,
          status: isLive ? 'live' : 'replay',
          isLive,
          hasReplay: !isLive,
          formats,
          recordingNotice: isLive ? 'Recording starts from the current point in the live broadcast.' : null,
          verified: true
        };

        if (!isLive) {
          inspectCache.set(url, {
            rawInfoJson: stdout,
            metadata: result,
            proxy: proxy || null,
            cookiesUsed: args.includes('--cookies')
          });
        }
        return result;
      } catch (err) {
        const details = err.killed
          ? `startup timeout${err.stderr ? `\n${err.stderr}` : ''}`
          : (err.stderr || err.message);
        failureCode = err.killed ? 'source_timeout' : youtubeFailure(details);
        markYouTubeProxyResult(proxy, failureCode);
        if (failureCode === 'source_unavailable') {
          return {
            ...metadata,
            status: 'restricted',
            verified: false,
            error: 'This YouTube video is unavailable. Check that the link opens a public video.'
          };
        }
        logYouTubeFailure('inspect', args, details, { proxy, elapsedMs: Date.now() - attemptStart });
      } finally {
        if (proxy) config.proxyPool?.releaseInFlight(proxy);
      }
    }

    // oEmbed confirms the title and thumbnail but does not return downloadable formats.
    try {
      const oembed = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
        signal: AbortSignal.timeout(3000)
      });
      if (oembed.ok) {
        const data = await oembed.json();
        return {
          ...metadata,
          title: data.title,
          creator: data.author_name,
          thumbnail: data.thumbnail_url,
          isVertical: isShorts,
          status: 'unverified',
          verified: false,
          code: failureCode,
          formats: [{ formatId: 'best', resolution: 'Best available', ext: 'mp4', label: 'Best available (MP4)' }]
        };
      }
    } catch {}

    return {
      ...metadata,
      status: 'restricted',
      verified: false,
      code: failureCode,
      error: failureCode === 'source_timeout'
        ? 'YouTube took too long to list this video’s qualities. Try again shortly.'
        : 'Could not verify this YouTube video. Check that it is public and try again.'
    };
  }
}

YouTubeAdapter._runDetachedCommand = runDetachedCommand;
module.exports = YouTubeAdapter;
