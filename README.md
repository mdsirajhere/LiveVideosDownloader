# Live Video Downloader - Public Livestream Recorder & Replay Downloader

Live Video Downloader is a mobile-friendly web service designed for ordinary viewers to paste a public livestream or replay URL, inspect its metadata and available formats, record active broadcasts in the background, and download finalized MP4 replays.

---

## 1. Verified Integration Matrix (Launch Day)

| Stream Type | Active Stream Recording | Ended Replay Download | Viewer Sign-In Required? | Status on Launch Day |
| :--- | :--- | :--- | :--- | :--- |
| **Twitch** | ✅ Supported (from current live moment forward) | ✅ Supported (VODs / past broadcasts) | ❌ No sign-in required | **Verified & Supported** |
| **Standard HLS (.m3u8)** | ✅ Supported (full live capture) | ✅ Supported (static VOD playlists) | ❌ No sign-in required | **Verified & Supported** |
| **YouTube** | ⚠️ Partial (subject to IP botguard / 429) | ⚠️ Partial (offline caching in official app only) | ❌ No sign-in (Public) / Premium for App Offline | **Partial / Botguard Fallback** |
| **Instagram Live** | ❌ Unsupported (private MQTT/WebSocket, login wall) | ❌ Unsupported (ephemeral; deleted unless Reel) | 🔑 Sign-in mandatory | **App-Only / Fallback Link** |
| **Facebook Live** | ❌ Unsupported (requires Page access token) | ❌ Unsupported (no third-party viewer download API) | 🔑 Required for most streams | **App-Only / Fallback Link** |
| **TikTok LIVE** | ❌ Unsupported (device token signatures; no viewer VODs) | ❌ Unsupported (creator dashboard only) | 🔑 Mobile web blocks viewer | **App-Only / Fallback Link** |

---

## 2. Architecture & Key Features

- **Mobile-First Responsive UI:** Designed for mobile touch screens (iOS Safari, Android Chrome) and desktop displays with responsive CSS, touch buttons, and clipboard paste integration.
- **Background Job Execution & Tab Independence:** Users receive a **private status link** (`/status/:jobId`). The user can close their browser tab or switch apps while the server continues capturing the broadcast until manually stopped or stream ends.
- **Dual-Stream Audio Mapping & Live Audio Verification:** Automatically pairs split adaptive video feeds (e.g. YouTube DASH/HLS itags) with the matching `bestaudio` track (`${formatId}+bestaudio`). Automatically runs `ffprobe` and `volumedetect` before marking recordings complete, throwing a clear error and rejecting files if audio is missing or contains pure digital silence.
- **Interrupted-Stream Recovery:** Gracefully captures `SIGINT`/`SIGTERM` and runs an FFmpeg remux pass (`-movflags +faststart`) to guarantee valid MP4 container headers (moov atom at front), ensuring the file plays on all mobile players even if the broadcaster abruptly disconnects.
- **Security & SSRF Hardening:** Strict URL protocol enforcement (`http:`, `https:`), rejection of RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local metadata IP (`169.254.169.254`), and loopback addresses.
- **Expiring Signed Download Links:** Download URLs use HMAC-SHA256 signatures with timestamp expiration.
- **Automated Storage Cleanup:** Background worker cleans up captured files older than `RETENTION_MINUTES` (default: 120 minutes) to prevent disk space exhaustion.

---

## 3. macOS Setup Instructions

### Prerequisites
- macOS 13+ (Apple Silicon or Intel)
- Node.js 18+ (tested on Node v26)
- Homebrew (`ffmpeg` and Python 3)

```bash
# 1. Install FFmpeg
brew install ffmpeg

# 2. Clone / Navigate to project directory
cd /Users/mdsiraj/.gemini/antigravity/scratch/stream-recorder

# 3. Create Python virtual environment and install yt-dlp
python3 -m venv .venv
./.venv/bin/pip install yt-dlp

# 4. Install Node dependencies
npm install

# 5. Configure environment variables
cp .env.example .env

# 6. Run automated test suite
npm test

# 7. Start the development server
npm start
```

Open `http://localhost:3000` in your desktop or mobile browser.

---

## 4. Production Deployment Guide (Ubuntu / Debian VPS)

