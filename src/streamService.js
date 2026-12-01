const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { resolveYouTubeViaInvidious } = require('./youtubeFallback');

function buildFormatSpec(formatId) {
  if (!formatId || formatId === 'best') {
    return 'bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best/b/18';
  }
  if (formatId === 'audio_only' || formatId === '234' || formatId === '251' || formatId === '140') {
    return 'bestaudio/best/18';
  }
  const standardHeights = [144, 240, 360, 480, 720, 1080, 1440, 2160];
  const resMatch = formatId.match(/^(\d+)p$/i) || (standardHeights.includes(parseInt(formatId, 10)) ? [formatId, formatId] : null);
  if (resMatch) {
    const tier = parseInt(resMatch[1], 10);
    return `bestvideo[height<=${tier}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=${tier}]+bestaudio/best[height<=${tier}]/best[ext=mp4]/best/b/18`;
  }
  return `${formatId}+bestaudio/${formatId}/bestvideo+bestaudio/best[ext=mp4]/best/b/18`;
}

class StreamService {
  /**
   * Starts a live stream recording or replay download in the background.
   */
  static startJob({ jobId, url, isLive, formatId, scheduledDuration, trimStart, trimEnd, audioOnly, audioFormat, onProgress, onComplete, onError }) {
    const rawFilename = `job_${jobId}_raw.mp4`;
    const finalFilename = `stream_${jobId}.mp4`;
    const rawPath = path.join(config.downloadDir, rawFilename);
    const finalPath = path.join(config.downloadDir, finalFilename);

    let childProcess = null;
    let isTerminating = false;
    let timer = null;
    let progressInterval = null;
    let jobStartTime = Date.now();

    // Prepare yt-dlp arguments
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-part', // Write directly so chunks are immediately accessible
      '--output', rawPath,
      '--newline'
    ];

