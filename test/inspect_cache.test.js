const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { normalizeYouTubeCacheKey, createInspectCache, inspectCache } = require('../src/inspectCache');
const { createProxyPool } = require('../src/proxyPool');
const config = require('../src/config');
const YouTubeAdapter = require('../src/adapters/youtubeAdapter');
const StreamService = require('../src/streamService');

async function run() {
  console.log('--- Running Inspect-to-Download Cache & Fallback Tests ---');

  // 1. URL canonicalization across watch, youtu.be, and shorts
  assert.strictEqual(
    normalizeYouTubeCacheKey('https://www.youtube.com/watch?v=LXb3EKWsInQ&feature=share'),
    'yt:LXb3EKWsInQ'
  );
  assert.strictEqual(
    normalizeYouTubeCacheKey('https://youtu.be/LXb3EKWsInQ?si=abcdef'),
    'yt:LXb3EKWsInQ'
  );
  assert.strictEqual(
    normalizeYouTubeCacheKey('https://youtube.com/shorts/dQw4w9WgXcQ?feature=share'),
    'yt:dQw4w9WgXcQ'
  );
  assert.notStrictEqual(
    normalizeYouTubeCacheKey('https://www.youtube.com/@dwnews/live'),
    normalizeYouTubeCacheKey('https://www.youtube.com/@aljazeera/live')
  );
  console.log('  ✓ YouTube cache key normalization verified.');

  // 2. LRU eviction, TTL expiration, byte-budget cap, live skip, and cooled-proxy eviction
  const cache = createInspectCache({ ttlMs: 80, maxEntries: 3, maxEntryBytes: 100, maxTotalBytes: 40 });
  assert.strictEqual(
    cache.set('https://www.youtube.com/watch?v=live12345', { rawInfoJson: '{}', metadata: { isLive: true } }),
    false,
    'Livestreams must never be cached'
  );
  assert.strictEqual(
    cache.set('https://www.youtube.com/watch?v=huge12345', { rawInfoJson: 'x'.repeat(120), metadata: { isLive: false } }),
    false,
    'Oversized JSON payloads must be skipped'
  );

  cache.set('https://www.youtube.com/watch?v=vid111111', { rawInfoJson: '{"id":"1"}', metadata: { isLive: false }, proxy: 'http://p1:80' });
  cache.set('https://www.youtube.com/watch?v=vid222222', { rawInfoJson: '{"id":"2"}', metadata: { isLive: false }, proxy: 'http://p2:80' });
  // Touch vid111111 so vid222222 becomes LRU
  assert.ok(cache.get('https://youtu.be/vid111111'));
  // Adding a 25-byte entry pushes totalBytes (10+10+25=45) above maxTotalBytes=40 and evicts LRU vid222222
  cache.set('https://www.youtube.com/watch?v=vid333333', { rawInfoJson: `{"id":"${'3'.repeat(16)}"}`, metadata: { isLive: false }, proxy: 'http://p3:80' });
  assert.strictEqual(cache.get('https://www.youtube.com/watch?v=vid222222'), null, 'Least-recently-used entry must evict cleanly on byte budget');
  assert.ok(cache.totalBytes <= 40, 'Total cached bytes must stay within maxTotalBytes');
  assert.strictEqual(cache.get('https://www.youtube.com/watch?v=vid333333', { isProxyAvailable: () => false }), null, 'Cooled proxy must invalidate entry');
  assert.strictEqual(cache.totalBytes, Buffer.byteLength('{"id":"1"}'), 'Evicting cooled-proxy entry must reclaim totalBytes');

  cache.set('https://www.youtube.com/watch?v=vid444444', { rawInfoJson: '{"id":"4"}', metadata: { isLive: false } });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.strictEqual(cache.get('https://www.youtube.com/watch?v=vid444444'), null, 'Expired entries must evict cleanly');
  cache.clear();
  assert.strictEqual(cache.totalBytes, 0, 'clear() must reset totalBytes');
  console.log('  ✓ Cache TTL, LRU eviction, byte budget, and proxy gating verified.');

  // 3. YouTubeAdapter cache hit + StreamService --load-info-json - fast path & fallback
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lvd-cache-test-'));
  const fakeYtdlp = path.join(tmpDir, 'fake-ytdlp.js');
  const sampleMp4 = path.join(tmpDir, 'sample.mkv');
  const logFile = path.join(tmpDir, 'invocations.jsonl');

  // Create a minimal valid 1-second video+audio Matroska container with ffmpeg
  require('child_process').execFileSync(config.ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', '1', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', sampleMp4
  ], { stdio: 'ignore' });

  fs.writeFileSync(fakeYtdlp, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const stdinData = fs.readFileSync(0, 'utf8');
const entry = { args, stdinBytes: stdinData.length };
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(entry) + '\\n');
if (args.includes('--load-info-json')) {
  const info = JSON.parse(stdinData);
  if (info.id === 'failcache01') {
    process.stderr.write('ERROR: HTTP Error 403: Forbidden\\n');
    process.exit(1);
  }
}
fs.createReadStream(${JSON.stringify(sampleMp4)}).pipe(process.stdout);
`, { mode: 0o755 });

  const origYtdlp = config.ytdlpPath;
  const origPool = config.proxyPool;
  const origUrls = config.proxyUrls;
  const origCookies = config.cookiesPath;

  const adapter = new YouTubeAdapter();
  inspectCache.clear();

  try {
    const proxies = ['http://u:p@198.23.239.134:6540', 'http://u:p@107.172.163.27:6543'];
    config.ytdlpPath = fakeYtdlp;
    config.proxyUrls = proxies;
    config.proxyPool = createProxyPool(proxies, 60000);
    config.cookiesPath = null;

    // Seed cache cleanly via inspectCache (simulating YouTubeAdapter.inspect result)
    const testUrl = 'https://www.youtube.com/watch?v=cacheok1234';
    const fakeInfo = {
      id: 'cacheok1234',
      title: 'Cached Test',
      is_live: false,
      formats: [{ format_id: '18', ext: 'mp4', height: 360, width: 640, url: 'https://example.com/v.mp4', vcodec: 'avc1', acodec: 'mp4a' }]
    };
    const fakeMeta = {
      platform: 'YouTube',
      url: testUrl,
      id: 'cacheok1234',
      title: 'Cached Test',
      status: 'replay',
      isLive: false,
      hasReplay: true,
      formats: [{ formatId: 'best', label: 'Best' }],
      verified: true
    };
    inspectCache.set(testUrl, {
      rawInfoJson: JSON.stringify(fakeInfo),
      metadata: fakeMeta,
      proxy: proxies[1],
      cookiesUsed: false
    });

    // Second inspect on short youtu.be URL returns cached metadata without calling yt-dlp
    assert.strictEqual(adapter.hasCachedInspect('https://youtu.be/cacheok1234'), true);
    const cachedMeta = await adapter.inspect('https://youtu.be/cacheok1234');
    assert.strictEqual(cachedMeta.verified, true);
    assert.strictEqual(cachedMeta.url, 'https://youtu.be/cacheok1234');
    assert.strictEqual(fs.existsSync(logFile), false, 'Cached inspect must not spawn yt-dlp');

    const attachExpressHelpers = (res) => {
      res.type = (t) => { res.setHeader('Content-Type', t); return res; };
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return res; };
      return res;
    };

    // Stream download uses cached JSON via stdin + bound proxy[1] without passing raw URL
    const srv = http.createServer(async (req, res) => {
      await StreamService.streamDirectReplay({
        url: 'https://youtu.be/cacheok1234',
        formatId: 'best',
        title: 'Cached Test',
        res: attachExpressHelpers(res)
      });
    });
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;

    try {
      const resp = await fetch(`http://127.0.0.1:${port}/`);
      const buf = Buffer.from(await resp.arrayBuffer());
      assert.strictEqual(resp.status, 200);
      assert.ok(buf.length > 1000 && buf.includes(Buffer.from('moof')), 'Cached download must produce fragmented MP4');

      const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map(JSON.parse);
      assert.strictEqual(calls.length, 1, 'Expected single yt-dlp invocation from cached inspect');
      assert.ok(calls[0].args.includes('--load-info-json'), 'Must pass --load-info-json');
      assert.ok(calls[0].args.includes(proxies[1]), 'Must bind cached download to the exact inspect proxy');
      assert.ok(!calls[0].args.some(a => a.includes('cacheok1234')), 'Must omit video URL when loading cached info JSON');
      assert.ok(calls[0].stdinBytes > 50, 'Must pipe info JSON via stdin');
      console.log('  ✓ StreamService cached --load-info-json - download verified.');

      // 4. Stale cache fallback: cached fails -> evicts entry, leaves proxy uncooled, falls back to normal URL extraction
      fs.unlinkSync(logFile);
      const staleUrl = 'https://www.youtube.com/watch?v=failcache01';
      inspectCache.set(staleUrl, {
        rawInfoJson: JSON.stringify({ ...fakeInfo, id: 'failcache01' }),
        metadata: { ...fakeMeta, id: 'failcache01', url: staleUrl },
        proxy: proxies[0],
        cookiesUsed: false
      });

      const srv2 = http.createServer(async (req, res) => {
        await StreamService.streamDirectReplay({
          url: staleUrl,
          formatId: 'best',
          title: 'Fallback Test',
          res: attachExpressHelpers(res)
        });
      });
      await new Promise(resolve => srv2.listen(0, '127.0.0.1', resolve));
      const resp2 = await fetch(`http://127.0.0.1:${srv2.address().port}/`);
      const buf2 = Buffer.from(await resp2.arrayBuffer());
      srv2.close();

      assert.strictEqual(resp2.status, 200);
      assert.ok(buf2.length > 1000 && buf2.includes(Buffer.from('moof')), 'Fallback download must succeed after cache miss');
      assert.strictEqual(inspectCache.get(staleUrl), null, 'Failed cached entry must be evicted');
      assert.strictEqual(config.proxyPool.isCooledDown(proxies[0]), false, 'Stale cache miss must not cool down the proxy');

      const calls2 = fs.readFileSync(logFile, 'utf8').trim().split('\n').map(JSON.parse);
      assert.strictEqual(calls2.length, 2, 'Expected cached attempt followed by fresh fallback attempt');
      assert.ok(calls2[0].args.includes('--load-info-json'));
      assert.ok(calls2[1].args.includes(staleUrl), 'Fallback attempt must invoke yt-dlp with original video URL');
      console.log('  ✓ Stale cache eviction and automatic fresh fallback verified.');
    } finally {
      srv.close();
    }
  } finally {
    inspectCache.clear();
    config.ytdlpPath = origYtdlp;
    config.proxyPool = origPool;
    config.proxyUrls = origUrls;
    config.cookiesPath = origCookies;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('✓ All Inspect-to-Download Cache & Fallback tests passed!');
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
