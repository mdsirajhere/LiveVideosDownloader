const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Guarantee /opt/homebrew/bin and /usr/local/bin are always in PATH for yt-dlp & ffmpeg
if (!process.env.PATH || !process.env.PATH.includes('/opt/homebrew/bin')) {
  process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`;
}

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
  retentionMinutes: parseInt(process.env.RETENTION_MINUTES || '120', 10), // auto-delete files after 2h
  downloadTokenExpiryMinutes: parseInt(process.env.DOWNLOAD_TOKEN_EXPIRY_MINUTES || '60', 10),
  ytdlpPath: process.env.YTDLP_PATH ? path.resolve(__dirname, '../', process.env.YTDLP_PATH) : 'yt-dlp',
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  nodePath: process.env.YTDLP_NODE_PATH || process.execPath,
  proxyUrl: process.env.PROXY_URL || null,
  cookiesPath: (() => {
    if (process.env.YOUTUBE_COOKIES) {
      const cPath = '/tmp/youtube_cookies.txt';
      try {
        let raw = process.env.YOUTUBE_COOKIES.trim();
        let netscapeLines = [];

        // 1. Handle JSON cookie array (e.g. Cookie-Editor export)
        if (raw.startsWith('[') || raw.startsWith('{')) {
          try {
            const parsed = JSON.parse(raw);
            const arr = Array.isArray(parsed) ? parsed : (parsed.cookies || []);
            for (const c of arr) {
              if (!c.domain || !c.name) continue;
              const includeSub = c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
              const secure = c.secure ? 'TRUE' : 'FALSE';
              const exp = Math.floor(c.expirationDate || c.expires || (Date.now() / 1000 + 86400 * 30));
              netscapeLines.push(`${c.domain}\t${includeSub}\t${c.path || '/'}\t${secure}\t${exp}\t${c.name}\t${c.value || ''}`);
            }
          } catch {}
        }

        // 2. Handle Netscape text (including escaped \n or single-line collapsed Render env var)
        if (netscapeLines.length === 0) {
          let text = raw.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
          // If Render collapsed all newlines into spaces on a single line, split before domain records
          if (!text.includes('\n') && (text.match(/\.(?:youtube|google)\.com\s+(?:TRUE|FALSE)\s+/gi) || []).length > 1) {
            text = text.replace(/\s+(?=\.?(?:[a-z0-9-]+\.)*(?:youtube|google)\.com\s+(?:TRUE|FALSE)\s+\/)/gi, '\n');
          }
          for (let line of text.split('\n')) {
            line = line.trim();
            if (!line || line.startsWith('#')) continue;
            // Normalize whitespace-separated fields to tabs if tabs were lost
            const parts = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
            if (parts.length >= 7) {
              netscapeLines.push(`${parts[0]}\t${parts[1]}\t${parts[2]}\t${parts[3]}\t${parts[4]}\t${parts[5]}\t${parts.slice(6).join(' ')}`);
            }
          }
        }

        if (netscapeLines.length > 0) {
          const finalContent = `# Netscape HTTP Cookie File\n# Auto-normalized for yt-dlp\n\n${netscapeLines.join('\n')}\n`;
          fs.writeFileSync(cPath, finalContent, 'utf8');
          console.log(`[Config] Successfully configured ${netscapeLines.length} YouTube cookies at: ${cPath}`);
          return cPath;
        }
        console.warn('[Config] YOUTUBE_COOKIES was set but contained 0 valid Netscape cookie rows.');
      } catch (err) {
        console.error('[Config] Failed to write cookies file:', err);
      }
    }
    const defaultCookies = path.resolve(__dirname, '../cookies.txt');
    return fs.existsSync(defaultCookies) ? defaultCookies : null;
  })(),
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
