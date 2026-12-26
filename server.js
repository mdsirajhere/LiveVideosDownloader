const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('./src/config');
const { validateStreamUrl, verifyDownloadToken } = require('./src/security');
const { getAdapterForUrl } = require('./src/adapters');
const jobManager = require('./src/jobManager');
const StreamService = require('./src/streamService');
const FileCleaner = require('./src/cleaner');
const { canonicalRedirect } = require('./src/canonicalRedirect');
const { createConcurrencyGate } = require('./src/concurrencyGate');

const app = express();
const browserDownloadIdPattern = /^[a-f0-9]{32}$/;
const downloadStarts = new Map();
const downloadStartLifetime = 120000;
const maxRecentDownloads = 1024;
const inspectGate = createConcurrencyGate({ maxConcurrent: config.maxConcurrentInspects, maxQueue: 8 });
const streamGate = createConcurrencyGate({ maxConcurrent: config.maxConcurrentStreams, maxQueue: 8 });

async function runGated(gate, res, busyMessage, task) {
  const ac = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) ac.abort();
  };
  res.once('close', onClose);
  let release;
  try {
    release = await gate.acquire({ signal: ac.signal });
  } catch (err) {
    res.removeListener('close', onClose);
    if (err.code === 'CLIENT_ABORTED' || res.destroyed) return null;
    if (err.code === 'SERVER_BUSY' && !res.headersSent) {
      res.set('Retry-After', '5');
      res.status(503).json({ error: busyMessage });
      return null;
    }
    throw err;
  }
  res.removeListener('close', onClose);
  try {
    return await task();
  } finally {
    release();
  }
}

// Trust proxy headers (Cloudflare, Caddy, Nginx, Railway, Render)
app.set('trust proxy', true);

// Canonical domain & HTTPS redirection middleware (consolidates all domains to https://livevideodownloader.com)
app.use(canonicalRedirect);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// API: Inspect a submitted stream URL
app.post('/api/inspect', async (req, res) => {
  const { url } = req.body;

  const validation = validateStreamUrl(url);
  if (!validation.valid) {
    return res.status(400).json({
      error: validation.reason || 'Invalid stream URL'
    });
  }

  const adapter = getAdapterForUrl(validation.sanitizedUrl);
  if (!adapter) {
    return res.status(400).json({
      error: 'Unsupported platform or URL format. Supported on launch day: Twitch, direct public HLS (.m3u8), and public YouTube streams (with botguard fallback).'
    });
  }

  try {
    const runInspect = () => adapter.inspect(validation.sanitizedUrl);
    const metadata = adapter.hasCachedInspect?.(validation.sanitizedUrl)
      ? await runInspect()
      : await runGated(
          inspectGate,
          res,
          'The server is currently inspecting other videos. Please try again in a few seconds.',
          runInspect
        );
    if (!metadata || res.headersSent || res.destroyed) return;
    return res.json(metadata);
  } catch (err) {
    if (res.headersSent || res.destroyed) return;
    return res.status(500).json({
      error: 'Failed to inspect stream: ' + err.message
    });
  }
});

// API: Start a recording or download job
app.post('/api/jobs', async (req, res) => {
  const {
    url,
    isLive,
    formatId,
    title,
    creator,
    thumbnail,
    platform,
    scheduledDuration,
    startTime,
    endTime,
    audioOnly,
    audioFormat
  } = req.body;

  const validation = validateStreamUrl(url);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.reason });
  }

  try {
    const job = jobManager.createJob({
      url: validation.sanitizedUrl,
      isLive,
      formatId,
      title,
      creator,
      thumbnail,
      platform,
      scheduledDuration: scheduledDuration ? parseInt(scheduledDuration, 10) : null,
      startTime,
      endTime,
      audioOnly: Boolean(audioOnly),
      audioFormat
    });

    // Start background process
    jobManager.startJob(job.id);

    return res.status(201).json({
      jobId: job.id,
      status: job.status,
      statusUrl: `/status/${job.id}`,
      privateLink: `${config.baseUrl}/status/${job.id}`,
      message: isLive
        ? 'Live stream recording started in background. You can safely close this tab and return to your private status link anytime.'
        : 'Replay download started in background.'
    });
  } catch (err) {
    return res.status(429).json({ error: err.message });
  }
});

// API: Get job status
app.get('/api/jobs/:jobId', (req, res) => {
  const job = jobManager.getJob(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found or file retention expired' });
  }

  return res.json({
    id: job.id,
    url: job.url,
    title: job.title,
    creator: job.creator,
    thumbnail: job.thumbnail,
    platform: job.platform,
    isLive: job.isLive,
    status: job.status,
    progress: job.progress,
    file: job.file,
    error: job.error,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
    privateLink: `${config.baseUrl}/status/${job.id}`
  });
});

