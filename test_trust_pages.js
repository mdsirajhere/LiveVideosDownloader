const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function run() {
  console.log('=== Capturing Visual Verification Screenshots for Trust Pages ===');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const page = await browser.newPage();

  // 1. Homepage desktop with new Nav & Footer
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'trust_homepage_desktop.png'), fullPage: true });
  console.log('✓ Captured trust_homepage_desktop.png');

  // 2. Privacy Policy Desktop
  await page.goto('http://localhost:3000/privacy', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'privacy_policy_desktop.png'), fullPage: true });
  console.log('✓ Captured privacy_policy_desktop.png');

  // 3. Privacy Policy Mobile (360px)
  await page.setViewport({ width: 360, height: 740 });
  await page.goto('http://localhost:3000/privacy', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'privacy_policy_mobile.png'), fullPage: true });
  console.log('✓ Captured privacy_policy_mobile.png');

  // 4. Terms of Service Desktop
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto('http://localhost:3000/terms', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'terms_of_service_desktop.png'), fullPage: true });
  console.log('✓ Captured terms_of_service_desktop.png');

  // 5. DMCA / Copyright Policy Desktop
  await page.goto('http://localhost:3000/dmca', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'dmca_policy_desktop.png'), fullPage: true });
  console.log('✓ Captured dmca_policy_desktop.png');

  // 6. About Us Desktop
  await page.goto('http://localhost:3000/about', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'about_us_desktop.png'), fullPage: true });
  console.log('✓ Captured about_us_desktop.png');

  // 7. Contact Us Desktop & Form Submission Test
  await page.goto('http://localhost:3000/contact', { waitUntil: 'networkidle0' });
  await page.type('#contactName', 'Jane Doe');
  await page.type('#contactEmail', 'jane@example.com');
  await page.type('#contactMessage', 'Hello, testing the contact form feedback for Google trust validation.');
  await page.click('#contactSubmitBtn');
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'contact_us_form_submitted.png'), fullPage: true });
  console.log('✓ Captured contact_us_form_submitted.png');

  // 8. Contact Us Mobile (360px)
  await page.setViewport({ width: 360, height: 740 });
  await page.goto('http://localhost:3000/contact', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'contact_us_mobile.png'), fullPage: true });
  console.log('✓ Captured contact_us_mobile.png');

  await browser.close();
  console.log('=== All trust page visual screenshots captured successfully! ===');
}

run().catch(err => {
  console.error('Test run failed:', err);
  process.exit(1);
});
