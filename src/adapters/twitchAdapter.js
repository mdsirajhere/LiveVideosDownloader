const BaseAdapter = require('./baseAdapter');
const { formatDuration, normalizeFormats } = require('./formatUtils');
const { runYtdlpJson } = require('./ytdlpHelper');

class TwitchAdapter extends BaseAdapter {
  constructor() {
    super('twitch');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes('twitch.tv');
    } catch {
      return false;
    }
  }

  async inspect(url) {
    const { code, stdout, stderr } = await runYtdlpJson([
      '--dump-json',
      '--no-playlist',
      '--no-warnings',
      '--socket-timeout', '8',
      '--retries', '0',
      '--extractor-retries', '0',
      '--', url
    ], { timeoutMs: 25000 });

    if (code !== 0 || !stdout.trim()) {
      const errLower = stderr.toLowerCase();
      if (errLower.includes('not currently live') || errLower.includes('offline')) {
        return {
          platform: 'Twitch',
          url,
          title: 'Offline Channel',
          creator: this._extractChannel(url),
          thumbnail: '',
          status: 'ended',
          isLive: false,
          hasReplay: false,
          message: 'This Twitch channel is currently offline and has no active broadcast.'
        };
      }
      if (errLower.includes('does not exist')) {
        return {
          platform: 'Twitch',
          url,
          status: 'unsupported',
          error: 'Twitch video or channel was not found.'
        };
      }
      return {
        platform: 'Twitch',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect Twitch stream'
      };
    }

    try {
      const data = JSON.parse(stdout);
      const isLive = Boolean(data.is_live);
      const wasLive = Boolean(data.was_live);

      const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } =
        normalizeFormats(data.formats || [], data);

      let status = 'ended';
      let recordingNotice = null;

      if (isLive) {
        status = 'live';
        recordingNotice = 'Recording will capture the broadcast only from the moment you click Start. Twitch does not support rewinding or retroactively capturing past segments of an in-progress live stream.';
      } else if (wasLive || data.duration) {
        status = 'replay';
      }

      return {
        platform: 'Twitch',
        url,
        id: data.id,
        title: data.title || (isLive ? `${data.uploader || 'Creator'} Live Stream` : 'Twitch Video'),
        creator: data.uploader || data.channel || this._extractChannel(url),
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
        hasReplay: !isLive && (formats.length > 0),
        formats,
        recordingNotice,
        verified: true
      };
    } catch (err) {
      return {
        platform: 'Twitch',
        url,
        status: 'error',
        error: 'Failed to parse stream metadata: ' + err.message
      };
    }
  }

  _extractChannel(url) {
    try {
      const parts = new URL(url).pathname.split('/').filter(Boolean);
      return parts[0] || 'Twitch Streamer';
    } catch {
      return 'Twitch Streamer';
    }
  }
}

module.exports = TwitchAdapter;
