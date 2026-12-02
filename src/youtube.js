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

function youtubeAttempts() {
  if (!config.cookiesPath) return [{ args: youtubeArgs(false), startupTimeout: 24000 }];
  return [
    { args: youtubeArgs(false), startupTimeout: 12000 },
    // A newly started server can still be preparing the YouTube connection after 28 seconds.
    { args: youtubeArgs(true), startupTimeout: 42000 }
  ];
}

function youtubeFailure(details) {
  if (/video is unavailable|private video|has been removed|unsupported url/i.test(details)) return 'source_unavailable';
  if (/requested format is not available/i.test(details)) return 'quality_unavailable';
  if (/not a bot|confirm your identity/i.test(details)) return 'source_verification_required';
  if (/(?:HTTP Error|Server returned) (?:403|429)|too many requests/i.test(details)) return 'source_refused';
  if (/startup timeout|timed? out|ETIMEDOUT/i.test(details)) return 'source_timeout';
  if (/ENOENT|no supported javascript runtime|challenge solver script.*(?:missing|not found)|does not look like a Netscape/i.test(details)) return 'engine_configuration';
  return 'extraction_failed';
}

function logYouTubeFailure(operation, args, details) {
  const message = details.split('\n').findLast(line => /^(?:ERROR|WARNING):/.test(line));
  const safeMessage = message?.replace(/https?:\/\/\S+/gi, '[URL]').slice(0, 280);
  const session = args.includes('--cookies') ? 'configured session' : 'public request';
  console.warn(`[YouTube ${operation}] ${session}: ${youtubeFailure(details)}${safeMessage ? ` (${safeMessage})` : ''}`);
}

module.exports = { isYouTubeUrl, youtubeArgs, youtubeAttempts, youtubeFailure, logYouTubeFailure };
