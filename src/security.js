const crypto = require('crypto');
const { URL } = require('url');
const config = require('./config');

// Check if an IP address is in a private/internal range
function isPrivateIp(ip) {
  if (!ip) return false;
  // IPv4 loopback & private ranges
  if (ip === '127.0.0.1' || ip === 'localhost' || ip === '::1') return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('169.254.')) return true; // Link-local / Cloud metadata (e.g. AWS 169.254.169.254)
  if (ip.startsWith('0.')) return true;
  
  // 172.16.0.0 - 172.31.255.255
  const parts = ip.split('.').map(p => parseInt(p, 10));
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }

  // IPv6 unique local or link-local
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')) {
    return true;
  }

  return false;
}

/**
 * Validates a user-supplied URL against SSRF attacks and protocol abuse.
 */
function validateStreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'URL cannot be empty' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (err) {
    return { valid: false, reason: 'Invalid URL syntax' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only HTTP and HTTPS protocols are allowed' };
  }

  const hostname = parsed.hostname.toLowerCase();

  // Allow mock test server only when explicitly enabled in dev/test config
  if (config.allowLocalMockTests && (hostname === 'localhost' || hostname === '127.0.0.1') && parsed.port === '8999') {
    return { valid: true, sanitizedUrl: parsed.toString(), isTestMock: true };
  }

  // Reject localhost and local dev domains
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.corp') ||
    hostname.endsWith('.lan')
  ) {
    return { valid: false, reason: 'Access to private internal hostnames is prohibited' };
  }

  // Reject private IPs
  if (isPrivateIp(hostname)) {
    return { valid: false, reason: 'Access to private or loopback IP addresses is prohibited' };
  }

  // Disallow user credentials in URL (e.g., http://user:pass@domain.com)
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Embedded credentials in URLs are not permitted' };
  }

  return { valid: true, sanitizedUrl: parsed.toString() };
}

/**
 * Generates a tamper-proof expiring download token using HMAC-SHA256
 */
function generateDownloadToken(jobId, filename, expiryMinutes = config.downloadTokenExpiryMinutes) {
  const expiresAt = Date.now() + expiryMinutes * 60 * 1000;
  const payload = `${jobId}:${filename}:${expiresAt}`;
  const signature = crypto
    .createHmac('sha256', config.secretKey)
    .update(payload)
    .digest('hex');
  
  return {
    token: `${expiresAt}.${signature}`,
    expiresAt
  };
}

/**
 * Verifies a download token against tampering and expiration
 */
function verifyDownloadToken(jobId, filename, tokenString) {
  if (!tokenString || typeof tokenString !== 'string') {
    return { valid: false, reason: 'Missing download token' };
  }

  const [expiresStr, signature] = tokenString.split('.');
  if (!expiresStr || !signature) {
    return { valid: false, reason: 'Malformed download token' };
  }

  const expiresAt = parseInt(expiresStr, 10);
  if (isNaN(expiresAt) || Date.now() > expiresAt) {
    return { valid: false, reason: 'Download link has expired' };
  }

  const expectedPayload = `${jobId}:${filename}:${expiresAt}`;
  const expectedSignature = crypto
    .createHmac('sha256', config.secretKey)
    .update(expectedPayload)
    .digest('hex');

  // Constant-time comparison to prevent timing attacks
  const sigBuffer = Buffer.from(signature, 'hex');
  const expectedBuffer = Buffer.from(expectedSignature, 'hex');

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return { valid: false, reason: 'Invalid signature on download token' };
  }

  return { valid: true, expiresAt };
}

module.exports = {
  validateStreamUrl,
  generateDownloadToken,
  verifyDownloadToken
};