// API: Stop an active live recording
app.post('/api/jobs/:jobId/stop', (req, res) => {
  const result = jobManager.stopJob(req.params.jobId);
  return res.json(result);
});

// API: Direct browser streaming download for ended livestreams / replays
app.get('/api/stream-download/status/:id', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { id } = req.params;
  if (!browserDownloadIdPattern.test(id)) return res.sendStatus(400);
  return res.json({ started: (downloadStarts.get(id) || 0) > Date.now() });
});

app.get('/api/stream-download', async (req, res) => {
  const { url, formatId, title, startTime, endTime, audioOnly, audioFormat, browserDownload } = req.query;

  const validation = validateStreamUrl(url);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.reason || 'Invalid stream URL' });
  }

  if ([formatId, title, startTime, endTime, audioOnly, audioFormat].some(value => value !== undefined && typeof value !== 'string')) {
    return res.status(400).json({ error: 'Download parameters must each have a single value.' });
  }
  const timestamp = /^(?:\d+:){0,2}\d+(?:\.\d+)?$/;
  if ([startTime, endTime].some(value => value && !timestamp.test(value))) {
    return res.status(400).json({ error: 'Enter clip times in hours, minutes, and seconds.' });
  }

  const adapter = getAdapterForUrl(validation.sanitizedUrl);
  if (!adapter) {
    return res.status(400).json({ error: 'Unsupported platform or URL format.' });
  }

  let onDownloadStart;
  if (req.method === 'GET' && typeof browserDownload === 'string' && browserDownloadIdPattern.test(browserDownload)) {
    onDownloadStart = () => {
      const now = Date.now();
      downloadStarts.delete(browserDownload);
      for (const [id, expiresAt] of downloadStarts) {
        if (expiresAt > now && downloadStarts.size < maxRecentDownloads) break;
        downloadStarts.delete(id);
      }
      downloadStarts.set(browserDownload, now + downloadStartLifetime);
      res.cookie(`lvd_media_${browserDownload}`, 'ready', {
        maxAge: downloadStartLifetime,
        path: '/',
        sameSite: 'strict',
        secure: req.secure
      });
    };
  }

  const streamArgs = {
    url: validation.sanitizedUrl,
    formatId,
    title,
    startTime,
    endTime,
    audioOnly,
    audioFormat,
    res,
    headOnly: req.method === 'HEAD',
    onDownloadStart
  };

  try {
    if (req.method === 'HEAD') {
      await StreamService.streamDirectReplay(streamArgs);
    } else {
      await runGated(
        streamGate,
        res,
        'The download server is busy right now. Please try again in a few seconds.',
        () => StreamService.streamDirectReplay(streamArgs)
      );
    }
  } catch (err) {
    console.error('[DirectReplay]', err.message);
    if (!res.headersSent && !res.destroyed) {
      return res.status(500).json({ error: 'Could not start the download. Please try again.' });
    }
    if (!res.destroyed) res.destroy();
  }
});

// API: Secure, expiring download endpoint
app.get('/api/download/:jobId', (req, res) => {
  const { jobId } = req.params;
  const { token } = req.query;

  const job = jobManager.getJob(jobId);
  if (!job || !job.file) {
    return res.status(404).send('Recording not found or file has expired and been deleted.');
  }

  const tokenVerification = verifyDownloadToken(jobId, job.file.filename, token);
  if (!tokenVerification.valid) {
    return res.status(403).send(`Unauthorized download: ${tokenVerification.reason}`);
  }

  const filePath = job.file.filePath;
  if (!fs.existsSync(filePath)) {
    return res.status(410).send('File has been cleaned up due to retention policy.');
  }

  const safeFilename = encodeURIComponent((job.title || 'stream_recording').replace(/[^a-zA-Z0-9_\-]/g, '_') + '.mp4');

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"; filename*=UTF-8''${safeFilename}`);
  
  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

// API: Health & Server Stats
app.get('/api/health', (req, res) => {
  return res.json({
    status: 'ok',
    activeJobs: jobManager.getActiveCount(),
    maxConcurrentJobs: config.maxConcurrentJobs,
    retentionMinutes: config.retentionMinutes,
    maxRecordingSeconds: config.maxRecordingSeconds
  });
});

// Local fallback for Cloudflare Edge visitor analytics beacons during local dev/tests
app.post('/api/analytics/visit', (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ ok: true, tracked: false });
});

app.post('/api/analytics/event', (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json({ ok: true, tracked: false });
});

const publicDir = path.join(__dirname, 'public');

// Direct link support: /status/:jobId renders frontend with pre-loaded job
app.get('/status/:jobId', (req, res) => {
  res.sendFile('index.html', { root: publicDir });
});

