const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3000';

async function run() {
  console.log('=== Starting Multilingual (i18n) Verification Suite ===\n');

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
    // Test 1: Language Switcher on Homepage (Desktop)
    // -------------------------------------------------------------
    console.log('[Test 1] Verifying language picker and initial English defaults on Desktop...');
    await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 2 });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

    const headerSelectExists = await page.$('.site-header .lang-select') !== null;
    const footerSelectExists = await page.$('.site-footer .lang-select') !== null;
    assert('Header language selector exists', headerSelectExists);
    assert('Footer language selector exists', footerSelectExists);

    const initialHeroTitle = await page.$eval('[data-i18n="hero_title"]', el => el.textContent.trim());
    assert('Default English hero title is loaded', initialHeroTitle.includes('Download video with sound'));

    // -------------------------------------------------------------
    // Test 2: Switching to Spanish (es)
    // -------------------------------------------------------------
    console.log('\n[Test 2] Switching language to Spanish (es)...');
    await page.select('.site-header .lang-select', 'es');
    await new Promise(r => setTimeout(r, 200));

    const esHeroTitle = await page.$eval('[data-i18n="hero_title"]', el => el.textContent.trim());
    const esGetVideoBtn = await page.$eval('#inspectBtnText', el => el.textContent.trim());
    const esFooterTrust = await page.$eval('[data-i18n="footer_trust_legal"]', el => el.textContent.trim());
    const esHtmlLang = await page.$eval('html', el => el.getAttribute('lang'));
    const esStorage = await page.evaluate(() => localStorage.getItem('streamvault_lang'));

    assert('Spanish hero title updated', esHeroTitle.includes('Descarga videos con sonido'));
    assert('Spanish button text updated', esGetVideoBtn === 'Obtener video');
    assert('Spanish footer heading updated', esFooterTrust === 'Confianza y Legal');
    assert('HTML lang attribute set to "es"', esHtmlLang === 'es');
    assert('Preference persisted in localStorage as "es"', esStorage === 'es');

    // -------------------------------------------------------------
    // Test 3: Switching to Hindi (hi)
    // -------------------------------------------------------------
    console.log('\n[Test 3] Switching language to Hindi (hi)...');
    await page.select('.site-header .lang-select', 'hi');
    await new Promise(r => setTimeout(r, 200));

    const hiHeroTitle = await page.$eval('[data-i18n="hero_title"]', el => el.textContent.trim());
    const hiGetVideoBtn = await page.$eval('#inspectBtnText', el => el.textContent.trim());
    assert('Hindi hero title updated', hiHeroTitle.includes('आवाज़ के साथ वीडियो'));
    assert('Hindi button text updated', hiGetVideoBtn === 'वीडियो प्राप्त करें');

    // -------------------------------------------------------------
    // Test 4: Switching to Arabic (ar) with RTL Support
    // -------------------------------------------------------------
    console.log('\n[Test 4] Switching language to Arabic (ar) and verifying RTL layout...');
    await page.select('.site-header .lang-select', 'ar');
    await new Promise(r => setTimeout(r, 200));

    const arHeroTitle = await page.$eval('[data-i18n="hero_title"]', el => el.textContent.trim());
    const arHtmlDir = await page.$eval('html', el => el.getAttribute('dir'));
    const arGetVideoBtn = await page.$eval('#inspectBtnText', el => el.textContent.trim());

    assert('Arabic hero title updated', arHeroTitle.includes('تحميل الفيديو مع الصوت'));
    assert('Arabic dir="rtl" applied to <html>', arHtmlDir === 'rtl');
    assert('Arabic button text updated', arGetVideoBtn === 'جلب الفيديو');

    const arScreenshotPath = path.join(ARTIFACT_DIR, 'multilingual_arabic_rtl_desktop.png');
    await page.screenshot({ path: arScreenshotPath, fullPage: false });
    console.log(`  Saved screenshot: ${arScreenshotPath}`);

    // -------------------------------------------------------------
    // Test 5: Switching to Japanese (ja) & Mobile 360px Viewport
    // -------------------------------------------------------------
    console.log('\n[Test 5] Switching to Japanese (ja) on Mobile (360px)...');
    await page.setViewport({ width: 360, height: 740, deviceScaleFactor: 2, isMobile: true });
    await page.select('.site-header .lang-select', 'ja');
    await new Promise(r => setTimeout(r, 200));

    const jaHtmlDir = await page.$eval('html', el => el.getAttribute('dir'));
    const jaHeroTitle = await page.$eval('[data-i18n="hero_title"]', el => el.textContent.trim());
    const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

    assert('Japanese dir returned to "ltr"', jaHtmlDir === 'ltr');
    assert('Japanese hero title updated', jaHeroTitle.includes('音声付きで動画をダウンロード'));
    assert('No horizontal overflow at 360px in Japanese', !hasHorizontalOverflow);

    const jaMobileScreenshotPath = path.join(ARTIFACT_DIR, 'multilingual_japanese_mobile_360.png');
    await page.screenshot({ path: jaMobileScreenshotPath, fullPage: false });
    console.log(`  Saved screenshot: ${jaMobileScreenshotPath}`);

    // -------------------------------------------------------------
    // Test 6: Persistence across page navigation
    // -------------------------------------------------------------
    console.log('\n[Test 6] Verifying language persistence when navigating to secondary trust pages...');
    // Currently on ja, navigate to /about
    await page.goto(`${BASE_URL}/about`, { waitUntil: 'networkidle2' });

    const aboutLang = await page.$eval('html', el => el.getAttribute('lang'));
    const aboutHeaderSelectValue = await page.$eval('.site-header .lang-select', el => el.value);
    const aboutFooterHeading = await page.$eval('[data-i18n="footer_trust_legal"]', el => el.textContent.trim());

    assert('About page auto-inherits stored "ja" language', aboutLang === 'ja');
    assert('Header selector reflects stored "ja"', aboutHeaderSelectValue === 'ja');
    assert('Trust footer heading rendered in Japanese', aboutFooterHeading === '信頼性と法的情報');

    // Test other pages
    for (const pageName of ['contact', 'privacy', 'terms', 'dmca']) {
      await page.goto(`${BASE_URL}/${pageName}`, { waitUntil: 'networkidle2' });
      const pLang = await page.$eval('html', el => el.getAttribute('lang'));
      const pHeaderExists = await page.$('.site-header .lang-select') !== null;
      const pFooterExists = await page.$('.site-footer .lang-select') !== null;
      assert(`/${pageName} loads with active language "ja"`, pLang === 'ja');
      assert(`/${pageName} has header & footer language selectors`, pHeaderExists && pFooterExists);
    }

    // -------------------------------------------------------------
    // Test 7: Dynamic Translation Sync on Video Inspection Result
    // -------------------------------------------------------------
    console.log('\n[Test 7] Verifying dynamic translation sync with live preview card...');
    // Reset to English first
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await page.select('.site-header .lang-select', 'en');
    await new Promise(r => setTimeout(r, 200));

    // Inspect a mock/sample URL
    const testUrl = 'https://www.youtube.com/live/hwSg39yIBGU';
    await page.type('#streamUrl', testUrl);
    await page.click('#inspectBtn');

    // Wait for resultCard to be visible
    await page.waitForFunction(() => {
      const card = document.getElementById('resultCard');
      return card && !card.classList.contains('hidden');
    }, { timeout: 35000 });
    console.log('  Preview card rendered successfully.');

    const initialBtnText = await page.$eval('#downloadBtnText', el => el.textContent.trim());
    console.log('  Initial download button label (en):', initialBtnText);
    assert('Download button contains "Download MP4" in English', initialBtnText.includes('Download MP4'));

    // Switch to Spanish while preview card is open
    console.log('  Switching to Spanish while preview card is open...');
    await page.select('.site-header .lang-select', 'es');
    await new Promise(r => setTimeout(r, 300));

    const esBtnText = await page.$eval('#downloadBtnText', el => el.textContent.trim());
    const esAudioHeadline = await page.$eval('#audioStatusHeadline', el => el.textContent.trim());
    console.log('  Dynamic button label (es):', esBtnText);
    console.log('  Dynamic audio headline (es):', esAudioHeadline);

    assert('Download button dynamically translates to "Descargar MP4"', esBtnText.includes('Descargar MP4'));
    assert('Audio status headline dynamically translates to Spanish', esAudioHeadline.includes('Incluye audio original'));

    // Switch to French
    console.log('  Switching to French while preview card is open...');
    await page.select('.site-header .lang-select', 'fr');
    await new Promise(r => setTimeout(r, 300));

    const frBtnText = await page.$eval('#downloadBtnText', el => el.textContent.trim());
    const frAudioHeadline = await page.$eval('#audioStatusHeadline', el => el.textContent.trim());
    console.log('  Dynamic button label (fr):', frBtnText);
    console.log('  Dynamic audio headline (fr):', frAudioHeadline);

    assert('Download button dynamically translates to "Télécharger MP4"', frBtnText.includes('Télécharger MP4'));
    assert('Audio status headline dynamically translates to French', frAudioHeadline.includes('Audio original inclus'));

    // Reset back to English to leave clean state for standard tests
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
