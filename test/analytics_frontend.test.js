const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PUBLIC_DIR = path.join(__dirname, '../public');

function mimeType(filePath) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
  if (filePath.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
  if (filePath.endsWith('.svg')) return 'image/svg+xml';
  if (filePath.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

async function run() {
  console.log('--- Running Frontend Analytics Telemetry Browser Test ---');
  const captured = { inspectHeaders: null, events: [] };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    if (reqUrl.pathname === '/api/analytics/visit' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, tracked: true }));
    }
    if (reqUrl.pathname === '/api/analytics/event' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c.toString(); });
      req.on('end', () => {
        try { captured.events.push(JSON.parse(body)); } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, tracked: true }));
      });
      return;
    }
    if (reqUrl.pathname === '/api/inspect' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c.toString(); });
      req.on('end', () => {
        let reqUrlVal = '';
        try { reqUrlVal = JSON.parse(body).url || ''; } catch {}
        captured.inspectHeaders = {
          sid: req.headers['x-lvd-session'] || null,
          flow: req.headers['x-lvd-flow'] || null
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (reqUrlVal.includes('4kdemo')) {
          return res.end(JSON.stringify({
            platform: 'YouTube',
            url: reqUrlVal,
            title: 'Demo 4K Video',
            creator: 'Tester',
            status: 'replay',
            isLive: false,
            hasReplay: true,
            hasAudio: true,
            verified: true,
            formats: [
              { formatId: 'best', tier: 2160, resolution: 'Best Available (2160p 4K)', ext: 'mp4', label: 'Best Available (2160p 4K)' },
              { formatId: '2160p', tier: 2160, resolution: '2160p 4K', ext: 'mp4', label: '2160p 4K' },
              { formatId: '1080p', tier: 1080, resolution: '1080p Full HD', ext: 'mp4', label: '1080p Full HD' }
            ]
          }));
        }
        return res.end(JSON.stringify({
          platform: 'YouTube',
          url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
          title: 'Test 4K Video',
          creator: 'Tester',
          status: 'replay',
          isLive: false,
          hasReplay: true,
          hasAudio: true,
          verified: true,
          formats: [{ formatId: 'best', resolution: '1080p', ext: 'mp4', label: 'Best Available (1080p)' }]
        }));
      });
      return;
    }
    if (reqUrl.pathname === '/api/stream-download') {
      const bd = reqUrl.searchParams.get('browserDownload');
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Disposition': 'attachment; filename="test.mp4"',
        'Set-Cookie': `lvd_media_${bd}=ready; Path=/; SameSite=Strict`
      });
      return res.end('fake-video-stream');
    }

    const cleanPath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
    const filePath = path.join(PUBLIC_DIR, cleanPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.writeHead(200, { 'Content-Type': mimeType(filePath) });
      return fs.createReadStream(filePath).pipe(res);
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await page.type('#streamUrl', 'https://www.youtube.com/watch?v=LXb3EKWsInQ');
    await page.click('#inspectBtn');
    await page.waitForSelector('#resultCard:not(.hidden)', { timeout: 5000 });

    assert.ok(captured.inspectHeaders?.sid, 'X-LVD-Session header must be sent on /api/inspect');
    assert.ok(captured.inspectHeaders?.flow, 'X-LVD-Flow header must be sent on /api/inspect');

    await page.click('#downloadBtn');
    await page.waitForFunction(
      () => document.getElementById('downloadFeedback')?.dataset.state === 'success',
      { timeout: 6000 }
    );
    const waitStart = Date.now();
    while (
      (!captured.events.some(e => e.kind === 'download_intent') ||
        !captured.events.some(e => e.kind === 'download_result')) &&
      Date.now() - waitStart < 4000
    ) {
      await new Promise(r => setTimeout(r, 50));
    }

    const intent = captured.events.find(e => e.kind === 'download_intent');
    const result = captured.events.find(e => e.kind === 'download_result');
    assert.ok(intent, 'download_intent beacon must fire');
    assert.ok(result, 'download_result beacon must fire');
    assert.strictEqual(intent.sid, captured.inspectHeaders.sid);
    assert.strictEqual(intent.flowId, captured.inspectHeaders.flow);
    assert.strictEqual(result.eventId, intent.eventId);
    assert.strictEqual(result.status, 'downloaded');

    // Verify 4K videos default to 1080p to save proxy bandwidth while keeping 4K selectable
    await page.$eval('#streamUrl', el => { el.value = 'https://www.youtube.com/watch?v=4kdemo12345'; });
    await page.click('#inspectBtn');
    await page.waitForFunction(
      () => document.getElementById('resultTitle')?.textContent === 'Demo 4K Video',
      { timeout: 5000 }
    );
    const defaultQuality = await page.$eval('#formatSelect', el => el.value);
    assert.strictEqual(defaultQuality, '1080p', '4K videos should default to 1080p while keeping 4K in dropdown');

    assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(', ')}`);

    console.log('Captured telemetry:', { inspectHeaders: captured.inspectHeaders, eventKinds: captured.events.map(e => `${e.kind}:${e.status || 'pending'}`) });
    console.log('✓ Frontend Analytics Telemetry Browser Test passed!');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(err => {
  console.error('FAILED:', err);
  process.exit(1);
});
