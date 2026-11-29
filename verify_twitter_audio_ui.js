const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3000';

async function run() {
  console.log('Testing Twitter audio detection UI in Chromium browser...');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2' });

  const twitterUrl = 'https://twitter.com/BrooklynNets/status/1349794411333394432';
  await page.type('#streamUrl', twitterUrl);
  await page.click('#inspectBtn');

  // Wait for resultCard to appear
  await page.waitForFunction(() => {
    const card = document.getElementById('resultCard');
    return card && !card.classList.contains('hidden');
  }, { timeout: 30000 });

  // Get displayed values
  const audioBadgeText = await page.$eval('#audioStatusHeadline', el => el.textContent.trim());
  const audioDescText = await page.$eval('#audioStatusDescription', el => el.textContent.trim());
  const downloadBtnText = await page.$eval('#downloadBtnText', el => el.textContent.trim());
  const titleText = await page.$eval('#resultTitle', el => el.textContent.trim());
  const platformText = await page.$eval('#resultPlatformPill', el => el.textContent.trim());

  console.log('Results:');
  console.log('  Platform Tag:', platformText);
  console.log('  Title:', titleText);
  console.log('  Audio Badge:', audioBadgeText);
  console.log('  Audio Desc:', audioDescText);
  console.log('  Download Button Label:', downloadBtnText);

  if (!audioBadgeText.includes('Includes Original Audio')) {
    throw new Error(`Audio status badge incorrect! Expected "✓ Includes Original Audio", got: "${audioBadgeText}"`);
  }
  if (!downloadBtnText.includes('With Sound')) {
    throw new Error(`Download button label incorrect! Expected "With Sound", got: "${downloadBtnText}"`);
  }

  const screenshotPath = path.join(ARTIFACT_DIR, 'twitter_fixed_audio_ui.png');
  await page.screenshot({ path: screenshotPath, fullPage: false });
  console.log('✓ Visual proof screenshot saved to:', screenshotPath);

  // Also test 360px mobile viewport
  await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true });
  await new Promise(r => setTimeout(r, 600));
  const mobileShotPath = path.join(ARTIFACT_DIR, 'twitter_fixed_audio_mobile.png');
  await page.screenshot({ path: mobileShotPath, fullPage: false });
  console.log('✓ Mobile 360px screenshot saved to:', mobileShotPath);

  await browser.close();
  console.log('=== Twitter Audio UI Verification Passed 100% ===');
}

run().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
