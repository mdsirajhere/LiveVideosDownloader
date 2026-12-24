const BaseAdapter = require('./baseAdapter');
const { runYtdlpJson, parseYtdlpJsonLines, buildReplayMetadata } = require('./ytdlpHelper');

class TwitterAdapter extends BaseAdapter {
  constructor() {
    super('twitter');
  }

  matches(url) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host.includes('twitter.com') || host.includes('x.com') || host.includes('t.co');
    } catch {
      return false;
    }
  }

  async inspect(url) {
    const { code, stdout, stderr } = await runYtdlpJson([
      '--dump-json',
      '--no-warnings',
      '--socket-timeout', '8',
      '--retries', '0',
      '--extractor-retries', '0',
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      '--', url
    ], { timeoutMs: 25000 });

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
      const entries = parseYtdlpJsonLines(stdout);
      if (entries.length === 0) {
        return {
          platform: 'X (Twitter)',
          url,
          status: 'error',
          error: 'No downloadable video found in this X (Twitter) post.'
        };
      }
      return buildReplayMetadata({
        platform: 'X (Twitter)',
        url,
        entries,
        defaultTitle: 'X (Twitter) Video',
        defaultCreator: 'X User',
        multiLabel: 'Post'
      });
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