    if (url.includes('youtube.com') || url.includes('youtu.be')) {
      if (config.nodePath) args.push('--js-runtimes', `node:${config.nodePath}`);
      if (config.cookiesPath) {
        args.push('--cookies', config.cookiesPath);
        args.push('--extractor-args', 'youtube:player_client=web,mweb,tv');
      } else {
        args.push('--extractor-args', 'youtube:player_client=mweb,tv,android');
      }
    } else {
      args.push('--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    }

    // Comprehensive format selection ensuring audio is NEVER dropped:
    const formatSpec = buildFormatSpec(formatId);
    args.push('-f', formatSpec);

    if (config.ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(config.ffmpegPath));
    }

    if (isLive) {
      args.push('--hls-use-mpegts'); // ensures resilient chunk capturing without corruption
    }

    args.push(url);

    try {
      const ffmpegDir = config.ffmpegPath ? path.dirname(config.ffmpegPath) : '/opt/homebrew/bin';
      childProcess = spawn(config.ytdlpPath, args, {
        env: {
          ...process.env,
          PATH: `${ffmpegDir}:${process.env.PATH || ''}`
        }
      });
      childProcess.on('error', (err) => {
        onError(err);
      });
    } catch (err) {
      return onError(err);
    }

    const findRawFiles = () => {
      const prefix = `job_${jobId}_raw`;
      if (!fs.existsSync(config.downloadDir)) return [];
      return fs.readdirSync(config.downloadDir)
        .filter(f => f.startsWith(prefix))
        .map(f => path.join(config.downloadDir, f));
    };

    // Monitor file size on disk periodically
    progressInterval = setInterval(() => {
      try {
        let sizeBytes = 0;
        const currentRaw = findRawFiles();
        for (const f of currentRaw) {
          try {
            sizeBytes += fs.statSync(f).size;
          } catch {}
        }
        const elapsedSeconds = Math.floor((Date.now() - jobStartTime) / 1000);
        onProgress({
          elapsedSeconds,
          sizeBytes,
          sizeFormatted: formatBytes(sizeBytes)
        });
      } catch {}
    }, 1500);

    // Limit maximum recording duration or honor user's scheduled duration
    const durationLimit = (scheduledDuration && scheduledDuration > 0)
      ? scheduledDuration
      : (isLive && config.maxRecordingSeconds > 0 ? config.maxRecordingSeconds : 0);

    if (durationLimit > 0) {
      timer = setTimeout(() => {
        console.log(`[Job ${jobId}] Duration limit reached (${durationLimit}s). Stopping.`);
        stopProcess();
      }, durationLimit * 1000);
    }

    let stderrBuffer = '';

    childProcess.stdout.on('data', () => {});
    childProcess.stderr.on('data', (data) => {
      stderrBuffer += data.toString();
    });

    childProcess.on('close', async (code) => {
      cleanupTimers();

      // Find all raw file parts generated for this job
      let rawFiles = findRawFiles();

      // If any part ends with .part, rename it to remove .part if possible
      rawFiles = rawFiles.map(filePath => {
        if (filePath.endsWith('.part')) {
          const cleanPath = filePath.slice(0, -5);
          try {
            if (fs.existsSync(cleanPath)) fs.unlinkSync(cleanPath);
            fs.renameSync(filePath, cleanPath);
            return cleanPath;
          } catch {
            return filePath;
          }
        }
        return filePath;
      }).filter(f => fs.existsSync(f) && fs.statSync(f).size > 0);

      if (rawFiles.length === 0) {
        findRawFiles().forEach(f => {
          try { fs.unlinkSync(f); } catch {}
        });
        return onError(new Error(`Recording failed with code ${code}: ${stderrBuffer.trim() || 'No media data received'}`));
      }

      // Finalize the video: run ffmpeg remux preserving video + audio and setting faststart moov atom
      try {
        await StreamService.finalizeMp4(rawFiles, finalPath, { trimStart, trimEnd, audioOnly, audioFormat });
        rawFiles.forEach(f => {
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
        });

        // Verify audio integrity before marking job complete
        const audioStats = await StreamService.verifyAudio(finalPath);
        console.log(`[Job ${jobId}] Audio verified: codec=${audioStats.codec}, maxVol=${audioStats.maxVolumeDb}dB, meanVol=${audioStats.meanVolumeDb}dB`);

        const finalStat = fs.statSync(finalPath);
        onComplete({
          filename: finalFilename,
          filePath: finalPath,
          sizeBytes: finalStat.size,
          sizeFormatted: formatBytes(finalStat.size),
          durationSeconds: Math.floor((Date.now() - jobStartTime) / 1000),
          audio: audioStats
        });
      } catch (err) {
        console.error(`[Job ${jobId}] Finalization/Audio validation error:`, err.message);
        // Clean up unverified or failed final file
        if (fs.existsSync(finalPath)) {
          fs.unlinkSync(finalPath);
        }
        rawFiles.forEach(f => {
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
        });
        onError(err);
      }
    });

    childProcess.on('error', (err) => {
      cleanupTimers();
      onError(err);
    });

    function cleanupTimers() {
      if (timer) clearTimeout(timer);
      if (progressInterval) clearInterval(progressInterval);
    }

    function stopProcess() {
      if (isTerminating) return;
      isTerminating = true;
      if (childProcess && !childProcess.killed) {
        // Send SIGINT so yt-dlp closes chunks gracefully
        childProcess.kill('SIGINT');
        // Fallback force kill after 6 seconds if not closed
        setTimeout(() => {
          if (childProcess && !childProcess.killed) {
            childProcess.kill('SIGKILL');
          }
        }, 6000);
      }
    }

    return {
      stop: stopProcess,
      process: childProcess
    };
  }

