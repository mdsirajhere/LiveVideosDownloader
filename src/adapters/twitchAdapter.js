const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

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
    return new Promise((resolve) => {
      const args = [
        '--dump-json',
        '--no-playlist',
        '--no-warnings',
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
        if (code !== 0 || !stdout.trim()) {
          const errLower = stderr.toLowerCase();
          if (errLower.includes('not currently live') || errLower.includes('offline')) {
            return resolve({
              platform: 'Twitch',
              url,
              title: 'Offline Channel',
              creator: this._extractChannel(url),
              thumbnail: '',
              status: 'ended',
              isLive: false,
              hasReplay: false,
              message: 'This Twitch channel is currently offline and has no active broadcast.'
            });
          }
          if (errLower.includes('does not exist')) {
            return resolve({
              platform: 'Twitch',
              url,
              status: 'unsupported',
              error: 'Twitch video or channel was not found.'
            });
          }
          return resolve({
            platform: 'Twitch',
            url,
            status: 'error',
            error: stderr.trim() || 'Failed to inspect Twitch stream'
          });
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
            recordingNotice = 'Recording will capture the broadcast only from the moment you click Start. Twitch does not support rewinding or retroactively capturing past segments of an in-progress live stream.';
          } else if (wasLive || data.duration) {
            status = 'replay';
          }

          resolve({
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
          });
        } catch (err) {
          resolve({
            platform: 'Twitch',
            url,
            status: 'error',
            error: 'Failed to parse stream metadata: ' + err.message
          });
        }
      });
    });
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
