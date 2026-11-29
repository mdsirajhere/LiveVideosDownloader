const YouTubeAdapter = require('./youtubeAdapter');
const InstagramAdapter = require('./instagramAdapter');
const FacebookAdapter = require('./facebookAdapter');
const TwitterAdapter = require('./twitterAdapter');
const TikTokAdapter = require('./tiktokAdapter');
const TwitchAdapter = require('./twitchAdapter');
const GenericHlsAdapter = require('./genericHlsAdapter');
const UnsupportedAdapter = require('./unsupportedAdapter');

const adapters = [
  new YouTubeAdapter(),
  new InstagramAdapter(),
  new FacebookAdapter(),
  new TwitterAdapter(),
  new TikTokAdapter(),
  new TwitchAdapter(),
  new GenericHlsAdapter(),
  new UnsupportedAdapter() // Catch-all fallback
];

function getAdapterForUrl(url) {
  for (const adapter of adapters) {
    if (adapter.matches(url)) {
      return adapter;
    }
  }
  return null;
}

module.exports = {
  adapters,
  getAdapterForUrl
};
