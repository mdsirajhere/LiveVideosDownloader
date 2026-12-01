const config = require('./config');

function isYouTubeUrl(url) {
  try {
    const { hostname } = new URL(url);
    return hostname === 'youtu.be' || hostname === 'youtube.com' || hostname.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

function youtubeArgs(useCookies = true) {
  const args = ['--ignore-config', '--no-js-runtimes', '--js-runtimes', `node:${config.nodePath}`];
  if (config.proxyUrl) args.push('--proxy', config.proxyUrl);
  if (useCookies && config.cookiesPath) args.push('--cookies', config.cookiesPath);
  return args;
}

module.exports = { isYouTubeUrl, youtubeArgs };
