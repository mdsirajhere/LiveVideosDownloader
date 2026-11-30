const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class TikTokAdapter extends BaseAdapter {
  constructor() {
    super('tiktok');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      return host.includes('tiktok.com');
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
      if (errLower.includes('redirect') || errLower.includes('/about') || errLower.includes('blocked') || errLower.includes('geo') || errLower.includes('region')) {
        return {
          platform: 'TikTok',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'TikTok is region-restricted or blocked by network providers in this server\'s hosting region.'
        };
      }
      if (errLower.includes('private') || errLower.includes('login')) {
        return {
          platform: 'TikTok',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This TikTok video is private or requires sign-in to view.'
        };
      }
      if (errLower.includes('not found') || errLower.includes('video not available')) {
        return {
          platform: 'TikTok',
          url,
          status: 'not_found',
          isLive: false,
          hasReplay: false,
          error: 'TikTok video not found or has been removed.'
        };
      }
      return {
        platform: 'TikTok',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect TikTok video (possible network restriction or anti-bot check)'
      };
    }

    try {
      const data = JSON.parse(stdout);
      const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } = normalizeFormats(data.formats || [], data);

      return {
        platform: 'TikTok',
        url,
        id: data.id,
        title: data.title || 'TikTok Video',
        creator: data.uploader || 'TikTok User',
        thumbnail: data.thumbnail || (data.thumbnails && data.thumbnails[0] ? data.thumbnails[0].url : ''),
        duration: data.duration || null,
        durationFormatted: formatDuration(data.duration),
        isVertical: isVertical || true,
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
        platform: 'TikTok',
        url,
        status: 'error',
        error: 'Failed to parse TikTok video metadata: ' + err.message
      };
    }
  }
}

module.exports = TikTokAdapter;
