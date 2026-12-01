// Announces extension presence to livevideodownloader.com and relays download requests
window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type === 'LVD_PING') {
    window.postMessage({ type: 'LVD_PONG', version: '1.1.0' }, '*');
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

// Signal immediately on load
try {
  const s = document.createElement('script');
  s.textContent = 'window.__LVD_EXTENSION__ = true;';
  (document.head || document.documentElement).appendChild(s);
  s.remove();
} catch {}
