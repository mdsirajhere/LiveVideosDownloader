// Announces extension presence to livevideodownloader.com via DOM attribute & postMessage (CSP-safe)
try {
  document.documentElement.setAttribute('data-lvd-ext', '1');
} catch {}

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin || !event.data) return;
  if (event.data.type === 'LVD_PING') {
    window.postMessage({ type: 'LVD_PONG', version: chrome.runtime.getManifest().version }, window.location.origin);
  }
  const { type, requestId, url, title, audioOnly, formatId } = event.data;
  const actionMap = {
    LVD_EXT_FORMATS: 'inspectYouTubeQualities',
    LVD_EXT_DOWNLOAD: 'downloadYouTube',
    LVD_EXT_IG_FORMATS: 'inspectInstagram',
    LVD_EXT_IG_DOWNLOAD: 'downloadInstagram'
  };
  const action = actionMap[type];
  if (!action) return;
  chrome.runtime.sendMessage({ action, url, title, audioOnly: !!audioOnly, formatId }, response => {
    const error = chrome.runtime.lastError;
    const result = error ? { ok: false, error: error.message } : response;
    window.postMessage({ ...result, type: `${type}_RESULT`, requestId }, window.location.origin);
  });
});
