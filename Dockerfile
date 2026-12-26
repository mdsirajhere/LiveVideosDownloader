# Production Dockerfile for Live Video Downloader
FROM node:22-bookworm-slim

# Install FFmpeg, Python3, pip, venv, git, and build tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    python3-venv \
    git \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create Python virtual environment and install yt-dlp with curl_cffi + bgutil PO Token plugin
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir "yt-dlp[default,curl-cffi]" "bgutil-ytdlp-pot-provider"

# Install and build bgutil-ytdlp-pot-provider Node HTTP server
RUN git clone --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil-pot \
    && cd /opt/bgutil-pot/server \
    && npm ci \
    && npx tsc

WORKDIR /app

# Install Node production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source code
COPY . .
RUN chmod +x /app/start.sh

# Ensure downloads directory exists
RUN mkdir -p downloads

# Environment configuration defaults
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    PATH="/opt/venv/bin:${PATH}" \
    YTDLP_PATH=/opt/venv/bin/yt-dlp \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    YT_DLP_POT_PROVIDER_URL=http://127.0.0.1:4416 \
    MAX_CONCURRENT_JOBS=3 \
    MAX_CONCURRENT_INSPECTS=3 \
    MAX_CONCURRENT_STREAMS=3 \
    MAX_RECORDING_SECONDS=7200 \
    RETENTION_MINUTES=120

EXPOSE 3000

CMD ["/app/start.sh"]