  /**
   * Direct streaming download for ended livestreams / replays / VODs.
   * Supports custom start/end time trimming and audio-only MP3/M4A extraction.
   * Pipes media on-the-fly directly to Express HTTP response without saving to server disk.
   */
  static async streamDirectReplay({ url, formatId, title, startTime, endTime, audioOnly, audioFormat, res, req }) {
    const formatSpec = buildFormatSpec(formatId);
    const isAudioOnly = audioOnly === true || audioOnly === 'true' || audioOnly === '1' || formatId === 'audio_only';
    const isMp3 = isAudioOnly && (audioFormat === 'mp3' || !audioFormat || audioFormat === 'default');
    const ext = isAudioOnly ? (isMp3 ? 'mp3' : 'm4a') : 'mp4';
    const contentType = isAudioOnly ? (isMp3 ? 'audio/mpeg' : 'audio/mp4') : 'video/mp4';

    let trimmedTitle = (title || 'stream_replay').replace(/[^a-zA-Z0-9_\-]/g, '_');
    if (startTime || endTime) {
      const startTag = (startTime || '00-00-00').replace(/:/g, '-');
      const endTag = (endTime || 'end').replace(/:/g, '-');
      trimmedTitle += `_clip_${startTag}_to_${endTag}`;
    }
    const safeTitle = encodeURIComponent(`${trimmedTitle}.${ext}`);

    // If HEAD request, respond immediately so client pre-check succeeds without downloading full body
    if (req.method === 'HEAD') {
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}"; filename*=UTF-8''${safeTitle}`);
      return res.status(200).end();
    }

    let activeYtdlp = null;
    let activeFfmpeg = null;
    let clientClosed = false;

    const killActive = () => {
      if (activeYtdlp && !activeYtdlp.killed) {
        try { activeYtdlp.kill('SIGKILL'); } catch {}
      }
      if (activeFfmpeg && !activeFfmpeg.killed) {
        try { activeFfmpeg.kill('SIGKILL'); } catch {}
      }
    };

    req.on('close', () => {
      clientClosed = true;
      if (!res.writableEnded) {
        killActive();
      }
    });

    const isYouTube = url.includes('youtube.com') || url.includes('youtu.be');
    const ffmpegDir = config.ffmpegPath ? path.dirname(config.ffmpegPath) : '/opt/homebrew/bin';
    const spawnEnv = {
      ...process.env,
      PATH: `${ffmpegDir}:${process.env.PATH || ''}`
    };

    // Helper: stream directly from Invidious proxied URLs via FFmpeg
    const tryInvidiousStream = async () => {
      try {
        console.log(`[DirectReplay] Trying Invidious free relay for ${url}`);
        const inv = await resolveYouTubeViaInvidious(url, formatId, isAudioOnly);
        if (!inv) return false;
        console.log(`[DirectReplay] Invidious resolved via ${inv.instance} (mode=${inv.mode})`);

        return await new Promise((resolveStream) => {
          if (clientClosed || res.headersSent || res.writableEnded) return resolveStream(false);
          const ffmpegArgs = ['-y'];
          const addInput = (inputUrl) => {
            ffmpegArgs.push(
              '-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
              '-reconnect', '1',
              '-reconnect_streamed', '1',
              '-reconnect_delay_max', '5'
            );
            if (startTime) ffmpegArgs.push('-ss', startTime);
            ffmpegArgs.push('-i', inputUrl);
          };

          if (inv.mode === 'audio') {
            addInput(inv.audioUrl);
            if (endTime) ffmpegArgs.push('-to', endTime);
            ffmpegArgs.push('-vn');
            if (isMp3) {
              ffmpegArgs.push('-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', 'pipe:1');
            } else {
              ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
            }
          } else if (inv.mode === 'dual') {
            addInput(inv.videoUrl);
            addInput(inv.audioUrl);
            if (endTime) ffmpegArgs.push('-to', endTime);
            ffmpegArgs.push('-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
          } else {
            addInput(inv.videoUrl);
            if (endTime) ffmpegArgs.push('-to', endTime);
            ffmpegArgs.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
          }

          const ffmpegProc = spawn(config.ffmpegPath, ffmpegArgs, { env: spawnEnv });
          activeFfmpeg = ffmpegProc;

          let headersSent = false;
          let errText = '';

          ffmpegProc.stderr.on('data', (d) => { errText += d.toString(); });
          ffmpegProc.stdout.on('data', (chunk) => {
            if (clientClosed) return;
            if (!headersSent) {
              headersSent = true;
              res.setHeader('Content-Type', contentType);
              res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}"; filename*=UTF-8''${safeTitle}`);
            }
            res.write(chunk);
          });
          ffmpegProc.on('error', () => {
            if (!headersSent) resolveStream(false);
          });
          ffmpegProc.on('close', (code) => {
            if (headersSent) {
              if (!res.writableEnded) res.end();
              resolveStream(true);
            } else {
              console.warn(`[DirectReplay] Invidious FFmpeg failed (code=${code}):`, errText.slice(0, 200));
              resolveStream(false);
            }
          });
        });
      } catch (err) {
        console.warn('[DirectReplay] Invidious error:', err.message);
        return false;
      }
    };

