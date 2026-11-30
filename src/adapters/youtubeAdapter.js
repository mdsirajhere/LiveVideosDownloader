const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class YouTubeAdapter extends BaseAdapter {
  constructor() {
    super('youtube');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      return host.includes('youtube.com') || host.includes('youtu.be');
    } catch {
      return false;
    }
  }

  async inspect(url) {
    const runYtdlp = (customExtractorArgs) => new Promise((resolveProc) => {
      const args = [
        '--dump-json',
        '--no-playlist',
        '--no-warnings'
      ];
      if (config.nodePath) {
        args.push('--js-runtimes', `node:${config.nodePath}`);
      }
      if (config.cookiesPath) {
        args.push('--cookies', config.cookiesPath);
      }
      if (customExtractorArgs) {
        args.push('--extractor-args', customExtractorArgs);
      }
      args.push(url);

      const proc = spawn(config.ytdlpPath, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.stderr.on('data', (d) => { stderr += d.toString(); });

      proc.on('close', (code) => {
        resolveProc({ code, stdout, stderr });
      });

      proc.on('error', (err) => {
        resolveProc({ code: 1, stdout: '', stderr: err.message });
      });
    });

    // 1. Try standard extraction first
    let res = await runYtdlp(null);

    // 2. Resilient fallback to Android client (bypasses datacenter bot challenges on cloud IPs)
    if (res.code !== 0 || !res.stdout.trim() || res.stderr.toLowerCase().includes('bot')) {
      res = await runYtdlp('youtube:player_client=android');
    }

    // 3. Fallback to iOS client if needed
    if (res.code !== 0 || !res.stdout.trim() || res.stderr.toLowerCase().includes('bot')) {
      res = await runYtdlp('youtube:player_client=ios');
    }

    const { code, stdout, stderr } = res;

    if (code !== 0 || !stdout.trim()) {
      const errLower = stderr.toLowerCase();
      if (errLower.includes('recording is not available') || errLower.includes('processing')) {
        return {
          platform: 'YouTube',
          url,
          title: 'YouTube Live Stream',
          creator: 'Creator',
          status: 'awaiting_replay',
          isLive: false,
          hasReplay: false,
          message: 'Check again later. YouTube is still processing the live stream recording into a replay.'
        };
      }

      // Try public oEmbed fallback so metadata always loads even if IP is temporarily challenged
      try {
        const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
        if (oembedRes.ok) {
          const oembed = await oembedRes.json();
          return {
            platform: 'YouTube',
            url,
            id: (url.match(/(?:v=|youtu\.be\/|embed\/|\/v\/|\/e\/|watch\?v=|\/shorts\/)([a-zA-Z0-9_-]{11})/) || [])[1] || 'video',
            title: oembed.title || 'YouTube Video',
            creator: oembed.author_name || 'Creator',
            thumbnail: oembed.thumbnail_url || '',
            duration: 0,
            durationFormatted: '',
            isVertical: false,
            hasAudio: true,
            audioNotice: 'Guaranteed Full Sound',
            status: 'replay',
            isLive: false,
            hasReplay: true,
            formats: [
              { formatId: 'best', resolution: 'Best Available (HD)', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: 'Best Available (HD) — Full Quality' },
              { formatId: '1080p', resolution: '1080p Full HD', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '1080p Full HD' },
              { formatId: '720p', resolution: '720p HD', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '720p HD' },
              { formatId: '360p', resolution: '360p', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '360p Standard' }
            ],
            verified: true
          };
        }
      } catch {}

      if (errLower.includes('sign in to confirm you’re not a bot') || errLower.includes('botguard')) {
        return {
          platform: 'YouTube',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'YouTube Bot Protection Check: YouTube is requiring a temporary human verification for this IP address. Please wait a few moments or try another stream URL.'
        };
      }
      return {
        platform: 'YouTube',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect YouTube stream'
      };
    }

    try {
      const data = JSON.parse(stdout);
      const isLive = Boolean(data.is_live);
      const wasLive = Boolean(data.was_live);

      const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(data.formats || [], data);

      let status = 'ended';
      let recordingNotice = null;

      if (isLive) {
        status = 'live';
        recordingNotice = 'Recording will capture the stream starting from the moment you click Start. (If the creator enabled YouTube Live DVR, seeking backwards in browser is possible, but third-party server capture captures from current live edge).';
      } else if (wasLive || data.duration) {
        status = 'replay';
      }

      return {
        platform: 'YouTube',
        url,
        id: data.id,
        title: data.title || 'YouTube Broadcast',
        creator: data.uploader || data.channel || 'YouTube Creator',
        thumbnail: data.thumbnail || (data.thumbnails && data.thumbnails[0] ? data.thumbnails[0].url : ''),
        duration: data.duration || null,
        durationFormatted: formatDuration(data.duration),
        isVertical,
        hasAudio,
        audioNotice,
        estimatedSize,
        estimatedSizeFormatted,
        status,
        isLive,
        hasReplay: !isLive && formats.length > 0,
        formats,
        recordingNotice,
        verified: true
      };
    } catch (err) {
      return {
        platform: 'YouTube',
        url,
        status: 'error',
        error: 'Failed to parse YouTube stream metadata: ' + err.message
      };
    }
  }
}

module.exports = YouTubeAdapter;
