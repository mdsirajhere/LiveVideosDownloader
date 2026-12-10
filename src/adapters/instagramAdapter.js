const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class InstagramAdapter extends BaseAdapter {
  constructor() {
    super('instagram');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      return host.includes('instagram.com') || host.includes('instagr.am');
    } catch {
      return false;
    }
  }

  async inspect(url) {
    const runYtdlp = ({ useImpersonate = true, useCookies = true, useProxy = false } = {}) => new Promise((resolveProc) => {
      const args = [
        '--dump-json',
        '--no-warnings',
        ...(useImpersonate ? ['--impersonate', 'chrome'] : ['--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)']),
        ...(useCookies && config.instagramCookiesPath ? ['--cookies', config.instagramCookiesPath] : []),
        ...(useProxy && config.proxyUrl ? ['--proxy', config.proxyUrl] : []),
        url
      ];

      const proc = spawn(config.ytdlpPath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.stderr.on('data', (d) => { stderr += d.toString(); });

      proc.on('error', (err) => {
        resolveProc({ code: 1, stdout: '', stderr: err.message });
      });

      proc.on('close', (code) => {
        resolveProc({ code, stdout, stderr });
      });
    });

    const parseEntries = (rawStdout) => {
      const jsonLines = rawStdout.trim().split('\n').filter(l => l.trim().startsWith('{'));
      return jsonLines.map(line => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(Boolean);
    };

    const hasAnyAudio = (entries) => entries.some(entry =>
      normalizeFormats(entry.formats || [], entry).hasAudio
    );

    let result = await runYtdlp({ useImpersonate: true, useCookies: true, useProxy: false });
    if (result.code !== 0 && result.stderr.includes('Impersonate target')) {
      result = await runYtdlp({ useImpersonate: false, useCookies: true, useProxy: false });
    }

    let entries = result.code === 0 && result.stdout.trim() ? parseEntries(result.stdout) : [];

    // Retry via proxy if Instagram blocked/restricted direct access or stripped audio on datacenter IP
    if (config.proxyUrl && (entries.length === 0 || !hasAnyAudio(entries))) {
      const proxyResult = await runYtdlp({ useImpersonate: true, useCookies: true, useProxy: true });
      if (proxyResult.code === 0 && proxyResult.stdout.trim()) {
        const proxyEntries = parseEntries(proxyResult.stdout);
        if (proxyEntries.length > 0 && (entries.length === 0 || hasAnyAudio(proxyEntries))) {
          result = proxyResult;
          entries = proxyEntries;
        }
      }
    }

    const { code, stdout, stderr } = result;

    if (code !== 0 || !stdout.trim()) {
      const errLower = stderr.toLowerCase();
      if (errLower.includes('login') || errLower.includes('checkpoint') || errLower.includes('sign in') || errLower.includes('empty media response')) {
        return {
          platform: 'Instagram',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This Instagram post requires sign-in, is age-restricted, or is blocked from public access. Only fully public Instagram Reels/posts accessible without logging in can be downloaded.'
        };
      }
      if (errLower.includes('private') || errLower.includes('restricted')) {
        return {
          platform: 'Instagram',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This account or post is private. Live Video Downloader can only download media from public accounts.'
        };
      }
      if (errLower.includes('not found') || errLower.includes('404')) {
        return {
          platform: 'Instagram',
          url,
          status: 'not_found',
          isLive: false,
          hasReplay: false,
          error: 'Instagram post not found. Please verify the URL is correct and the post has not been removed.'
        };
      }
      return {
        platform: 'Instagram',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect Instagram post'
      };
    }

    try {
      if (entries.length === 0) {
        return {
          platform: 'Instagram',
          url,
          status: 'error',
          error: 'No valid media entries found in Instagram post.'
        };
      }

      const isCarousel = entries.length > 1;
      const clips = entries.map((entry, idx) => {
        const { formats, isVertical, hasAudio, audioNotice } = normalizeFormats(entry.formats || [], entry);
        return {
          clipIndex: idx + 1,
          id: entry.id || `clip_${idx + 1}`,
          title: entry.title || `Clip ${idx + 1}`,
          thumbnail: entry.thumbnail || '',
          duration: entry.duration || null,
          durationFormatted: formatDuration(entry.duration),
          formats,
          isVertical,
          hasAudio,
          audioNotice,
          selectedUrl: entry.webpage_url || url
        };
      });

      const primary = entries[0];
      const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(primary.formats || [], primary);

      return {
        platform: 'Instagram',
        url,
        id: primary.id,
        title: primary.title || (isCarousel ? `Instagram Carousel (${entries.length} videos)` : 'Instagram Video / Reel'),
        creator: primary.uploader || primary.channel || 'Instagram User',
        thumbnail: primary.thumbnail || (primary.thumbnails && primary.thumbnails[0] ? primary.thumbnails[0].url : ''),
        duration: primary.duration || null,
        durationFormatted: formatDuration(primary.duration),
        isVertical,
        hasAudio,
        audioNotice,
        estimatedSize,
        estimatedSizeFormatted,
        status: 'replay',
        isLive: false,
        hasReplay: formats.length > 0,
        formats,
        clips: isCarousel ? clips : null,
        verified: true
      };
    } catch (err) {
      return {
        platform: 'Instagram',
        url,
        status: 'error',
        error: 'Failed to parse Instagram media metadata: ' + err.message
      };
    }
  }
}

module.exports = InstagramAdapter;
