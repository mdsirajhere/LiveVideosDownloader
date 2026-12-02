const BaseAdapter = require('./baseAdapter');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');
const { isYouTubeUrl, youtubeAttempts, youtubeFailure, preferredYouTubeFailure, logYouTubeFailure, youtubeSizeInspectionArgs } = require('../youtube');
const { getReplay, rememberReplay } = require('../youtubeReplayCache');

const execFileAsync = promisify(execFile);

function estimateReplaySize(video, streams, duration) {
  if (!Number.isFinite(duration) || duration <= 0) return null;

  // A playlist's advertised bitrate can be a peak. Use the selected file's size metadata.
  const isDirectFile = video.protocol === 'https' || video.protocol === 'http';
  let videoBytes = video.filesize || (isDirectFile && video.filesize_approx);
  if (!Number.isFinite(videoBytes) || videoBytes <= 0) return null;
  if (video.acodec && video.acodec !== 'none') {
    // For a combined source file, account for replacing the original audio.
    if (!(video.abr > 0)) return null;
    videoBytes -= duration * video.abr * 1000 / 8;
    if (videoBytes <= 0) return null;
  }
  const hasAudio = streams.some(stream => stream.acodec && stream.acodec !== 'none');
  const audioBytes = hasAudio ? duration * config.replayAudioBitrateKbps * 1000 / 8 : 0;
  return Math.round(videoBytes + audioBytes);
}

function selectedReplayFormats(data) {
  const selectedFormats = new Map();
  for (const [index, selection] of (data.requested_downloads || []).entries()) {
    const streams = selection.requested_formats || [selection];
    const video = streams.find(stream => stream.vcodec && stream.vcodec !== 'none');
    if (!video) continue;
    const tier = Math.min(video.width || video.height, video.height || video.width);
    const formatId = index === 0 ? 'best' : `${tier}p`;
    selectedFormats.set(formatId, { video, streams, sizeBytes: estimateReplaySize(video, streams, data.duration) });
  }
  return selectedFormats;
}

class YouTubeAdapter extends BaseAdapter {
  constructor() {
    super('youtube');
  }

  matches(url) {
    return isYouTubeUrl(url);
  }

  async inspect(url) {
    const replay = getReplay(url);
    if (replay) return replay.metadata;

    const parsedUrl = new URL(url);
    const isShorts = parsedUrl.pathname.startsWith('/shorts/');
    const metadata = { platform: 'YouTube', url };
    let failureCode;

    for (const { args, startupTimeout } of youtubeAttempts()) {
      try {
        const { stdout } = await execFileAsync(config.ytdlpPath, [
          ...args, ...youtubeSizeInspectionArgs(), '--dump-single-json', '--no-playlist', '--socket-timeout', '8', '--retries', '0',
          '--extractor-retries', '0', '--', url
        ], { timeout: startupTimeout, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024 });
        const data = JSON.parse(stdout);
        const mediaFormats = (data.formats || []).filter(format =>
          format.url && format.protocol !== 'mhtml' && format.ext !== 'mhtml'
        );
        if (mediaFormats.length === 0) throw new Error('No media formats returned');

        const isLive = Boolean(data.is_live);
        const selections = isLive ? undefined : selectedReplayFormats(data);
        const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } =
          normalizeFormats(mediaFormats, data, selections);

        const result = {
          ...metadata,
          id: data.id,
          title: data.title || 'YouTube Broadcast',
          creator: data.uploader || data.channel || 'YouTube Creator',
          thumbnail: data.thumbnail || data.thumbnails?.[0]?.url || '',
          duration: data.duration || null,
          durationFormatted: formatDuration(data.duration),
          isVertical: isShorts || isVertical,
          hasAudio,
          audioNotice,
          estimatedSize,
          estimatedSizeFormatted,
          status: isLive ? 'live' : 'replay',
          isLive,
          hasReplay: !isLive,
          formats,
          recordingNotice: isLive ? 'Recording starts from the current point in the live broadcast.' : null,
          verified: true
        };
        if (!isLive && data.live_status !== 'is_upcoming') rememberReplay(url, data, result, selections);
        return result;
      } catch (err) {
        const details = err.killed ? 'startup timeout' : (err.stderr || err.message);
        const code = youtubeFailure(details);
        failureCode = preferredYouTubeFailure(failureCode, code);
        if (code === 'source_unavailable') {
          return {
            ...metadata,
            status: 'restricted',
            verified: false,
            error: 'This YouTube video is unavailable. Check that the link opens a public video.'
          };
        }
        logYouTubeFailure('inspect', args, details);
      }
    }

    // oEmbed confirms the title and thumbnail but does not return downloadable formats.
    try {
      const oembed = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
        signal: AbortSignal.timeout(3000)
      });
      if (oembed.ok) {
        const data = await oembed.json();
        return {
          ...metadata,
          title: data.title,
          creator: data.author_name,
          thumbnail: data.thumbnail_url,
          isVertical: isShorts,
          status: 'unverified',
          verified: false,
          code: failureCode,
          formats: [{ formatId: 'best', resolution: 'Best available', ext: 'mp4', label: 'Best available (MP4)' }]
        };
      }
    } catch {}

    return {
      ...metadata,
      status: 'restricted',
      verified: false,
      code: failureCode,
      error: failureCode === 'source_timeout'
        ? 'YouTube took too long to list this video’s qualities. Try again shortly.'
        : 'Could not verify this YouTube video. Check that it is public and try again.'
    };
  }
}

module.exports = YouTubeAdapter;
