const BaseAdapter = require('./baseAdapter');
const { runYtdlpJson, parseYtdlpJsonLines, buildReplayMetadata } = require('./ytdlpHelper');

class FacebookAdapter extends BaseAdapter {
  constructor() {
    super('facebook');
  }

  matches(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com');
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
      const entries = parseYtdlpJsonLines(stdout);
      if (entries.length === 0) throw new Error('Empty metadata');
      return buildReplayMetadata({
        platform: 'Facebook',
        url,
        entries: [entries[0]],
        defaultTitle: 'Facebook Video',
        defaultCreator: 'Facebook Creator'
      });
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
