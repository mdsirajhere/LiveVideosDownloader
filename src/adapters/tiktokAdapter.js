const BaseAdapter = require('./baseAdapter');
const { runYtdlpJson, parseYtdlpJsonLines, buildReplayMetadata } = require('./ytdlpHelper');

class TikTokAdapter extends BaseAdapter {
  constructor() {
    super('tiktok');
  }

  matches(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host.includes('tiktok.com');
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
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      '--', url
    ], { timeoutMs: 25000 });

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
      const entries = parseYtdlpJsonLines(stdout);
      if (entries.length === 0) throw new Error('Empty metadata');
      return buildReplayMetadata({
        platform: 'TikTok',
        url,
        entries: [entries[0]],
        defaultTitle: 'TikTok Video',
        defaultCreator: 'TikTok User',
        forceVertical: true
      });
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
