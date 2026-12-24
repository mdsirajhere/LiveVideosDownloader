// Live Video Downloader — Fast, Clean, Accessible Video & Stream Downloader
const I18n = window.LiveVideoDownloaderI18n || window.StreamVaultI18n;
document.addEventListener('DOMContentLoaded', () => {
  // Elements: Form & Inputs
  const urlForm = document.getElementById('urlForm');
  const streamUrlInput = document.getElementById('streamUrl');
  const pasteBtn = document.getElementById('pasteBtn');
  const inspectBtn = document.getElementById('inspectBtn');
  const inspectBtnText = document.getElementById('inspectBtnText');
  const inspectSpinner = document.getElementById('inspectSpinner');
  const statusMessage = document.getElementById('statusMessage');
  const exampleLinks = document.querySelectorAll('.example-link');

  // Elements: Result Card
  const resultCard = document.getElementById('resultCard');
  const thumbCol = document.getElementById('thumbCol');
  const resultThumb = document.getElementById('resultThumb');
  const resultDurationPill = document.getElementById('resultDurationPill');
  const resultPlatformPill = document.getElementById('resultPlatformPill');
  const resultStatePill = document.getElementById('resultStatePill');
  const resultTitle = document.getElementById('resultTitle');
  const resultCreator = document.getElementById('resultCreator');

  // Elements: Multi-Video Carousel Section
  const carouselClipSection = document.getElementById('carouselClipSection');
  const clipCountLabel = document.getElementById('clipCountLabel');
  const clipPicker = document.getElementById('clipPicker');

  // Elements: Format Selection
  const tabVideo = document.getElementById('tabVideo');
  const tabAudio = document.getElementById('tabAudio');
  const formatSelect = document.getElementById('formatSelect');
  const audioStatusBadge = document.getElementById('audioStatusBadge');
  const audioStatusHeadline = document.getElementById('audioStatusHeadline');
  const audioStatusDescription = document.getElementById('audioStatusDescription');

  // Elements: Optional Trim Expander
  const trimStart = document.getElementById('trimStart');
  const trimEnd = document.getElementById('trimEnd');
  const trimSizeCalc = document.getElementById('trimSizeCalc');
  const presetBtns = document.querySelectorAll('.preset-btn');

  // Elements: Action Buttons & Feedback
  const downloadBtn = document.getElementById('downloadBtn');
  const downloadBtnText = document.getElementById('downloadBtnText');
  const copyLinkBtn = document.getElementById('copyLinkBtn');
  const copyLinkBtnText = document.getElementById('copyLinkBtnText');
  const downloadFeedback = document.getElementById('downloadFeedback');
  const feedbackTitle = document.getElementById('feedbackTitle');
  const feedbackBody = document.getElementById('feedbackBody');

  // Elements: Live Stream Card
  const liveCard = document.getElementById('liveCard');
  const liveElapsed = document.getElementById('liveElapsed');
  const liveSize = document.getElementById('liveSize');
  const stopRecordingBtn = document.getElementById('stopRecordingBtn');
  const liveCompletedSection = document.getElementById('liveCompletedSection');
  const liveCompletedDetails = document.getElementById('liveCompletedDetails');
  const liveDownloadFinalBtn = document.getElementById('liveDownloadFinalBtn');

  // State
  let currentMetadata = null;
  let currentMode = 'video'; // 'video' | 'audio'
  let selectedClipIndex = 0;
  let activeJobId = null;
  let activeLiveMeta = null;
  let pollInterval = null;
  let inspectionRequest;
  let currentFlowId = null;
  let companionVersion = null;
  const MIN_IG_COMPANION_VERSION = '1.2.1';

  // =========================================================================
  // First-Party Privacy-Safe Download & Restriction Analytics Helpers
  // =========================================================================
  function createTrackingId() {
    try {
      if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
    } catch {}
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }

  function getAnalyticsSid() {
    try {
      let sid = sessionStorage.getItem('lvd_sid');
      if (!sid) {
        sid = createTrackingId();
        sessionStorage.setItem('lvd_sid', sid);
      }
      return sid;
    } catch {
      return null;
    }
  }

  function getTrackingHeaders(flowId) {
    const headers = {};
    const sid = getAnalyticsSid();
    if (sid) headers['X-LVD-Session'] = sid;
    if (flowId) headers['X-LVD-Flow'] = flowId;
    return headers;
  }

  function sendAnalyticsEvent(payload) {
    try {
      const body = JSON.stringify({
        sid: getAnalyticsSid(),
        ...payload
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/analytics/event', new Blob([body], { type: 'application/json' }));
      } else {
        fetch('/api/analytics/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true
        }).catch(() => {});
      }
    } catch {}
  }

  function classifyClientDownloadError(errorMsg) {
    const err = String(errorMsg || '');
    if (/not a bot|verification required|requires verification/i.test(err)) {
      return { status: 'denied_restricted', reason: 'bot_verification' };
    }
    if (/did not expose an audio/i.test(err)) {
      return { status: 'denied_restricted', reason: 'ig_audio_restricted' };
    }
    if (/refused|403|429|sign[\s-]?in|log[\s-]?in|private|restricted/i.test(err)) {
      return { status: 'denied_restricted', reason: 'platform_refused' };
    }
    if (/unavailable/i.test(err)) {
      return { status: 'denied_restricted', reason: 'unavailable_or_removed' };
    }
    if (/too long|timeout|timed out/i.test(err)) {
      return { status: 'failed_timeout', reason: 'timeout' };
    }
    return { status: 'failed_error', reason: 'stream_failed' };
  }

  // =========================================================================
  // URL Sanitization & Mobile Share-Text Extraction
  // =========================================================================
  function extractUrlFromInput(rawValue) {
    const trimmed = String(rawValue || '').trim();
    if (!trimmed) return '';
    const urlMatch = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
    if (urlMatch) {
      return urlMatch[0].replace(/[),.;!?]+$/, '');
    }
    if (!/\s/.test(trimmed) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return trimmed;
  }

  // =========================================================================
  // Clipboard Paste Helper
  // =========================================================================
  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      const extracted = extractUrlFromInput(text);
      if (extracted) {
        streamUrlInput.value = extracted;
        streamUrlInput.setAttribute('aria-invalid', 'false');
        hideStatus();
        inspectStream(extracted);
      }
    } catch {
      streamUrlInput.focus();
    }
  });

  // Example links
  exampleLinks.forEach(btn => {
    btn.addEventListener('click', () => {
      const url = btn.getAttribute('data-url');
      if (url) {
        streamUrlInput.value = url;
        streamUrlInput.setAttribute('aria-invalid', 'false');
        hideStatus();
        inspectStream(url);
      }
    });
  });

  // =========================================================================
  // Form Submission ("Get video")
  // =========================================================================
  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = extractUrlFromInput(streamUrlInput.value);

    // 1. Empty input validation
    if (!url) {
      streamUrlInput.setAttribute('aria-invalid', 'true');
      showStatus('Please enter or paste a video link.', 'error');
      streamUrlInput.focus();
      return;
    }

    // 2. Normalize shared captions down to clean URL and proceed
    streamUrlInput.value = url;
    streamUrlInput.setAttribute('aria-invalid', 'false');
    inspectStream(url);
  });

  async function inspectStream(url) {
    inspectionRequest?.abort();
    const request = new AbortController();
    inspectionRequest = request;
    const flowId = createTrackingId();
    currentFlowId = flowId;
    hideStatus();
    resultCard.classList.add('hidden');
    liveCard.classList.add('hidden');
    downloadFeedback.classList.add('hidden');

    // Set Loading State on Action Button
    inspectBtn.disabled = true;
    inspectSpinner.classList.remove('hidden');
    inspectBtnText.textContent = 'Getting...';
    showStatus('Fetching video details...', 'loading');

    try {
      let { res, data } = await fetchVideoDetails(url, request.signal, flowId);
      if (request.signal.aborted) return;
      if (data.code === 'source_timeout') {
        showStatus('YouTube is taking longer to list video qualities. Trying again...', 'loading');
        const retry = await fetchVideoDetails(url, request.signal, flowId).catch(() => null);
        if (request.signal.aborted) return;
        if (retry?.res.ok && retry.data.verified) ({ res, data } = retry);
      }
      resetInspectButton();

      if (!res.ok || data.status === 'error') {
        // PRESERVE pasted URL in streamUrlInput so user can correct or retry
        showStatus(data.error || 'Could not fetch details for this link. Please check that the URL is public and try again.', 'error');
        return;
      }

      if (data.status === 'unsupported') {
        const msg = data.error || data.reason || 'This platform requires the official app and does not permit third-party downloading.';
        showStatus(msg, 'warning', data.officialAppUrl);
        return;
      }

      if (data.status === 'restricted') {
        if (data.platform === 'Instagram' && hasCompanion()) {
          const ver = await getCompanionVersion();
          if (ver && compareVersions(ver, '1.2.0') < 0) {
            showStatus(`Your Companion Extension is outdated (v${ver}). Open chrome://extensions or brave://extensions, click Reload (↻) to update to v${MIN_IG_COMPANION_VERSION}, then refresh this page.`, 'warning');
            return;
          }
          const igComp = await requestCompanion('LVD_EXT_IG_FORMATS', { url }).catch(() => null);
          if (igComp?.ok && Array.isArray(igComp.formats) && igComp.formats.length > 0) {
            hideStatus();
            const mergedData = buildCompanionInstagramData(url, data, igComp);
            mergedData.flowId = flowId;
            currentMetadata = mergedData;
            sendAnalyticsEvent({ kind: 'inspect_companion_rescue', flowId, platform: 'Instagram', url });
            renderResult(mergedData);
            return;
          }
        }
        const fallbackMsg = data.code === 'source_verification_required'
          ? 'YouTube blocked the shared download server with a bot check. Retry shortly, or try Instagram, Facebook, X, TikTok, Twitch, Reddit, or Vimeo links.'
          : 'YouTube temporary verification required. Please wait a moment and click "Get video" again.';
        showStatus(data.error || fallbackMsg, 'warning');
        return;
      }

      // Success
      hideStatus();
      data.flowId = flowId;
      currentMetadata = data;
      renderResult(data);
      void addCompanionQualities(data);

    } catch (err) {
      if (request.signal.aborted) return;
      resetInspectButton();
      // Keep pasted URL intact
      showStatus('Network connection error: ' + err.message + '. Please verify your connection and try again.', 'error');
    }
  }

  async function fetchVideoDetails(url, signal, flowId) {
    const res = await fetch('/api/inspect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getTrackingHeaders(flowId)
      },
      body: JSON.stringify({ url }),
      signal
    });
    if (res.headers.get('content-type')?.includes('application/json')) {
      return { res, data: await res.json() };
    }
    const rawText = await res.text();
    const error = res.status === 502 || res.status === 503
      ? 'Backend engine is currently waking up. Please wait 10 seconds and click "Get video" again.'
      : 'Server communication error (' + res.status + '): ' + (rawText.slice(0, 100) || res.statusText);
    return { res, data: { status: 'error', error } };
  }

  function resetInspectButton() {
    inspectBtn.disabled = false;
    inspectSpinner.classList.add('hidden');
    inspectBtnText.textContent = 'Get video';
  }

  function hasCompanion() {
    return document.documentElement.getAttribute('data-lvd-ext') === '1' || window.__LVD_EXTENSION__;
  }

  function compareVersions(a, b) {
    const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  function getCompanionVersion() {
    if (companionVersion) return Promise.resolve(companionVersion);
    if (!hasCompanion()) return Promise.resolve(null);
    return new Promise(resolve => {
      function finish(ver) {
        window.removeEventListener('message', onPong);
        clearTimeout(timer);
        companionVersion = ver || null;
        resolve(companionVersion);
      }
      function onPong(event) {
        if (event.source === window && event.origin === window.location.origin && event.data?.type === 'LVD_PONG') {
          finish(event.data.version || '1.0.0');
        }
      }
      const timer = setTimeout(() => finish(null), 500);
      window.addEventListener('message', onPong);
      window.postMessage({ type: 'LVD_PING' }, window.location.origin);
    });
  }

  function requestCompanion(type, fields, timeoutMs = 15000) {
    return new Promise(resolve => {
      const requestId = crypto.randomUUID();
      function finish(result) {
        window.removeEventListener('message', receive);
        clearTimeout(timer);
        resolve(result);
      }
      function receive(event) {
        if (event.source === window && event.origin === window.location.origin &&
            event.data?.type === `${type}_RESULT` && event.data.requestId === requestId) finish(event.data);
      }
      const timer = setTimeout(() => finish({ ok: false }), timeoutMs);
      window.addEventListener('message', receive);
      window.postMessage({ type, requestId, ...fields }, window.location.origin);
    });
  }

  function buildCompanionInstagramData(url, baseData, igResult) {
    const resolutions = { 2160: '2160p 4K', 1440: '1440p QHD', 1080: '1080p Full HD', 720: '720p HD' };
    const sorted = [...(igResult.formats || [])].sort((a, b) => (b.tier || 0) - (a.tier || 0));
    const hasAudio = igResult.hasAudio === true;
    const formats = [];
    if (sorted[0]) {
      const topRes = resolutions[sorted[0].tier] || sorted[0].formatId;
      const topDim = sorted[0].width && sorted[0].height ? ` [${sorted[0].width}x${sorted[0].height}${sorted[0].height > sorted[0].width ? ' Vertical' : ''}]` : '';
      formats.push({
        formatId: 'best',
        height: sorted[0].height,
        width: sorted[0].width,
        tier: sorted[0].tier,
        resolution: `Best Available (${topRes})`,
        ext: 'mp4',
        hasAudio,
        companionOnly: true,
        label: `Best Available (${topRes}${topDim})`
      });
    }
    for (const f of sorted) {
      const resName = resolutions[f.tier] || f.formatId;
      const dim = f.width && f.height ? ` (${f.width}x${f.height}${f.height > f.width ? ' Vertical' : ''})` : '';
      formats.push({
        ...f,
        resolution: resName,
        ext: 'mp4',
        hasAudio: f.hasAudio ?? hasAudio,
        companionOnly: true,
        label: `${resName}${dim} (${(f.hasAudio ?? hasAudio) ? 'Video + Audio' : 'Video Only'})`
      });
    }
    return {
      ...baseData,
      platform: 'Instagram',
      url,
      title: igResult.title || baseData.title || 'Instagram Video / Reel',
      status: 'replay',
      isLive: false,
      hasReplay: formats.length > 0,
      hasAudio,
      audioNotice: hasAudio ? 'Includes high-fidelity sound' : 'Audio unavailable',
      companionInstagram: true,
      formats,
      verified: true
    };
  }

  async function addCompanionQualities(data) {
    if (!hasCompanion()) return;
    if (data.platform === 'Instagram' && (!data.hasAudio || data.status === 'restricted')) {
      const ver = await getCompanionVersion();
      if (ver && compareVersions(ver, '1.2.0') < 0) {
        if (currentMetadata === data && !resultCard.classList.contains('hidden')) setMode(currentMode);
        return;
      }
      const igResult = await requestCompanion('LVD_EXT_IG_FORMATS', { url: data.url }).catch(() => null);
      if (!igResult?.ok || !Array.isArray(igResult.formats) || igResult.formats.length === 0 || currentMetadata !== data || resultCard.classList.contains('hidden')) {
        return;
      }
      if (igResult.hasAudio) {
        const upgraded = buildCompanionInstagramData(data.url, data, igResult);
        data.hasAudio = true;
        data.audioNotice = upgraded.audioNotice;
        data.formats = upgraded.formats;
        data.companionInstagram = true;
        if (data.flowId) {
          sendAnalyticsEvent({ kind: 'inspect_companion_rescue', flowId: data.flowId, platform: 'Instagram', url: data.url });
        }
        resultStatePill.textContent = '✓ Audio restored via companion';
        const selected = formatSelect.value;
        setMode(currentMode);
        if ([...formatSelect.options].some(o => o.value === selected)) {
          formatSelect.value = selected;
          updateDownloadButtonLabel();
        }
      }
      return;
    }

    if (data.platform !== 'YouTube' || data.status !== 'unverified') return;
    const result = await requestCompanion('LVD_EXT_FORMATS', { url: data.url }).catch(() => null);
    if (!result?.ok || !Array.isArray(result.formats) || currentMetadata !== data || resultCard.classList.contains('hidden')) return;

    const resolutions = { 2160: '2160p 4K', 1440: '1440p QHD', 1080: '1080p Full HD', 720: '720p HD' };
    const qualities = result.formats.filter(format => {
      const { tier, width, height, formatId } = format || {};
      return Number.isInteger(tier) && tier > 0 && tier <= 2160 && tier === Math.min(width, height) && formatId === `${tier}p`;
    });
    if (qualities.length === 0) return;
    if (data.flowId) {
      sendAnalyticsEvent({ kind: 'inspect_companion_rescue', flowId: data.flowId, platform: 'YouTube', url: data.url });
    }
    const companionFormats = qualities.sort((a, b) => b.tier - a.tier).map(format => {
      const resolution = resolutions[format.tier] || format.formatId;
      return { ...format, resolution, label: `${resolution} (${format.width}x${format.height})`, companionOnly: true };
    });
    data.formats = [...(data.formats || []), ...companionFormats];
    data.companionRescued = true;
    resultStatePill.textContent = '✓ Ready in companion';
    resultStatePill.className = 'meta-tag tag-replay';
    if (currentMode === 'video') {
      const selected = formatSelect.value;
      setMode('video');
      formatSelect.value = selected;
      updateDownloadButtonLabel();
    }
  }

  // =========================================================================
  // Render Result Box (Directly Below Input)
  // =========================================================================
  function renderResult(data) {
    selectedClipIndex = 0;
    resultTitle.textContent = data.title || 'Untitled broadcast';
    resultCreator.textContent = data.creator || 'Creator';
    resultPlatformPill.textContent = data.platform || 'Public Stream';
    resultThumb.src = data.thumbnail || 'https://via.placeholder.com/320x180?text=No+Thumbnail';

    // Vertical thumbnail layout
    if (data.isVertical && thumbCol) {
      thumbCol.classList.add('is-vertical');
    } else if (thumbCol) {
      thumbCol.classList.remove('is-vertical');
    }

    // Duration Overlay
    const durStr = data.durationFormatted || (data.duration ? formatDuration(data.duration) : null);
    if (trimStart) trimStart.value = '00:00:00';
    if (trimEnd) trimEnd.value = data.duration ? formatDuration(data.duration) : '';
    if (durStr) {
      resultDurationPill.textContent = durStr;
      resultDurationPill.classList.remove('hidden');
    } else {
      resultDurationPill.classList.add('hidden');
    }

    // Stream State & Action Button Label
    if (data.status === 'live' || data.isLive) {
      resultStatePill.textContent = '🔴 Live now';
      resultStatePill.className = 'meta-tag tag-live';
    } else {
      const isUnverifiedBot = data.status === 'unverified' && (data.code === 'source_verification_required' || data.code === 'source_refused');
      resultStatePill.textContent = isUnverifiedBot
        ? '⚠ Server bot check hit'
        : (data.status === 'unverified' ? 'Download availability unverified' : '● Ready to save');
      resultStatePill.className = data.status === 'unverified' ? 'meta-tag tag-unverified' : 'meta-tag tag-replay';
    }

    // Multi-video Carousel Clips handling
    if (data.clips && data.clips.length > 1 && carouselClipSection && clipPicker) {
      carouselClipSection.classList.remove('hidden');
      clipCountLabel.textContent = `${data.clips.length} clips available in this post`;
      clipPicker.innerHTML = '';

      data.clips.forEach((clip, idx) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `clip-card ${idx === 0 ? 'active' : ''}`;
        card.setAttribute('role', 'radio');
        card.setAttribute('aria-checked', idx === 0 ? 'true' : 'false');
        card.innerHTML = `
          <div class="clip-thumb-wrap">
            <img src="${clip.thumbnail || data.thumbnail || ''}" alt="Clip ${idx + 1}" class="clip-thumb">
            ${clip.durationFormatted ? `<span class="clip-duration">${clip.durationFormatted}</span>` : ''}
          </div>
          <div class="clip-info">
            <span class="clip-title">${clip.title || `Clip ${idx + 1}`}</span>
            <span class="clip-tag">${clip.formats && clip.formats[0] ? clip.formats[0].resolution : 'Video'}</span>
          </div>
        `;

        card.addEventListener('click', () => {
          selectedClipIndex = idx;
          clipPicker.querySelectorAll('.clip-card').forEach(c => {
            c.classList.remove('active');
            c.setAttribute('aria-checked', 'false');
          });
          card.classList.add('active');
          card.setAttribute('aria-checked', 'true');

          // Switch active clip details
          resultTitle.textContent = clip.title || `${data.title} (Clip ${idx + 1})`;
          if (clip.thumbnail) resultThumb.src = clip.thumbnail;
          if (clip.durationFormatted) {
            resultDurationPill.textContent = clip.durationFormatted;
            resultDurationPill.classList.remove('hidden');
          }
          if (clip.isVertical && thumbCol) {
            thumbCol.classList.add('is-vertical');
          } else if (thumbCol) {
            thumbCol.classList.remove('is-vertical');
          }

          setMode(currentMode);
        });

        clipPicker.appendChild(card);
      });
    } else if (carouselClipSection) {
      carouselClipSection.classList.add('hidden');
    }

    // Default to Video Mode
    setMode('video');

    // Show result card directly under input
    resultCard.classList.remove('hidden');
    resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function getActiveFormats() {
    if (!currentMetadata) return [];
    if (currentMetadata.clips && currentMetadata.clips.length > 1 && currentMetadata.clips[selectedClipIndex]) {
      return currentMetadata.clips[selectedClipIndex].formats || [];
    }
    return currentMetadata.formats || [];
  }

  function getActiveHasAudio() {
    if (!currentMetadata) return true;
    if (currentMetadata.clips && currentMetadata.clips.length > 1 && currentMetadata.clips[selectedClipIndex]) {
      return currentMetadata.clips[selectedClipIndex].hasAudio !== false;
    }
    return currentMetadata.hasAudio !== false;
  }

  // =========================================================================
  // Mode Tabs (Video + Audio vs Audio Only)
  // =========================================================================
  tabVideo.addEventListener('click', () => setMode('video'));
  tabAudio.addEventListener('click', () => setMode('audio'));

  function setMode(mode) {
    currentMode = mode;
    const hasAudio = getActiveHasAudio();

    if (mode === 'video') {
      tabVideo.classList.add('active');
      tabVideo.setAttribute('aria-selected', 'true');
      tabAudio.classList.remove('active');
      tabAudio.setAttribute('aria-selected', 'false');

      const i18n = window.LiveVideoDownloaderI18n || window.StreamVaultI18n;
      if (currentMetadata?.status === 'unverified' && !currentMetadata.companionRescued) {
        if (currentMetadata.code === 'source_verification_required' || currentMetadata.code === 'source_refused') {
          audioStatusBadge.classList.add('is-silent');
          audioStatusHeadline.textContent = '⚠ YouTube flagged our shared server IP';
          audioStatusDescription.textContent = 'YouTube is asking the server for bot verification, so direct YouTube downloads from this server may fail right now. You can still retry below, use the browser Companion Extension, or download from Instagram, Facebook, X, TikTok, Twitch, Reddit, or Vimeo.';
        } else {
          audioStatusBadge.classList.remove('is-silent');
          audioStatusHeadline.textContent = 'Audio availability unverified';
          audioStatusDescription.textContent = 'The source will be checked when the download starts.';
        }
      } else if (!hasAudio) {
        audioStatusBadge.classList.add('is-silent');
        if (currentMetadata?.platform === 'Instagram') {
          if (hasCompanion() && companionVersion && compareVersions(companionVersion, '1.2.0') < 0) {
            audioStatusHeadline.textContent = '⚠️ Reload Companion Extension for Audio';
            audioStatusDescription.textContent = `Your Companion Extension is v${companionVersion}. Open brave://extensions or chrome://extensions, click Reload (↻) on Live Video Downloader Companion to update to v${MIN_IG_COMPANION_VERSION}, then refresh this page.`;
          } else {
            audioStatusHeadline.textContent = '⚠️ Audio track unavailable from server';
            audioStatusDescription.textContent = 'Instagram restricted the audio stream for this Reel on the server. Install or reload the Companion Extension to fetch audio from your own browser session.';
          }
        } else {
          audioStatusHeadline.textContent = (i18n ? i18n.t('audio_silent_headline') : '🔇 No audio in source');
          audioStatusDescription.textContent = (i18n ? i18n.t('audio_silent_desc') : 'This source video was published without an audio track.');
        }
      } else {
        audioStatusBadge.classList.remove('is-silent');
        audioStatusHeadline.textContent = (i18n ? i18n.t('audio_included_headline') : '✓ Includes Original Audio');
        audioStatusDescription.textContent = (i18n ? i18n.t('audio_included_desc') : 'Video and high-fidelity audio streams are merged on the fly so your MP4 has full sound.');
      }

      populateVideoFormats();
    } else {
      tabAudio.classList.add('active');
      tabAudio.setAttribute('aria-selected', 'true');
      tabVideo.classList.remove('active');
      tabVideo.setAttribute('aria-selected', 'false');

      const i18n = window.LiveVideoDownloaderI18n || window.StreamVaultI18n;
      audioStatusBadge.classList.remove('is-silent');
      audioStatusHeadline.textContent = (i18n ? i18n.t('audio_only_headline') : '🎵 Audio-Only Extraction');
      audioStatusDescription.textContent = (i18n ? i18n.t('audio_only_desc') : 'Extracts original synchronized audio as high-fidelity MP3 (320 kbps) or original AAC.');

      populateAudioFormats();
    }
    updateDownloadButtonLabel();
  }

  function populateVideoFormats() {
    formatSelect.innerHTML = '';
    const formats = getActiveFormats();
    const hasAudio = getActiveHasAudio();

    if (formats && formats.length > 0) {
      formats.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.formatId;
        const sizeTag = f.filesizeFormatted ? ` (~${f.filesizeFormatted})` : '';
        const resLabel = f.resolution || 'HD';
        const audioNote = (f.hasAudio === false || !hasAudio) ? 'Video only (Silent source)' : 'Includes audio';
        opt.textContent = f.label || `${resLabel}${sizeTag} — ${audioNote}`;
        opt.setAttribute('data-res', resLabel);
        opt.setAttribute('data-size', f.filesizeApprox || 0);
        if (f.companionOnly) opt.dataset.companionOnly = 'true';
        formatSelect.appendChild(opt);
      });
    } else {
      const opt = document.createElement('option');
      opt.value = 'best';
      opt.textContent = `Best Available (MP4) — ${hasAudio ? 'Includes audio' : 'Silent source'}`;
      opt.setAttribute('data-res', 'Best Available');
      formatSelect.appendChild(opt);
    }
  }

  function populateAudioFormats() {
    formatSelect.innerHTML = '';
    if (!currentMetadata) return;

    const dur = currentMetadata.duration || 3600;
    const mp3Bytes = Math.round((320 * 1000 / 8) * dur);
    const m4aBytes = Math.round((128 * 1000 / 8) * dur);

    const optMp3 = document.createElement('option');
    optMp3.value = 'mp3_320';
    optMp3.textContent = `MP3 (320 kbps High Quality Audio) — ~${formatBytes(mp3Bytes)}`;
    optMp3.setAttribute('data-res', 'MP3 320k');
    optMp3.setAttribute('data-size', mp3Bytes);
    formatSelect.appendChild(optMp3);

    const optM4a = document.createElement('option');
    optM4a.value = 'm4a_aac';
    optM4a.textContent = `M4A (Original AAC Audio Track) — ~${formatBytes(m4aBytes)}`;
    optM4a.setAttribute('data-res', 'M4A');
    optM4a.setAttribute('data-size', m4aBytes);
    formatSelect.appendChild(optM4a);
  }

  formatSelect.addEventListener('change', () => {
    updateDownloadButtonLabel();
    updateTrimCalculation();
  });

  // =========================================================================
  // Prominent Download Button Label Sync
  // =========================================================================
  function updateDownloadButtonLabel() {
    if (!currentMetadata) return;
    const i18n = window.LiveVideoDownloaderI18n || window.StreamVaultI18n;
    const opt = formatSelect.selectedOptions[0];
    const browserOnly = currentMode === 'video' && opt?.dataset.companionOnly === 'true';
    copyLinkBtn.disabled = browserOnly;
    copyLinkBtn.title = browserOnly ? 'This quality downloads through the companion on this browser.' : 'Copy direct download link to clipboard';

    // If live broadcast
    if (currentMetadata.isLive || currentMetadata.status === 'live') {
      downloadBtnText.textContent = i18n ? i18n.t('btn_start_recording') : 'Start recording';
      return;
    }

    const resText = opt ? (opt.getAttribute('data-res') || opt.textContent.split('—')[0].trim()) : 'HD';
    const hasAudio = getActiveHasAudio();

    if (currentMode === 'audio') {
      const isMp3 = formatSelect.value === 'mp3_320';
      downloadBtnText.textContent = isMp3
        ? (i18n ? i18n.t('btn_download_mp3') : 'Download MP3 (320 kbps)')
        : (i18n ? i18n.t('btn_download_m4a') : 'Download M4A Audio');
    } else {
      const dlText = i18n ? i18n.t('btn_download_mp4') : 'Download MP4';
      const audioText = hasAudio ? (i18n ? i18n.t('with_sound') : 'With Sound') : (i18n ? i18n.t('silent_source') : 'Silent Source');
      const details = currentMetadata.status === 'unverified' && !currentMetadata.companionRescued
        ? (currentMetadata.code === 'source_verification_required' || currentMetadata.code === 'source_refused'
          ? `${resText} · Retry server`
          : resText)
        : `${resText} · ${audioText}`;
      downloadBtnText.textContent = `${dlText} (${details})`;
    }
  }

  // =========================================================================
  // Clip & Trim Calculations
  // =========================================================================
  if (trimStart && trimEnd) {
    trimStart.addEventListener('input', updateTrimCalculation);
    trimEnd.addEventListener('input', updateTrimCalculation);
  }

  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!currentMetadata) return;
      const totalDur = currentMetadata.duration || 3600;
      const preset = btn.getAttribute('data-preset');

      if (preset === 'full') {
        trimStart.value = '00:00:00';
        trimEnd.value = formatDuration(totalDur);
      } else if (preset === '10m') {
        trimStart.value = '00:00:00';
        trimEnd.value = formatDuration(Math.min(600, totalDur));
      } else if (preset === '30m') {
        trimStart.value = '00:00:00';
        trimEnd.value = formatDuration(Math.min(1800, totalDur));
      } else if (preset === '60m') {
        trimStart.value = '00:00:00';
        trimEnd.value = formatDuration(Math.min(3600, totalDur));
      }
      updateTrimCalculation();
    });
  });

  function updateTrimCalculation() {
    if (!currentMetadata || !trimStart || !trimEnd || !trimSizeCalc) return;
    const totalDur = currentMetadata.duration || 3600;
    const startSec = parseSeconds(trimStart.value) || 0;
    const endSec = parseSeconds(trimEnd.value) || totalDur;
    const clipSec = Math.max(1, endSec - startSec);

    const isFull = (startSec === 0 && endSec >= totalDur);
    if (isFull) {
      trimSizeCalc.innerHTML = 'Selected segment: <strong>Full video</strong>';
      updateDownloadButtonLabel();
      return;
    }

    const opt = formatSelect.selectedOptions[0];
    const totalBytes = opt ? parseInt(opt.getAttribute('data-size') || 0, 10) : 0;
    let clipBytes = 0;

    if (currentMode === 'audio') {
      const bitRate = formatSelect.value === 'mp3_320' ? 320 : 128;
      clipBytes = Math.round((bitRate * 1000 / 8) * clipSec);
    } else if (totalBytes > 0 && totalDur > 0) {
      clipBytes = Math.round(totalBytes * (clipSec / totalDur));
    }

    const sizeStr = clipBytes > 0 ? ` (~${formatBytes(clipBytes)})` : '';
    trimSizeCalc.innerHTML = `Selected segment: <strong>${trimStart.value} to ${trimEnd.value}</strong>${sizeStr}`;

    const optRes = opt ? opt.getAttribute('data-res') : 'MP4';
    if (currentMode === 'audio') {
      downloadBtnText.textContent = `Download Audio Clip (${formatDuration(clipSec)})`;
    } else {
      downloadBtnText.textContent = `Download MP4 Clip (${optRes} • ${formatDuration(clipSec)})`;
    }
  }

  // =========================================================================
  // Download Action Execution
  // =========================================================================
  downloadBtn.addEventListener('click', () => {
    if (!currentMetadata) return;

    // IF LIVE: Start recording
    if (currentMetadata.isLive || currentMetadata.status === 'live') {
      startLiveRecording();
      return;
    }

    // IF REPLAY / VIDEO: Immediate browser direct streaming download
    triggerDirectDownload();
  });

  function buildDirectDownloadUrl() {
    if (!currentMetadata) return null;
    const isAudio = currentMode === 'audio';
    const isMp3 = isAudio && (formatSelect.value === 'mp3_320');
    const fmt = isAudio ? 'audio_only' : (formatSelect.value || 'best');

    let targetUrl = currentMetadata.url;
    let targetTitle = currentMetadata.title || 'video';
    if (currentMetadata.clips && currentMetadata.clips.length > 1 && currentMetadata.clips[selectedClipIndex]) {
      targetUrl = currentMetadata.clips[selectedClipIndex].selectedUrl || currentMetadata.url;
      targetTitle = currentMetadata.clips[selectedClipIndex].title || targetTitle;
    }

    let url = `/api/stream-download?url=${encodeURIComponent(targetUrl)}&formatId=${encodeURIComponent(fmt)}&title=${encodeURIComponent(targetTitle)}`;

    if (isAudio) {
      url += `&audioOnly=true&audioFormat=${isMp3 ? 'mp3' : 'm4a'}`;
    }

    // Check if trimmed
    const startVal = trimStart ? trimStart.value.trim() : '';
    const endVal = trimEnd ? trimEnd.value.trim() : '';
    const totalDur = currentMetadata.duration || 3600;
    if (startVal && startVal !== '00:00:00') url += `&startTime=${encodeURIComponent(startVal)}`;
    if (endVal && endVal !== formatDuration(totalDur)) url += `&endTime=${encodeURIComponent(endVal)}`;

    return url;
  }

  async function triggerDirectDownload() {
    const downloadUrl = buildDirectDownloadUrl();
    if (!downloadUrl || !currentMetadata) return;

    // Show dynamic feedback based on resolution
    const opt = formatSelect.selectedOptions[0];
    const optText = opt ? opt.textContent : '';
    const is4K = formatSelect.value === '2160p' || optText.includes('4K') || optText.includes('2160');
    const isAudio = currentMode === 'audio';

    downloadBtn.disabled = true;
    const origBtnText = downloadBtnText.textContent;
    downloadBtnText.textContent = 'Connecting stream...';

    if (feedbackTitle && feedbackBody) {
      if (is4K) {
        feedbackTitle.textContent = 'Preparing 4K Download...';
        feedbackBody.textContent = 'Combining 4K video and audio. This may take a moment.';
      } else if (isAudio) {
        feedbackTitle.textContent = 'Extracting audio track...';
        feedbackBody.textContent = 'Converting and streaming synchronized audio directly to your browser download manager.';
      } else {
        feedbackTitle.textContent = 'Connecting to media engine...';
        feedbackBody.textContent = 'Verifying audio/video streams and connecting to media server...';
      }
    }

    // Show clear inline status feedback directly below buttons
    downloadFeedback.dataset.state = 'pending';
    downloadFeedback.classList.remove('hidden');
    downloadFeedback.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const ext = isAudio ? (formatSelect.value === 'mp3_320' ? 'mp3' : 'm4a') : 'mp4';
    const filename = `${(currentMetadata.title || 'download').replace(/[^a-zA-Z0-9_\-]/g, '_')}.${ext}`;

    const params = new URL(downloadUrl, window.location.origin).searchParams;
    const formatId = params.get('formatId');
    const flowId = currentMetadata.flowId || currentFlowId || createTrackingId();
    const mediaType = isAudio ? 'audio' : 'video';
    const platform = currentMetadata.platform || 'Other';
    const companionQuality = opt?.dataset.companionOnly === 'true';
    const isCompanionInstagram = hasCompanion() && currentMetadata.platform === 'Instagram' &&
      (currentMetadata.companionInstagram || companionQuality || !getActiveHasAudio());

    if (isCompanionInstagram && !params.has('startTime') && !params.has('endTime')) {
      const ver = await getCompanionVersion();
      if (ver && compareVersions(ver, '1.2.0') < 0) {
        downloadBtn.disabled = false;
        downloadBtnText.textContent = origBtnText;
        sendAnalyticsEvent({
          kind: 'download_result',
          eventId: `comp_${createTrackingId()}`,
          flowId,
          platform: 'Instagram',
          url: currentMetadata.url,
          method: 'companion',
          mediaType,
          status: 'failed_error',
          reason: 'companion_outdated'
        });
        showDownloadError(`Your Companion Extension is outdated (v${ver}). Open chrome://extensions or brave://extensions, click Reload (↻) on Live Video Downloader Companion to load v${MIN_IG_COMPANION_VERSION}, refresh this page, and download again.`);
        return;
      }
      const result = await requestCompanion('LVD_EXT_IG_DOWNLOAD', {
        url: currentMetadata.url, title: currentMetadata.title, audioOnly: isAudio, formatId
      }, 30000).catch(() => null);
      if (result?.ok) {
        downloadBtn.disabled = false;
        downloadBtnText.textContent = origBtnText;
        downloadFeedback.dataset.state = result.preparing ? 'pending' : 'success';
        sendAnalyticsEvent({
          kind: 'download_result',
          eventId: `comp_${createTrackingId()}`,
          flowId,
          platform: 'Instagram',
          url: currentMetadata.url,
          method: 'companion',
          mediaType,
          status: 'downloaded',
          reason: ''
        });
        if (feedbackTitle && feedbackBody) {
          feedbackTitle.textContent = result.preparing ? 'Preparing MP4 with Audio in Companion' : '✓ Download Started via Companion Extension';
          feedbackBody.textContent = result.preparing
            ? 'The companion tab will save the MP4 with synchronized video and audio.'
            : `Saving ${result.filename || filename} through the companion extension.`;
        }
        return;
      }
      downloadBtn.disabled = false;
      downloadBtnText.textContent = origBtnText;
      const igErr = classifyClientDownloadError(result?.error || 'Instagram did not expose an audio track');
      sendAnalyticsEvent({
        kind: 'download_result',
        eventId: `comp_${createTrackingId()}`,
        flowId,
        platform: 'Instagram',
        url: currentMetadata.url,
        method: 'companion',
        mediaType,
        status: igErr.status,
        reason: igErr.reason
      });
      showDownloadError(
        result?.error
          ? `${result.error} If you recently pulled updates, click Reload (↻) on the extension in brave://extensions or chrome://extensions (v${MIN_IG_COMPANION_VERSION}).`
          : `Companion extension could not restore Instagram audio. Make sure the extension is reloaded to v${MIN_IG_COMPANION_VERSION}+ in brave://extensions or chrome://extensions, refresh this page, and try again.`
      );
      return;
    }

    if (hasCompanion() && currentMetadata.platform === 'YouTube' &&
        !isAudio && (formatId === 'best' || companionQuality) && !params.has('startTime') && !params.has('endTime')) {
      const result = await requestCompanion('LVD_EXT_DOWNLOAD', {
        url: currentMetadata.url, title: currentMetadata.title, audioOnly: false, formatId
      }, 30000).catch(() => null);
      if (result?.ok) {
        downloadBtn.disabled = false;
        downloadBtnText.textContent = origBtnText;
        downloadFeedback.dataset.state = result.preparing ? 'pending' : 'success';
        sendAnalyticsEvent({
          kind: 'download_result',
          eventId: `comp_${createTrackingId()}`,
          flowId,
          platform: 'YouTube',
          url: currentMetadata.url,
          method: 'companion',
          mediaType: 'video',
          status: 'downloaded',
          reason: ''
        });
        if (feedbackTitle && feedbackBody) {
          feedbackTitle.textContent = result.preparing ? 'Preparing MP4 in companion' : '✓ Download Started via Companion Extension';
          feedbackBody.textContent = result.preparing
            ? 'The companion tab will save the file after combining video and audio.'
            : `Saving ${result.filename || filename} through the companion extension.`;
        }
        return;
      }
    }

    let attemptEventId = null;
    const result = await requestBrowserDownload(downloadUrl, (bdId) => {
      attemptEventId = `dl_${bdId}`;
      sendAnalyticsEvent({
        kind: 'download_intent',
        eventId: attemptEventId,
        flowId,
        platform,
        url: currentMetadata.url,
        method: 'direct',
        mediaType
      });
    }).catch(() => ({
      error: 'Unable to start a browser download. Please try again.'
    }));
    downloadBtn.disabled = false;
    updateDownloadButtonLabel();

    if (result.error) {
      if (attemptEventId) {
        const classified = classifyClientDownloadError(result.error);
        sendAnalyticsEvent({
          kind: 'download_result',
          eventId: attemptEventId,
          flowId,
          platform,
          url: currentMetadata.url,
          method: 'direct',
          mediaType,
          status: classified.status,
          reason: classified.reason
        });
      }
      showDownloadError(result.error);
    } else if (result.started) {
      if (attemptEventId) {
        sendAnalyticsEvent({
          kind: 'download_result',
          eventId: attemptEventId,
          flowId,
          platform,
          url: currentMetadata.url,
          method: 'direct',
          mediaType,
          status: 'downloaded',
          reason: ''
        });
      }
      downloadFeedback.dataset.state = 'success';
      feedbackTitle.textContent = 'Download sent to browser';
      feedbackBody.textContent = 'Check your browser’s Downloads to see the file.';
    } else {
      feedbackTitle.textContent = 'Check your browser’s Downloads';
      feedbackBody.textContent = 'The browser did not report whether the file started downloading.';
    }
  }

  function requestBrowserDownload(downloadUrl, onAttemptCreated) {
    return new Promise(resolve => {
      const id = crypto.randomUUID().replace(/-/g, '');
      onAttemptCreated?.(id);
      const cookieName = `lvd_media_${id}`;
      const url = new URL(downloadUrl, window.location.origin);
      url.searchParams.set('browserDownload', id);
      const statusUrl = `/api/stream-download/status/${id}`;
      const statusRequest = new AbortController();

      // Let the browser handle the attachment in one request. The same frame can display an API error.
      const frame = document.createElement('iframe');
      frame.name = cookieName;
      frame.hidden = true;
      frame.setAttribute('sandbox', 'allow-same-origin allow-downloads');
      frame.setAttribute('title', 'File download');
      let finished = false;
      let statusTimer;

      function finish(result) {
        if (finished) return;
        finished = true;
        clearInterval(poll);
        clearTimeout(deadline);
        clearTimeout(statusTimer);
        statusRequest.abort();
        // Safari can still be handing the response to its Downloads manager.
        if (!result.started) frame.remove();
        resolve(result);
      }

      function checkReady() {
        if (!document.cookie.split(/;\s*/).includes(`${cookieName}=ready`)) return false;
        document.cookie = `${cookieName}=; Max-Age=0; Path=/; SameSite=Strict`;
        finish({ started: true });
        return true;
      }

      async function checkDownloadStatus() {
        // Safari can save the attachment without exposing its Set-Cookie header to the page.
        try {
          const response = await fetch(statusUrl, { cache: 'no-store', signal: statusRequest.signal });
          if (response.status === 404) return;
          if (response.ok && (await response.json()).started === true) {
            finish({ started: true });
            return;
          }
        } catch {}
        if (!finished) statusTimer = setTimeout(checkDownloadStatus, 3000);
      }

      frame.addEventListener('load', () => {
        if (finished || checkReady()) return;
        const response = frame.contentDocument;
        if (!response || response.URL === 'about:blank') return;
        let message = 'The download server could not send the file. Try again shortly.';
        try {
          const { error } = JSON.parse(response.body?.textContent || '');
          if (typeof error === 'string' && error.trim()) message = error;
        } catch {}
        finish({ error: message });
      });

      const poll = setInterval(checkReady, 250);
      const deadline = setTimeout(() => finish({ started: false }), 120000);
      statusTimer = setTimeout(checkDownloadStatus, 4000);
      document.body.appendChild(frame);

      const link = document.createElement('a');
      link.href = url.href;
      link.target = frame.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    });
  }

  function showDownloadError(message) {
    downloadFeedback.dataset.state = 'error';
    feedbackTitle.textContent = 'Download unavailable';
    const isYtBot = currentMetadata?.platform === 'YouTube' && /verification|refused|not a bot/i.test(String(message || ''));
    feedbackBody.textContent = isYtBot
      ? `${message} Instagram, Facebook, X, TikTok, Twitch, Reddit, and Vimeo links work directly on our server.`
      : message;
  }

  copyLinkBtn.addEventListener('click', () => {
    const downloadUrl = buildDirectDownloadUrl();
    if (!downloadUrl) return;

    const fullUrl = window.location.origin + downloadUrl;
    navigator.clipboard.writeText(fullUrl).then(() => {
      copyLinkBtnText.textContent = '✓ Link copied!';
      setTimeout(() => {
        copyLinkBtnText.textContent = 'Copy direct link';
      }, 2500);
    }).catch(() => {
      prompt('Copy download link:', fullUrl);
    });
  });

  const downloadAnotherBtn = document.getElementById('downloadAnotherBtn');
  if (downloadAnotherBtn) {
    downloadAnotherBtn.addEventListener('click', () => {
      resultCard.classList.add('hidden');
      liveCard.classList.add('hidden');
      downloadFeedback.classList.add('hidden');
      streamUrlInput.value = '';
      streamUrlInput.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // =========================================================================
  // Live Stream Recording Flow
  // =========================================================================
  async function startLiveRecording() {
    if (!currentMetadata) return;

    const flowId = currentMetadata.flowId || currentFlowId || createTrackingId();
    downloadBtn.disabled = true;
    showStatus('Connecting to live broadcast edge...', 'loading');

    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTrackingHeaders(flowId)
        },
        body: JSON.stringify({
          url: currentMetadata.url,
          isLive: true,
          formatId: formatSelect.value || 'best',
          title: currentMetadata.title,
          creator: currentMetadata.creator,
          thumbnail: currentMetadata.thumbnail,
          platform: currentMetadata.platform
        })
      });

      const data = await res.json();
      downloadBtn.disabled = false;
      hideStatus();

      if (!res.ok) {
        showStatus(data.error || 'Failed to start live recording.', 'error');
        return;
      }

      activeJobId = data.jobId;
      activeLiveMeta = {
        flowId,
        platform: currentMetadata.platform || 'Other',
        url: currentMetadata.url
      };
      resultCard.classList.add('hidden');
      liveCard.classList.remove('hidden');
      liveCompletedSection.classList.add('hidden');
      stopRecordingBtn.classList.remove('hidden');
      stopRecordingBtn.disabled = false;
      stopRecordingBtn.textContent = 'Stop and save';

      if (pollInterval) clearInterval(pollInterval);
      pollJob(activeJobId);
      pollInterval = setInterval(() => pollJob(activeJobId), 1500);

      liveCard.scrollIntoView({ behavior: 'smooth' });

    } catch (err) {
      downloadBtn.disabled = false;
      showStatus('Error starting recording: ' + err.message, 'error');
    }
  }

  async function pollJob(jobId) {
    try {
      const res = await fetch(`/api/jobs/${jobId}`);
      if (!res.ok) {
        clearInterval(pollInterval);
        return;
      }

      const job = await res.json();
      liveElapsed.textContent = formatDuration(job.progress.elapsedSeconds || 0);
      liveSize.textContent = job.progress.sizeFormatted || '0 B';

      if (job.status === 'finalizing') {
        stopRecordingBtn.disabled = true;
        stopRecordingBtn.textContent = 'Finalizing and verifying sound...';
      } else if (job.status === 'completed') {
        clearInterval(pollInterval);
        stopRecordingBtn.classList.add('hidden');
        liveCompletedSection.classList.remove('hidden');
        if (job.file) {
          liveCompletedDetails.textContent = `Size: ${job.file.sizeFormatted} • Duration: ${formatDuration(job.file.durationSeconds)} • Audio verified`;
          liveDownloadFinalBtn.href = job.file.downloadUrl;
        }
      } else if (job.status === 'failed' || job.status === 'interrupted') {
        clearInterval(pollInterval);
        stopRecordingBtn.classList.add('hidden');
        if (activeLiveMeta) {
          const classified = classifyClientDownloadError(job.error || '');
          sendAnalyticsEvent({
            kind: 'download_result',
            eventId: `live_dl_${jobId}`,
            flowId: activeLiveMeta.flowId,
            platform: activeLiveMeta.platform,
            url: activeLiveMeta.url,
            method: 'live_job',
            mediaType: 'live',
            status: classified.status,
            reason: classified.reason
          });
          activeLiveMeta = null;
        }
        showStatus(`Recording ended: ${job.error || 'The live broadcast finished or encountered a network interruption.'}`, 'warning');
      }
    } catch (err) {
      console.warn('Poll error:', err);
    }
  }

  if (liveDownloadFinalBtn) {
    liveDownloadFinalBtn.addEventListener('click', () => {
      if (!activeJobId || !activeLiveMeta) return;
      sendAnalyticsEvent({
        kind: 'download_result',
        eventId: `live_dl_${activeJobId}`,
        flowId: activeLiveMeta.flowId,
        platform: activeLiveMeta.platform,
        url: activeLiveMeta.url,
        method: 'live_job',
        mediaType: 'live',
        status: 'downloaded',
        reason: ''
      });
    });
  }

  stopRecordingBtn.addEventListener('click', async () => {
    if (!activeJobId) return;
    stopRecordingBtn.disabled = true;
    stopRecordingBtn.textContent = 'Finalizing...';

    try {
      await fetch(`/api/jobs/${activeJobId}/stop`, { method: 'POST' });
    } catch (err) {
      showStatus('Error stopping recording: ' + err.message, 'error');
    }
  });

  // =========================================================================
  // Status Banner Helpers
  // =========================================================================
  function showStatus(message, type = 'error', officialAppUrl) {
    statusMessage.textContent = message;
    if (type === 'loading') {
      const spinner = document.createElement('span');
      spinner.className = 'spinner';
      spinner.setAttribute('aria-hidden', 'true');
      statusMessage.prepend(spinner, ' ');
    }
    if (/^https?:\/\//i.test(officialAppUrl || '')) {
      const link = document.createElement('a');
      link.href = officialAppUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Open official page';
      statusMessage.append(' ', link);
    }
    statusMessage.className = `status-banner status-${type}`;
    statusMessage.classList.remove('hidden');
  }

  function hideStatus() {
    statusMessage.classList.add('hidden');
    statusMessage.innerHTML = '';
  }

  // =========================================================================
  // Utility Functions
  // =========================================================================
  function formatBytes(bytes) {
    if (!bytes || isNaN(bytes) || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function formatDuration(totalSeconds) {
    if (!totalSeconds || isNaN(totalSeconds) || totalSeconds <= 0) return '00:00:00';
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  function parseSeconds(str) {
    if (!str) return 0;
    const parts = str.trim().split(':').map(Number);
    if (parts.length === 3) {
      return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
    } else if (parts.length === 2) {
      return (parts[0] * 60) + parts[1];
    } else if (parts.length === 1 && !isNaN(parts[0])) {
      return parts[0];
    }
    return 0;
  }

  // Listen for language change events to re-render dynamic preview strings
  const onLangChange = () => {
    updateDownloadButtonLabel();
    if (currentMetadata) {
      setMode(currentMode);
    }
  };
  window.addEventListener('lvd:langChange', onLangChange);
  window.addEventListener('streamvault:langChange', onLangChange);

  // Auto-fill and inspect if ?url= is passed (e.g. from companion browser extension or shared link)
  try {
    const params = new URLSearchParams(window.location.search);
    const prefillUrl = extractUrlFromInput(params.get('url'));
    if (prefillUrl && streamUrlInput && urlForm) {
      streamUrlInput.value = prefillUrl;
      streamUrlInput.setAttribute('aria-invalid', 'false');
      inspectStream(prefillUrl);
    }
  } catch {}
});
