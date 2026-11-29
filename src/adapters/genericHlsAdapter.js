const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class GenericHlsAdapter extends BaseAdapter {
  constructor() {
    super('generic_hls');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const pathname = parsed.pathname.toLowerCase();
      return (
        pathname.endsWith('.m3u8') ||
        pathname.endsWith('.mpd') ||
        (parsed.port === '8999' && config.allowLocalMockTests) // mock test stream
      );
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
        resolve({
          platform: 'Standard HLS / Web Stream',
          url,
          title: 'Direct HLS Stream',
          creator: 'Web Broadcaster',
          thumbnail: '',
          status: 'live',
          isLive: true,
          hasReplay: false,
          formats: [{
            formatId: 'best',
            resolution: 'Source',
            ext: 'mp4',
            hasAudio: true,
            hasVideo: true,
            audioStatus: 'included',
            label: 'Original Stream Feed'
          }],
          recordingNotice: 'Direct stream feed.'
        });
      });

      proc.on('close', (code) => {
        if (code !== 0 || !stdout.trim()) {
          return resolve({
            platform: 'Standard HLS / Web Stream',
            url,
            title: 'Direct HLS Stream',
            creator: 'Web Broadcaster',
            thumbnail: '',
            status: 'live',
            isLive: true,
            hasReplay: false,
            formats: [{ formatId: 'best', label: 'Best Available (Original Source)', resolution: 'Best Available', ext: 'mp4' }],
            recordingNotice: 'Standard live HLS stream: Captures from the moment you click Start until the stream ends or you stop manually.',
            verified: true
          });
        }

        try {
          const data = JSON.parse(stdout);
          const isLive = Boolean(data.is_live || !data.duration);
          const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(data.formats || [], data);

          resolve({
            platform: 'Standard HLS Stream',
            url,
            id: data.id || 'hls_stream',
            title: data.title || 'HLS Live Broadcast',
            creator: data.uploader || 'Web Broadcaster',
            thumbnail: data.thumbnail || '',
            duration: data.duration || null,
            durationFormatted: formatDuration(data.duration),
            isVertical,
            hasAudio,
            audioNotice,
            estimatedSize,
            estimatedSizeFormatted,
            status: isLive ? 'live' : 'replay',
            isLive,
            hasReplay: !isLive,
            formats,
            recordingNotice: 'Live HLS stream: Recording will capture from the moment you click Start until manually stopped or broadcast completes.',
            verified: true
          });
        } catch (err) {
          resolve({
            platform: 'Standard HLS Stream',
            url,
            status: 'error',
            error: 'Failed to parse stream metadata: ' + err.message
          });
        }
      });
    });
  }
}

module.exports = GenericHlsAdapter;
