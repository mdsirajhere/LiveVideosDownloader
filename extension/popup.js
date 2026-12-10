document.addEventListener('DOMContentLoaded', async () => {
  const statusBox = document.getElementById('status-box');
  const mediaCard = document.getElementById('media-card');
  const thumb = document.getElementById('thumb');
  const platformLabel = document.getElementById('platform-label');
  const videoTitle = document.getElementById('video-title');
  const formatSelect = document.getElementById('format-select');
  const downloadBtn = document.getElementById('download-btn');
  const openSiteBtn = document.getElementById('open-site-btn');

  let currentTab = null;
  let extractedMedia = null;

  function setStatus(msg, type = 'info') {
    statusBox.textContent = msg;
    statusBox.className = 'status-box' + (type !== 'info' ? ` ${type}` : '');
  }

  function sanitizeFilename(name, ext) {
    const clean = (name || 'video').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `${clean || 'video'}.${ext}`;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tab;
  } catch (err) {
    setStatus('Could not access active tab.', 'error');
    return;
  }

  openSiteBtn.addEventListener('click', () => {
    const targetUrl = currentTab && currentTab.url && currentTab.url.startsWith('http')
      ? `https://livevideodownloader.com/?url=${encodeURIComponent(currentTab.url)}`
      : 'https://livevideodownloader.com';
    chrome.tabs.create({ url: targetUrl });
  });

  if (!currentTab || !currentTab.url || !currentTab.url.startsWith('http')) {
    setStatus('Open a YouTube, Instagram, TikTok, X, or Twitch video tab to download.');
    return;
  }

  const url = currentTab.url;
  const isYouTube = /(?:youtube\.com|youtu\.be)/i.test(url);
  const isInstagram = /instagram\.com/i.test(url);

  if (isYouTube) {
    setStatus('Reading video streams from your YouTube session...');
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        world: 'MAIN',
        func: extractYouTubeInPage
      });
      const data = results && results[0] && results[0].result;
      if (data && data.formats && data.formats.length > 0) {
        extractedMedia = data;
        renderMedia(data);
        setStatus('Ready! Downloads directly using your browser session (no bot check).', 'success');
      } else {
        setStatus((data && data.error) || 'Open a YouTube watch or Shorts page, then click the extension icon.', 'error');
      }
    } catch (err) {
      setStatus('Could not read YouTube page. Try refreshing the tab.', 'error');
    }
  } else if (isInstagram) {
    setStatus('Reading video + audio from your Instagram session...');
    try {
      const bgRes = await new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'inspectInstagram', url }, (resp) => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve(resp);
        });
      });
      if (bgRes?.ok && bgRes.hasAudio && Array.isArray(bgRes.formats) && bgRes.formats.length > 0) {
        extractedMedia = {
          platform: 'Instagram',
          url,
          viaBackground: true,
          title: bgRes.title || 'Instagram Video',
          formats: bgRes.formats.map(f => ({
            formatId: f.formatId,
            ext: 'mp4',
            label: `${f.formatId}${f.width && f.height ? ` (${f.width}x${f.height})` : ''} — ${f.hasAudio ? 'Video + Audio' : 'Video Only'}`
          }))
        };
        extractedMedia.formats.push({ formatId: 'audio_only', audioOnly: true, ext: 'm4a', label: 'Audio Only (M4A)' });
        renderMedia(extractedMedia);
        setStatus('Ready! Video + full audio found in your browser session.', 'success');
      } else {
        const results = await chrome.scripting.executeScript({
          target: { tabId: currentTab.id },
          world: 'MAIN',
          func: extractInstagramInPage
        });
        const data = results && results[0] && results[0].result;
        if (data && data.formats && data.formats.length > 0) {
          extractedMedia = data;
          renderMedia(data);
          setStatus('Ready! Downloads directly from your logged-in Instagram tab.', 'success');
        } else if (bgRes?.ok && Array.isArray(bgRes.formats) && bgRes.formats.length > 0) {
          extractedMedia = {
            platform: 'Instagram',
            url,
            viaBackground: true,
            title: bgRes.title || 'Instagram Video',
            formats: bgRes.formats.map(f => ({
              formatId: f.formatId,
              ext: 'mp4',
              label: `${f.formatId}${f.width && f.height ? ` (${f.width}x${f.height})` : ''} — ${f.hasAudio ? 'Video + Audio' : 'Video Only'}`
            }))
          };
          renderMedia(extractedMedia);
          setStatus('Ready to download (no separate audio stream found).', 'info');
        } else {
          setStatus('Open an Instagram Reel or post page and refresh, or paste the link on LiveVideoDownloader.com.', 'error');
        }
      }
    } catch (err) {
      setStatus('Could not read Instagram page. Try refreshing the tab.', 'error');
    }
  } else {
    setStatus('Click below to inspect and download this page on LiveVideoDownloader.com.');
  }

  function renderMedia(data) {
    platformLabel.textContent = data.platform || 'Video';
    videoTitle.textContent = data.title || 'Untitled Video';
    if (data.thumbnail) {
      thumb.src = data.thumbnail;
      thumb.classList.remove('hidden');
    }
    formatSelect.innerHTML = '';
    data.formats.forEach((f, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = f.label;
      formatSelect.appendChild(opt);
    });
    mediaCard.classList.remove('hidden');
  }

  downloadBtn.addEventListener('click', () => {
    if (!extractedMedia || !extractedMedia.formats) return;
    const idx = parseInt(formatSelect.value, 10) || 0;
    const fmt = extractedMedia.formats[idx];
    if (!fmt) return;

    if (extractedMedia.viaBackground) {
      downloadBtn.disabled = true;
      downloadBtn.textContent = 'Starting download...';
      chrome.runtime.sendMessage({
        action: 'downloadInstagram',
        url: extractedMedia.url,
        formatId: fmt.formatId,
        audioOnly: !!fmt.audioOnly,
        title: extractedMedia.title
      }, (resp) => {
        downloadBtn.disabled = false;
        downloadBtn.textContent = 'Download Now (Direct)';
        if (chrome.runtime.lastError || !resp?.ok) {
          setStatus('Download error: ' + (resp?.error || chrome.runtime.lastError?.message || 'Unknown error'), 'error');
        } else {
          setStatus(resp.preparing ? 'Muxing MP4 + Audio in companion tab...' : `Downloading "${resp.filename}" in your browser!`, 'success');
        }
      });
      return;
    }

    if (!fmt.url) return;

    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Starting download...';

    const filename = sanitizeFilename(extractedMedia.title, fmt.ext || 'mp4');
    chrome.downloads.download(
      { url: fmt.url, filename, saveAs: false },
      (downloadId) => {
        downloadBtn.disabled = false;
        downloadBtn.textContent = 'Download Now (Direct)';
        if (chrome.runtime.lastError || !downloadId) {
          setStatus('Download blocked: ' + (chrome.runtime.lastError ? chrome.runtime.lastError.message : 'Unknown error'), 'error');
        } else {
          setStatus(`Downloading "${filename}" in your browser!`, 'success');
        }
      }
    );
  });
});

