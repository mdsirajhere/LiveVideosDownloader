const config = require('./config');

const replaySort = 'res,vcodec:h264,acodec:aac';
const replayTiers = [2160, 1440, 1080, 720, 480, 360, 240, 144];
const IP_LEVEL_FAILURES = new Set(['source_verification_required', 'source_refused', 'source_timeout']);
const TIMEOUT_COOLDOWN_MS = 15 * 60 * 1000;

function youtubeReplayFormatSpec(formatId = 'best') {
  if (formatId === 'best' || !formatId) return 'bv*+ba/b';
  const tier = /^(\d+)p$/i.exec(formatId)?.[1];
  if (!tier) return null;
  const landscape = `[height=${tier}][width>=?${tier}]`;
  const portrait = `[width=${tier}][height>${tier}]`;
  return `(bv*${landscape}/bv*${portrait})+ba/b${landscape}/b${portrait}`;
}

function youtubeReplayFormatArgs(formatId) {
  const spec = youtubeReplayFormatSpec(formatId);
  return spec ? ['-f', spec, '-S', replaySort] : null;
}

function youtubeSizeInspectionArgs() {
  const formatIds = ['best', ...replayTiers.map(tier => `${tier}p`)];
  const selectors = formatIds.map(id => `(${youtubeReplayFormatSpec(id)})`).join(',');
  return ['-f', selectors, '-S', replaySort];
}

function isYouTubeUrl(url) {
  try {
    const { hostname } = new URL(url);
    return hostname === 'youtu.be' || hostname === 'youtube.com' || hostname.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

function maskProxyHost(proxyUrl) {
  if (!proxyUrl) return 'direct';
  try {
    return new URL(proxyUrl).hostname || 'proxy';
  } catch {
    return 'proxy';
  }
}

function youtubeArgs(useCookies = true, proxyOverride) {
  const args = ['--ignore-config', '--no-js-runtimes', '--js-runtimes', `node:${config.nodePath}`];
  const proxy = proxyOverride !== undefined ? proxyOverride : config.proxyUrl;
  if (proxy) args.push('--proxy', proxy);
  if (useCookies && config.cookiesPath) args.push('--cookies', config.cookiesPath);
  return args;
}

function youtubeAttempts({ mode = 'inspect' } = {}) {
  const isDownload = mode === 'download';
  const maxProxies = isDownload ? 3 : 4;
  const proxies = config.proxyPool ? config.proxyPool.pick(maxProxies) : (config.proxyUrl ? [config.proxyUrl] : []);

  if (proxies.length > 1) {
    // Without multi-selector size passes, inspect needs >=28s on slow Render CPU; downloads need >=40s to first moof.
    const perAttemptTimeout = isDownload ? 40000 : 28000;
    const attempts = proxies.map((proxy) => ({
      args: youtubeArgs(false, proxy),
      startupTimeout: perAttemptTimeout,
      proxy
    }));
    if (config.cookiesPath) {
      const cookieProxy = proxies[proxies.length - 1];
      attempts.push({
        args: youtubeArgs(true, cookieProxy),
        startupTimeout: isDownload ? 44000 : 32000,
        proxy: cookieProxy
      });
    }
    return attempts;
  }

  const singleProxy = proxies[0] || null;
  if (!config.cookiesPath) {
    return [{
      args: youtubeArgs(false, singleProxy),
      startupTimeout: isDownload ? 38000 : 28000,
      proxy: singleProxy
    }];
  }
  return [
    { args: youtubeArgs(false, singleProxy), startupTimeout: isDownload ? 24000 : 18000, proxy: singleProxy },
    // A newly started server can still be preparing the YouTube connection after 28 seconds.
    { args: youtubeArgs(true, singleProxy), startupTimeout: 42000, proxy: singleProxy }
  ];
}

function markYouTubeProxyResult(proxy, failureCode) {
  if (!proxy || !config.proxyPool) return;
  if (!failureCode) {
    config.proxyPool.markSuccess(proxy);
    return;
  }
  if (IP_LEVEL_FAILURES.has(failureCode)) {
    const cooldownMs = failureCode === 'source_timeout' ? TIMEOUT_COOLDOWN_MS : undefined;
    config.proxyPool.markCooldown(proxy, cooldownMs);
  }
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

function logYouTubeFailure(operation, args, details, { proxy = null, elapsedMs = null } = {}) {
  const message = details.split('\n').findLast(line => /^(?:ERROR|WARNING):/.test(line));
  const safeMessage = message?.replace(/https?:\/\/\S+/gi, '[URL]').slice(0, 280);
  const session = args.includes('--cookies') ? 'configured session' : 'public request';
  const via = proxy ? ` via ${maskProxyHost(proxy)}` : '';
  const dur = Number.isFinite(elapsedMs) ? ` (${elapsedMs}ms)` : '';
  console.warn(`[YouTube ${operation}] ${session}${via}${dur}: ${youtubeFailure(details)}${safeMessage ? ` (${safeMessage})` : ''}`);
}

module.exports = {
  isYouTubeUrl,
  maskProxyHost,
  youtubeArgs,
  youtubeAttempts,
  markYouTubeProxyResult,
  youtubeFailure,
  logYouTubeFailure,
  youtubeReplayFormatArgs,
  youtubeSizeInspectionArgs
};
