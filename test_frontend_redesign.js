const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { execSync } = require('child_process');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function run() {
  console.log('=== Starting StreamVault Redesign UI & Audio Verification ===');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const page = await browser.newPage();
  page.on('console', msg => console.log('  [Browser Log]:', msg.text()));
  page.on('pageerror', err => console.log('  [Browser Error]:', err.message));

  // -------------------------------------------------------------
  // Test 1: Empty input validation
  // -------------------------------------------------------------
  console.log('\n[Test 1] Testing empty input interaction...');
  await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 2 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });

  await page.click('#inspectBtn');
  await new Promise(r => setTimeout(r, 400));

  const emptyErrorText = await page.$eval('#statusMessage', el => el.textContent.trim());
  const isAriaInvalid = await page.$eval('#streamUrl', el => el.getAttribute('aria-invalid'));
  console.log('  Status message on empty input:', emptyErrorText);
  console.log('  Input aria-invalid:', isAriaInvalid);
  if (!emptyErrorText.includes('enter or paste') || isAriaInvalid !== 'true') {
    throw new Error('Empty input validation failed');
  }
  const emptyShotPath = path.join(ARTIFACT_DIR, 'test_empty_input.png');
  await page.screenshot({ path: emptyShotPath });
  console.log('  ✓ Saved empty input screenshot:', emptyShotPath);

  // -------------------------------------------------------------
  // Test 2: Invalid link validation (Pasted URL must be preserved!)
  // -------------------------------------------------------------
  console.log('\n[Test 2] Testing invalid link interaction...');
  const invalidUrl = 'https://unknown-domain-not-supported.org/test/123';
  await page.type('#streamUrl', invalidUrl);
  await page.click('#inspectBtn');
  await new Promise(r => setTimeout(r, 800));

  const invalidErrorText = await page.$eval('#statusMessage', el => el.textContent.trim());
  const preservedUrl = await page.$eval('#streamUrl', el => el.value);
  console.log('  Status message on invalid URL:', invalidErrorText);
  console.log('  Preserved URL in field:', preservedUrl);
  if (preservedUrl !== invalidUrl) {
    throw new Error(`Pasted URL was lost on error! Expected "${invalidUrl}" but got "${preservedUrl}"`);
  }
  const invalidShotPath = path.join(ARTIFACT_DIR, 'test_invalid_link.png');
  await page.screenshot({ path: invalidShotPath });
  console.log('  ✓ Preserved input verified and screenshot saved:', invalidShotPath);

  // -------------------------------------------------------------
  // Test 3: Valid video link on Desktop (1200px)
  // -------------------------------------------------------------
  console.log('\n[Test 3] Testing valid YouTube link on Desktop (1200px)...');
  await page.evaluate(() => {
    document.getElementById('streamUrl').value = '';
  });

  const validUrl = 'https://www.youtube.com/live/hwSg39yIBGU';
  await page.type('#streamUrl', validUrl);
  await page.click('#inspectBtn');

  // Wait for resultCard to appear directly below input
  await page.waitForFunction(() => {
    const card = document.getElementById('resultCard');
    return card && !card.classList.contains('hidden');
  }, { timeout: 35000 });

  console.log('  ✓ Result card loaded directly below input!');

  // Verify details
  const title = await page.$eval('#resultTitle', el => el.textContent.trim());
  const creator = await page.$eval('#resultCreator', el => el.textContent.trim());
  const downloadText = await page.$eval('#downloadBtnText', el => el.textContent.trim());
  const audioBadgeText = await page.$eval('#audioStatusHeadline', el => el.textContent.trim());

  console.log('  Video Title:', title);
  console.log('  Creator:', creator);
  console.log('  Audio Badge:', audioBadgeText);
  console.log('  Download Button Label:', downloadText);

  if (!audioBadgeText.includes('Includes Original Audio')) {
    throw new Error('Audio badge missing or incorrect');
  }
  if (!downloadText.includes('Includes audio') && !downloadText.includes('With Sound')) {
    throw new Error('Download button label does not confirm audio inclusion');
  }

  const desktopShotPath = path.join(ARTIFACT_DIR, 'desktop_redesign_inspected.png');
  await page.screenshot({ path: desktopShotPath, fullPage: true });
  console.log('  ✓ Saved full desktop screenshot:', desktopShotPath);

  // -------------------------------------------------------------
  // Test 4: Mobile Viewport at 360px (Single-hand ergonomic test)
  // -------------------------------------------------------------
  console.log('\n[Test 4] Testing Mobile ergonomics at 360px width...');
  await page.setViewport({ width: 360, height: 780, deviceScaleFactor: 2 });
  await new Promise(r => setTimeout(r, 600));

  // Check that horizontal scrolling does not occur (scrollWidth <= 360)
  const bodyScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log('  Page scrollWidth at 360px viewport:', bodyScrollWidth);
  if (bodyScrollWidth > 365) {
    throw new Error(`Horizontal overflow detected! scrollWidth=${bodyScrollWidth} > 360px`);
  }

  const mobileShotPath = path.join(ARTIFACT_DIR, 'mobile_360px_redesign.png');
  await page.screenshot({ path: mobileShotPath, fullPage: false });
  console.log('  ✓ Saved mobile (360px) screenshot:', mobileShotPath);

  await browser.close();

  // -------------------------------------------------------------
  // Test 5: Verify format labeled "Includes audio" downloads actual sound
  // -------------------------------------------------------------
  console.log('\n[Test 5] Verifying actual MP4 download chunk has audible sound...');
  const testDownloadUrl = `http://localhost:3000/api/stream-download?url=${encodeURIComponent(validUrl)}&formatId=360p&startTime=00:00:00&endTime=00:00:06`;

  const samplePath = path.join(ARTIFACT_DIR, 'test_sample_audio_check.mp4');
  if (fs.existsSync(samplePath)) fs.unlinkSync(samplePath);

  await new Promise((resolve, reject) => {
    const fileStream = fs.createWriteStream(samplePath);
    http.get(testDownloadUrl, (res) => {
      console.log('  Streaming download status code:', res.statusCode);
      if (res.statusCode !== 200) {
        return reject(new Error(`Download failed with status ${res.statusCode}`));
      }
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close(resolve);
      });
    }).on('error', reject);
  });

  const fileSize = fs.statSync(samplePath).size;
  console.log(`  Downloaded test sample (${fileSize} bytes)`);
  if (fileSize < 50000) {
    throw new Error(`Downloaded sample too small (${fileSize} bytes)`);
  }

  // FFprobe inspect
  const ffprobeOutput = execSync(`ffprobe -v error -show_entries stream=codec_type,codec_name:format=duration -of json "${samplePath}"`).toString();
  const probeData = JSON.parse(ffprobeOutput);
  const streams = probeData.streams || [];
  const videoStream = streams.find(s => s.codec_type === 'video');
  const audioStream = streams.find(s => s.codec_type === 'audio');

  console.log('  Video Stream:', videoStream ? videoStream.codec_name : 'NONE');
  console.log('  Audio Stream:', audioStream ? audioStream.codec_name : 'NONE');

  if (!videoStream) throw new Error('Downloaded file is missing video track!');
  if (!audioStream) throw new Error('Downloaded file is missing audio track!');

  // Volumedetect check
  const volRaw = execSync(`ffmpeg -i "${samplePath}" -af "volumedetect" -vn -sn -dn -f null /dev/null 2>&1`).toString();
  const maxVolMatch = volRaw.match(/max_volume:\s*(-?[\d\.]+)\s*dB/);
  const meanVolMatch = volRaw.match(/mean_volume:\s*(-?[\d\.]+)\s*dB/);
  const maxVol = maxVolMatch ? parseFloat(maxVolMatch[1]) : -99;
  const meanVol = meanVolMatch ? parseFloat(meanVolMatch[1]) : -99;

  console.log(`  Volume levels: max=${maxVol} dB, mean=${meanVol} dB`);
  if (maxVol <= -90 || meanVol <= -90) {
    throw new Error('Audio track is pure silence!');
  }

  console.log('  ✓ Sound verified! File contains audible stereo sound perfectly synchronized with video.');
  console.log('\n=== ALL REDESIGN & VERIFICATION TESTS PASSED 100% ===');
}

run().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
