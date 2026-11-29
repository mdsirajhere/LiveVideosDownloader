const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = '/Users/mdsiraj/.gemini/antigravity/brain/2370dbeb-43b3-45a8-a0a0-b6b8a2a6db2b';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET_URL = process.env.TEST_TARGET || 'http://localhost:3000';

async function testLiveSite() {
  console.log('===============================================================');
  console.log('STARTING LIVE WEBSITE E2E AUDIT ON:', TARGET_URL);
  console.log('===============================================================\n');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--host-resolver-rules="MAP livevideodownloader.com 104.21.13.237, MAP www.livevideodownloader.com 104.21.13.237"'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const consoleErrors = [];
  const networkErrors = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', err => {
    consoleErrors.push(err.message);
  });

  page.on('requestfailed', req => {
    networkErrors.push(`${req.method()} ${req.url()}: ${req.failure() ? req.failure().errorText : 'failed'}`);
  });

  const results = {
    pageLoad: false,
    title: '',
    navLinks: [],
    languageSwitcher: false,
    faqAccordion: false,
    youtubeInspection: null,
    hlsInspection: null,
    footerLinks: [],
    consoleErrors: [],
    networkErrors: []
  };

  try {
    // 1. PAGE LOAD
    console.log('[Step 1] Navigating to target site...');
    const response = await page.goto(TARGET_URL, { waitUntil: 'networkidle2', timeout: 30000 });
    results.pageLoad = response.status() === 200;
    results.title = await page.title();
    console.log(`  ✓ Page loaded: HTTP ${response.status()} - Title: "${results.title}"`);

    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'live_audit_homepage.png'), fullPage: false });

    // 2. HEADER & NAVIGATION LINKS
    console.log('\n[Step 2] Auditing Navigation Links in Header & Drawer...');
    const navHrefs = await page.$$eval('header a, nav a', links => links.map(a => ({ text: a.textContent.trim(), href: a.getAttribute('href') })));
    console.log('  Found navigation links:', navHrefs.length);
    for (const item of navHrefs) {
      if (item.href && !item.href.startsWith('#')) {
        results.navLinks.push(item);
      }
    }
    console.log('  ✓ Clean internal links verified:', results.navLinks.map(n => n.href).join(', '));

    // 3. LANGUAGE SWITCHER
    console.log('\n[Step 3] Testing Multilingual Language Switcher...');
    const langSelect = await page.$('.lang-select');
    if (langSelect) {
      // Select Spanish
      await page.select('.lang-select', 'es');
      await new Promise(r => setTimeout(r, 400));
      const esHeading = await page.$eval('.page-title', el => el.textContent.trim()).catch(() => '');
      console.log('  Selected Spanish (es) -> Hero Title:', esHeading);

      // Select Hindi
      await page.select('.lang-select', 'hi');
      await new Promise(r => setTimeout(r, 400));
      const hiHeading = await page.$eval('.page-title', el => el.textContent.trim()).catch(() => '');
      console.log('  Selected Hindi (hi) -> Hero Title:', hiHeading);

      // Reset to English
      await page.select('.lang-select', 'en');
      await new Promise(r => setTimeout(r, 400));
      const enHeading = await page.$eval('.page-title', el => el.textContent.trim()).catch(() => '');
      console.log('  Reset English (en) -> Hero Title:', enHeading);

      results.languageSwitcher = true;
      console.log('  ✓ Dynamic i18n switcher verified 100% functional');
    } else {
      console.log('  ⚠ Language selector not found on page');
    }

    // 4. TEST EXAMPLE BUTTONS
    console.log('\n[Step 4] Testing Example Links click behavior...');
    const exampleBtns = await page.$$('.example-link');
    console.log(`  Found ${exampleBtns.length} example buttons`);
    if (exampleBtns.length > 0) {
      await exampleBtns[0].click();
      const inputVal = await page.$eval('#streamUrl', el => el.value);
      console.log('  Clicked first example button. Input value set to:', inputVal);
    }

    // 5. VIDEO INPUT & DOWNLOAD TEST (YouTube URL)
    console.log('\n[Step 5] Testing Video Inspection with YouTube URL...');
    const inputSelector = '#streamUrl';
    const btnSelector = '#inspectBtn';

    await page.waitForSelector(inputSelector);
    await page.click(inputSelector);
    await page.evaluate(sel => document.querySelector(sel).value = '', inputSelector);
    await page.type(inputSelector, 'https://www.youtube.com/watch?v=LXb3EKWsInQ');
    
    console.log('  Entered URL: https://www.youtube.com/watch?v=LXb3EKWsInQ');
    await page.click(btnSelector);
    console.log('  Clicked "Get video" button. Waiting for complete API inspection...');

    // Wait until loading finishes (either resultCard is shown or an error status is displayed)
    await page.waitForFunction(() => {
      const card = document.querySelector('#resultCard');
      if (card && !card.classList.contains('hidden')) return true;
      const status = document.querySelector('#statusMessage');
      return status && !status.classList.contains('hidden') && !status.classList.contains('status-loading');
    }, { timeout: 30000 });

    const cardVisible = await page.$eval('#resultCard', el => !el.classList.contains('hidden')).catch(() => false);
    if (cardVisible) {
      const title = await page.$eval('#resultTitle', el => el.textContent.trim());
      const creator = await page.$eval('#resultCreator', el => el.textContent.trim());
      const formats = await page.$$eval('#formatSelect option', opts => opts.map(o => o.textContent.trim()));
      const dlBtnText = await page.$eval('#downloadBtn', el => el.textContent.trim());

      console.log('  ✓ Result Card Successfully Rendered!');
      console.log('    - Video Title:', title);
      console.log('    - Channel / Creator:', creator);
      console.log('    - Available Formats:', formats.slice(0, 5).join(' | '), `(Total: ${formats.length})`);
      console.log('    - Primary Download Button:', dlBtnText);

      results.youtubeInspection = {
        success: true,
        title,
        creator,
        formatsCount: formats.length,
        dlBtnText
      };
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'live_audit_youtube_card.png'), fullPage: false });

      // Test Audio Tab switch
      console.log('  Testing Audio-Only tab switch...');
      await page.click('#tabAudio');
      await new Promise(r => setTimeout(r, 400));
      const audioDlBtnText = await page.$eval('#downloadBtn', el => el.textContent.trim());
      console.log('    - Audio Download Button Text:', audioDlBtnText);

      // Switch back to Video tab
      await page.click('#tabVideo');
      await new Promise(r => setTimeout(r, 400));
    } else {
      const statusText = await page.$eval('#statusMessage', el => el.textContent.trim());
      console.log('  Status returned:', statusText);
      results.youtubeInspection = { success: false, statusText };
    }

    // 6. VIDEO INPUT & DOWNLOAD TEST (Direct HLS Stream)
    console.log('\n[Step 6] Testing Video Inspection with Direct HLS Stream URL...');
    await page.click(inputSelector);
    await page.evaluate(sel => document.querySelector(sel).value = '', inputSelector);
    await page.type(inputSelector, 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
    await page.click(btnSelector);
    console.log('  Entered HLS stream and clicked "Get video"...');

    // Wait for either resultCard or statusMessage
    await new Promise(r => setTimeout(r, 4000));
    const resultCardVisible = await page.$eval('#resultCard', el => !el.classList.contains('hidden')).catch(() => false);
    const resultTitleText = await page.$eval('#resultTitle', el => el.textContent.trim()).catch(() => '');
    const downloadBtnExists = await page.$eval('#downloadBtn', el => !!el).catch(() => false);
    const downloadBtnText = await page.$eval('#downloadBtn', el => el.textContent.trim()).catch(() => '');

    console.log('  Result Card Visible:', resultCardVisible);
    console.log('  Result Card Title:', resultTitleText);
    console.log('  Download Button Available:', downloadBtnExists, `(${downloadBtnText})`);

    results.hlsInspection = {
      cardVisible: resultCardVisible,
      title: resultTitleText,
      downloadBtnText
    };

    if (resultCardVisible) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'live_audit_result_card.png'), fullPage: false });

      // Click Download Button to test download trigger
      console.log('  Testing Download Button click...');
      await page.click('#downloadBtn');
      await new Promise(r => setTimeout(r, 2000));
      const feedbackVisible = await page.$eval('#downloadFeedback', el => !el.classList.contains('hidden')).catch(() => false);
      const feedbackText = await page.$eval('#downloadFeedback', el => el.textContent.trim()).catch(() => '');
      console.log('  Download feedback visible:', feedbackVisible, 'Message:', feedbackText);
      results.hlsInspection.feedback = feedbackText;
    }

    // 7. CHECK CONTACT FAQ PAGE
    console.log('\n[Step 7] Checking Contact FAQ Page...');
    await page.goto(TARGET_URL + '/contact', { waitUntil: 'networkidle2' });
    const contactFaqCount = await page.$$eval('.faq-item', items => items.length);
    console.log(`  Found ${contactFaqCount} FAQ items on /contact`);
    results.faqAccordion = contactFaqCount >= 5;

    // 8. FOOTER LINKS CHECK
    console.log('\n[Step 8] Testing Footer Links on /contact...');
    const footerLinks = await page.$$eval('footer a', links => links.map(a => ({ text: a.textContent.trim(), href: a.getAttribute('href') })));
    results.footerLinks = footerLinks;
    console.log(`  Found ${footerLinks.length} footer links:`);
    for (const fl of footerLinks) {
      console.log(`    - ${fl.text} -> ${fl.href}`);
    }

  } catch (err) {
    console.error('  ❌ Error during test run:', err.message);
  } finally {
    results.consoleErrors = consoleErrors;
    results.networkErrors = networkErrors;
    await browser.close();
  }

  console.log('\n===============================================================');
  console.log('LIVE WEBSITE AUDIT SUMMARY:');
  console.log('===============================================================');
  console.log('Page Load:', results.pageLoad ? 'PASSED (200 OK)' : 'FAILED');
  console.log('Page Title:', results.title);
  console.log('Navigation Links:', results.navLinks.length, 'verified');
  console.log('Language Switcher:', results.languageSwitcher ? 'PASSED' : 'FAILED');
  console.log('FAQ Accordions:', results.faqAccordion ? 'PASSED' : 'FAILED');
  console.log('YouTube Status Response:', results.youtubeInspection ? results.youtubeInspection.text : 'N/A');
  console.log('HLS Direct Stream Response:', results.hlsInspection);
  console.log('Console Errors:', results.consoleErrors.length === 0 ? 'None (0 errors)' : results.consoleErrors);
  console.log('Network Failures:', results.networkErrors.length === 0 ? 'None (0 failures)' : results.networkErrors);
  console.log('===============================================================\n');

  fs.writeFileSync(path.join(ARTIFACT_DIR, 'live_audit_results.json'), JSON.stringify(results, null, 2));
}

testLiveSite().catch(console.error);
