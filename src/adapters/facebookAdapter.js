const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class FacebookAdapter extends BaseAdapter {
  constructor() {
    super('facebook');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      return host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com');
    } catch {
      return false;
    }
  }

  async inspect(url) {
    const runYtdlp = () => new Promise((resolveProc) => {
      const args = [
        '--dump-json',
        '--no-warnings',
        '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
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

      proc.on('error', (err) => {
        resolveProc({ code: 1, stdout: '', stderr: err.message });
      });
    });

    const { code, stdout, stderr } = await runYtdlp();

    if (code !== 0 || !stdout.trim()) {
      const errLower = stderr.toLowerCase();
      if (errLower.includes('login') || errLower.includes('sign in')) {
        return {
          platform: 'Facebook',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This Facebook video requires account sign-in or is private. Only public Facebook videos and Reels can be downloaded.'
        };
      }
      if (errLower.includes('private') || errLower.includes('group')) {
        return {
          platform: 'Facebook',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This Facebook video is from a private group or restricted profile.'
        };
      }
      return {
        platform: 'Facebook',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect Facebook video'
      };
    }

    try {
      const data = JSON.parse(stdout);
      const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(data.formats || [], data);

      return {
        platform: 'Facebook',
        url,
        id: data.id,
        title: data.title || 'Facebook Video',
        creator: data.uploader || 'Facebook Creator',
        thumbnail: data.thumbnail || (data.thumbnails && data.thumbnails[0] ? data.thumbnails[0].url : ''),
        duration: data.duration || null,
        durationFormatted: formatDuration(data.duration),
        isVertical,
        hasAudio,
        audioNotice,
        estimatedSize,
        estimatedSizeFormatted,
        status: 'replay',
        isLive: false,
        hasReplay: formats.length > 0,
        formats,
        verified: true
      };
    } catch (err) {
      return {
        platform: 'Facebook',
        url,
        status: 'error',
        error: 'Failed to parse Facebook video metadata: ' + err.message
      };
    }
  }
}

module.exports = FacebookAdapter;
