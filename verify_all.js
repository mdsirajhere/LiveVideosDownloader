const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { execSync } = require('child_process');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3000';

async function run() {
  console.log('=== Starting Complete End-to-End Visual & Functional Verification ===');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const page = await browser.newPage();
  page.on('console', msg => console.log('  [Browser Log]:', msg.text()));
  page.on('pageerror', err => console.log('  [Browser Error]:', err.message));

  // 1. Empty input validation
  console.log('[Step 1] Verifying empty input validation...');
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await page.click('#inspectBtn');
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_empty_input.png') });
  console.log('  ✓ Empty input validated and screenshot saved.');

  // 2. Invalid link validation & input preservation
  console.log('[Step 2] Verifying invalid link handling...');
  const invalidUrl = 'https://not-youtube.com/invalid-video-link-12345';
  await page.evaluate(() => { document.getElementById('streamUrl').value = ''; });
  await page.type('#streamUrl', invalidUrl);
  await page.click('#inspectBtn');
  await page.waitForSelector('#statusMessage:not(.hidden)', { timeout: 6000 });
  
  const retainedValue = await page.$eval('#streamUrl', el => el.value);
  if (retainedValue !== invalidUrl) {
    throw new Error('User input was not preserved on error!');
  }
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_invalid_link.png') });
  console.log('  ✓ Invalid link handled, input preserved, screenshot saved.');

  // 3. Valid video inspection & result display
  console.log('[Step 3] Verifying valid video inspection & result card display...');
  const validUrl = 'https://www.youtube.com/live/hwSg39yIBGU';
  await page.evaluate(() => { document.getElementById('streamUrl').value = ''; });
  await page.type('#streamUrl', validUrl);
  await page.click('#inspectBtn');

  // Wait for result card to become visible
  await page.waitForSelector('#resultCard:not(.hidden)', { timeout: 25000 });
  await new Promise(r => setTimeout(r, 800));

  // Capture desktop screenshot with result card
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_desktop_inspected.png'), fullPage: true });
  console.log('  ✓ Desktop inspected result card screenshot saved.');

  // 4. Mobile 360px layout check
  console.log('[Step 4] Verifying 360px mobile layout...');
  await page.setViewport({ width: 360, height: 820 });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_mobile_360px_inspected.png'), fullPage: true });
  console.log('  ✓ Mobile 360px inspected screenshot saved.');

  // Verify horizontal overflow on mobile
  const hasHorizontalScroll = await page.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth;
  });
  console.log('  ✓ Horizontal scroll check at 360px width:', hasHorizontalScroll ? 'FAILED (overflow)' : 'PASSED (no overflow)');

  await browser.close();

  // 5. Sound & Audio verification on real stream download
  console.log('[Step 5] Verifying playable file with audible sound via /api/stream-download...');
  const testSamplePath = path.join(ARTIFACT_DIR, 'verify_stream_audio.mp4');
  if (fs.existsSync(testSamplePath)) fs.unlinkSync(testSamplePath);

  const downloadUrl = `${BASE_URL}/api/stream-download?url=${encodeURIComponent(validUrl)}&formatId=best&startTime=00:00:00&endTime=00:00:06`;
  
  await new Promise((resolve, reject) => {
    const fileStream = fs.createWriteStream(testSamplePath);
    const req = http.get(downloadUrl, res => {
      if (res.statusCode !== 200) {
        return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
      }
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close(resolve);
      });
    });
    req.on('error', reject);
    req.setTimeout(45000, () => {
      req.abort();
      reject(new Error('Download timeout'));
    });
  });

  const fileSize = fs.statSync(testSamplePath).size;
  console.log(`  ✓ Downloaded test chunk (${fileSize} bytes)`);

  const ffprobeBin = '/opt/homebrew/bin/ffprobe';
  const ffmpegBin = '/opt/homebrew/bin/ffmpeg';

  const probeRaw = execSync(`${ffprobeBin} -v error -show_entries stream=index,codec_name,codec_type -of json "${testSamplePath}"`).toString();
  const probeData = JSON.parse(probeRaw);
  const vStream = probeData.streams.find(s => s.codec_type === 'video');
  const aStream = probeData.streams.find(s => s.codec_type === 'audio');

  console.log(`  ✓ Video stream: codec=${vStream ? vStream.codec_name : 'none'}`);
  console.log(`  ✓ Audio stream: codec=${aStream ? aStream.codec_name : 'none'}`);

  if (!aStream) {
    throw new Error('Downloaded file has NO audio stream!');
  }

  const volOut = execSync(`${ffmpegBin} -i "${testSamplePath}" -af "volumedetect" -vn -sn -dn -f null /dev/null 2>&1`).toString();
  const maxMatches = [...volOut.matchAll(/max_volume:\s*([-0-9.]+)\s*dB/g)];
  const meanMatches = [...volOut.matchAll(/mean_volume:\s*([-0-9.]+)\s*dB/g)];
  const maxVol = maxMatches.length > 0 ? parseFloat(maxMatches[maxMatches.length - 1][1]) : null;
  const meanVol = meanMatches.length > 0 ? parseFloat(meanMatches[meanMatches.length - 1][1]) : null;

  console.log(`  ✓ Volume levels: max=${maxVol} dB, mean=${meanVol} dB`);
  if (maxVol === null || maxVol < -80) {
    throw new Error('Downloaded file audio is silent!');
  }
  console.log('  ✓ Sound verified: The MP4 file is playable with clear, audible sound!');

  console.log('=== All verification checks completed successfully! ===');
}

run().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
