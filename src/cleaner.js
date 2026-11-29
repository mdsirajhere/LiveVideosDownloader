const fs = require('fs');
const path = require('path');
const config = require('./config');
const jobManager = require('./jobManager');

class FileCleaner {
  static startCleanupInterval(intervalMinutes = 5) {
    console.log(`[Cleaner] Auto-cleanup initialized (retention: ${config.retentionMinutes} minutes)`);
    
    // Run immediately on boot
    FileCleaner.cleanExpiredFiles();

    // Run periodically
    setInterval(() => {
      FileCleaner.cleanExpiredFiles();
    }, intervalMinutes * 60 * 1000);
  }

  static cleanExpiredFiles() {
    const now = Date.now();
    const maxAgeMs = config.retentionMinutes * 60 * 1000;

    // Check directory files
    try {
      if (!fs.existsSync(config.downloadDir)) return;

      const files = fs.readdirSync(config.downloadDir);
      for (const file of files) {
        if (file === 'jobs_store.json') continue;

        const filePath = path.join(config.downloadDir, file);
        try {
          const stats = fs.statSync(filePath);
          const ageMs = now - stats.mtimeMs;

          if (ageMs > maxAgeMs) {
            fs.unlinkSync(filePath);
            console.log(`[Cleaner] Deleted expired file: ${file} (age: ${Math.round(ageMs / 60000)} mins)`);
          }
        } catch (err) {
          console.warn(`[Cleaner] Error checking file ${file}:`, err.message);
        }
      }
    } catch (err) {
      console.error('[Cleaner] Error reading download directory:', err.message);
    }

    // Check job records
    for (const [jobId, job] of jobManager.jobs.entries()) {
      if (job.completedAt && (now - job.completedAt > maxAgeMs)) {
        console.log(`[Cleaner] Purging expired job record: ${jobId}`);
        jobManager.deleteJob(jobId);
      }
    }
  }
}

module.exports = FileCleaner;
