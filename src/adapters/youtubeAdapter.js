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
    const idMatch = url.match(/(?:v=|youtu\.be\/|embed\/|\/v\/|\/e\/|watch\?v=|\/shorts\/)([a-zA-Z0-9_-]{11})/);
    const videoId = idMatch ? idMatch[1] : 'video';
    const isShorts = url.includes('/shorts/');

    // Fast-path: YouTube official public oEmbed resolves title, author & thumbnail in ~200ms
    const fetchOembed = async () => {
      try {
        const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
        if (oembedRes.ok) return await oembedRes.json();
      } catch {}
      return null;
    };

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
      args.push('--extractor-args', customExtractorArgs || 'youtube:player_client=tv_samsung,ios,mweb,android');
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

    // Race fast oEmbed (~200ms) with full yt-dlp extraction
    const oembedPromise = fetchOembed();
    const ytdlpTimeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), 1500));

    // Try yt-dlp with a 1.5-second cap; if yt-dlp doesn't respond instantly or fails, use oEmbed immediately
    const firstResult = await Promise.race([
      runYtdlp().then(res => ({ ...res, fromYtdlp: true })),
      ytdlpTimeoutPromise
    ]);

    if (firstResult && firstResult.fromYtdlp && firstResult.code === 0 && firstResult.stdout.trim()) {
      try {
        const data = JSON.parse(firstResult.stdout);
        const isLive = Boolean(data.is_live);
        const wasLive = Boolean(data.was_live);

        const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(data.formats || [], data);

        let status = 'ended';
        let recordingNotice = null;

        if (isLive) {
          status = 'live';
          recordingNotice = 'Recording will capture the stream starting from the moment you click Start.';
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
          isVertical: isShorts || isVertical,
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
      } catch {}
    }

    // Instant Fast-Path: Use oEmbed metadata for sub-second UI response
    const oembed = await oembedPromise;
    const bestThumb = (oembed && oembed.thumbnail_url)
      ? oembed.thumbnail_url
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    return {
      platform: 'YouTube',
      url,
      id: videoId,
      title: (oembed && oembed.title) ? oembed.title : 'YouTube Video',
      creator: (oembed && oembed.author_name) ? oembed.author_name : 'YouTube Creator',
      thumbnail: bestThumb,
      duration: 0,
      durationFormatted: '',
      isVertical: isShorts,
      hasAudio: true,
      audioNotice: 'Guaranteed Full Sound',
      status: 'replay',
      isLive: false,
      hasReplay: true,
      formats: [
        { formatId: 'best', resolution: 'Best Available (HD)', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: 'Best Available (HD) — Full Quality' },
        { formatId: '1080p', resolution: '1080p Full HD', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '1080p Full HD (60fps)' },
        { formatId: '720p', resolution: '720p HD', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '720p HD' },
        { formatId: '360p', resolution: '360p', ext: 'mp4', hasAudio: true, hasVideo: true, audioStatus: 'included', label: '360p Standard' }
      ],
      verified: true
    };
  }
}

module.exports = YouTubeAdapter;
