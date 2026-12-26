const DEFAULT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 10;
const DEFAULT_MAX_ENTRY_BYTES = 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

/**
 * Normalizes YouTube VOD URLs by video ID so watch/youtu.be/shorts variants share cache entries.
 */
function normalizeYouTubeCacheKey(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const host = parsed.hostname.toLowerCase();
    const pathParts = parsed.pathname.split('/').filter(Boolean);

    if (host === 'youtu.be' && pathParts[0] && VIDEO_ID_RE.test(pathParts[0])) {
      return `yt:${pathParts[0]}`;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      if (parsed.pathname === '/watch') {
        const videoId = parsed.searchParams.get('v');
        if (videoId && VIDEO_ID_RE.test(videoId)) return `yt:${videoId}`;
      }
      if ((pathParts[0] === 'shorts' || pathParts[0] === 'embed') && pathParts[1] && VIDEO_ID_RE.test(pathParts[1])) {
        return `yt:${pathParts[1]}`;
      }
    }
    return parsed.toString();
  } catch {
    return String(rawUrl || '');
  }
}

/**
 * Bounded in-memory LRU+TTL cache sharing extracted yt-dlp info JSON and its bound proxy
 * between inspect and immediate replay downloads.
 */
function createInspectCache({
  ttlMs = DEFAULT_TTL_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES,
  maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES
} = {}) {
  const entries = new Map();
  let totalBytes = 0;

  function deleteEntry(key) {
    const existing = entries.get(key);
    if (!existing) return false;
    entries.delete(key);
    totalBytes = Math.max(0, totalBytes - existing.sizeBytes);
    return true;
  }

  function set(rawUrl, entry) {
    if (!rawUrl || !entry?.rawInfoJson || entry?.metadata?.isLive) return false;
    const sizeBytes = Buffer.byteLength(entry.rawInfoJson, 'utf8');
    if (sizeBytes > maxEntryBytes || sizeBytes > maxTotalBytes) return false;

    const key = normalizeYouTubeCacheKey(rawUrl);
    deleteEntry(key);
    while (entries.size > 0 && (entries.size >= maxEntries || totalBytes + sizeBytes > maxTotalBytes)) {
      const oldestKey = entries.keys().next().value;
      deleteEntry(oldestKey);
    }

    entries.set(key, {
      rawInfoJson: entry.rawInfoJson,
      sizeBytes,
      metadata: entry.metadata,
      proxy: entry.proxy || null,
      cookiesUsed: Boolean(entry.cookiesUsed),
      expiresAt: Date.now() + ttlMs
    });
    totalBytes += sizeBytes;
    return true;
  }

  function get(rawUrl, { isProxyAvailable } = {}) {
    if (!rawUrl) return null;
    const key = normalizeYouTubeCacheKey(rawUrl);
    const entry = entries.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      deleteEntry(key);
      return null;
    }

    if (entry.proxy && typeof isProxyAvailable === 'function' && !isProxyAvailable(entry.proxy)) {
      deleteEntry(key);
      return null;
    }

    // Refresh LRU order
    entries.delete(key);
    entries.set(key, entry);
    return entry;
  }

  function remove(rawUrl) {
    if (!rawUrl) return false;
    return deleteEntry(normalizeYouTubeCacheKey(rawUrl));
  }

  function clear() {
    entries.clear();
    totalBytes = 0;
  }

  return {
    get size() {
      return entries.size;
    },
    get totalBytes() {
      return totalBytes;
    },
    set,
    get,
    delete: remove,
    clear
  };
}

const inspectCache = createInspectCache();

module.exports = {
  normalizeYouTubeCacheKey,
  createInspectCache,
  inspectCache
};
