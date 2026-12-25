const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Normalizes a single proxy token (URL or host:port[:user:pass]) into a URL string.
 */
function normalizeProxyEntry(rawEntry) {
  const token = String(rawEntry || '').trim().replace(/^['"]|['"]$/g, '');
  if (!token) return null;

  if (/^(?:https?|socks[45]h?):\/\//i.test(token)) {
    try {
      return new URL(token).toString().replace(/\/$/, '');
    } catch {
      return null;
    }
  }

  const parts = token.split(':');
  if (parts.length === 4 && /^\d{1,5}$/.test(parts[1])) {
    const [host, port, user, pass] = parts;
    const portNum = parseInt(port, 10);
    if (host && portNum >= 1 && portNum <= 65535 && user) {
      return `http://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${portNum}`;
    }
  }

  if (parts.length === 2 && /^\d{1,5}$/.test(parts[1])) {
    const [host, port] = parts;
    const portNum = parseInt(port, 10);
    if (host && portNum >= 1 && portNum <= 65535) {
      return `http://${host}:${portNum}`;
    }
  }

  return null;
}

/**
 * Parses single or multi-line/comma-separated proxy configs (including Webshare host:port:user:pass lists).
 */
function parseProxyList(...rawValues) {
  const seen = new Set();
  const list = [];
  for (const raw of rawValues) {
    if (!raw) continue;
    const tokens = String(raw).split(/[\r\n,;]+|\s+/);
    for (const token of tokens) {
      const normalized = normalizeProxyEntry(token);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        list.push(normalized);
      }
    }
  }
  return list;
}

/**
 * Round-robin proxy pool with temporary cooldown for flagged/throttled IPs.
 */
function createProxyPool(proxies = [], cooldownMs = DEFAULT_COOLDOWN_MS) {
  const urls = Array.isArray(proxies) ? [...proxies] : [];
  const cooldownUntil = new Map();
  const provenProxies = new Map();
  const inFlight = new Map();
  let cursor = 0;

  function pick(limit = 1, { advance = true } = {}) {
    if (urls.length === 0) return [];
    const want = Math.max(1, Math.min(limit, urls.length));
    const now = Date.now();
    const provenIdle = [];
    const healthyIdle = [];
    const busyHealthy = [];
    const cooled = [];

    for (let i = 0; i < urls.length; i++) {
      const idx = (cursor + i) % urls.length;
      const url = urls[idx];
      const until = cooldownUntil.get(url) || 0;
      if (until <= now) {
        cooldownUntil.delete(url);
        const busy = (inFlight.get(url) || 0) > 0;
        if (busy) {
          busyHealthy.push(url);
        } else if (provenProxies.has(url)) {
          provenIdle.push(url);
        } else {
          healthyIdle.push(url);
        }
      } else {
        cooled.push({ url, until });
      }
    }

    if (advance) {
      cursor = (cursor + 1) % urls.length;
    }

    const orderedHealthy = [...provenIdle, ...healthyIdle, ...busyHealthy];
    if (orderedHealthy.length >= want) {
      return orderedHealthy.slice(0, want);
    }

    cooled.sort((a, b) => a.until - b.until);
    return [...orderedHealthy, ...cooled.map(entry => entry.url)].slice(0, want);
  }

  function next() {
    return pick(1, { advance: true })[0] || null;
  }

  function peek() {
    return pick(1, { advance: false })[0] || null;
  }

  function markInFlight(proxyUrl) {
    if (!proxyUrl || !urls.includes(proxyUrl)) return;
    inFlight.set(proxyUrl, (inFlight.get(proxyUrl) || 0) + 1);
  }

  function releaseInFlight(proxyUrl) {
    if (!proxyUrl) return;
    const count = inFlight.get(proxyUrl) || 0;
    if (count <= 1) {
      inFlight.delete(proxyUrl);
    } else {
      inFlight.set(proxyUrl, count - 1);
    }
  }

  function markCooldown(proxyUrl, customCooldownMs = cooldownMs) {
    if (!proxyUrl || !urls.includes(proxyUrl)) return;
    provenProxies.delete(proxyUrl);
    const duration = Number.isFinite(customCooldownMs) && customCooldownMs > 0 ? customCooldownMs : cooldownMs;
    cooldownUntil.set(proxyUrl, Date.now() + duration);
  }

  function markSuccess(proxyUrl) {
    if (!proxyUrl) return;
    cooldownUntil.delete(proxyUrl);
    if (urls.includes(proxyUrl)) {
      provenProxies.set(proxyUrl, Date.now());
    }
  }

  function isCooledDown(proxyUrl) {
    if (!proxyUrl) return false;
    const until = cooldownUntil.get(proxyUrl) || 0;
    if (until <= Date.now()) {
      cooldownUntil.delete(proxyUrl);
      return false;
    }
    return true;
  }

  return {
    size: urls.length,
    urls,
    pick,
    next,
    peek,
    markInFlight,
    releaseInFlight,
    markCooldown,
    markSuccess,
    isCooledDown
  };
}

module.exports = {
  normalizeProxyEntry,
  parseProxyList,
  createProxyPool
};