For a solo developer, a lightweight \$5–\$6/mo VPS (e.g. Hetzner Cloud CPX11 or DigitalOcean Droplet 1 vCPU / 2GB RAM / 40GB SSD) is ideal.

### Step 1: System Packages
```bash
sudo apt update && sudo apt install -y curl ffmpeg python3-venv git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### Step 2: Clone and Setup Application
```bash
sudo mkdir -p /var/www/stream-recorder
cd /var/www/stream-recorder
sudo git clone <repo_url> .
sudo python3 -m venv .venv
sudo ./.venv/bin/pip install yt-dlp
sudo npm install --production
sudo cp .env.example .env
# Edit .env with your domain and production SECRET_KEY
```

### Step 3: Setup Systemd Service
Create `/etc/systemd/system/stream-recorder.service`:
```ini
[Unit]
Description=Live Video Downloader Recorder Server
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/stream-recorder
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
Environment=PATH=/var/www/stream-recorder/.venv/bin:/usr/bin:/bin

[Install]
WantedBy=multi-user.target
```
Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now stream-recorder
```

### Step 4: Reverse Proxy with Caddy (Automatic HTTPS)
Install Caddy and add to `/etc/caddy/Caddyfile`:
```caddy
yourdomain.com {
    reverse_proxy localhost:3000
}
```
Reload Caddy:
```bash
sudo systemctl reload caddy
```

---

## 5. Monthly Cost Estimate for a Solo Developer

### Assumptions
- **Video Quality:** 720p / 1080p H.264 (Average bitrate ~2.5 Mbps ≈ 1.1 GB/hour).
- **Concurrent Recording Limit:** 3 active streams.
- **Recording Volume:** 100 hours of stream recordings per month (~110 GB total ingress).
- **Storage Retention:** 2 hours per file (max concurrent storage footprint: ~15 GB at peak).
- **Download Traffic:** 150 GB egress bandwidth per month.

### Cost Breakdown
| Component | Provider / Specification | Monthly Cost |
| :--- | :--- | :--- |
| **Compute & Disk** | Hetzner Cloud CX22 (2 vCPU, 4 GB RAM, 40 GB NVMe SSD) or DigitalOcean Basic (1 vCPU, 2 GB RAM, 50 GB SSD) | \$4.50 – \$6.00 |
| **Bandwidth (Egress)** | 20 TB included on Hetzner / 2 TB included on DigitalOcean | \$0.00 (within free quota) |
| **Domain & DNS** | Cloudflare (.com / .app domain + DNS + DDoS protection) | ~\$0.85 (\$10/yr) |
| **SSL / TLS Certificate**| Let's Encrypt / Caddy automated zero-touch SSL | \$0.00 |
| **Total Estimated Cost**| **Complete Self-Hosted Stack** | **~\$5.50 – \$7.00 / month** |

---

## 6. Deploying to Cloudflare Pages & Workers

Live Video Downloader supports native full-stack deployment on **Cloudflare Pages & Workers** using Cloudflare Pages Functions.

### Architecture Overview
- **Edge UI (Cloudflare Pages):** The responsive frontend (`public/`) is served worldwide with 0ms edge latency and free SSL.
- **Edge API Gateway (`functions/api/[[route]].js`):** Runs on Cloudflare Workers edge network. It validates requests, inspects direct HLS feeds, and proxies media conversion/streaming to your backend engine without exposing raw server ports.

### Option A: 1-Click Cloudflare Dashboard Deployment
1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com).
2. Go to **Workers & Pages** ➔ **Create application** ➔ **Pages** ➔ **Upload assets**.
3. Drag & drop the `public/` folder (`index.html`, `styles.css`, `app.js`).
4. In **Settings** ➔ **Environment Variables**, set:
   - `BACKEND_URL` = `https://your-backend-engine.com` (e.g., your Docker container or VPS).
5. Click **Deploy**.

### Option B: Deploy via Wrangler CLI
```bash
# 1. Login to Cloudflare
npx wrangler login

# 2. Deploy Pages with Edge Functions
npm run deploy:pages
```

When connected to `BACKEND_URL`, Cloudflare Pages streams video chunks directly through its edge network to visitors around the globe!
