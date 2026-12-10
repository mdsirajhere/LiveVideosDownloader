function extractYouTubeId(url) {
  try {
    const { protocol, hostname, pathname, searchParams } = new URL(url);
    if (!['https:', 'http:'].includes(protocol)) return null;
    let id;
    if (hostname === 'youtu.be') id = pathname.split('/')[1];
    else if (hostname === 'youtube.com' || hostname.endsWith('.youtube.com')) {
      id = pathname === '/watch' ? searchParams.get('v') : pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

function sanitizeFilename(name, ext) {
  const clean = (name || 'video').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${clean || 'video'}.${ext}`;
}

async function verifyStreamUrl(streamUrl, signal) {
  try {
    const r = await fetch(streamUrl, {
      headers: { 'Range': 'bytes=0-1023' }, signal
    });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    // Must be 200 or 206 and actually video/audio (never text/plain or text/html 403 pages)
    const isMedia = (r.status === 200 || r.status === 206) && (ct.includes('video/') || ct.includes('audio/') || ct.includes('octet-stream'));
    r.body?.cancel().catch(() => {});
    return isMedia;
  } catch {
    return false;
  }
}

async function* getYouTubePlayers(videoId, signal) {
  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    credentials: 'include', signal
  });
  const html = await watchRes.text();
  const keyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  if (!keyMatch) {
    throw new Error('Could not find YouTube API key.');
  }
  const apiKey = keyMatch[1];

  const attempts = [
    { creds: 'omit', client: { clientName: 'ANDROID', clientVersion: '21.26.364', androidSdkVersion: 30, osName: 'Android', osVersion: '11' } },
    { creds: 'include', client: { clientName: 'ANDROID', clientVersion: '21.26.364', androidSdkVersion: 30, osName: 'Android', osVersion: '11' } },
    { creds: 'include', client: { clientName: 'ANDROID_VR', clientVersion: '1.65.10', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' } },
    { creds: 'omit', client: { clientName: 'IOS', clientVersion: '21.26.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' } }
  ];

  for (const attempt of attempts) {
    if (signal?.aborted) return;
    try {
      const resp = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        signal,
        credentials: attempt.creds,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { ...attempt.client, hl: 'en', gl: 'US' } },
          videoId
        })
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      if (data?.streamingData) yield data;
    } catch {}
  }
}

async function resolveYouTubeDirect(videoId, audioOnly = false) {
  for await (const data of getYouTubePlayers(videoId)) {
    const sd = data.streamingData;
    const combined = (sd.formats || []).filter(f => f.url);
    const candidates = audioOnly
      ? [...(sd.adaptiveFormats || []).filter(f => f.url && (f.mimeType || '').includes('audio/mp4')), ...combined]
      : combined;
    for (const fmt of candidates) {
      if (await verifyStreamUrl(fmt.url)) {
        const isAudio = (fmt.mimeType || '').includes('audio/mp4');
        const isWebm = (fmt.mimeType || '').includes('webm');
        return {
          url: fmt.url,
          ext: audioOnly && isAudio ? 'm4a' : (isWebm ? 'webm' : 'mp4'),
          title: data.videoDetails?.title || 'youtube_video'
        };
      }
    }
  }

  throw new Error('YouTube returned 403 / no playable direct stream URL for this video.');
}

const IG_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const igCache = new Map();

function extractInstagramShortcode(url) {
  try {
    const parsed = new URL(url);
    if (!/(?:^|\.)instagram\.com$/i.test(parsed.hostname)) return null;
    const m = parsed.pathname.match(/^(?:\/[^/]+)?\/(?:p|tv|reels?)\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function shortcodeToMediaId(shortcode) {
  const sc = shortcode.length > 28 ? shortcode.slice(0, -28) : shortcode;
  let id = 0n;
  for (const ch of sc) {
    const idx = IG_CHARS.indexOf(ch);
    if (idx < 0) return null;
    id = id * 64n + BigInt(idx);
  }
  return id.toString();
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?38;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
}

function parseXmlAttrs(attrText) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2]);
  }
  return attrs;
}

function parseInstagramDashManifest(dashXml) {
  if (!dashXml || typeof dashXml !== 'string') return { videos: [], audios: [] };
  const videos = [];
  const audios = [];

  const adaptRe = /<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/gi;
  let adaptMatch;
  while ((adaptMatch = adaptRe.exec(dashXml)) !== null) {
    const adaptAttrs = parseXmlAttrs(adaptMatch[1]);
    const adaptBody = adaptMatch[2];
    const adaptType = (adaptAttrs.contentType || adaptAttrs.mimeType || '').toLowerCase();

    const repRe = /<Representation\b([^>]*)>([\s\S]*?)<\/Representation>/gi;
    let repMatch;
    while ((repMatch = repRe.exec(adaptBody)) !== null) {
      const repAttrs = parseXmlAttrs(repMatch[1]);
      const baseMatch = repMatch[2].match(/<BaseURL\b[^>]*>([\s\S]*?)<\/BaseURL>/i);
      if (!baseMatch) continue;
      const url = decodeXmlEntities(baseMatch[1].trim());
      if (!url.startsWith('http')) continue;

      const mime = (repAttrs.mimeType || adaptAttrs.mimeType || '').toLowerCase();
      const codecs = (repAttrs.codecs || '').toLowerCase();
      const bandwidth = parseInt(repAttrs.bandwidth || '0', 10) || 0;
      const width = parseInt(repAttrs.width || '0', 10) || 0;
      const height = parseInt(repAttrs.height || '0', 10) || 0;
      const isAudio = adaptType.includes('audio') || mime.startsWith('audio/') || codecs.startsWith('mp4a') || codecs.startsWith('opus');

      if (isAudio) {
        audios.push({ url, bandwidth, mime, codecs });
      } else if (width > 0 || height > 0 || mime.startsWith('video/')) {
        videos.push({ url, bandwidth, mime, codecs, width, height });
      }
    }
  }

  audios.sort((a, b) => {
    const aAac = a.codecs.includes('mp4a') ? 1 : 0;
    const bAac = b.codecs.includes('mp4a') ? 1 : 0;
    if (aAac !== bAac) return bAac - aAac;
    return b.bandwidth - a.bandwidth;
  });

  videos.sort((a, b) => {
    const aTier = Math.min(a.width, a.height);
    const bTier = Math.min(b.width, b.height);
    if (aTier !== bTier) return bTier - aTier;
    // Prefer H.264/avc1 over VP9/AV1 at identical resolution for universal player compatibility
    const aAvc = a.codecs.includes('avc1') ? 1 : 0;
    const bAvc = b.codecs.includes('avc1') ? 1 : 0;
    if (aAvc !== bAvc) return bAvc - aAvc;
    return b.bandwidth - a.bandwidth;
  });

  return { videos, audios };
}

function findNestedKey(obj, targetKey) {
  if (!obj || typeof obj !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(obj, targetKey)) return obj[targetKey];
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findNestedKey(item, targetKey);
      if (found) return found;
    }
  } else {
    for (const val of Object.values(obj)) {
      const found = findNestedKey(val, targetKey);
      if (found) return found;
    }
  }
  return null;
}

function buildInstagramMediaResult(media, shortcode) {
  if (!media || typeof media !== 'object') return null;
  const username = media.user?.username || '';
  const title = media.title || (username ? `Video by ${username}` : `Instagram_${shortcode}`);
  const { videos, audios } = parseInstagramDashManifest(media.video_dash_manifest);
  const bestAudio = audios[0] || null;
  const videoVersions = Array.isArray(media.video_versions)
    ? media.video_versions.filter(v => v && typeof v.url === 'string' && v.url.startsWith('http'))
    : [];

  const formatMap = new Map();
  for (const v of videos) {
    const tier = Math.min(v.width, v.height);
    if (!Number.isInteger(tier) || tier <= 0 || tier > 2160) continue;
    const formatId = `${tier}p`;
    if (formatMap.has(formatId)) continue;
    formatMap.set(formatId, {
      formatId,
      width: v.width,
      height: v.height,
      tier,
      videoUrl: v.url,
      audioUrl: bestAudio ? bestAudio.url : null,
      hasAudio: Boolean(bestAudio),
      isMuxed: false
    });
  }

  // Include progressive MP4 version when available (already contains muxed audio if has_audio !== false)
  const progressiveUrl = videoVersions[0]?.url || null;
  if (progressiveUrl) {
    const pw = parseInt(videoVersions[0].width || media.original_width || 0, 10) || 0;
    const ph = parseInt(videoVersions[0].height || media.original_height || 0, 10) || 0;
    const pTier = pw && ph ? Math.min(pw, ph) : 720;
    if (!formatMap.has(`${pTier}p`)) {
      formatMap.set(`${pTier}p`, {
        formatId: `${pTier}p`,
        width: pw,
        height: ph,
        tier: pTier,
        videoUrl: progressiveUrl,
        audioUrl: media.has_audio === false && bestAudio ? bestAudio.url : null,
        hasAudio: media.has_audio !== false || Boolean(bestAudio),
        isMuxed: media.has_audio !== false
      });
    }
  }

  const ordered = [...formatMap.values()].sort((a, b) => b.tier - a.tier);
  if (ordered.length === 0) return null;

  const hasAudio = Boolean(bestAudio || (progressiveUrl && media.has_audio !== false));
  const bestFmt = ordered[0];
  return {
    ok: true,
    platform: 'Instagram',
    shortcode,
    title,
    hasAudio,
    audioUrl: bestAudio ? bestAudio.url : (media.has_audio !== false ? progressiveUrl : null),
    formats: formatMap,
    formatList: ordered,
    best: bestFmt,
    expiresAt: Date.now() + 180000
  };
}

function parseSjsMediaFromHtml(html) {
  const sjsRe = /<script\b[^>]*\bdata-sjs[^>]*>(\{[\s\S]*?\})<\/script>/gi;
  let m;
  while ((m = sjsRe.exec(html)) !== null) {
    if (!m[1].includes('xig_polaris_media')) continue;
    try {
      const parsed = JSON.parse(m[1]);
      const polaris = findNestedKey(parsed, 'xig_polaris_media');
      const pi = polaris?.if_not_gated_logged_out || polaris;
      if (pi && (pi.video_dash_manifest || pi.video_versions)) return pi;
    } catch {}
  }
  return null;
}

async function extractInstagramFromTab(shortcode) {
  const tab = await chrome.tabs.create({ url: `https://www.instagram.com/p/${shortcode}/`, active: false });
  try {
    await new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve();
        }
      }, 10000);
      function onUpdated(tabId, info) {
        if (tabId === tab.id && info.status === 'complete' && !done) {
          done = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(onUpdated);
          setTimeout(resolve, 600);
        }
      }
      chrome.tabs.onUpdated.addListener(onUpdated);
    });

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => {
        try {
          const scripts = document.querySelectorAll('script[data-sjs]');
          for (const s of scripts) {
            if (s.textContent && s.textContent.includes('xig_polaris_media')) {
              return s.textContent;
            }
          }
        } catch {}
        return null;
      }
    });
    const rawJson = results?.[0]?.result;
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson);
    const polaris = findNestedKey(parsed, 'xig_polaris_media');
    return polaris?.if_not_gated_logged_out || polaris || null;
  } catch {
    return null;
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch {}
  }
}

