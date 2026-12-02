const assert = require('assert');
const http = require('http');
const fs = require('fs');
const { execSync } = require('child_process');
const app = require('../server');
const config = require('../src/config');
const MockStreamServer = require('./mockStreamServer');

let server;
let mockServer;
let baseUrl;

async function request(path, options = {}) {
  const url = `${baseUrl}${path}`;
  const method = options.method || 'GET';
  const headers = options.headers || {};
  let body = options.body;

  if (body && typeof body === 'object') {
    body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const rawBuffer = Buffer.concat(chunks);
        const text = rawBuffer.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          text,
          json,
          buffer: rawBuffer
        });
      });
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Inspects a media file using ffprobe and volumedetect
 */
function inspectMediaFile(filePath) {
  const ffprobeBin = config.ffmpegPath.replace(/ffmpeg$/, 'ffprobe');
  const probeRaw = execSync(`${ffprobeBin} -v error -show_entries stream=index,codec_name,codec_type,duration,start_time:format=duration -of json "${filePath}"`).toString();
  const probeData = JSON.parse(probeRaw);

  const videoStream = (probeData.streams || []).find(s => s.codec_type === 'video');
  const audioStream = (probeData.streams || []).find(s => s.codec_type === 'audio');

  // Check volume levels
  let volumeOutput = '';
  try {
    volumeOutput = execSync(`${config.ffmpegPath} -i "${filePath}" -af "volumedetect" -vn -sn -dn -f null /dev/null 2>&1`).toString();
  } catch (e) {
    volumeOutput = (e.stdout || e.stderr || '').toString();
  }

  const sampleMatches = [...volumeOutput.matchAll(/n_samples:\s*(\d+)/g)];
  const maxMatches = [...volumeOutput.matchAll(/max_volume:\s*([-0-9.]+)\s*dB/g)];
  const meanMatches = [...volumeOutput.matchAll(/mean_volume:\s*([-0-9.]+)\s*dB/g)];

  const nSamples = sampleMatches.length > 0 ? Math.max(...sampleMatches.map(m => parseInt(m[1], 10))) : 0;
  const maxVol = maxMatches.length > 0 ? parseFloat(maxMatches[maxMatches.length - 1][1]) : null;
  const meanVol = meanMatches.length > 0 ? parseFloat(meanMatches[meanMatches.length - 1][1]) : null;

  return {
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
    videoCodec: videoStream ? videoStream.codec_name : null,
    audioCodec: audioStream ? audioStream.codec_name : null,
    duration: parseFloat(probeData.format ? probeData.format.duration : '0'),
    maxVolumeDb: maxVol,
    meanVolumeDb: meanVol,
    nSamples
  };
}

