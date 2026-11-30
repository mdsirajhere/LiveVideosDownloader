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
  nodePath: process.env.NODE_PATH || 'node',
  cookiesPath: (() => {
    if (process.env.YOUTUBE_COOKIES) {
      const cPath = '/tmp/youtube_cookies.txt';
      try {
        let cookieContent = process.env.YOUTUBE_COOKIES.replace(/\\n/g, '\n').trim();
        if (!cookieContent.includes('# Netscape HTTP Cookie File')) {
          cookieContent = `# Netscape HTTP Cookie File\n# This is a generated cookie file for yt-dlp\n\n${cookieContent}\n`;
        }
        fs.writeFileSync(cPath, cookieContent, 'utf8');
        console.log('[Config] Successfully configured YouTube cookies at:', cPath);
        return cPath;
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
