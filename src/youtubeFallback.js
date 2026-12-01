const https = require('https');

const DEFAULT_INVIDIOUS_INSTANCES = [
  'https://yt.chocolatemoo53.com',
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://invidious.perennialte.ch'
];

let cachedInstances = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 15 * 60 * 1000;

function extractYouTubeId(url) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

function fetchJson(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'LiveVideoDownloader/2.0' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
    req.on('error', reject);
  });
}

async function getHealthyInstances() {
  if (cachedInstances && (Date.now() - cacheTimestamp < CACHE_TTL_MS)) {
    return cachedInstances;
  }
  const instances = [...DEFAULT_INVIDIOUS_INSTANCES];
  try {
    const list = await fetchJson('https://api.invidious.io/instances.json?sort_by=health', 5000);
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (Array.isArray(entry) && entry[1] && entry[1].api && entry[1].uri) {
          const uri = entry[1].uri.replace(/\/+$/, '');
          if (!instances.includes(uri)) instances.unshift(uri);
        }
      }
    }
  } catch {}
  cachedInstances = instances;
  cacheTimestamp = Date.now();
  return instances;
}

function parseMaxHeight(formatId) {
  if (!formatId || formatId === 'best') return 2160;
  const m = String(formatId).match(/(\d{3,4})/);
  return m ? parseInt(m[1], 10) : 2160;
}

function parseQualityHeight(format) {
  if (format.resolution) {
    const m = String(format.resolution).match(/(\d{3,4})p/);
    if (m) return parseInt(m[1], 10);
  }
  if (format.qualityLabel) {
    const m = String(format.qualityLabel).match(/(\d{3,4})p/);
    if (m) return parseInt(m[1], 10);
  }
  return 0;
}

/**
 * Resolves direct proxied stream URLs for a YouTube video via public Invidious instances (?local=true).
 * Because ?local=true proxies /videoplayback through the Invidious server, it bypasses cloud IP blocks.
 */
async function resolveYouTubeViaInvidious(url, formatId, audioOnly = false) {
  const videoId = extractYouTubeId(url);
  if (!videoId) return null;

  const instances = (await getHealthyInstances()).slice(0, 2);
  const maxHeight = parseMaxHeight(formatId);

  for (const base of instances) {
    try {
      const data = await fetchJson(`${base}/api/v1/videos/${videoId}?local=true`, 3500);
      if (!data || data.error) continue;

      const adaptive = Array.isArray(data.adaptiveFormats) ? data.adaptiveFormats : [];
      const legacy = Array.isArray(data.formatStreams) ? data.formatStreams : [];

      // Pick best audio (prefer mp4a / itag 140)
      const audios = adaptive
        .filter(f => (f.type || '').startsWith('audio/') && f.url)
        .sort((a, b) => {
          const aMp4 = (a.type || '').includes('audio/mp4') ? 1 : 0;
          const bMp4 = (b.type || '').includes('audio/mp4') ? 1 : 0;
          if (aMp4 !== bMp4) return bMp4 - aMp4;
          return (parseInt(b.bitrate || 0, 10) - parseInt(a.bitrate || 0, 10));
        });

      if (audioOnly) {
        if (audios.length > 0) {
          return { mode: 'audio', audioUrl: audios[0].url, instance: base };
        }
        if (legacy.length > 0) {
          return { mode: 'audio', audioUrl: legacy[0].url, instance: base };
        }
        continue;
      }

      // Pick best video (prefer H.264 / video/mp4 <= maxHeight)
      const videos = adaptive
        .filter(f => (f.type || '').startsWith('video/') && f.url)
        .filter(f => {
          const h = parseQualityHeight(f);
          return h === 0 || h <= maxHeight;
        })
        .sort((a, b) => {
          const hDiff = parseQualityHeight(b) - parseQualityHeight(a);
          if (hDiff !== 0) return hDiff;
          const aAvc = (a.type || '').includes('avc1') ? 1 : 0;
          const bAvc = (b.type || '').includes('avc1') ? 1 : 0;
          if (aAvc !== bAvc) return bAvc - aAvc;
          const aMp4 = (a.type || '').includes('video/mp4') ? 1 : 0;
          const bMp4 = (b.type || '').includes('video/mp4') ? 1 : 0;
          return bMp4 - aMp4;
        });

      if (videos.length > 0 && audios.length > 0) {
        return {
          mode: 'dual',
          videoUrl: videos[0].url,
          audioUrl: audios[0].url,
          instance: base
        };
      }

      if (legacy.length > 0) {
        const sortedLegacy = [...legacy].sort((a, b) => parseQualityHeight(b) - parseQualityHeight(a));
        return {
          mode: 'single',
          videoUrl: sortedLegacy[0].url,
          instance: base
        };
      }
    } catch (err) {
      console.warn(`[Invidious] ${base} failed:`, err.message);
    }
  }

  return null;
}

module.exports = {
  extractYouTubeId,
  resolveYouTubeViaInvidious
};