// Runs inside the YouTube tab's MAIN world using the user's own session & IP
async function extractYouTubeInPage() {
  try {
    const match = window.location.href.match(/(?:watch\?.*v=|shorts\/|live\/|embed\/)([a-zA-Z0-9_-]{11})/);
    const videoId = match ? match[1] : null;
    if (!videoId) {
      return { error: 'Please open a YouTube video or Shorts page first.' };
    }

    let playerResp = null;
    const mp = document.getElementById('movie_player');
    if (mp && typeof mp.getPlayerResponse === 'function') {
      const pr = mp.getPlayerResponse();
      if (pr && pr.videoDetails && pr.videoDetails.videoId === videoId) {
        playerResp = pr;
      }
    }
    if (!playerResp && window.ytInitialPlayerResponse && window.ytInitialPlayerResponse.videoDetails?.videoId === videoId) {
      playerResp = window.ytInitialPlayerResponse;
    }

    const collectDirectFormats = (resp) => {
      const sd = resp && resp.streamingData;
      if (!sd) return [];
      const list = [];
      for (const f of (sd.formats || [])) {
        if (f.url) {
          list.push({
            url: f.url,
            ext: (f.mimeType || '').includes('webm') ? 'webm' : 'mp4',
            label: `${f.qualityLabel || 'MP4'} (Video + Audio)`
          });
        }
      }
      // Also include audio-only m4a if direct URL is available
      const audioM4a = (sd.adaptiveFormats || []).find(f => f.url && (f.mimeType || '').includes('audio/mp4'));
      if (audioM4a) {
        list.push({
          url: audioM4a.url,
          ext: 'm4a',
          label: 'Audio Only (M4A)'
        });
      }
      return list;
    };

    let formats = collectDirectFormats(playerResp);

    // If page playerResponse uses signatureCipher/SABR (no direct .url), call Innertube ANDROID/ANDROID_VR/IOS with user's cookies
    if (formats.length === 0) {
      let apiKey = (window.ytcfg && window.ytcfg.get && window.ytcfg.get('INNERTUBE_API_KEY')) || '';
      if (!apiKey) {
        const keyM = document.documentElement.innerHTML.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
        if (keyM) apiKey = keyM[1];
      }
      if (apiKey) {
        for (const attempt of [
          { creds: 'omit', client: { clientName: 'ANDROID', clientVersion: '21.26.364', androidSdkVersion: 30, osName: 'Android', osVersion: '11' } },
          { creds: 'include', client: { clientName: 'ANDROID', clientVersion: '21.26.364', androidSdkVersion: 30, osName: 'Android', osVersion: '11' } },
          { creds: 'include', client: { clientName: 'ANDROID_VR', clientVersion: '1.65.10', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' } },
          { creds: 'omit', client: { clientName: 'IOS', clientVersion: '21.26.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' } }
        ]) {
          try {
            const r = await fetch(`/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`, {
              method: 'POST',
              credentials: attempt.creds,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                context: { client: { ...attempt.client, hl: 'en', gl: 'US' } },
                videoId
              })
            });
            if (r.ok) {
              const json = await r.json();
              const found = collectDirectFormats(json);
              if (found.length > 0) {
                playerResp = json;
                formats = found;
                break;
              }
            }
          } catch {}
        }
      }
    }

    const details = (playerResp && playerResp.videoDetails) || {};
    const thumbs = (details.thumbnail && details.thumbnail.thumbnails) || [];
    const thumbUrl = thumbs.length ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    if (formats.length === 0) {
      return { error: 'No direct stream URLs found on this video. Try refreshing the YouTube tab.' };
    }

    return {
      platform: 'YouTube',
      title: details.title || document.title.replace(/ - YouTube$/, ''),
      thumbnail: thumbUrl,
      formats
    };
  } catch (err) {
    return { error: err.message };
  }
}

