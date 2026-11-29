# Live Video Downloader GitHub & Deployment Guide

This guide explains how to push **Live Video Downloader** to GitHub and configure continuous deployment so your live website stays updated automatically whenever you push new changes.

---

## 1. Quick Push to GitHub

### Step 1: Create a New GitHub Repository
1. Go to [github.com/new](https://github.com/new).
2. Name your repository (e.g., `streamvault` or `stream-recorder`).
3. Leave **"Initialize this repository with a README" unchecked** (you already have files).
4. Click **Create repository**.

### Step 2: Initialize Git and Commit
In your terminal, run:
```bash
cd /Users/mdsiraj/.gemini/antigravity/scratch/stream-recorder

# Stage all files (sensitive files like .env and node_modules are protected by .gitignore)
git add .

# Create your initial commit
git commit -m "feat: initial commit with multi-platform 4K downloader, live recording & trust pages"

# Rename default branch to main
git branch -M main

# Link your GitHub remote repository (replace YOUR_USERNAME and YOUR_REPO)
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git

# Push your code to GitHub
git push -u origin main
```

---

## 2. Keeping the Live Website "Always Updated" (Continuous Deployment)

Since Live Video Downloader is a full-stack engine using **Node.js, FFmpeg, and yt-dlp**, it requires a container or server environment with FFmpeg installed. Here are the three best automated ways to keep it live:

### Option A: Railway (Recommended - 100% Automated on Push)
1. Go to [railway.app](https://railway.app) and sign in with GitHub.
2. Click **New Project** → **Deploy from GitHub repo** → Select your `streamvault` repository.
3. Railway automatically detects your [Dockerfile](file:///Users/mdsiraj/.gemini/antigravity/scratch/stream-recorder/Dockerfile), builds the container with Node 20, FFmpeg, and yt-dlp, and gives you a free HTTPS URL.
4. **Always Updated**: Whenever you run `git push origin main`, Railway automatically builds and deploys the new version with zero downtime.

### Option B: Render
1. Go to [render.com](https://render.com) and click **New** → **Web Service**.
2. Connect your GitHub repository.
3. Select **Docker** environment (Render uses the included `Dockerfile`).
4. Set the Health Check path to `/api/health`.
5. Every `git push` automatically triggers a zero-downtime rebuild and deploy.

### Option C: Cloudflare Pages + Backend (Hybrid Edge Setup)
If you want Cloudflare's ultra-fast global CDN for your frontend while running the heavy FFmpeg processing on a backend server:
1. Deploy your backend using **Option A (Railway)** or a VPS.
2. Push your code to GitHub.
3. In Cloudflare Dashboard → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
4. Set **Build output directory** to `public`.
5. Under **Environment variables**, set `BACKEND_URL` to your Railway/VPS URL (e.g., `https://streamvault-production.up.railway.app`).
6. Cloudflare automatically routes edge requests, serves the UI instantly from edge locations worldwide, and proxies download streams through your backend engine.

---

## 3. Daily Workflow: Pushing Updates
Whenever you make a code change or UI improvement:
```bash
git add .
git commit -m "update: describe what you changed"
git push
```
Your deployment platform will automatically detect the commit, rebuild, and update the live website!
