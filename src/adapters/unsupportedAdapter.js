const BaseAdapter = require('./baseAdapter');

class UnsupportedAdapter extends BaseAdapter {
  constructor() {
    super('unsupported');
  }

  matches(url) {
    // UnsupportedAdapter is the catch-all for any URL not handled by specialized adapters
    return true;
  }

  async inspect(url) {
    let hostname = '';
    try {
      hostname = new URL(url).hostname.toLowerCase();
    } catch {
      hostname = url;
    }

    let platform = 'Unknown Platform';
    let message = 'This link is from a platform that is not supported. Live Video Downloader supports YouTube (Videos, Shorts, Streams), Instagram (Reels & Posts), Facebook (Reels & Videos), X/Twitter Videos, TikTok, Twitch, and HLS streams.';

    if (hostname.includes('netflix.com') || hostname.includes('disney') || hostname.includes('hulu') || hostname.includes('primevideo')) {
      platform = 'Subscription Streaming';
      message = 'DRM-protected streaming services are strictly protected and cannot be downloaded by third-party tools.';
    } else if (hostname.includes('vimeo.com')) {
      platform = 'Vimeo';
      message = 'Vimeo videos with privacy settings or paid showcases are not supported.';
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
