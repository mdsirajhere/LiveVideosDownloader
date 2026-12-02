const entries = new Map();
const lifetimeMs = 3 * 60 * 1000;
const maxEntries = 48;
const supportedProtocols = new Set(['https', 'm3u8', 'm3u8_native']);

function cacheableStream(stream) {
  if (!supportedProtocols.has(stream.protocol) || !stream.format_id || stream.has_drm) return false;
  try {
    const url = new URL(stream.url);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.hostname === 'googlevideo.com' || url.hostname.endsWith('.googlevideo.com'));
  } catch {
    return false;
  }
}

function getReplay(url) {
  const entry = entries.get(url);
  if (!entry || entry.expiresAt <= Date.now()) {
    entries.delete(url);
    return null;
  }
  return entry;
}

function rememberReplay(url, data, metadata, selections) {
  if (data.availability !== 'public') return;

  const downloads = new Map();
  for (const [formatId, { streams }] of selections) {
    if (!streams.every(cacheableStream)) continue;
    const formats = streams.map(({ format_id, url, protocol, ext, width, height, fps, vcodec, acodec, http_headers }) => ({
      format_id, url, protocol, ext, width, height, fps, vcodec, acodec,
      http_headers: Object.fromEntries(Object.entries(http_headers || {}).filter(([name]) =>
        ['user-agent', 'accept', 'accept-language', 'referer', 'origin'].includes(name.toLowerCase())))
    }));
    downloads.set(formatId, { id: data.id, title: data.title, duration: data.duration, formats });
  }

  entries.delete(url);
  const now = Date.now();
  for (const [key, entry] of entries) {
    if (entry.expiresAt > now && entries.size < maxEntries) break;
    entries.delete(key);
  }
  entries.set(url, { metadata, downloads, expiresAt: now + lifetimeMs });
}

module.exports = { getReplay, rememberReplay };
