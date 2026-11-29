const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3000';

async function run() {
  console.log('=== Starting Full Content Multilingual Verification ===\n');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  const page = await browser.newPage();
  page.on('pageerror', err => console.log('  [Browser Error]:', err.message));

  let passed = 0;
  let total = 0;

  function assert(desc, condition) {
    total++;
    if (condition) {
      console.log(`  ✓ PASS: ${desc}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${desc}`);
    }
  }

  try {
    // -------------------------------------------------------------
    // Test 1: About Us in Spanish (es)
    // -------------------------------------------------------------
    console.log('[Test 1] Verifying full content translation on About Us (/about)...');
    await page.setViewport({ width: 1200, height: 900 });
    await page.goto(`${BASE_URL}/about`, { waitUntil: 'networkidle2' });

    // Switch to Spanish
    await page.select('.site-header .lang-select', 'es');
    await new Promise(r => setTimeout(r, 200));

    const aboutTitle = await page.$eval('[data-i18n="about_title"]', el => el.textContent.trim());
    const aboutWhySec = await page.$eval('[data-i18n-html="about_sec_why"]', el => el.textContent.trim());
    const aboutFact1Title = await page.$eval('[data-i18n="about_fact1_title"]', el => el.textContent.trim());
    const aboutPrincSec = await page.$eval('[data-i18n-html="about_sec_principles"]', el => el.textContent.trim());

    assert('About title translated to Spanish', aboutTitle.includes('Nuestra Misión'));
    assert('About section "Why" translated to Spanish', aboutWhySec.includes('Por qué creamos Live Video Downloader'));
    assert('About Fact 1 title translated to Spanish', aboutFact1Title.includes('Fusión de audio en tiempo real'));
    assert('About Principles section translated to Spanish', aboutPrincSec.includes('Nuestros principios fundamentales'));

    // -------------------------------------------------------------
    // Test 2: Contact Us & FAQ in Japanese (ja)
    // -------------------------------------------------------------
    console.log('\n[Test 2] Verifying full content translation on Contact & FAQ (/contact)...');
    await page.goto(`${BASE_URL}/contact`, { waitUntil: 'networkidle2' });
    await page.select('.site-header .lang-select', 'ja');
    await new Promise(r => setTimeout(r, 200));

    const contactTitle = await page.$eval('[data-i18n="contact_title"]', el => el.textContent.trim());
    const formTitle = await page.$eval('[data-i18n="contact_form_title"]', el => el.textContent.trim());
    const nameLabel = await page.$eval('[data-i18n="form_label_name"]', el => el.textContent.trim());
    const faqHeading = await page.$eval('[data-i18n="faq_h2"]', el => el.textContent.trim());
    const faqQ1 = await page.$eval('[data-i18n="faq_q1"]', el => el.textContent.trim());
    const submitBtn = await page.$eval('#contactSubmitBtn span', el => el.textContent.trim());

    assert('Contact title translated to Japanese', contactTitle.includes('ヘルプ＆サポートセンター'));
    assert('Form heading translated to Japanese', formTitle.includes('お問い合わせフォーム'));
    assert('Name field label translated to Japanese', nameLabel === 'お名前');
    assert('FAQ heading translated to Japanese', faqHeading.includes('よくある質問'));
    assert('FAQ question 1 translated to Japanese', faqQ1.includes('なぜ他サイトで無音になる動画でもLive Video Downloaderなら音声が出るのですか？'));
    assert('Submit button label translated to Japanese', submitBtn === 'メッセージを送信する');

    // -------------------------------------------------------------
    // Test 3: Privacy Policy in Hindi (hi)
    // -------------------------------------------------------------
    console.log('\n[Test 3] Verifying full content translation on Privacy Policy (/privacy)...');
    await page.goto(`${BASE_URL}/privacy`, { waitUntil: 'networkidle2' });
    await page.select('.site-header .lang-select', 'hi');
    await new Promise(r => setTimeout(r, 200));

    const privTitle = await page.$eval('[data-i18n="privacy_title"]', el => el.textContent.trim());
    const privSec1 = await page.$eval('[data-i18n-html="privacy_sec_1"]', el => el.textContent.trim());
    const privSec2 = await page.$eval('[data-i18n-html="privacy_sec_2"]', el => el.textContent.trim());
    const privSec6 = await page.$eval('[data-i18n-html="privacy_sec_6"]', el => el.textContent.trim());

    assert('Privacy title translated to Hindi', privTitle.includes('गोपनीयता नीति'));
    assert('Privacy Section 1 translated to Hindi', privSec1.includes('1. परिचय और अवलोकन'));
    assert('Privacy Section 2 translated to Hindi', privSec2.includes('2. जानकारी जो हम एकत्र नहीं करते'));
    assert('Privacy Section 6 (GDPR) translated to Hindi', privSec6.includes('6. यूरोपीय गोपनीयता अधिकार'));

    const hiPrivacyShot = path.join(ARTIFACT_DIR, 'multilingual_hindi_privacy_desktop.png');
    await page.screenshot({ path: hiPrivacyShot, fullPage: false });
    console.log(`  Saved screenshot: ${hiPrivacyShot}`);

    // -------------------------------------------------------------
    // Test 4: Terms of Service in Arabic (ar) with RTL
    // -------------------------------------------------------------
    console.log('\n[Test 4] Verifying full content translation on Terms of Service (/terms) in Arabic (RTL)...');
    await page.goto(`${BASE_URL}/terms`, { waitUntil: 'networkidle2' });
    await page.select('.site-header .lang-select', 'ar');
    await new Promise(r => setTimeout(r, 200));

    const termsTitle = await page.$eval('[data-i18n="terms_title"]', el => el.textContent.trim());
    const termsSec1 = await page.$eval('[data-i18n-html="terms_sec_1"]', el => el.textContent.trim());
    const termsSec3 = await page.$eval('[data-i18n-html="terms_sec_3"]', el => el.textContent.trim());
    const termsDir = await page.$eval('html', el => el.getAttribute('dir'));

    assert('Terms title translated to Arabic', termsTitle.includes('شروط الخدمة'));
    assert('Terms Section 1 translated to Arabic', termsSec1.includes('1. قبول الشروط'));
    assert('Terms Section 3 translated to Arabic', termsSec3.includes('3. الاستخدام الشخصي المصرح به'));
    assert('RTL direction applied to Arabic Terms page', termsDir === 'rtl');

    const arTermsShot = path.join(ARTIFACT_DIR, 'multilingual_arabic_terms_rtl.png');
    await page.screenshot({ path: arTermsShot, fullPage: false });
    console.log(`  Saved screenshot: ${arTermsShot}`);

    // -------------------------------------------------------------
    // Test 5: DMCA Policy in French (fr)
    // -------------------------------------------------------------
    console.log('\n[Test 5] Verifying full content translation on DMCA Policy (/dmca)...');
    await page.goto(`${BASE_URL}/dmca`, { waitUntil: 'networkidle2' });
    await page.select('.site-header .lang-select', 'fr');
    await new Promise(r => setTimeout(r, 200));

    const dmcaTitle = await page.$eval('[data-i18n="dmca_title"]', el => el.textContent.trim());
    const dmcaSec1 = await page.$eval('[data-i18n-html="dmca_sec_1"]', el => el.textContent.trim());
    const dmcaSec3 = await page.$eval('[data-i18n-html="dmca_sec_3"]', el => el.textContent.trim());
    const dmcaSec5 = await page.$eval('[data-i18n-html="dmca_sec_5"]', el => el.textContent.trim());

    assert('DMCA title translated to French', dmcaTitle.includes('Politique DMCA'));
    assert('DMCA Section 1 translated to French', dmcaSec1.includes('1. Déclaration de principe'));
    assert('DMCA Section 3 translated to French', dmcaSec3.includes('3. Agent désigné pour le droit d\'auteur'));
    assert('DMCA Section 5 translated to French', dmcaSec5.includes('5. Liste noire d\'URL et mesures prises'));

    // Reset back to English
    await page.select('.site-header .lang-select', 'en');
    await new Promise(r => setTimeout(r, 200));

    console.log(`\n=== Verification Complete: ${passed}/${total} assertions passed ===`);
  } catch (err) {
    console.error('Fatal error during test run:', err);
  } finally {
    await browser.close();
  }

  if (passed !== total) {
    process.exit(1);
  }
}

run();
