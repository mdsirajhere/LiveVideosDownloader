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
      if (errLower.includes('login') || errLower.includes('checkpoint') || errLower.includes('sign in')) {
        return {
          platform: 'Instagram',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This Instagram post requires sign-in or is private. Only public Instagram Reels and posts are accessible.'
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
      const jsonLines = stdout.trim().split('\n').filter(l => l.trim().startsWith('{'));
      const entries = jsonLines.map(line => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(Boolean);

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
