const assert = require('assert');
const http = require('http');
const app = require('./server');

const PORT = 3999;
let server;

async function runTests() {
  console.log('--- Starting Domain Redirection & Canonical Host Verification Suite ---');

  server = app.listen(PORT, '0.0.0.0');

  const request = (options) => {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: PORT,
          method: options.method || 'GET',
          path: options.path || '/',
          headers: {
            ...options.headers
          }
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => {
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: data
            });
          });
        }
      );
      req.on('error', reject);
      req.end();
    });
  };

  try {
    // 1. Test livevideodownloader.org -> 301 https://livevideodownloader.com/
    console.log('[Test 1] livevideodownloader.org root redirect...');
    let res = await request({
      path: '/',
      headers: { host: 'livevideodownloader.org', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301, 'Should return 301 Moved Permanently');
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/', 'Should redirect to canonical root');
    console.log('  ✓ Verified 301 redirect to https://livevideodownloader.com/');

    // 2. Test livevideodownloader.org path & query preservation
    console.log('[Test 2] livevideodownloader.org preserving subpath & query parameters...');
    res = await request({
      path: '/about?lang=es',
      headers: { host: 'livevideodownloader.org', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/about?lang=es');
    console.log('  ✓ Verified subpath preservation: /about?lang=es');

    // 3. Test www.livevideodownloader.org
    console.log('[Test 3] www.livevideodownloader.org...');
    res = await request({
      path: '/privacy',
      headers: { host: 'www.livevideodownloader.org', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/privacy');
    console.log('  ✓ Verified www.livevideodownloader.org -> https://livevideodownloader.com/privacy');

    // 4. Test livevideodownloader.online
    console.log('[Test 4] livevideodownloader.online...');
    res = await request({
      path: '/terms',
      headers: { host: 'livevideodownloader.online', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/terms');
    console.log('  ✓ Verified livevideodownloader.online -> https://livevideodownloader.com/terms');

    // 5. Test www.livevideodownloader.online
    console.log('[Test 5] www.livevideodownloader.online...');
    res = await request({
      path: '/contact',
      headers: { host: 'www.livevideodownloader.online', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/contact');
    console.log('  ✓ Verified www.livevideodownloader.online -> https://livevideodownloader.com/contact');

    // 6. Test www.livevideodownloader.com (apex canonical consolidation)
    console.log('[Test 6] www.livevideodownloader.com -> canonical apex domain...');
    res = await request({
      path: '/',
      headers: { host: 'www.livevideodownloader.com', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/');
    console.log('  ✓ Verified www.livevideodownloader.com -> https://livevideodownloader.com/');

    // 7. Test streamvault.app backward compatibility redirect
    console.log('[Test 7] streamvault.app redirect...');
    res = await request({
      path: '/dmca',
      headers: { host: 'streamvault.app', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/dmca');
    console.log('  ✓ Verified streamvault.app -> https://livevideodownloader.com/dmca');

    // 8. Test Insecure HTTP -> HTTPS redirection on canonical domain
    console.log('[Test 8] Insecure HTTP -> HTTPS on canonical domain...');
    res = await request({
      path: '/status/job-test-123',
      headers: {
        host: 'livevideodownloader.com',
        'x-forwarded-proto': 'http',
        'x-test-redirect': '1'
      }
    });
    assert.strictEqual(res.statusCode, 301);
    assert.strictEqual(res.headers.location, 'https://livevideodownloader.com/status/job-test-123');
    console.log('  ✓ Verified HTTP -> HTTPS 301 upgrade');

    // 9. Test canonical domain over HTTPS passes through normally (Status 200)
    console.log('[Test 9] Canonical domain over HTTPS (normal passthrough)...');
    res = await request({
      path: '/about',
      headers: {
        host: 'livevideodownloader.com',
        'x-forwarded-proto': 'https',
        'x-test-redirect': '1'
      }
    });
    assert.strictEqual(res.statusCode, 200);
    assert(res.body.includes('About Us'), 'Should deliver About page');
    console.log('  ✓ Verified canonical HTTPS serves 200 OK');

    // 10. Test /api/health bypasses redirection even when accessed via redirect domain or raw IP
    console.log('[Test 10] /api/health bypass for health checks & container probes...');
    res = await request({
      path: '/api/health',
      headers: { host: 'livevideodownloader.org', 'x-test-redirect': '1' }
    });
    assert.strictEqual(res.statusCode, 200, 'Health check should return 200 OK');
    const health = JSON.parse(res.body);
    assert.strictEqual(health.status, 'ok');
    console.log('  ✓ Verified /api/health bypasses redirect: status="ok"');

    // 11. Test local development on localhost:3000 continues uninterrupted
    console.log('[Test 11] Local development on localhost:3000 (no x-test-redirect)...');
    res = await request({
      path: '/',
      headers: { host: 'localhost:3000' }
    });
    assert.strictEqual(res.statusCode, 200, 'Localhost should serve 200 OK');
    console.log('  ✓ Verified local development serves 200 OK without redirect loops');

    console.log('\n======================================================');
    console.log(' ALL DOMAIN REDIRECTION TESTS PASSED (100%)');
    console.log('======================================================\n');
    process.exit(0);
  } finally {
    if (server) {
      server.close();
    }
  }
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  if (server) server.close();
  process.exit(1);
});