// Runs inside the Instagram tab's MAIN world using the user's own logged-in session
function extractInstagramInPage() {
  try {
    const videos = Array.from(document.querySelectorAll('video'));
    const formats = [];
    const seen = new Set();

    for (const v of videos) {
      const src = v.currentSrc || v.src;
      if (src && src.startsWith('http') && !src.startsWith('blob:') && !seen.has(src)) {
        seen.add(src);
        formats.push({
          url: src,
          ext: 'mp4',
          label: `MP4 Video (With Audio)`
        });
      }
    }

    // Fallback: search inline JSON scripts for video_url / video_versions
    if (formats.length === 0) {
      const html = document.documentElement.innerHTML;
      const matches = html.match(/https:\\\/\\\/[^"\\]+\.mp4[^"\\]*/g) || [];
      for (const raw of matches.slice(0, 3)) {
        const clean = raw.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
        if (!seen.has(clean)) {
          seen.add(clean);
          formats.push({ url: clean, ext: 'mp4', label: 'MP4 Video (Extracted)' });
        }
      }
    }

    const ogImg = document.querySelector('meta[property="og:image"]');
    return {
      platform: 'Instagram',
      title: document.title.replace(/\s*\|\s*Instagram.*$/, '') || 'Instagram Reel',
      thumbnail: ogImg ? ogImg.content : '',
      formats
    };
  } catch (err) {
    return { error: err.message };
  }
}
