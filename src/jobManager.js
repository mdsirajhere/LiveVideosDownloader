const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const StreamService = require('./streamService');
const { generateDownloadToken } = require('./security');

const DB_FILE = path.join(config.downloadDir, 'jobs_store.json');

class JobManager {
  constructor() {
    this.jobs = new Map();
    this.activeHandles = new Map();
    this.loadStore();
  }

  loadStore() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const data = JSON.parse(raw);
        for (const [id, job] of Object.entries(data)) {
          // If a job was left in recording or downloading when server shut down, mark as interrupted
          if (job.status === 'recording' || job.status === 'downloading') {
            job.status = 'interrupted';
            job.error = 'Server restarted while job was running';
          }
          this.jobs.set(id, job);
        }
      }
    } catch (err) {
      console.warn('Could not load jobs store:', err.message);
    }
  }

  saveStore() {
    try {
      const obj = {};
      for (const [id, job] of this.jobs.entries()) {
        obj[id] = { ...job };
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.warn('Could not save jobs store:', err.message);
    }
  }

  getActiveCount() {
    let count = 0;
    for (const job of this.jobs.values()) {
      if (job.status === 'recording' || job.status === 'downloading') {
        count++;
      }
    }
    return count;
  }

  createJob({ url, isLive, formatId, title, creator, thumbnail, platform, scheduledDuration, startTime, endTime, audioOnly, audioFormat }) {
    if (this.getActiveCount() >= config.maxConcurrentJobs) {
      throw new Error(`Server is at capacity (max ${config.maxConcurrentJobs} concurrent jobs). Please try again shortly.`);
    }

    const jobId = uuidv4();
    const job = {
      id: jobId,
      url,
      platform,
      title: title || 'Broadcast',
      creator: creator || 'Creator',
      thumbnail: thumbnail || '',
      isLive: Boolean(isLive),
      formatId: formatId || 'best',
      scheduledDuration: scheduledDuration || null,
      startTime: startTime || null,
      endTime: endTime || null,
      audioOnly: Boolean(audioOnly),
      audioFormat: audioFormat || null,
      status: 'queued',
      createdAt: Date.now(),
      startedAt: null,
      completedAt: null,
      progress: {
        elapsedSeconds: 0,
        sizeBytes: 0,
        sizeFormatted: '0 B'
      },
      file: null,
      error: null
    };

    this.jobs.set(jobId, job);
    this.saveStore();
    return job;
  }

  startJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Job not found');

    job.status = job.isLive ? 'recording' : 'downloading';
    job.startedAt = Date.now();
    this.saveStore();

    const handle = StreamService.startJob({
      jobId,
      url: job.url,
      isLive: job.isLive,
      formatId: job.formatId,
      scheduledDuration: job.scheduledDuration,
      trimStart: job.startTime,
      trimEnd: job.endTime,
      audioOnly: job.audioOnly,
      audioFormat: job.audioFormat,
      onProgress: (progress) => {
        job.progress = progress;
        // Don't saveStore on every tick for disk performance, only in memory
      },
      onComplete: ({ filename, filePath, sizeBytes, sizeFormatted, durationSeconds }) => {
        job.status = 'completed';
        job.completedAt = Date.now();
        this.activeHandles.delete(jobId);

        // Generate download token valid for configured minutes
        const { token, expiresAt } = generateDownloadToken(jobId, filename);
        job.file = {
          filename,
          filePath,
          sizeBytes,
          sizeFormatted,
          durationSeconds,
          downloadUrl: `/api/download/${jobId}?token=${token}`,
          expiresAt
        };

        this.saveStore();
      },
      onError: (err) => {
        console.error(`[Job ${jobId}] Error:`, err.message);
        job.status = 'failed';
        job.error = err.message;
        job.completedAt = Date.now();
        this.activeHandles.delete(jobId);
        this.saveStore();
      }
    });

    this.activeHandles.set(jobId, handle);
    return job;
  }

  stopJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Job not found');

    const handle = this.activeHandles.get(jobId);
    if (handle) {
      job.status = 'finalizing';
      handle.stop();
      return { success: true, message: 'Stopping recording and finalizing video...' };
    }

    return { success: false, message: 'Job is not running' };
  }

  getJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return null;

    // Refresh download token if expired or about to expire but file still exists
    if (job.status === 'completed' && job.file) {
      if (Date.now() >= job.file.expiresAt) {
        // Re-generate if retention period is not exceeded
        const fileAgeMinutes = (Date.now() - job.completedAt) / (60 * 1000);
        if (fileAgeMinutes < config.retentionMinutes) {
          const { token, expiresAt } = generateDownloadToken(jobId, job.file.filename);
          job.file.downloadUrl = `/api/download/${jobId}?token=${token}`;
          job.file.expiresAt = expiresAt;
          this.saveStore();
        }
      }
    }

    return job;
  }

  deleteJob(jobId) {
    const job = this.jobs.get(jobId);
    if (job) {
      if (job.file && fs.existsSync(job.file.filePath)) {
        try { fs.unlinkSync(job.file.filePath); } catch {}
      }
      this.jobs.delete(jobId);
      this.saveStore();
    }
  }
}

module.exports = new JobManager();
