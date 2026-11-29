const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PUBLIC_DIR = path.join(__dirname, '../public');

async function generateAssets() {
  console.log('Generating SEO Assets: og-image.png & apple-touch-icon.png...');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  // 1. Generate 180x180 Apple Touch Icon
  const page2 = await browser.newPage();
  await page2.setViewport({ width: 180, height: 180 });
  const iconHtml = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        width: 180px;
        height: 180px;
        background: linear-gradient(135deg, #0F766E 0%, #115E59 100%);
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 40px;
      }
      svg {
        width: 105px;
        height: 105px;
      }
    </style>
  </head>
  <body>
    <svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
      <polyline points="7 10 12 15 17 10"></polyline>
      <line x1="12" y1="15" x2="12" y2="3"></line>
    </svg>
  </body>
  </html>
  `;
  await page2.setContent(iconHtml, { waitUntil: 'load' });
  const iconPath = path.join(PUBLIC_DIR, 'apple-touch-icon.png');
  await page2.screenshot({ path: iconPath, type: 'png' });
  console.log(`✓ Saved Apple Touch Icon: ${iconPath}`);
  await page2.close();

  await browser.close();
  console.log('All SEO image assets created successfully!');
  process.exit(0);
}

generateAssets().catch(err => {
  console.error(err);
  process.exit(1);
});
