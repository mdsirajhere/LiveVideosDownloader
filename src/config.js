const path = require('path');
const fs = require('fs');
const os = require('node:os');
const { parseProxyList, createProxyPool } = require('./proxyPool');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Guarantee /opt/homebrew/bin and /usr/local/bin are always in PATH for yt-dlp & ffmpeg
if (!process.env.PATH || !process.env.PATH.includes('/opt/homebrew/bin')) {
  process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`;
}

function loadCookiesFromEnv(rawValue, prefix, domainPattern) {
  if (!rawValue) return null;
  try {
    const raw = rawValue.trimStart();
    const netscapeLines = [];

    // 1. Handle JSON cookie array (e.g. Cookie-Editor export)
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : (parsed.cookies || []);
        for (const c of arr) {
          if (!c.domain || !c.name) continue;
          const includeSub = c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
          const secure = c.secure ? 'TRUE' : 'FALSE';
          const expiry = c.expirationDate ?? c.expires;
          const exp = expiry > 0 ? Math.floor(expiry) : '';
          const domain = c.httpOnly ? `#HttpOnly_${c.domain}` : c.domain;
          netscapeLines.push(`${domain}\t${includeSub}\t${c.path || '/'}\t${secure}\t${exp}\t${c.name}\t${c.value || ''}`);
        }
      } catch {}
    }

    // 2. Handle Netscape text (including escaped \n or single-line collapsed Render env var)
    if (netscapeLines.length === 0) {
      let text = raw.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
      if (!text.includes('\n')) {
        text = text.replace(domainPattern, '\n');
      }
      for (const row of text.split('\n')) {
        const line = row.trimStart();
        if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
        const parts = line.includes('\t') ? line.split('\t') : line.trimEnd().split(/\s+/);
        if (parts.length >= 7) {
          netscapeLines.push(`${parts[0]}\t${parts[1]}\t${parts[2]}\t${parts[3]}\t${parts[4]}\t${parts[5]}\t${parts.slice(6).join(' ')}`);
        }
      }
    }

    if (netscapeLines.length > 0) {
      const cPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), prefix)), 'cookies.txt');
      const finalContent = `# Netscape HTTP Cookie File\n# Auto-normalized for yt-dlp\n\n${netscapeLines.join('\n')}\n`;
      fs.writeFileSync(cPath, finalContent, { encoding: 'utf8', mode: 0o600 });
      const httpOnlyCount = netscapeLines.filter(line => line.startsWith('#HttpOnly_')).length;
      console.log(`[Config] Loaded ${netscapeLines.length} cookie records for ${prefix} (${httpOnlyCount} HttpOnly).`);
      return cPath;
    }
    console.warn(`[Config] Cookie env for ${prefix} was set but contained 0 valid Netscape rows.`);
  } catch (err) {
    console.error(`[Config] Failed to write cookies file for ${prefix}:`, err);
  }
  return null;
}

const proxyUrls = (() => {
  const list = parseProxyList(process.env.PROXY_URLS, process.env.PROXY_URL);
  if (list.length > 0) {
    console.log(`[Config] Loaded ${list.length} proxy endpoint(s).`);
  }
  return list;
})();
const proxyPool = createProxyPool(proxyUrls);

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
  canonicalDomain: process.env.CANONICAL_DOMAIN || 'livevideodownloader.com',
  secondaryDomains: (process.env.SECONDARY_DOMAINS || 'livevideodownloader.org,livevideodownloader.online,streamvault.app').split(',').map(d => d.trim()),
  secretKey: process.env.SECRET_KEY || 'insecure_default_secret_key_change_me',
  downloadDir: path.resolve(__dirname, '../', process.env.DOWNLOAD_DIR || 'downloads'),
  maxRecordingSeconds: parseInt(process.env.MAX_RECORDING_SECONDS || '3600', 10), // 1 hour max recording
  maxConcurrentJobs: parseInt(process.env.MAX_CONCURRENT_JOBS || '3', 10),
  maxConcurrentInspects: Math.max(1, parseInt(process.env.MAX_CONCURRENT_INSPECTS || '3', 10) || 3),
  maxConcurrentStreams: Math.max(1, parseInt(process.env.MAX_CONCURRENT_STREAMS || '3', 10) || 3),
  retentionMinutes: parseInt(process.env.RETENTION_MINUTES || '120', 10), // auto-delete files after 2h
  downloadTokenExpiryMinutes: parseInt(process.env.DOWNLOAD_TOKEN_EXPIRY_MINUTES || '60', 10),
  ytdlpPath: process.env.YTDLP_PATH ? path.resolve(__dirname, '../', process.env.YTDLP_PATH) : 'yt-dlp',
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  replayAudioBitrateKbps: 192,
  nodePath: process.env.YTDLP_NODE_PATH || process.execPath,
  proxyUrls,
  proxyPool,
  get proxyUrl() {
    return this.proxyPool.peek();
  },
  cookiesPath: (() => {
    const fromEnv = loadCookiesFromEnv(
      process.env.YOUTUBE_COOKIES,
      'lvd-youtube-',
      /\s+(?=(?:#HttpOnly_)?\.?(?:[a-z0-9-]+\.)*(?:youtube|google)\.com[ \t]+(?:TRUE|FALSE)[ \t]+\/)/gi
    );
    if (fromEnv) return fromEnv;
    const defaultCookies = path.resolve(__dirname, '../cookies.txt');
    return fs.existsSync(defaultCookies) ? defaultCookies : null;
  })(),
  instagramCookiesPath: loadCookiesFromEnv(
    process.env.INSTAGRAM_COOKIES,
    'lvd-instagram-',
    /\s+(?=(?:#HttpOnly_)?\.?(?:[a-z0-9-]+\.)*(?:instagram|facebook)\.com[ \t]+(?:TRUE|FALSE)[ \t]+\/)/gi
  ),
  allowLocalMockTests: process.env.ALLOW_LOCAL_MOCK_TESTS === 'true',
  contactEmail: process.env.CONTACT_EMAIL || 'mdserajalam1080@gmail.com',
  instagramHandle: process.env.INSTAGRAM_HANDLE || 'mdsirajhere',
  smtpHost: process.env.SMTP_HOST || null,
  smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || null,
  smtpPass: process.env.SMTP_PASS || null
};

if (!fs.existsSync(config.downloadDir)) {
  fs.mkdirSync(config.downloadDir, { recursive: true });
}

module.exports = config;
