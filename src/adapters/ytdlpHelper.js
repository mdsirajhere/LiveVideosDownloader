const { spawn } = require('child_process');
const config = require('../config');
const { formatDuration, normalizeFormats } = require('./formatUtils');

const DRM_DOMAINS = [
  'netflix.com',
  'disneyplus.com',
  'disney.com',
  'hulu.com',
  'primevideo.com',
  'hbomax.com',
  'max.com',
  'peacocktv.com',
  'paramountplus.com',
  'crunchyroll.com',
  'tv.apple.com',
  'music.apple.com',
  'open.spotify.com'
];

const HOST_PLATFORM_MAP = [
  [['reddit.com', 'redd.it', 'v.redd.it'], 'Reddit'],
  [['pinterest.', 'pin.it'], 'Pinterest'],
  [['threads.net', 'threads.com'], 'Threads'],
  [['vimeo.com'], 'Vimeo'],
  [['dailymotion.com', 'dai.ly'], 'Dailymotion'],
  [['snapchat.com'], 'Snapchat'],
  [['linkedin.com', 'lnkd.in'], 'LinkedIn'],
  [['bilibili.com', 'b23.tv'], 'Bilibili'],
  [['rumble.com'], 'Rumble'],
  [['kick.com'], 'Kick'],
  [['soundcloud.com'], 'SoundCloud'],
  [['streamable.com'], 'Streamable'],
  [['imgur.com'], 'Imgur'],
  [['tumblr.com'], 'Tumblr'],
  [['vk.com', 'vkvideo.ru'], 'VK'],
  [['ok.ru'], 'OK.ru'],
  [['ted.com'], 'TED'],
  [['bandcamp.com'], 'Bandcamp'],
  [['bsky.app'], 'Bluesky'],
  [['t.me', 'telegram.org', 'telegram.me'], 'Telegram'],
  [['sharechat.com'], 'ShareChat'],
  [['drive.google.com'], 'Google Drive'],
  [['terabox.com', '1024terabox.com', 'teraboxapp.com'], 'Terabox']
];

const EXTRACTOR_PLATFORM_MAP = {
  reddit: 'Reddit',
  pinterest: 'Pinterest',
  threads: 'Threads',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  snapchat: 'Snapchat',
  linkedin: 'LinkedIn',
  bilibili: 'Bilibili',
  rumble: 'Rumble',
  kick: 'Kick',
  soundcloud: 'SoundCloud',
  streamable: 'Streamable',
  imgur: 'Imgur',
  tumblr: 'Tumblr',
  vk: 'VK',
  odnoklassniki: 'OK.ru',
  ted: 'TED',
  bandcamp: 'Bandcamp',
  bluesky: 'Bluesky',
  telegram: 'Telegram'
};

function getHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isDrmSubscriptionUrl(url) {
  const host = getHostname(url);
  if (!host) return false;
  return DRM_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function inferPlatformName(url, extractorKey = '', fallback = 'Unknown Platform') {
  const host = getHostname(url);
  for (const [patterns, label] of HOST_PLATFORM_MAP) {
    if (patterns.some((p) => (p.endsWith('.') ? host.includes(p) : host === p || host.endsWith(`.${p}`) || host.includes(p)))) {
      return label;
    }
  }
  const extLow = String(extractorKey || '').toLowerCase();
  for (const [key, label] of Object.entries(EXTRACTOR_PLATFORM_MAP)) {
    if (extLow.includes(key)) return label;
  }
  if (extractorKey && !/^(?:generic|html5)$/i.test(extractorKey)) {
    return String(extractorKey).replace(/IE$/, '').slice(0, 32);
  }
  return fallback;
}

/**
 * Spawns yt-dlp safely with a hard timeout and single-settlement guard.
 */
function runYtdlpJson(args, { timeoutMs = 25000, ytdlpPath = config.ytdlpPath, maxBufferBytes = 8 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let outBytes = 0;

    let proc;
    try {
      proc = spawn(ytdlpPath, args);
    } catch (err) {
      return resolve({ code: 1, stdout: '', stderr: err.message, timedOut: false });
    }

    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      done({ code: 1, stdout, stderr: stderr || 'startup timeout', timedOut: true });
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      if (outBytes >= maxBufferBytes) return;
      const str = chunk.toString();
      outBytes += chunk.length;
      stdout += str;
    });

    proc.stderr.on('data', (chunk) => {
      if (stderr.length < 32768) stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      done({ code: 1, stdout: '', stderr: err.message, timedOut: false });
    });

    proc.on('close', (code) => {
      done({ code: code ?? 1, stdout, stderr, timedOut: false });
    });
  });
}

function parseYtdlpJsonLines(rawStdout) {
  return String(rawStdout || '')
    .trim()
    .split('\n')
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function hasPlayableVideoStream(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const formats = Array.isArray(entry.formats) ? entry.formats : [];
  if (formats.some((f) => f && f.url && f.protocol !== 'mhtml' && f.ext !== 'mhtml' && f.vcodec !== 'none' && f.resolution !== 'audio only')) {
    return true;
  }
  return Boolean(entry.url && entry.vcodec !== 'none');
}

function buildReplayMetadata({
  platform,
  url,
  entries,
  defaultTitle,
  defaultCreator,
  forceVertical = false,
  multiLabel = 'Post'
}) {
  const isMultiVideo = entries.length > 1;
  const clips = entries.map((entry, idx) => {
    const { formats, isVertical, hasAudio, audioNotice } = normalizeFormats(entry.formats || [], entry);
    return {
      clipIndex: idx + 1,
      id: entry.id || `clip_${idx + 1}`,
      title: entry.title || `Clip ${idx + 1}`,
      thumbnail: entry.thumbnail || '',
      duration: entry.duration || null,
      durationFormatted: formatDuration(entry.duration),
      formats,
      isVertical: forceVertical || isVertical,
      hasAudio,
      audioNotice,
      selectedUrl: entry.webpage_url || url
    };
  });

  const primary = entries[0];
  const { formats, isVertical, hasAudio, audioNotice, estimatedSize, estimatedSizeFormatted } =
    normalizeFormats(primary.formats || [], primary);

  return {
    platform,
    url,
    id: primary.id,
    title: primary.title || (isMultiVideo ? `${platform} ${multiLabel} (${entries.length} videos)` : defaultTitle),
    creator: primary.uploader || primary.channel || defaultCreator,
    thumbnail: primary.thumbnail || (primary.thumbnails && primary.thumbnails[0] ? primary.thumbnails[0].url : ''),
    duration: primary.duration || null,
    durationFormatted: formatDuration(primary.duration),
    isVertical: forceVertical || isVertical,
    hasAudio,
    audioNotice,
    estimatedSize,
    estimatedSizeFormatted,
    status: 'replay',
    isLive: false,
    hasReplay: formats.length > 0,
    formats,
    ...(isMultiVideo ? { clips } : {}),
    verified: true
  };
}

module.exports = {
  isDrmSubscriptionUrl,
  inferPlatformName,
  runYtdlpJson,
  parseYtdlpJsonLines,
  hasPlayableVideoStream,
  buildReplayMetadata
};