    if (isYouTube && !config.proxyUrl) {
      const ok = await tryInvidiousStream();
      if (ok || clientClosed || res.headersSent || res.writableEnded) return;
    }

    const strategies = [];
    if (isYouTube) {
      if (config.cookiesPath) {
        strategies.push({ name: 'yt-cookies-web', useCookies: true, extractorArgs: 'youtube:player_client=web,mweb,tv' });
      }
      strategies.push({ name: 'yt-pot-mweb', useCookies: false, extractorArgs: 'youtube:player_client=mweb,android' });
    } else {
      // Non-YouTube: try curl_cffi browser impersonation first, then standard User-Agent fallback
      strategies.push({ name: 'impersonate-chrome', impersonate: true });
      strategies.push({ name: 'standard-ua', impersonate: false });
    }

    const runStrategy = (idx) => {
      if (clientClosed || res.headersSent || res.writableEnded) return;
      if (idx >= strategies.length) {
        res.setHeader('Content-Type', 'application/json');
        const msg = lastErr.includes('bot') || lastErr.includes('Sign in')
          ? 'YouTube Cloud Bot Check: YouTube is requiring fresh session verification for this server IP. Please update YOUTUBE_COOKIES in Render Environment variables.'
          : 'Stream extraction error: ' + (lastErr.trim() || 'All download strategies failed.');
        return res.status(502).json({ error: msg });
      }

      const strat = strategies[idx];
      const ytdlpArgs = [
        '--no-playlist',
        '--no-warnings'
      ];

      if (isYouTube) {
        if (config.proxyUrl) ytdlpArgs.push('--proxy', config.proxyUrl);
        if (config.nodePath) ytdlpArgs.push('--js-runtimes', `node:${config.nodePath}`);
        if (strat.useCookies && config.cookiesPath) ytdlpArgs.push('--cookies', config.cookiesPath);
        if (strat.extractorArgs) ytdlpArgs.push('--extractor-args', strat.extractorArgs);
      } else if (strat.impersonate) {
        ytdlpArgs.push('--impersonate', 'chrome');
      } else {
        ytdlpArgs.push('--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
      }

      ytdlpArgs.push('-f', isAudioOnly ? 'bestaudio/best/18' : formatSpec);
      if (!isAudioOnly) {
        // mkv supports streaming merged video+audio to stdout cleanly for ffmpeg remuxing
        ytdlpArgs.push('--merge-output-format', 'mkv');
      }
      if (startTime || endTime) {
        ytdlpArgs.push('--download-sections', `*${startTime || '00:00:00'}-${endTime || 'inf'}`);
      }
      if (config.ffmpegPath) {
        ytdlpArgs.push('--ffmpeg-location', path.dirname(config.ffmpegPath));
      }
      ytdlpArgs.push('-o', '-');
      ytdlpArgs.push(url);

      // Remux/transcode yt-dlp stdout via FFmpeg into universally playable fragmented MP4 or MP3/M4A
      const ffmpegArgs = ['-y', '-i', 'pipe:0'];
      if (isAudioOnly) {
        ffmpegArgs.push('-vn');
        if (isMp3) {
          ffmpegArgs.push('-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', 'pipe:1');
        } else {
          ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
        }
      } else {
        ffmpegArgs.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1');
      }

      console.log(`[DirectReplay] Trying strategy ${strat.name} for ${url}`);
      const ytdlpProc = spawn(config.ytdlpPath, ytdlpArgs, { env: spawnEnv });
      const ffmpegProc = spawn(config.ffmpegPath, ffmpegArgs, { env: spawnEnv });
      activeYtdlp = ytdlpProc;
      activeFfmpeg = ffmpegProc;

      let headersSent = false;
      let errBuf = '';
      let ffmpegErr = '';
      let advanced = false;

      // Prevent hanging past Cloudflare's 30s edge timeout before first byte arrives
      const firstByteTimer = setTimeout(() => {
        if (!headersSent && !advanced && !clientClosed) {
          errBuf += ' Upstream stream timeout.';
          tryNext();
        }
      }, 12000);

      const tryNext = () => {
        clearTimeout(firstByteTimer);
        if (advanced || headersSent || clientClosed || res.headersSent) return;
        advanced = true;
        if (errBuf.trim()) lastErr = errBuf.trim();
        else if (ffmpegErr.trim()) lastErr = ffmpegErr.trim();
        killActive();
        runStrategy(idx + 1);
      };

      ytdlpProc.stdout.pipe(ffmpegProc.stdin);
      ffmpegProc.stdin.on('error', () => {});
      ytdlpProc.stdout.on('error', () => {});

      ytdlpProc.stderr.on('data', (d) => { errBuf += d.toString(); });
      ffmpegProc.stderr.on('data', (d) => { ffmpegErr += d.toString(); });

      ffmpegProc.stdout.on('data', (chunk) => {
        if (clientClosed) return;
        if (!headersSent) {
          clearTimeout(firstByteTimer);
          headersSent = true;
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}"; filename*=UTF-8''${safeTitle}`);
        }
        res.write(chunk);
      });

      ytdlpProc.on('error', (err) => {
        errBuf += err.message;
        tryNext();
      });

      ffmpegProc.on('error', (err) => {
        ffmpegErr += err.message;
        tryNext();
      });

      ffmpegProc.on('close', (code) => {
        if (headersSent) {
          if (!res.writableEnded) res.end();
        } else {
          console.warn(`[DirectReplay] Strategy ${strat.name} failed (ffmpeg code=${code}):`, errBuf.slice(0, 300));
          tryNext();
        }
      });
    };

