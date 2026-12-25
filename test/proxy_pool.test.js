const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeProxyEntry, parseProxyList, createProxyPool } = require('../src/proxyPool');
const config = require('../src/config');
const youtube = require('../src/youtube');
const YouTubeAdapter = require('../src/adapters/youtubeAdapter');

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

  // 2. Round-robin + cooldown + proven-proxy prioritization
  const pool = createProxyPool(parsed, 120);
  const firstPick = pool.pick(3);
  assert.strictEqual(firstPick.length, 3);
  assert.strictEqual(firstPick[0], parsed[0]);

  // Mark parsed[2] as proven working; it should float ahead of untested healthy proxies
  pool.markSuccess(parsed[2]);
  const prioritized = pool.pick(3);
  assert.strictEqual(prioritized[0], parsed[2], 'Proven healthy proxy should lead pick order');

  // Marking a proxy in-flight moves it behind idle healthy proxies to avoid concurrent pile-ups
  pool.markInFlight(parsed[2]);
  const spread = pool.pick(4);
  assert.notStrictEqual(spread[0], parsed[2], 'In-flight proxy should step behind idle healthy proxies');
  pool.releaseInFlight(parsed[2]);

  // Put parsed[2] on cooldown; proven status must clear and move behind healthy proxies
  pool.markCooldown(parsed[2]);
  const afterFail = pool.pick(3);
  assert.ok(!afterFail.includes(parsed[2]), 'Cooled-down proxy should be skipped while 3 healthy proxies exist');

  // Custom longer timeout cooldown overrides default cooldown cleanly
  pool.markCooldown(parsed[0], 5000);
  await new Promise(resolve => setTimeout(resolve, 160));
  const afterShortWait = pool.pick(3);
  assert.ok(afterShortWait.includes(parsed[2]), 'Default short cooldown should recover after expiry');
  assert.ok(!afterShortWait.includes(parsed[0]), 'Extended timeout cooldown must still exclude timed-out proxy');

  pool.markSuccess(parsed[0]);
  assert.strictEqual(pool.peek().startsWith('http'), true);
  console.log('  ✓ Round-robin rotation, in-flight spreading, proven prioritization, and tiered cooldowns verified.');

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
      assert.ok(a.startupTimeout >= 42000, 'Inspect timeout should accommodate Render CPU + proxy overhead');
    }

    const dlAttempts = youtube.youtubeAttempts({ mode: 'download' });
    assert.strictEqual(dlAttempts.length, 3);
    assert.ok(dlAttempts.every(a => a.startupTimeout >= 40000), 'Download startup timeout must accommodate full pipeline');

    assert.strictEqual(youtube.maskProxyHost('http://secret_user:secret_pass@198.23.239.134:6540'), '198.23.239.134');

    youtube.markYouTubeProxyResult(attempts[0].proxy, 'source_verification_required');
    const nextAttempts = youtube.youtubeAttempts({ mode: 'download' });
    assert.ok(!nextAttempts.map(a => a.proxy).includes(attempts[0].proxy), 'Flagged proxy must cool down immediately');

    youtube.markYouTubeProxyResult(attempts[1].proxy, 'source_timeout');
    const topTwo = config.proxyPool.pick(2);
    assert.ok(!topTwo.includes(attempts[0].proxy) && !topTwo.includes(attempts[1].proxy), 'Timed-out and flagged proxies must cool down behind healthy proxies');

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

  // 4. Detached process-group timeout kills both parent and child processes without orphaning
  if (process.platform !== 'win32') {
    const pidFile = path.join(os.tmpdir(), `lvd-child-pid-${Date.now()}.txt`);
    const childScript = `
      const { spawn } = require('child_process');
      const fs = require('fs');
      const grand = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
      fs.writeFileSync(${JSON.stringify(pidFile)}, String(grand.pid));
      setInterval(() => {}, 1000);
    `;
    let timedOutErr = null;
    try {
      await YouTubeAdapter._runDetachedCommand(process.execPath, ['-e', childScript], 250);
    } catch (err) {
      timedOutErr = err;
    }
    assert.ok(timedOutErr && timedOutErr.killed === true, 'Timeout must reject with killed=true');
    await new Promise(resolve => setTimeout(resolve, 100));
    const grandPid = parseInt(fs.readFileSync(pidFile, 'utf8'), 10);
    fs.unlinkSync(pidFile);
    let alive = true;
    try {
      process.kill(grandPid, 0);
    } catch {
      alive = false;
    }
    assert.strictEqual(alive, false, 'Process-group SIGKILL must terminate child subprocesses cleanly');
    console.log('  ✓ Detached process-group timeout cleanup verified (zero orphan leak).');
  }

  console.log('✓ All Proxy Pool & YouTube Attempt tests passed!');
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