// API: Contact Form Submission & Email Dispatch
app.post('/api/contact', async (req, res) => {
  const { name, email, department, message } = req.body || {};

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Please provide your name, email, and message.' });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }

  const recipientEmail = config.contactEmail || 'mdserajalam1080@gmail.com';
  const submission = {
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    timestamp: new Date().toISOString(),
    name: name.trim(),
    email: email.trim(),
    department: (department || 'support').trim(),
    message: message.trim(),
    recipient: recipientEmail,
    clientIp: req.ip || req.headers['x-forwarded-for'] || null
  };

  // 1. Persist submission to disk in downloads/contact_submissions.json
  try {
    const submissionsFile = path.join(config.downloadDir, 'contact_submissions.json');
    let existingSubmissions = [];
    if (fs.existsSync(submissionsFile)) {
      try {
        existingSubmissions = JSON.parse(fs.readFileSync(submissionsFile, 'utf8'));
      } catch {}
    }
    existingSubmissions.push(submission);
    fs.writeFileSync(submissionsFile, JSON.stringify(existingSubmissions, null, 2), 'utf8');
  } catch (err) {
    console.error('[Contact Form] Failed to persist message to file:', err.message);
  }

  console.log(`[Contact Form] New submission from ${submission.name} <${submission.email}> [${submission.department}] routed to ${recipientEmail}`);

  // 2. Dispatch via SMTP if configured
  let emailSent = false;
  if (config.smtpHost && config.smtpUser && config.smtpPass) {
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth: {
          user: config.smtpUser,
          pass: config.smtpPass
        }
      });

      await transporter.sendMail({
        from: `Live Video Downloader Contact <${config.smtpUser}>`,
        to: recipientEmail,
        replyTo: submission.email,
        subject: `[Live Video Downloader ${submission.department.toUpperCase()}] New inquiry from ${submission.name}`,
        text: `You received a new inquiry on Live Video Downloader:\n\nName: ${submission.name}\nEmail: ${submission.email}\nTopic: ${submission.department}\nDate: ${submission.timestamp}\n\nMessage:\n${submission.message}`,
        html: `<h3>New Live Video Downloader Contact Inquiry</h3><p><strong>Name:</strong> ${submission.name}<br><strong>Email:</strong> <a href="mailto:${submission.email}">${submission.email}</a><br><strong>Department:</strong> ${submission.department}<br><strong>Date:</strong> ${submission.timestamp}</p><hr><p style="white-space: pre-wrap;">${submission.message}</p>`
      });
      emailSent = true;
      console.log(`[Contact Form] Email successfully dispatched to ${recipientEmail}`);
    } catch (err) {
      console.error('[Contact Form] SMTP dispatch failed:', err.message);
    }
  }

  return res.json({
    success: true,
    message: `Thank you, ${submission.name}! Your message has been received and routed to our team (${recipientEmail}). We will respond within 24–48 hours.`,
    recipient: recipientEmail,
    emailDispatched: emailSent
  });
});

// Trust & Legal Pages (SEO, Google E-E-A-T, DMCA Compliance)
app.get('/privacy', (req, res) => {
  res.sendFile('privacy.html', { root: publicDir });
});

app.get('/terms', (req, res) => {
  res.sendFile('terms.html', { root: publicDir });
});

app.get('/dmca', (req, res) => {
  res.sendFile('dmca.html', { root: publicDir });
});

app.get('/about', (req, res) => {
  res.sendFile('about.html', { root: publicDir });
});

app.get('/contact', (req, res) => {
  res.sendFile('contact.html', { root: publicDir });
});

app.get(['/robots.txt', '/robot.txt'], (req, res) => {
  res.type('text/plain');
  res.sendFile('robots.txt', { root: publicDir });
});

app.get(['/sitemap.xml', '/sitemap'], (req, res) => {
  res.type('application/xml');
  res.sendFile('sitemap.xml', { root: publicDir });
});

app.get('/sitemap.xsl', (req, res) => {
  res.type('text/xsl');
  res.sendFile('sitemap.xsl', { root: publicDir });
});

// Start auto-cleanup
FileCleaner.startCleanupInterval(5);

if (require.main === module) {
  app.listen(config.port, config.host, () => {
    console.log(`=======================================================`);
    console.log(`Stream Recorder Server running on http://${config.host}:${config.port}`);
    console.log(`Base URL: ${config.baseUrl}`);
    console.log(`Max Concurrent Jobs: ${config.maxConcurrentJobs}`);
    console.log(`Max Live Duration: ${config.maxRecordingSeconds}s`);
    console.log(`Auto Cleanup Retention: ${config.retentionMinutes}m`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