    let lastErr = '';
    runStrategy(0);
  }

  /**
   * Finalizes an MP4 with ffmpeg (+faststart) explicitly mapping all video and audio streams
   * without re-encoding to preserve original broadcast quality.
   * Supports trimming (options.trimStart, options.trimEnd) and audio-only extraction.
   */
  static finalizeMp4(inputPaths, outputPath, options = {}) {
    if (!Array.isArray(inputPaths)) {
      inputPaths = [inputPaths];
    }
    const ffprobePath = config.ffmpegPath.replace(/ffmpeg$/, 'ffprobe');

    return new Promise((resolve, reject) => {
      const args = ['-y'];
      inputPaths.forEach(p => {
        args.push('-i', p);
      });

      if (options.trimStart) args.push('-ss', options.trimStart);
      if (options.trimEnd) args.push('-to', options.trimEnd);

      if (options.audioOnly) {
        if (options.audioFormat === 'mp3') {
          args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '320k');
        } else {
          args.push('-vn', '-c:a', 'aac', '-b:a', '256k');
        }
      } else {
        if (inputPaths.length === 1) {
          args.push('-map', '0:v?', '-map', '0:a?');
        } else {
          let videoIdx = 0;
          let audioIdx = 1;
          for (let i = 0; i < inputPaths.length; i++) {
            try {
              const probe = spawnSync(ffprobePath, [
                '-v', 'error',
                '-show_entries', 'stream=codec_type',
                '-of', 'csv=p=0',
                inputPaths[i]
              ]);
              const out = probe.stdout ? probe.stdout.toString() : '';
              if (out.includes('video')) videoIdx = i;
              if (out.includes('audio')) audioIdx = i;
            } catch {}
          }
          args.push('-map', `${videoIdx}:v?`, '-map', `${audioIdx}:a?`);
        }

        args.push(
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-strict', '-2',
          '-movflags', '+faststart'
        );
      }

      args.push(outputPath);

      const proc = spawn(config.ffmpegPath, args);
      let errStr = '';
      proc.on('error', (err) => {
        reject(new Error(`Failed to spawn FFmpeg: ${err.message}`));
      });
      proc.stderr.on('data', (d) => { errStr += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(`FFmpeg remux failed (${code}): ${errStr}`));
        }
      });
      proc.on('error', reject);
    });
  }

  /**
   * Verifies that the produced file contains a valid, audible audio stream.
   * Rejects files with missing audio tracks or digital silence.
   */
  static async verifyAudio(filePath, options = {}) {
    const ffprobePath = config.ffmpegPath.replace(/ffmpeg$/, 'ffprobe');
    const probeArgs = [
      '-v', 'error',
      '-show_entries', 'stream=codec_name,codec_type,channels,sample_rate:format=duration',
      '-of', 'json',
      filePath
    ];

    const probeResult = await new Promise((resolve, reject) => {
      const proc = spawn(ffprobePath, probeArgs);
      let out = '';
      let err = '';
      proc.on('error', (e) => reject(new Error(`Failed to spawn ffprobe: ${e.message}`)));
      proc.stdout.on('data', (d) => { out += d.toString(); });
      proc.stderr.on('data', (d) => { err += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0) {
          try {
            resolve(JSON.parse(out));
          } catch (e) {
            reject(new Error('Failed to parse ffprobe json: ' + e.message));
          }
        } else {
          reject(new Error(`ffprobe failed (${code}): ${err}`));
        }
      });
      proc.on('error', reject);
    });

    const audioStreams = (probeResult.streams || []).filter(s => s.codec_type === 'audio');
    if (audioStreams.length === 0) {
      if (options.allowSilent) {
        return { isSilent: true, notice: 'No audio in source', codec: 'none', maxVolumeDb: null, meanVolumeDb: null };
      }
      throw new Error('Audio track missing: The recorded livestream file does not contain an audio stream.');
    }

    // Check volume levels to guarantee original sound was recorded and is not silence
    const ffmpegArgs = [
      '-i', filePath,
      '-af', 'volumedetect',
      '-vn', '-sn', '-dn',
      '-f', 'null',
      '/dev/null'
    ];

    const volumeInfo = await new Promise((resolve, reject) => {
      const proc = spawn(config.ffmpegPath, ffmpegArgs);
      let errStr = '';
      proc.on('error', (e) => reject(new Error(`Failed to spawn FFmpeg: ${e.message}`)));
      proc.stderr.on('data', (d) => { errStr += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0) {
          resolve(errStr);
        } else {
          resolve(errStr);
        }
      });
      proc.on('error', reject);
    });

    const sampleMatches = [...volumeInfo.matchAll(/n_samples:\s*(\d+)/g)];
    const maxMatches = [...volumeInfo.matchAll(/max_volume:\s*([-0-9.]+)\s*dB/g)];
    const meanMatches = [...volumeInfo.matchAll(/mean_volume:\s*([-0-9.]+)\s*dB/g)];

    const nSamples = sampleMatches.length > 0 ? Math.max(...sampleMatches.map(m => parseInt(m[1], 10))) : 0;
    const maxVol = maxMatches.length > 0 ? parseFloat(maxMatches[maxMatches.length - 1][1]) : null;
    const meanVol = meanMatches.length > 0 ? parseFloat(meanMatches[meanMatches.length - 1][1]) : null;

    if (nSamples === 0) {
      if (options.allowSilent) {
        return { isSilent: true, notice: 'No audio in source', codec: audioStreams[0].codec_name, maxVolumeDb: null, meanVolumeDb: null };
      }
      throw new Error('Audio track is empty: 0 audio samples were decoded from the broadcast.');
    }

    // Reject pure digital silence (typically -91.0 dB or -inf)
    if (maxVol !== null && maxVol <= -85.0 && meanVol !== null && meanVol <= -85.0) {
      if (options.allowSilent) {
        return { isSilent: true, notice: 'No audio in source', codec: audioStreams[0].codec_name, maxVolumeDb: maxVol, meanVolumeDb: meanVol };
      }
      throw new Error(`Audio track contains only silence (max: ${maxVol} dB, mean: ${meanVol} dB). Original broadcast sound was not captured.`);
    }

    return {
      codec: audioStreams[0].codec_name,
      channels: audioStreams[0].channels,
      sampleRate: audioStreams[0].sample_rate,
      maxVolumeDb: maxVol,
      meanVolumeDb: meanVol
    };
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = StreamService;
