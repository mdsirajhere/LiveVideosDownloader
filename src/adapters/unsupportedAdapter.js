const BaseAdapter = require('./baseAdapter');
const { formatDuration, normalizeFormats } = require('./formatUtils');
const {
  isDrmSubscriptionUrl,
  inferPlatformName,
  runYtdlpJson,
  parseYtdlpJsonLines,
  hasPlayableVideoStream,
  buildReplayMetadata
} = require('./ytdlpHelper');

class UnsupportedAdapter extends BaseAdapter {
  constructor() {
    super('unsupported');
  }

  matches() {
    // Catch-all fallback for any public URL not handled by specialized adapters
    return true;
  }

  async inspect(url) {
    if (isDrmSubscriptionUrl(url)) {
      return {
        platform: 'Subscription Streaming',
        url,
        title: 'Subscription Streaming Link',
        creator: '',
        thumbnail: '',
        status: 'unsupported',
        officialAppOnly: true,
        officialAppUrl: url,
        isLive: false,
        hasReplay: false,
        error: 'DRM-protected streaming services are strictly protected and cannot be downloaded by third-party tools.'
      };
    }

    const runInspect = (useImpersonate) => runYtdlpJson([
      '--dump-json',
      '--no-playlist',
      '--no-warnings',
      '--socket-timeout', '8',
      '--retries', '0',
      '--extractor-retries', '0',
      ...(useImpersonate ? ['--impersonate', 'chrome'] : ['--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)']),
      '--', url
    ], { timeoutMs: 22000 });

    let result = await runInspect(true);
    if (result.code !== 0 && result.stderr.includes('Impersonate target')) {
      result = await runInspect(false);
    }

    const entries = (result.code === 0 && result.stdout.trim())
      ? parseYtdlpJsonLines(result.stdout).filter(hasPlayableVideoStream)
      : [];

    if (entries.length > 0) {
      const primary = entries[0];
      const platform = inferPlatformName(url, primary.extractor_key || primary.extractor, 'Web Video');

      if (primary.is_live) {
        const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } =
          normalizeFormats(primary.formats || [], primary);
        return {
          platform,
          url,
          id: primary.id,
          title: primary.title || `${platform} Live Broadcast`,
          creator: primary.uploader || primary.channel || `${platform} Creator`,
          thumbnail: primary.thumbnail || (primary.thumbnails && primary.thumbnails[0] ? primary.thumbnails[0].url : ''),
          duration: primary.duration || null,
          durationFormatted: formatDuration(primary.duration),
          isVertical,
          hasAudio,
          audioNotice,
          estimatedSize,
          estimatedSizeFormatted,
          status: 'live',
          isLive: true,
          hasReplay: false,
          formats,
          recordingNotice: 'Recording starts from the current point in the live broadcast.',
          verified: true
        };
      }

      return buildReplayMetadata({
        platform,
        url,
        entries,
        defaultTitle: `${platform} Video`,
        defaultCreator: `${platform} Creator`,
        multiLabel: 'Post'
      });
    }

    const platform = inferPlatformName(url, '', 'Unknown Platform');
    const errLower = String(result.stderr || '').toLowerCase();

    if (/drm|widevine|fairplay|encrypted/i.test(errLower)) {
      return {
        platform: platform === 'Unknown Platform' ? 'Subscription Streaming' : platform,
        url,
        status: 'unsupported',
        officialAppOnly: true,
        officialAppUrl: url,
        isLive: false,
        hasReplay: false,
        error: `${platform} uses DRM protection that prevents third-party downloads.`
      };
    }

    if (/login|sign[\s-]?in|log[\s-]?in|private|authentication|cookies|password|subscribers/i.test(errLower)) {
      return {
        platform,
        url,
        status: 'restricted',
        isLive: false,
        hasReplay: false,
        error: `This ${platform} video is private or requires sign-in. Only public videos can be downloaded.`
      };
    }

    if (/not found|404|does not exist|has been removed|deleted/i.test(errLower)) {
      return {
        platform,
        url,
        status: 'not_found',
        isLive: false,
        hasReplay: false,
        error: `${platform} video not found or has been removed.`
      };
    }

    let message = 'No downloadable public video was found at this link. Supported platforms include YouTube, Instagram, Facebook, X, TikTok, Twitch, Reddit, Vimeo, Pinterest, Dailymotion, and direct HLS (.m3u8) streams.';
    if (platform === 'Vimeo') {
      message = 'Vimeo videos with privacy settings or paid showcases are not supported.';
    } else if (platform !== 'Unknown Platform') {
      message = `This ${platform} link is unsupported or does not expose a public video stream.`;
    }

    return {
      platform,
      url,
      title: `${platform} Link`,
      creator: '',
      thumbnail: '',
      status: 'unsupported',
      isLive: false,
      hasReplay: false,
      error: message
    };
  }
}

module.exports = UnsupportedAdapter;
