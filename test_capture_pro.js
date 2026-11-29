const puppeteer = require('puppeteer-core');
const path = require('path');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

(async () => {
  console.log('Launching Chrome with puppeteer-core...');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1100, deviceScaleFactor: 2 });

  console.log('Navigating to http://localhost:3000...');
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });

  // 1. Capture Dark theme inspected stream
  console.log('Inspecting YouTube stream https://www.youtube.com/live/hwSg39yIBGU...');
  await page.type('#streamUrl', 'https://www.youtube.com/live/hwSg39yIBGU');
  await page.click('#inspectBtn');

  // Wait for streamCard to appear
  await page.waitForFunction(() => {
    const card = document.getElementById('streamCard');
    return card && !card.classList.contains('hidden');
  }, { timeout: 45000 });

  console.log('Stream inspected! Opening trimmer and checking quality dropdown...');
  // Toggle the trimmer checkbox via eval
  await page.evaluate(() => {
    const t = document.getElementById('trimToggle');
    if (t) {
      t.checked = true;
      t.dispatchEvent(new Event('change'));
    }
  });
  await new Promise(r => setTimeout(r, 600));

  const darkPath = path.join(ARTIFACT_DIR, 'streamvault_pro_dark.png');
  await page.screenshot({ path: darkPath, fullPage: false });
  console.log('Saved dark screenshot to:', darkPath);

  // 2. Switch to Light theme
  console.log('Switching to Light theme...');
  await page.click('button[data-theme-val="light"]');
  await new Promise(r => setTimeout(r, 600));

  const lightPath = path.join(ARTIFACT_DIR, 'streamvault_pro_light.png');
  await page.screenshot({ path: lightPath, fullPage: false });
  console.log('Saved light screenshot to:', lightPath);

  // 3. Open History drawer
  console.log('Opening History drawer...');
  await page.click('#historyToggleBtn');
  await new Promise(r => setTimeout(r, 600));

  const historyPath = path.join(ARTIFACT_DIR, 'streamvault_history_drawer.png');
  await page.screenshot({ path: historyPath, fullPage: false });
  console.log('Saved history drawer screenshot to:', historyPath);

  await browser.close();
  console.log('All screenshots captured successfully!');
})().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