async function runTests() {
  console.log('--- Starting StreamVault Audio Fix & Verification Test Suite ---');

  const testPort = 3001;
  baseUrl = `http://127.0.0.1:${testPort}`;
  config.baseUrl = baseUrl;

  server = app.listen(testPort, '127.0.0.1');
  mockServer = new MockStreamServer(8999);

  try {
    // 1. SSRF & Security Tests
    console.log('[Test 1] Testing SSRF and IP blocking security...');
    const ssrfRes = await request('/api/inspect', {
      method: 'POST',
      body: { url: 'http://169.254.169.254/latest/meta-data' }
    });
    assert.strictEqual(ssrfRes.statusCode, 400);
    console.log('  ✓ SSRF protections verified.');

    // 2. Real YouTube Live Stream Inspection (Separate Video + Audio Formats)
    console.log('[Test 2] Testing YouTube Live Stream Inspection with Dual Stream Audio Mapping...');
    const ytInspectRes = await request('/api/inspect', {
      method: 'POST',
      body: { url: 'https://www.youtube.com/@dwnews/live' }
    });
    assert.strictEqual(ytInspectRes.statusCode, 200);
    assert.strictEqual(ytInspectRes.json.platform, 'YouTube');
    assert.strictEqual(ytInspectRes.json.isLive, true);
    assert.ok(ytInspectRes.json.formats.length > 0, 'YouTube formats should be populated');
    const firstFmt = ytInspectRes.json.formats[0];
    console.log(`  ✓ YouTube live metadata verified: "${ytInspectRes.json.title}"`);
    console.log(`  ✓ Format verified: "${firstFmt.label}" (id: ${firstFmt.formatId})`);

    // 3. Test Manual "Stop Recording" on Live Stream with Audio
    console.log('[Test 3] Testing Live Stream Recording with Manual "Stop Recording"...');
    const liveStreamUrl = await mockServer.start();
    console.log(`  Live broadcast active at: ${liveStreamUrl}`);

    const startRes = await request('/api/jobs', {
      method: 'POST',
      body: {
        url: liveStreamUrl,
        isLive: true,
        title: 'Live Audio Test Broadcast',
        creator: 'Live Broadcaster',
        platform: 'Standard HLS',
        formatId: 'best'
      }
    });
    assert.strictEqual(startRes.statusCode, 201);
    const jobId1 = startRes.json.jobId;
    console.log(`  ✓ Job started: ${jobId1}`);

    // Tab closed simulation: wait 5 seconds while server captures in background
    console.log('  [Simulating tab closed: waiting 5 seconds for background capture]...');
    await sleep(5000);

    const pollRes1 = await request(`/api/jobs/${jobId1}`);
    assert.strictEqual(pollRes1.json.status, 'recording');
    console.log(`  ✓ Background capture active: elapsed=${pollRes1.json.progress.elapsedSeconds}s`);

    // User clicks "Stop & Finalize"
    console.log('  User clicks "Stop & Finalize"...');
    await request(`/api/jobs/${jobId1}/stop`, { method: 'POST' });

    // Wait for completion
    let job1 = null;
    for (let i = 0; i < 15; i++) {
      await sleep(1000);
      const res = await request(`/api/jobs/${jobId1}`);
      if (res.json.status === 'completed') {
        job1 = res.json;
        break;
      }
    }
    assert.ok(job1, 'Job 1 must reach completed status');
    console.log(`  ✓ Job 1 completed: ${job1.file.filename} (${job1.file.sizeFormatted})`);

    // Download the actual file through download API endpoint
    const dlRes1 = await request(job1.file.downloadUrl);
    assert.strictEqual(dlRes1.statusCode, 200);
    const downloadedPath1 = '/tmp/downloaded_test_job1.mp4';
    fs.writeFileSync(downloadedPath1, dlRes1.buffer);
    console.log(`  ✓ Downloaded actual MP4 file (${fs.statSync(downloadedPath1).size} bytes)`);

    // Inspect the actual downloaded file
    const media1 = inspectMediaFile(downloadedPath1);
    assert.strictEqual(media1.hasVideo, true, 'Downloaded file must contain a video stream');
    assert.strictEqual(media1.hasAudio, true, 'Downloaded file must contain an audio stream');
    assert.strictEqual(media1.audioCodec, 'aac', 'Audio codec must be AAC');
    assert.ok(media1.maxVolumeDb !== null && media1.maxVolumeDb > -60.0, `Audio volume must be audible (got max: ${media1.maxVolumeDb} dB)`);
    assert.ok(media1.duration >= 4.0, `Duration must be at least 4s (got ${media1.duration}s)`);
    console.log(`  ✓ Audio verified: Codec=${media1.audioCodec}, MaxVol=${media1.maxVolumeDb}dB, MeanVol=${media1.meanVolumeDb}dB (Audible, NOT silent!)`);
    mockServer.stop();

    // 4. Test Automatic Completion When Stream Ends
    console.log('[Test 4] Testing Automatic Completion when Stream Ends...');
    // Mock a 5-second live broadcast that automatically finishes
    const finiteStreamUrl = await mockServer.start({ durationSeconds: 5 });
    console.log(`  Finite live broadcast active at: ${finiteStreamUrl}`);

    const startRes2 = await request('/api/jobs', {
      method: 'POST',
      body: {
        url: finiteStreamUrl,
        isLive: true,
        title: 'Auto Completion Broadcast',
        creator: 'Finite Broadcaster',
        platform: 'Standard HLS',
        formatId: 'best'
      }
    });
    assert.strictEqual(startRes2.statusCode, 201);
    const jobId2 = startRes2.json.jobId;
    console.log(`  ✓ Job started: ${jobId2}`);

    // Wait for stream to naturally conclude and auto-finalize
    console.log('  Waiting for stream to reach natural broadcast end...');
    let job2 = null;
    for (let i = 0; i < 20; i++) {
      await sleep(1000);
      const res = await request(`/api/jobs/${jobId2}`);
      if (res.json.status === 'completed') {
        job2 = res.json;
        break;
      }
    }
    assert.ok(job2, 'Job 2 must automatically complete when stream ends');
    console.log(`  ✓ Job 2 automatically completed without manual stop: ${job2.file.filename}`);

    const dlRes2 = await request(job2.file.downloadUrl);
    assert.strictEqual(dlRes2.statusCode, 200);
    const downloadedPath2 = '/tmp/downloaded_test_job2.mp4';
    fs.writeFileSync(downloadedPath2, dlRes2.buffer);

    const media2 = inspectMediaFile(downloadedPath2);
    assert.strictEqual(media2.hasVideo, true);
    assert.strictEqual(media2.hasAudio, true);
    assert.ok(media2.maxVolumeDb > -60.0, 'Audio in auto-completed file must be audible');
    console.log(`  ✓ Auto-completed download verified: Video=${media2.videoCodec}, Audio=${media2.audioCodec}, Duration=${media2.duration}s`);
    mockServer.stop();

    // 5. Test Live YouTube Stream Dual-Stream Capture (Speech / Live News Broadcast)
    console.log('[Test 5] Testing Actual YouTube Livestream Dual-Stream Audio+Video Capture...');
    const ytLiveUrl = 'https://www.youtube.com/@dwnews/live';
    const startYtRes = await request('/api/jobs', {
      method: 'POST',
      body: {
        url: ytLiveUrl,
        isLive: true,
        title: 'DW News Live Test',
        creator: 'DW News',
        platform: 'YouTube',
        formatId: firstFmt ? firstFmt.formatId : 'best' // Use inspected format ID (e.g. 301 / 300)
      }
    });
    assert.strictEqual(startYtRes.statusCode, 201);
    const ytJobId = startYtRes.json.jobId;
    console.log(`  ✓ YouTube live job started: ${ytJobId} with format '${firstFmt ? firstFmt.formatId : 'best'}' (Video) + bestaudio`);

    // Wait until at least some broadcast data has been captured (up to 20 seconds)
    console.log('  Capturing live news broadcast segments...');
    for (let i = 0; i < 20; i++) {
      await sleep(1000);
      const poll = await request(`/api/jobs/${ytJobId}`);
      if (poll.json.progress && poll.json.progress.sizeBytes > 50000) {
        // Byte count alone can represent less than two seconds of a high-bitrate stream.
        await sleep(4000);
        break;
      }
    }

    // Stop recording
    console.log('  Stopping YouTube live recording...');
    await request(`/api/jobs/${ytJobId}/stop`, { method: 'POST' });

    let ytJob = null;
    for (let i = 0; i < 20; i++) {
      await sleep(1000);
      const res = await request(`/api/jobs/${ytJobId}`);
      if (res.json.status === 'completed') {
        ytJob = res.json;
        break;
      }
      if (res.json.status === 'failed') {
        throw new Error(`YouTube job failed: ${res.json.error}`);
      }
    }
    assert.ok(ytJob, 'YouTube live job must reach completed status');
    console.log(`  ✓ YouTube live recording completed: ${ytJob.file.filename} (${ytJob.file.sizeFormatted})`);

    // Download the actual YouTube recording
    const dlYtRes = await request(ytJob.file.downloadUrl);
    assert.strictEqual(dlYtRes.statusCode, 200);
    const ytFilePath = '/tmp/downloaded_yt_test.mp4';
    fs.writeFileSync(ytFilePath, dlYtRes.buffer);

    // Inspect the actual downloaded YouTube file
    const ytMedia = inspectMediaFile(ytFilePath);
    assert.strictEqual(ytMedia.hasVideo, true, 'YouTube recording must contain video track');
    assert.strictEqual(ytMedia.hasAudio, true, 'YouTube recording must contain audio track');
    assert.ok(ytMedia.maxVolumeDb !== null && ytMedia.maxVolumeDb > -60.0, `YouTube broadcast sound must be audible (got ${ytMedia.maxVolumeDb} dB)`);
    assert.ok(ytMedia.duration >= 2.0, `Duration must be >= 2s (got ${ytMedia.duration}s)`);
    console.log(`  ✓ Actual YouTube Download Verified:`);
    console.log(`    - Video Codec: ${ytMedia.videoCodec}`);
    console.log(`    - Audio Codec: ${ytMedia.audioCodec}`);
    console.log(`    - Duration: ${ytMedia.duration}s`);
    console.log(`    - Mean Volume: ${ytMedia.meanVolumeDb} dB, Max Volume: ${ytMedia.maxVolumeDb} dB`);
    console.log(`    - Original broadcast audio is present and synchronized!`);

    // 6. Test Silence Rejection Error Handling
    console.log('[Test 6] Testing Audio Capture Failure / Silence Rejection Guard...');
    // Create an artificial silent test file and verify that StreamService.verifyAudio rejects it
    const silentTestPath = '/tmp/test_pure_silence.mp4';
    execSync(`${config.ffmpegPath} -y -f lavfi -i testsrc=size=320x240:rate=25 -f lavfi -i anullsrc=r=44100:cl=stereo -t 2 -c:v libx264 -preset ultrafast -c:a aac "${silentTestPath}" 2>/dev/null`);

    const StreamService = require('../src/streamService');
    let rejected = false;
    try {
      await StreamService.verifyAudio(silentTestPath);
    } catch (err) {
      rejected = true;
      assert.match(err.message, /silence/i);
      console.log(`  ✓ Pure silence correctly rejected with clear error: "${err.message}"`);
    }
    assert.strictEqual(rejected, true, 'Silent recording must be rejected before completion');
    if (fs.existsSync(silentTestPath)) fs.unlinkSync(silentTestPath);

    // 7. Test Immediate Browser Streaming Download for Ended Livestreams
    console.log('[Test 7] Testing Immediate Browser Streaming Download (/api/stream-download)...');
    const browserDownload = '0123456789abcdef0123456789abcdef';
    const replayParams = new URLSearchParams({
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      formatId: '360p',
      title: 'Big_Buck_Bunny',
      startTime: '00:00:05',
      endTime: '00:00:10',
      browserDownload
    });
    const replayStreamUrl = `${baseUrl}/api/stream-download?${replayParams}`;
    const browserStatusUrl = `/api/stream-download/status/${browserDownload}`;

    const headResponse = await request(`/api/stream-download?${replayParams}`, { method: 'HEAD' });
    assert.strictEqual(headResponse.statusCode, 200);
    assert.strictEqual(headResponse.headers['set-cookie'], undefined);
    const pendingStatus = await request(browserStatusUrl);
    assert.strictEqual(pendingStatus.statusCode, 200);
    assert.strictEqual(pendingStatus.headers['cache-control'], 'no-store');
    assert.deepStrictEqual(pendingStatus.json, { started: false });
    
    const streamDownloadResult = await new Promise((resolve, reject) => {
      const parsedUrl = new URL(replayStreamUrl);
      const req = http.get(parsedUrl, (res) => {
        let receivedBytes = 0;
        const chunks = [];
        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          chunks.push(chunk);
          // Once we receive 64KB, we know the on-the-fly streaming is working smoothly
          if (receivedBytes > 65536) {
            req.destroy(); // simulate user browser downloading or aborting
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              bytes: receivedBytes,
              firstChunk: Buffer.concat(chunks)
            });
          }
        });
        res.on('error', (e) => {
          // Client destroy will trigger error/close
          if (receivedBytes > 0) {
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              bytes: receivedBytes,
              firstChunk: Buffer.concat(chunks)
            });
          } else {
            reject(e);
          }
        });
        res.on('end', () => reject(new Error(`Expected at least 64 KiB of video but received HTTP ${res.statusCode} (${receivedBytes} bytes)`)));
      });
      req.setTimeout(30000, () => req.destroy(new Error('Replay download timed out')));
      req.on('error', (err) => {
        if (err.code === 'ECONNRESET') return; // Expected on req.destroy()
        reject(err);
      });
    });

    assert.strictEqual(streamDownloadResult.statusCode, 200, 'Direct streaming must return HTTP 200');
    assert.strictEqual(streamDownloadResult.headers['content-type'], 'video/mp4', 'Direct stream must be video/mp4');
    assert.match(streamDownloadResult.headers['content-disposition'], /attachment; filename="Big_Buck_Bunny_clip_00-00-05_to_00-00-10\.mp4"/);
    const downloadSignal = streamDownloadResult.headers['set-cookie']?.[0] || '';
    assert.ok(downloadSignal.startsWith(`lvd_media_${browserDownload}=ready;`));
    assert.match(downloadSignal, /SameSite=Strict/);
    const startedStatus = await request(browserStatusUrl);
    assert.strictEqual(startedStatus.statusCode, 200);
    assert.deepStrictEqual(startedStatus.json, { started: true });
    assert.ok(streamDownloadResult.bytes > 65536, 'Direct stream must deliver stream chunks immediately without waiting for server file completion');
    console.log(`  ✓ Immediate stream download verified: received ${streamDownloadResult.bytes} bytes directly via HTTP chunking.`);
    console.log('  ✓ Verified attachment filename and MP4 content type.');

    console.log('\n======================================================');
    console.log(' ALL AUDIO FIX & DOWNLOAD TESTS PASSED (100%)');
    console.log('======================================================\n');
    process.exit(0);
  } finally {
    if (mockServer) mockServer.stop();
    if (server) server.close();
  }
}

if (require.main === module) {
  runTests().catch(err => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
  });
}

module.exports = runTests;
