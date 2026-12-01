function extractYouTubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

function sanitizeFilename(name, ext) {
  const clean = (name || 'video').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${clean || 'video'}.${ext}`;
}

async function verifyStreamUrl(streamUrl) {
  try {
    const r = await fetch(streamUrl, {
      headers: { 'Range': 'bytes=0-1023' }
    });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    // Must be 200 or 206 and actually video/audio (never text/plain or text/html 403 pages)
    return (r.status === 200 || r.status === 206) && (ct.includes('video/') || ct.includes('audio/') || ct.includes('octet-stream'));
  } catch {
    return false;
  }
}

async function resolveYouTubeDirect(videoId, audioOnly = false) {
  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    credentials: 'include'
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
    try {
      const resp = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        credentials: attempt.creds,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { ...attempt.client, hl: 'en', gl: 'US' } },
          videoId
        })
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const sd = data && data.streamingData;
      if (!sd) continue;

      const candidates = audioOnly
        ? [
            ...(sd.adaptiveFormats || []).filter(f => f.url && (f.mimeType || '').includes('audio/mp4')),
            ...(sd.formats || []).filter(f => f.url)
          ]
        : (sd.formats || []).filter(f => f.url);

      for (const fmt of candidates) {
        const valid = await verifyStreamUrl(fmt.url);
        if (valid) {
          const isAudio = (fmt.mimeType || '').includes('audio/mp4');
          const isWebm = (fmt.mimeType || '').includes('webm');
          return {
            url: fmt.url,
            ext: audioOnly && isAudio ? 'm4a' : (isWebm ? 'webm' : 'mp4'),
            title: data.videoDetails?.title || 'youtube_video'
          };
        }
      }
    } catch {}
  }

  throw new Error('YouTube returned 403 / no playable direct stream URL for this video.');
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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