async function inspectInstagramMedia(url, allowTabFallback = false) {
  const shortcode = extractInstagramShortcode(url);
  if (!shortcode) throw new Error('Invalid Instagram URL.');

  const cached = igCache.get(shortcode);
  if (cached && cached.expiresAt > Date.now() && (cached.hasAudio || !allowTabFallback)) {
    return cached;
  }

  const mediaId = shortcodeToMediaId(shortcode);
  let bestResult = null;

  // 1. Logged-in Instagram session API (/api/v1/media/{id}/info/)
  if (mediaId) {
    try {
      const apiRes = await fetch(`https://www.instagram.com/api/v1/media/${mediaId}/info/`, {
        credentials: 'include',
        headers: {
          'X-IG-App-ID': '936619743392459',
          'X-ASBD-ID': '359341',
          'X-Requested-With': 'XMLHttpRequest',
          'Accept': '*/*'
        }
      });
      if (apiRes.ok) {
        const json = await apiRes.json();
        const item = json?.items?.[0];
        const parsed = buildInstagramMediaResult(item, shortcode);
        if (parsed) {
          bestResult = parsed;
          if (parsed.hasAudio) {
            igCache.set(shortcode, parsed);
            return parsed;
          }
        }
      }
    } catch {}
  }

  // 2. Fetch webpage HTML + GraphQL via Chrome session
  try {
    const pageRes = await fetch(`https://www.instagram.com/p/${shortcode}/`, { credentials: 'include' });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const sjsMedia = parseSjsMediaFromHtml(html);
      const parsedSjs = buildInstagramMediaResult(sjsMedia, shortcode);
      if (parsedSjs) {
        bestResult = parsedSjs;
        if (parsedSjs.hasAudio) {
          igCache.set(shortcode, parsedSjs);
          return parsedSjs;
        }
      }

      if (mediaId) {
        const lsdMatch = html.match(/\["LSD",\[\],\{"token":"([^"]+)"/);
        const lsd = lsdMatch ? lsdMatch[1] : '';
        const body = new URLSearchParams({
          lsd,
          fb_api_caller_class: 'RelayModern',
          fb_api_req_friendly_name: 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
          server_timestamps: 'true',
          variables: JSON.stringify({ media_id: mediaId }),
          doc_id: '27130156389949648'
        }).toString();

        const gqlRes = await fetch('https://www.instagram.com/api/graphql', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-IG-App-ID': '936619743392459',
            'X-ASBD-ID': '359341',
            'X-FB-Friendly-Name': 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
            'X-FB-LSD': lsd,
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': '*/*'
          },
          body
        });
        if (gqlRes.ok) {
          const gqlJson = await gqlRes.json();
          const pi = gqlJson?.data?.xig_polaris_media?.if_not_gated_logged_out;
          const parsedGql = buildInstagramMediaResult(pi, shortcode);
          if (parsedGql) {
            bestResult = parsedGql;
            if (parsedGql.hasAudio) {
              igCache.set(shortcode, parsedGql);
              return parsedGql;
            }
          }
        }
      }
    }
  } catch {}

  // 3. Background navigation tab fallback (sends native Sec-Fetch-Mode: navigate headers)
  if (allowTabFallback && (!bestResult || !bestResult.hasAudio)) {
    const tabMedia = await extractInstagramFromTab(shortcode);
    const parsedTab = buildInstagramMediaResult(tabMedia, shortcode);
    if (parsedTab && (parsedTab.hasAudio || !bestResult)) {
      bestResult = parsedTab;
    }
  }

  if (bestResult) {
    igCache.set(shortcode, bestResult);
    return bestResult;
  }

  throw new Error('Could not inspect this Instagram Reel from your browser session.');
}

async function startInstagramDownload(url, formatId, title, audioOnly = false) {
  const media = await inspectInstagramMedia(url, true);
  if (audioOnly) {
    if (!media.audioUrl) {
      throw new Error('No audio track could be extracted for this Instagram post.');
    }
    const filename = sanitizeFilename(title || media.title, 'm4a');
    const downloadId = await chrome.downloads.download({ url: media.audioUrl, filename, saveAs: false });
    return { ok: true, filename, downloadId };
  }

  const chosen = (formatId && formatId !== 'best' && media.formats.get(formatId))
    ? media.formats.get(formatId)
    : media.best;

  if (!chosen || !chosen.videoUrl) {
    throw new Error('No downloadable Instagram video stream found.');
  }

  const tierLabel = chosen.formatId && chosen.formatId !== 'best' ? ` (${chosen.formatId})` : '';
  const filename = sanitizeFilename(title || media.title, 'mp4').replace(/\.mp4$/, `${tierLabel}.mp4`);

  if (!chosen.audioUrl) {
    const downloadId = await chrome.downloads.download({ url: chosen.videoUrl, filename, saveAs: false });
    return { ok: true, filename, downloadId, hasAudio: chosen.hasAudio };
  }

  const jobId = crypto.randomUUID();
  for (const [id, job] of qualityJobs) {
    if (job.expiresAt < Date.now()) qualityJobs.delete(id);
  }
  qualityJobs.set(jobId, { format: chosen, filename, expiresAt: Date.now() + 30000 });
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`mux.html#${jobId}`) });
    return { ok: true, preparing: true, filename, hasAudio: true };
  } catch (err) {
    qualityJobs.delete(jobId);
    throw err;
  }
}

const qualityCache = new Map();
const qualityJobs = new Map();

function isYouTubeMediaUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'googlevideo.com' || parsed.hostname.endsWith('.googlevideo.com'));
  } catch {
    return false;
  }
}

async function inspectYouTubeQualities(videoId) {
  const now = Date.now();
  const cached = qualityCache.get(videoId);
  if (cached?.expiresAt > now) return cached;

  const formats = new Map();
  const signal = AbortSignal.timeout(10000);
  let title = 'youtube_video';
  for await (const { streamingData, videoDetails } of getYouTubePlayers(videoId, signal)) {
    if (videoDetails?.isLiveContent) continue;
    title = videoDetails?.title || title;
    const adaptive = (streamingData.adaptiveFormats || []).filter(f => isYouTubeMediaUrl(f.url));
    const audioCandidates = adaptive.filter(f => /^audio\/mp4;.*mp4a/i.test(f.mimeType || ''));
    const audio = (await Promise.all(audioCandidates.slice(0, 2).map(async f =>
      await verifyStreamUrl(f.url, signal) ? f : null))).find(Boolean);
    const combined = (streamingData.formats || []).filter(f => isYouTubeMediaUrl(f.url) && /^video\/mp4\b/i.test(f.mimeType || ''));
    const videoCandidates = audio
      ? [...combined, ...adaptive.filter(f =>
        /^video\/mp4;.*(?:avc1|av01|vp09|hvc1|hev1)/i.test(f.mimeType || '') ||
        /^video\/webm;.*(?:vp0?9|av01)/i.test(f.mimeType || ''))]
      : combined;
    const candidatesByTier = new Map();
    for (const f of videoCandidates) {
      const tier = Math.min(f.width, f.height);
      const formatId = `${tier}p`;
      if (!Number.isInteger(tier) || tier <= 0 || tier > 2160 || formats.has(formatId)) continue;
      const variants = candidatesByTier.get(formatId) || [];
      variants.push({ formatId, width: f.width, height: f.height, tier, videoUrl: f.url,
        audioUrl: combined.includes(f) ? null : audio.url });
      candidatesByTier.set(formatId, variants);
    }
    await Promise.all([...candidatesByTier.entries()].map(async ([formatId, variants]) => {
      for (const candidate of variants.slice(0, 3)) {
        if (!await verifyStreamUrl(candidate.videoUrl, signal)) continue;
        formats.set(formatId, candidate);
        break;
      }
    }));
    if (formats.has('2160p')) break;
  }
  const result = { formats, title, expiresAt: Date.now() + 180000 };
  if (formats.size > 0) {
    if (qualityCache.size >= 12) qualityCache.delete(qualityCache.keys().next().value);
    qualityCache.set(videoId, result);
  }
  return result;
}

async function startQualityDownload(videoId, formatId, title) {
  const media = await inspectYouTubeQualities(videoId);
  const format = media.formats.get(formatId);
  if (!format) throw new Error('This quality is no longer available through the companion.');
  const filename = sanitizeFilename(title || media.title, 'mp4').replace(/\.mp4$/, ` (${formatId}).mp4`);
  if (!format.audioUrl) {
    const downloadId = await chrome.downloads.download({ url: format.videoUrl, filename, saveAs: false });
    return { ok: true, filename, downloadId };
  }

  const jobId = crypto.randomUUID();
  for (const [id, job] of qualityJobs) {
    if (job.expiresAt < Date.now()) qualityJobs.delete(id);
  }
  qualityJobs.set(jobId, { format, filename, expiresAt: Date.now() + 30000 });
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`mux.html#${jobId}`) });
    return { ok: true, preparing: true, filename };
  } catch (err) {
    qualityJobs.delete(jobId);
    throw err;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action === 'takeYouTubeQualityJob') {
    if (sender.url?.split('#')[0] !== chrome.runtime.getURL('mux.html')) return false;
    const job = qualityJobs.get(msg.jobId);
    qualityJobs.delete(msg.jobId);
    sendResponse(job?.expiresAt > Date.now() ? job : null);
    return false;
  }

  if (msg?.action === 'inspectYouTubeQualities' || (msg?.action === 'downloadYouTube' && msg.formatId && msg.formatId !== 'best')) {
    const videoId = extractYouTubeId(msg.url);
    if (!videoId) {
      sendResponse({ ok: false, error: 'Invalid YouTube URL.' });
      return false;
    }
    const request = msg.action === 'inspectYouTubeQualities'
      ? inspectYouTubeQualities(videoId).then(({ formats }) => ({
        ok: true, formats: [...formats.values()].map(({ formatId, width, height, tier }) => ({ formatId, width, height, tier }))
      }))
      : startQualityDownload(videoId, msg.formatId, msg.title);
    request.then(sendResponse, err => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg?.action === 'inspectInstagram') {
    inspectInstagramMedia(msg.url, false)
      .then((res) => sendResponse({
        ok: true,
        hasAudio: res.hasAudio,
        title: res.title,
        formats: res.formatList.map(({ formatId, width, height, tier, hasAudio }) => ({
          formatId, width, height, tier, hasAudio
        }))
      }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg?.action === 'downloadInstagram') {
    startInstagramDownload(msg.url, msg.formatId, msg.title, !!msg.audioOnly)
      .then(sendResponse, (err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg && msg.action === 'downloadYouTube') {
    const videoId = extractYouTubeId(msg.url);
    if (!videoId) {
      sendResponse({ ok: false, error: 'Invalid YouTube URL.' });
      return false;
    }

    resolveYouTubeDirect(videoId, !!msg.audioOnly)
      .then((res) => {
        const filename = sanitizeFilename(msg.title || res.title, res.ext);
        chrome.downloads.download({ url: res.url, filename, saveAs: false }, (downloadId) => {
          if (chrome.runtime.lastError || !downloadId) {
            sendResponse({ ok: false, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : 'Download failed.' });
          } else {
            sendResponse({ ok: true, filename, downloadId });
          }
        });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err.message });
      });

    return true;
  }
});
