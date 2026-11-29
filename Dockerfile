# Production Dockerfile for Live Video Downloader
FROM node:20-bookworm-slim

# Install FFmpeg, Python3, and curl
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    python3-venv \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install yt-dlp binary directly to /usr/local/bin
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app

# Install Node production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source code
COPY . .

# Ensure downloads directory exists
RUN mkdir -p downloads

# Environment configuration defaults
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    YTDLP_PATH=/usr/local/bin/yt-dlp \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    NODE_PATH=/usr/local/bin/node \
    MAX_CONCURRENT_JOBS=5 \
    MAX_RECORDING_SECONDS=7200 \
    RETENTION_MINUTES=120

EXPOSE 3000

CMD ["node", "server.js"]
