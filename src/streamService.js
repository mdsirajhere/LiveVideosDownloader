const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { isYouTubeUrl, maskProxyHost, youtubeArgs, youtubeAttempts, markYouTubeProxyResult, youtubeFailure, logYouTubeFailure, youtubeReplayFormatArgs } = require('./youtube');
const { inspectCache } = require('./inspectCache');

function buildFormatSpec(formatId) {
  if (!formatId || formatId === 'best') {
    return 'bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best/b/18';
  }
  if (formatId === 'audio_only' || formatId === '234' || formatId === '251' || formatId === '140') {
    return 'bestaudio/best/18';
  }
  const standardHeights = [144, 240, 360, 480, 504, 576, 720, 1080, 1440, 2160];
  const resMatch = formatId.match(/^(\d+)p$/i) || (standardHeights.includes(parseInt(formatId, 10)) ? [formatId, formatId] : null);
  if (resMatch) {
    const tier = parseInt(resMatch[1], 10);
    // Match exact tier first for portrait (width=tier, height>tier) or landscape (height=tier, width>=tier)
    const exactPortrait = `bestvideo[width=${tier}][height>${tier}]`;
    const exactLandscape = `bestvideo[height=${tier}][width>=?${tier}]`;
    const capPortrait = `bestvideo[width<=${tier}]`;
    const capLandscape = `bestvideo[height<=${tier}]`;
    return [
      `${exactPortrait}[vcodec^=avc1]+bestaudio[acodec^=mp4a]`,
      `${exactLandscape}[vcodec^=avc1]+bestaudio[acodec^=mp4a]`,
      `${exactPortrait}+bestaudio`,
      `${exactLandscape}+bestaudio`,
      `${capLandscape}[vcodec^=avc1]+bestaudio[acodec^=mp4a]`,
      `${capPortrait}+bestaudio`,
      `${capLandscape}+bestaudio`,
      `best[width=${tier}][height>${tier}]`,
      `best[height=${tier}][width>=?${tier}]`,
      `best[height<=${tier}]`,
      'best[ext=mp4]',
      'best',
      'b',
      '18'
    ].join('/');
  }
  return `${formatId}+bestaudio/${formatId}/bestvideo+bestaudio/best[ext=mp4]/best/b/18`;
}

