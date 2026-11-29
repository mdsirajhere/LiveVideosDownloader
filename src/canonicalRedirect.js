/**
 * Canonical Domain & HTTPS Redirection Middleware
 * 
 * Ensures all domain traffic consolidates to the canonical primary domain:
 *   https://livevideodownloader.com
 * 
 * Automatically redirects:
 *   - livevideodownloader.org         -> https://livevideodownloader.com
 *   - www.livevideodownloader.org     -> https://livevideodownloader.com
 *   - livevideodownloader.online      -> https://livevideodownloader.com
 *   - www.livevideodownloader.online   -> https://livevideodownloader.com
 *   - www.livevideodownloader.com      -> https://livevideodownloader.com
 *   - streamvault.app                 -> https://livevideodownloader.com
 *   - www.streamvault.app             -> https://livevideodownloader.com
 *   - Insecure HTTP                   -> https://livevideodownloader.com
 * 
 * Features:
 *   1. Preserves the full path and query string (e.g. /contact?lang=es).
 *   2. Sends HTTP 301 (Moved Permanently) for maximum SEO link juice & indexing consolidation.
 *   3. Exempts internal health probes (/api/health) so deployment uptime checks always pass.
 *   4. Safely exempts local development (localhost, 127.0.0.1, ::1) unless forced via x-test-redirect header.
 */

const CANONICAL_DOMAIN = (process.env.CANONICAL_DOMAIN || 'livevideodownloader.com').trim().toLowerCase();

const defaultRedirectDomains = [
  'livevideodownloader.org',
  'www.livevideodownloader.org',
  'livevideodownloader.online',
  'www.livevideodownloader.online',
  'www.livevideodownloader.com',
  'streamvault.app',
  'www.streamvault.app'
];

// Combine default redirect domains with any custom configured in SECONDARY_DOMAINS env
const envSecondary = (process.env.SECONDARY_DOMAINS || '')
  .split(',')
  .map(d => d.trim().toLowerCase())
  .filter(Boolean);

const REDIRECT_DOMAINS = new Set([
  ...defaultRedirectDomains,
  ...envSecondary,
  ...envSecondary.map(d => `www.${d}`)
]);

// Explicitly remove canonical domain from redirect set in case of accidental overlap
REDIRECT_DOMAINS.delete(CANONICAL_DOMAIN);

function canonicalRedirect(req, res, next) {
  // Always allow internal platform health checks to bypass redirection
  if (req.path === '/api/health') {
    return next();
  }

  const rawHost = req.headers.host || '';
  // Strip port number (e.g. "livevideodownloader.org:3000" -> "livevideodownloader.org")
  const host = rawHost.split(':')[0].trim().toLowerCase();

  const isLocal = host === 'localhost' ||
                  host === '127.0.0.1' ||
                  host === '0.0.0.0' ||
                  host === '::1' ||
                  host.endsWith('.local') ||
                  host.endsWith('.test');

  const isTestOverride = Boolean(req.headers['x-test-redirect']);

  // Allow local development without redirection unless explicit test header is provided
  if (isLocal && !isTestOverride) {
    return next();
  }

  // Check protocol (supporting reverse proxies like Cloudflare, Caddy, Nginx, Railway, Render)
  const forwardedProto = (req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';

  const isCanonical = host === CANONICAL_DOMAIN;
  const isRedirectDomain = REDIRECT_DOMAINS.has(host);
  const forceCanonicalAll = process.env.FORCE_CANONICAL === 'true';

  const shouldRedirectHost = isRedirectDomain || (!isCanonical && forceCanonicalAll && !isLocal);
  const shouldRedirectInsecure = isCanonical && !isHttps && forwardedProto === 'http';

  if (shouldRedirectHost || shouldRedirectInsecure) {
    const targetUrl = `https://${CANONICAL_DOMAIN}${req.originalUrl}`;
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache 301 for 24h
    return res.redirect(301, targetUrl);
  }

  next();
}

module.exports = {
  canonicalRedirect,
  CANONICAL_DOMAIN,
  REDIRECT_DOMAINS
};
