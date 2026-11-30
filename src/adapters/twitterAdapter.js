const BaseAdapter = require('./baseAdapter');
const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

class TwitterAdapter extends BaseAdapter {
  constructor() {
    super('twitter');
  }

  matches(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      return host.includes('twitter.com') || host.includes('x.com') || host.includes('t.co');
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
      if (errLower.includes('private') || errLower.includes('not authorized')) {
        return {
          platform: 'X (Twitter)',
          url,
          status: 'restricted',
          isLive: false,
          hasReplay: false,
          error: 'This X (Twitter) post is from a protected account or requires authentication.'
        };
      }
      if (errLower.includes('not found') || errLower.includes('does not exist')) {
        return {
          platform: 'X (Twitter)',
          url,
          status: 'not_found',
          isLive: false,
          hasReplay: false,
          error: 'X (Twitter) post not found. Please check if the tweet URL is correct or has been deleted.'
        };
      }
      return {
        platform: 'X (Twitter)',
        url,
        status: 'error',
        error: stderr.trim() || 'Failed to inspect X (Twitter) video'
      };
    }

    try {
      const jsonLines = stdout.trim().split('\n').filter(l => l.trim().startsWith('{'));
      const entries = jsonLines.map(line => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(Boolean);

      if (entries.length === 0) {
        return {
          platform: 'X (Twitter)',
          url,
          status: 'error',
          error: 'No downloadable video found in this X (Twitter) post.'
        };
      }

      const isMultiVideo = entries.length > 1;
      const clips = entries.map((entry, idx) => {
        const { formats, isVertical, hasAudio, audioNotice } = normalizeFormats(entry.formats || [], entry);
        return {
          clipIndex: idx + 1,
          id: entry.id || `clip_${idx + 1}`,
          title: entry.title || `Video ${idx + 1}`,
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
        platform: 'X (Twitter)',
        url,
        id: primary.id,
        title: primary.title || (isMultiVideo ? `X Post (${entries.length} videos)` : 'X (Twitter) Video'),
        creator: primary.uploader || primary.channel || 'X User',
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
        clips: isMultiVideo ? clips : null,
        verified: true
      };
    } catch (err) {
      return {
        platform: 'X (Twitter)',
        url,
        status: 'error',
        error: 'Failed to parse X (Twitter) video metadata: ' + err.message
      };
    }
  }
}

module.exports = TwitterAdapter;