function formatArgs(formatId, { isYouTube, audioOnly }) {
  if (audioOnly) return ['-f', 'bestaudio/best'];
  const youtubeFormat = isYouTube && youtubeReplayFormatArgs(formatId);
  return youtubeFormat || ['-f', buildFormatSpec(formatId)];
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

    const isYouTube = isYouTubeUrl(url);
    if (isYouTube) {
      args.push(...youtubeArgs());
    } else {
      args.push('--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    }

    // Comprehensive format selection ensuring audio is NEVER dropped:
    args.push(...(isLive ? ['-f', buildFormatSpec(formatId)] : formatArgs(formatId, { isYouTube, audioOnly })));

    if (path.isAbsolute(config.ffmpegPath)) {
      args.push('--ffmpeg-location', config.ffmpegPath);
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
  static async streamDirectReplay({ url, formatId, title, startTime, endTime, audioOnly, audioFormat, res, headOnly, onDownloadStart }) {
    const isAudioOnly = audioOnly === true || audioOnly === 'true' || audioOnly === '1' || formatId === 'audio_only';
    const isMp3 = isAudioOnly && (audioFormat === 'mp3' || !audioFormat || audioFormat === 'default');
    const ext = isAudioOnly ? (isMp3 ? 'mp3' : 'm4a') : 'mp4';
    const contentType = isAudioOnly ? (isMp3 ? 'audio/mpeg' : 'audio/mp4') : 'video/mp4';
    const clipSuffix = startTime || endTime
      ? `_clip_${(startTime || '00:00:00').replace(/:/g, '-')}_to_${(endTime || 'end').replace(/:/g, '-')}`
      : '';
    const filename = `${(title || 'stream_replay').replace(/[^a-zA-Z0-9_-]/g, '_')}${clipSuffix}.${ext}`;

    const setDownloadHeaders = () => {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.type(contentType);
      res.setHeader('Cache-Control', 'no-store');
      onDownloadStart?.();
    };
    if (headOnly) {
      setDownloadHeaders();
      return res.end();
    }

    const isYouTube = isYouTubeUrl(url);
    const isInstagram = (() => {
      try {
        const h = new URL(url).hostname.toLowerCase();
        return h === 'instagram.com' || h.endsWith('.instagram.com') || h === 'instagr.am';
      } catch {
        return false;
      }
    })();
    const selectors = formatArgs(formatId, { isYouTube, audioOnly: isAudioOnly });
    const igCookieArgs = isInstagram && config.instagramCookiesPath ? ['--cookies', config.instagramCookiesPath] : [];
    const cachedInspect = isYouTube
      ? inspectCache.get(url, {
          isProxyAvailable: (p) => !config.proxyPool?.isCooledDown?.(p)
        })
      : null;
    const strategies = isYouTube
      ? [
          ...(cachedInspect ? [{
            args: [
              '--ignore-config', '--no-js-runtimes',
              ...(cachedInspect.proxy ? ['--proxy', cachedInspect.proxy] : []),
              ...(cachedInspect.cookiesUsed && config.cookiesPath ? ['--cookies', config.cookiesPath] : []),
              '--load-info-json', '-'
            ],
            stdinPayload: cachedInspect.rawInfoJson,
            startupTimeout: 20000,
            proxy: cachedInspect.proxy,
            isCached: true
          }] : []),
          ...youtubeAttempts({ mode: 'download' })
        ]
      : [
          {
            args: ['--impersonate', 'chrome', ...igCookieArgs],
            startupTimeout: 12000,
            requireAudioFirst: Boolean(isInstagram && config.proxyUrl)
          },
          ...(isInstagram && config.proxyUrl
            ? [{ args: ['--impersonate', 'chrome', ...igCookieArgs, '--proxy', config.proxyUrl], startupTimeout: 15000 }]
            : []),
          { args: ['--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', ...igCookieArgs], startupTimeout: 12000 }
        ];

    const buildFfmpegArgs = (strictAudio) => {
      const args = ['-hide_banner', '-loglevel', 'error', '-abort_on', 'empty_output', '-i', 'pipe:0'];
      if (isAudioOnly) {
        args.push('-map', '0:a:0', '-vn');
      } else {
        args.push('-map', '0:v:0', '-map', strictAudio ? '0:a:0' : '0:a:0?', '-c:v', 'copy');
      }
      if (isMp3) {
        args.push('-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '0', '-write_xing', '0', '-f', 'mp3', 'pipe:1');
      } else {
        args.push('-c:a', 'aac', '-b:a', `${config.replayAudioBitrateKbps}k`, '-movflags', '+frag_keyframe+empty_moov+default_base_moof',
          '-frag_duration', '1000000', '-f', 'mp4', 'pipe:1');
      }
      return args;
    };

    let upstreamError = '';
    let configuredFailure;
    const downloadStart = Date.now();
    for (const { args: strategy, startupTimeout, requireAudioFirst, proxy, stdinPayload, isCached } of strategies) {
      if (res.destroyed) return;
      if (isYouTube && !isCached && upstreamError && Date.now() - downloadStart >= 75000) break;
      const attemptStart = Date.now();
      const args = [...strategy, '--no-playlist', '--socket-timeout', '10',
        '--retries', '0', '--extractor-retries', '0', ...selectors];
      if (!isAudioOnly) args.push('--merge-output-format', 'mkv');
      if (isYouTube) args.push('--downloader', 'ffmpeg', '--downloader-args', 'ffmpeg_o:-loglevel error -f matroska');
      if (startTime || endTime) args.push('--download-sections', `*${startTime || '00:00:00'}-${endTime || 'inf'}`);
      if (path.isAbsolute(config.ffmpegPath)) args.push('--ffmpeg-location', config.ffmpegPath);
      args.push('-o', '-');
      if (!isCached) args.push('--', url);

      const ffmpegArgs = buildFfmpegArgs(Boolean(requireAudioFirst));
      if (isYouTube && proxy) config.proxyPool?.markInFlight(proxy);
      const result = await streamMedia(args, ffmpegArgs, res, setDownloadHeaders, isMp3, startupTimeout, stdinPayload)
        .finally(() => { if (isYouTube && proxy) config.proxyPool?.releaseInFlight(proxy); });
      if (!isCached) upstreamError += result;
      if (res.headersSent || res.destroyed) {
        if (isYouTube && res.headersSent) {
          markYouTubeProxyResult(proxy, null);
          if (proxy || isCached) {
            console.log(`[YouTube download] ok${isCached ? ' (cached inspect)' : ''} via ${maskProxyHost(proxy)} (${Date.now() - attemptStart}ms)`);
          }
        }
        return;
      }
      if (isYouTube) {
        if (isCached) {
          inspectCache.delete(url);
          console.warn(`[YouTube download] cached inspect missed via ${maskProxyHost(proxy)} (${Date.now() - attemptStart}ms): ${youtubeFailure(result)}`);
          continue;
        }
        const failCode = youtubeFailure(result);
        markYouTubeProxyResult(proxy, failCode);
        if (strategy.includes('--cookies')) configuredFailure = failCode;
        logYouTubeFailure('download', strategy, result, { proxy, elapsedMs: Date.now() - attemptStart });
      }
    }

    if (isYouTube) {
      const code = configuredFailure === 'source_timeout' ? configuredFailure : youtubeFailure(upstreamError);
      const unavailable = code === 'source_unavailable' || code === 'quality_unavailable';
      const errors = {
        source_unavailable: 'This YouTube video is unavailable. Check that the link opens a public video.',
        quality_unavailable: 'This video does not have a downloadable stream at the selected quality. Choose another quality or Best available.',
        source_verification_required: 'YouTube requires verification before our server can download this video.',
        source_refused: 'YouTube refused the download request from our server. Try again later.',
        source_timeout: 'The media did not arrive before the server timed out. Try again shortly.',
        engine_configuration: 'The video download service is unavailable. Try again later.',
        extraction_failed: 'The server could not retrieve a playable stream from YouTube. Try again later.'
      };
      return res.status(unavailable ? 422 : 424).json({ code, error: errors[code] });
    }

    if (/sign in|confirm you|403|429|bot/i.test(upstreamError)) {
      return res.status(502).json({ error: 'The source refused the media request. Try again later or use another public video.' });
    }
    if (upstreamError.includes('startup timeout')) {
      return res.status(504).json({ error: 'The media took too long to start. Please try again.' });
    }
    return res.status(502).json({ error: 'The requested media could not be downloaded. Check the link and try again.' });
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


function streamMedia(args, ffmpegArgs, res, setDownloadHeaders, isMp3, startupTimeout, stdinPayload = null) {
  return new Promise((resolve) => {
    // yt-dlp can start its own FFmpeg process. Stop the whole process group when the client leaves.
    const detached = process.platform !== 'win32';
    const source = spawn(config.ytdlpPath, args, {
      detached,
      stdio: [stdinPayload ? 'pipe' : 'ignore', 'pipe', 'pipe']
    });
    if (stdinPayload && source.stdin) {
      source.stdin.on('error', (err) => {
        if (err.code !== 'EPIPE' && err.code !== 'ERR_STREAM_DESTROYED') finish(err.message);
      });
      source.stdin.end(stdinPayload);
    }
    const muxer = spawn(config.ffmpegPath, ffmpegArgs);
    const exitCodes = new Map();
    let pending = Buffer.alloc(0);
    let errors = '';
    let settled = false;
    const timer = setTimeout(() => finish('startup timeout'), startupTimeout);

    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      res.removeListener('close', cancel);
      if (error) {
        if (source.pid) {
          try {
            if (detached) process.kill(-source.pid, 'SIGKILL');
            else source.kill('SIGKILL');
          } catch {}
        }
        muxer.kill('SIGKILL');
        if (res.headersSent && !res.destroyed) res.destroy();
      } else {
        res.end();
      }
      resolve(error ? `${error}\n${errors}` : '');
    }

    function cancel() {
      finish('client disconnected');
    }

    res.once('close', cancel);
    for (const proc of [source, muxer]) {
      proc.stderr.on('data', chunk => { errors = (errors + chunk).slice(-8192); });
      proc.once('error', err => finish(err.message));
      proc.once('close', code => {
        exitCodes.set(proc, code);
        if (code !== 0) {
          // An upstream failure can reach the muxer before yt-dlp finishes writing its diagnostics.
          if (proc === source || exitCodes.has(source) || res.headersSent) finish('media process failed');
        } else if (exitCodes.size === 2) {
          finish(exitCodes.get(muxer) === 0 && res.headersSent ? null : 'no playable media received');
        }
      });
    }
    muxer.stdin.on('error', err => {
      if (err.code !== 'EPIPE' && err.code !== 'ERR_STREAM_DESTROYED') finish(err.message);
    });

    function startResponse(chunk) {
      if (settled) return;
      pending = Buffer.concat([pending, chunk]);
      // FFmpeg can emit an MP4 initialization header before it has received any media samples.
      if (!isMp3 && !pending.includes('moof')) {
        if (pending.length > 1024 * 1024) finish('no playable media received');
        return;
      }
      clearTimeout(timer);
      muxer.stdout.removeListener('data', startResponse);
      setDownloadHeaders();
      res.write(pending);
      pending = null;
      muxer.stdout.pipe(res, { end: false });
    }

    muxer.stdout.on('data', startResponse);
    source.stdout.pipe(muxer.stdin);
  });
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = StreamService;
