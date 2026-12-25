const assert = require('assert');
const { normalizeProxyEntry, parseProxyList, createProxyPool } = require('../src/proxyPool');
const config = require('../src/config');
const youtube = require('../src/youtube');

async function run() {
  console.log('--- Running Webshare Multi-Proxy Pool & YouTube Attempts Unit Tests ---');

  // 1. Parse raw Webshare host:port:user:pass and URL formats cleanly
  assert.strictEqual(
    normalizeProxyEntry('198.23.239.134:6540:myuser:p@ss:word'),
    null // 5 colon parts rejected cleanly instead of corrupting URL
  );
  assert.strictEqual(
    normalizeProxyEntry('198.23.239.134:6540:myuser:mypass123'),
    'http://myuser:mypass123@198.23.239.134:6540'
  );
  assert.strictEqual(
    normalizeProxyEntry('socks5://u:p@1.2.3.4:1080/'),
    'socks5://u:p@1.2.3.4:1080'
  );

  const webshareDump = `
    198.23.239.134:6540:ws_user:ws_pass
    107.172.163.27:6543:ws_user:ws_pass
    http://ws_user:ws_pass@64.137.42.112:5157
    198.23.239.134:6540:ws_user:ws_pass
  `;
  const parsed = parseProxyList(webshareDump, 'socks5://u2:p2@9.8.7.6:1080');
  assert.deepStrictEqual(parsed, [
    'http://ws_user:ws_pass@198.23.239.134:6540',
    'http://ws_user:ws_pass@107.172.163.27:6543',
    'http://ws_user:ws_pass@64.137.42.112:5157',
    'socks5://u2:p2@9.8.7.6:1080'
  ]);
  console.log('  ✓ Webshare multiline list + URL deduplication verified.');

  // 2. Round-robin + cooldown + recovery
  const pool = createProxyPool(parsed, 60000);
  const firstPick = pool.pick(3);
  assert.strictEqual(firstPick.length, 3);
  assert.strictEqual(firstPick[0], parsed[0]);

  // Put first proxy on cooldown and check it moves behind healthy proxies
  pool.markCooldown(parsed[0]);
  const afterFail = pool.pick(3);
  assert.ok(!afterFail.includes(parsed[0]), 'Cooled-down proxy should be skipped while 3 healthy proxies exist');

  pool.markSuccess(parsed[0]);
  assert.strictEqual(pool.peek().startsWith('http'), true);
  console.log('  ✓ Round-robin rotation, cooldown skip, and recovery verified.');

  // 3. YouTube attempts integration with config.proxyPool
  const origPool = config.proxyPool;
  const origUrls = config.proxyUrls;
  const origCookies = config.cookiesPath;
  try {
    config.proxyUrls = parsed;
    config.proxyPool = createProxyPool(parsed, 60000);
    config.cookiesPath = null;

    const attempts = youtube.youtubeAttempts({ mode: 'inspect' });
    assert.strictEqual(attempts.length, 4);
    assert.strictEqual(new Set(attempts.map(a => a.proxy)).size, 4, 'Each inspect attempt should use a distinct sticky proxy');
    for (const a of attempts) {
      assert.ok(a.args.includes('--proxy'), 'Attempt args must include --proxy');
      assert.ok(a.startupTimeout >= 26000, 'Inspect timeout should accommodate Render CPU + proxy overhead');
    }

    const dlAttempts = youtube.youtubeAttempts({ mode: 'download' });
    assert.strictEqual(dlAttempts.length, 3);
    assert.ok(dlAttempts.every(a => a.startupTimeout >= 36000), 'Download startup timeout must accommodate full pipeline');

    assert.strictEqual(youtube.maskProxyHost('http://secret_user:secret_pass@198.23.239.134:6540'), '198.23.239.134');

    youtube.markYouTubeProxyResult(attempts[0].proxy, 'source_verification_required');
    const nextAttempts = youtube.youtubeAttempts({ mode: 'download' });
    assert.ok(!nextAttempts.map(a => a.proxy).includes(attempts[0].proxy), 'Flagged proxy must cool down immediately');

    // Empty pool fallback preserves single no-proxy attempt
    config.proxyUrls = [];
    config.proxyPool = createProxyPool([]);
    const fallbackAttempts = youtube.youtubeAttempts();
    assert.strictEqual(fallbackAttempts.length, 1);
    assert.ok(!fallbackAttempts[0].args.includes('--proxy'));
    console.log('  ✓ youtubeAttempts() proxy rotation, cooldown, and empty fallback verified.');
  } finally {
    config.proxyPool = origPool;
    config.proxyUrls = origUrls;
    config.cookiesPath = origCookies;
  }

  console.log('✓ All Proxy Pool & YouTube Attempt tests passed!');
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
