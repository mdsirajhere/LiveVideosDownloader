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
