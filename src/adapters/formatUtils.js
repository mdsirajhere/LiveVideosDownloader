/**
 * Shared format parsing and resolution normalization utility across all platforms.
 * Provides unified up-to-4K quality classification, vertical dimension tagging,
 * and guaranteed audio status indicators.
 */

function formatBytes(bytes) {
  if (!bytes || isNaN(bytes) || bytes <= 0) return null;
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDuration(totalSeconds) {
  if (!totalSeconds || isNaN(totalSeconds) || totalSeconds <= 0) return null;
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (hrs > 0) {
    return `${hrs}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

/**
 * Normalizes raw platform formats into a unified list of resolutions up to 4K
 */
function normalizeFormats(rawFormats = [], rootData = {}, selections) {
  const seen = new Set();
  const formats = [];

  // 1. Detect audio presence across formats or root metadata
  // Negative signal: explicitly marked silent by platform API or zero channels
  const isExplicitlyNoAudio = (rootData.has_audio === false) || (rootData.audio_channels === 0);

  // Positive signals: explicit audio codec, audio channels, sampling rate, bitrate, or audio stream formats
  const hasExplicitAudio =
    Boolean(rootData.has_audio === true) ||
    Boolean(rootData.acodec && rootData.acodec !== 'none') ||
    Boolean(rootData.audio_channels && rootData.audio_channels > 0) ||
    Boolean(rootData.asr && rootData.asr > 0) ||
    Boolean(rootData.abr && rootData.abr > 0) ||
    rawFormats.some(f => Boolean(f.acodec && f.acodec !== 'none')) ||
    rawFormats.some(f => Boolean(f.audio_channels && f.audio_channels > 0)) ||
    rawFormats.some(f => Boolean(f.asr && f.asr > 0)) ||
    rawFormats.some(f => Boolean(f.abr && f.abr > 0)) ||
    rawFormats.some(f => f.resolution === 'audio only') ||
    rawFormats.some(f => f.vcodec === 'none' && f.acodec !== 'none') ||
    rawFormats.some(f => f.vcodec === 'none' && f.format_id && f.format_id.toLowerCase().includes('audio')) ||
    rawFormats.some(f => f.format_id && (
      f.format_id.toLowerCase().includes('audio') ||
      f.format_id.toLowerCase().includes('dash-audio') ||
      f.format_id.toLowerCase().includes('hls-audio')
    )) ||
    rawFormats.some(f => f.format_note && f.format_note.toLowerCase().includes('audio')) ||
    rawFormats.some(f => f.ext && ['m4a', 'mp3', 'aac', 'opus', 'ogg', 'wav', 'flac'].includes(f.ext.toLowerCase()));

  // Audio streams check
  const hasAudioStreams = rawFormats.some(f =>
    f.resolution === 'audio only' ||
    (f.vcodec === 'none' && f.acodec !== 'none') ||
    (f.abr && f.abr > 0) ||
    (f.asr && f.asr > 0) ||
    (f.audio_channels && f.audio_channels > 0) ||
    (f.format_id && f.format_id.toLowerCase().includes('audio'))
  );

  // Genuinely silent: root metadata explicitly says acodec='none' with no audio streams,
  // or all video formats explicitly state acodec='none' and abr=0 with no audio streams.
  const isExplicitlySilent = isExplicitlyNoAudio ||
    (rootData.acodec === 'none' && !hasAudioStreams && (rawFormats.length === 0 || rawFormats.every(f => f.acodec === 'none' || f.vcodec === 'none'))) ||
    (!hasAudioStreams && rawFormats.length > 0 && rawFormats.every(f => f.acodec === 'none' && (!f.abr || f.abr === 0)));

  // If explicit audio is detected, or if not proven silent (progressive social formats where acodec is omitted by yt-dlp)
  const hasAudioInSource = (hasExplicitAudio || !isExplicitlySilent);

  // Find highest audio size for combined stream calculations
  let bestAudioSize = 0;
  const audioCandidates = rawFormats.filter(f => (f.vcodec === 'none' || f.resolution === 'audio only') && (f.filesize || f.filesize_approx));
  if (audioCandidates.length > 0) {
    bestAudioSize = Math.max(...audioCandidates.map(f => f.filesize || f.filesize_approx || 0));
  }

  // 2. Aspect ratio & vertical orientation
  const rootWidth = rootData.width || 0;
  const rootHeight = rootData.height || 0;
  const isRootVertical = rootHeight > rootWidth && rootWidth > 0;

  // Sort formats by effective quality tier descending
  const getTier = (f) => {
    if (f.vcodec === 'none' || f.resolution === 'audio only') return 0;
    const w = f.width || (f.height ? 0 : rootWidth) || 0;
    const h = f.height || rootHeight || 0;
    if (w > 0 && h > 0) return Math.min(w, h);
    if (h > 0) return h;
    if (f.format_id === 'hd') return 720;
    if (f.format_id === 'sd') return 360;
    return 0;
  };

  const sortedFormats = [...rawFormats].sort((a, b) => getTier(b) - getTier(a));

  for (const candidate of sortedFormats) {
    // Skip storyboards, thumbnail sprites, mhtml, and audio-only streams (audio handled in Audio tab)
    if (candidate.format_id && (candidate.format_id.startsWith('sb') || candidate.ext === 'mhtml' || candidate.format_note === 'storyboard' || candidate.protocol === 'mhtml')) {
      continue;
    }
    if (candidate.vcodec === 'none' || candidate.resolution === 'audio only') {
      continue;
    }

    const tier = getTier(candidate);
    if (tier === 0) continue;

    const key = `${tier}p`;
    const selection = selections?.get(key);
    const f = selection?.video || candidate;
    const width = f.width || rootWidth || 0;
    const height = f.height || rootHeight || 0;
    const isVertical = (height > width && width > 0) || isRootVertical;

    // Standardized Resolution Label (Up to 4K)
    let resLabel = `${tier}p`;
    if (tier >= 2160) resLabel = '2160p 4K';
    else if (tier >= 1440) resLabel = '1440p QHD';
    else if (tier >= 1080) resLabel = '1080p Full HD';
    else if (tier >= 720) resLabel = '720p HD';

    if (!seen.has(key)) {
      seen.add(key);

      let sizeBytes = selection?.sizeBytes ?? null;
      if (!selections) {
        sizeBytes = f.filesize || f.filesize_approx || null;
        if (!sizeBytes && f.tbr && rootData.duration) {
          sizeBytes = Math.round((f.tbr * 1000 / 8) * rootData.duration);
        }
        if (sizeBytes && f.vcodec !== 'none' && (f.acodec === 'none' || !f.acodec) && bestAudioSize > 0) {
          sizeBytes += bestAudioSize;
        }
      }

      const sizeFormatted = formatBytes(sizeBytes);

      // Dimension text
      let dimText = '';
      if (width > 0 && height > 0) {
        dimText = isVertical ? ` (${width}x${height} Vertical)` : ` (${width}x${height})`;
      }

      const audioBadge = hasAudioInSource ? 'Video + Audio' : 'Video (Silent Source)';
      const displayLabel = sizeFormatted
        ? `${resLabel}${dimText} — ~${sizeFormatted}`
        : `${resLabel}${dimText} (${audioBadge})`;

      formats.push({
        formatId: `${tier}p`,
        rawFormatId: f.format_id,
        height: height || tier,
        width: width,
        tier: tier,
        isVertical: isVertical,
        resolution: resLabel,
        fps: f.fps || null,
        ext: 'mp4',
        hasAudio: hasAudioInSource,
        filesizeApprox: sizeBytes,
        filesizeFormatted: sizeFormatted,
        label: displayLabel
      });
    }
  }

  // Fallback if no discrete formats found
  if (formats.length === 0) {
    const defaultTier = getTier(rootData) || 720;
    let fallbackRes = `${defaultTier}p`;
    if (defaultTier >= 2160) fallbackRes = '2160p 4K';
    else if (defaultTier >= 1440) fallbackRes = '1440p QHD';
    else if (defaultTier >= 1080) fallbackRes = '1080p Full HD';
    else if (defaultTier >= 720) fallbackRes = '720p HD';

    const w = rootWidth || (isRootVertical ? 1080 : 1920);
    const h = rootHeight || (isRootVertical ? 1920 : 1080);
    const dimText = isRootVertical ? ` (${w}x${h} Vertical)` : ` (${w}x${h})`;
    const sizeBytes = selections ? selections.get('best')?.sizeBytes ?? null : rootData.filesize || rootData.filesize_approx || null;

    formats.push({
      formatId: 'best',
      height: h,
      width: w,
      tier: defaultTier,
      isVertical: isRootVertical,
      resolution: fallbackRes,
      ext: 'mp4',
      hasAudio: hasAudioInSource,
      filesizeApprox: sizeBytes,
      filesizeFormatted: formatBytes(sizeBytes),
      label: `${fallbackRes}${dimText} (${hasAudioInSource ? 'Video + Audio' : 'Video (Silent Source)'})`
    });
  }

  // Create "Best Available" top option
  const finalFormats = [];
  const bestSelection = selections?.get('best');
  const bestTier = bestSelection && getTier(bestSelection.video);
  const topFormat = formats.find(f => f.tier === bestTier) || formats.find(f => f.formatId !== 'audio_only') || formats[0];
  const bestSize = selections ? bestSelection?.sizeBytes ?? null : topFormat?.filesizeApprox ?? null;
  const bestSizeFormatted = formatBytes(bestSize);

  if (formats.length > 0 && topFormat) {
    const topResName = topFormat.resolution;
    const width = bestSelection?.video.width || topFormat.width;
    const height = bestSelection?.video.height || topFormat.height;
    const isVertical = bestSelection ? height > width && width > 0 : topFormat.isVertical;
    const topDim = (width && height)
      ? (isVertical ? ` [${width}x${height} Vertical]` : ` [${width}x${height}]`)
      : '';
    finalFormats.push({
      formatId: 'best',
      height,
      width,
      tier: topFormat.tier,
      isVertical,
      resolution: `Best Available (${topResName})`,
      fps: bestSelection?.video.fps || topFormat.fps || 60,
      ext: 'mp4',
      hasAudio: hasAudioInSource,
      filesizeApprox: bestSize,
      filesizeFormatted: bestSizeFormatted,
      label: bestSizeFormatted
        ? `Best Available (${topResName}${topDim}) — ~${bestSizeFormatted}`
        : `Best Available (${topResName}${topDim})`
    });
    finalFormats.push(...formats);
  }

  return {
    formats: finalFormats,
    isVertical: isRootVertical || (topFormat ? topFormat.isVertical : false),
    hasAudio: hasAudioInSource,
    audioNotice: hasAudioInSource ? 'Includes high-fidelity sound' : 'No audio in source',
    estimatedSize: bestSize,
    estimatedSizeFormatted: bestSizeFormatted
  };
}

module.exports = {
  formatBytes,
  formatDuration,
  normalizeFormats
};
