// Announces extension presence to livevideodownloader.com via DOM attribute & postMessage (CSP-safe)
try {
  document.documentElement.setAttribute('data-lvd-ext', '1');
} catch {}

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type === 'LVD_PING') {
    window.postMessage({ type: 'LVD_PONG', version: '1.1.1' }, '*');
  }
  if (event.data.type === 'LVD_EXT_DOWNLOAD') {
    chrome.runtime.sendMessage(
      {
        action: 'downloadYouTube',
        url: event.data.url,
        title: event.data.title,
        audioOnly: !!event.data.audioOnly
      },
      (response) => {
        if (chrome.runtime.lastError) {
          window.postMessage(
            {
              type: 'LVD_EXT_DOWNLOAD_RESULT',
              requestId: event.data.requestId,
              ok: false,
              error: chrome.runtime.lastError.message
            },
            '*'
          );
          return;
        }
        window.postMessage(
          {
            type: 'LVD_EXT_DOWNLOAD_RESULT',
            requestId: event.data.requestId,
            ...(response || { ok: false, error: 'Extension did not respond.' })
          },
          '*'
        );
      }
    );
  }
});
