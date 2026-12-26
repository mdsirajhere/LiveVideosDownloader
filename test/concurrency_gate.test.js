const assert = require('assert');
const http = require('http');
const { createConcurrencyGate } = require('../src/concurrencyGate');
const config = require('../src/config');
const YouTubeAdapter = require('../src/adapters/youtubeAdapter');
const { inspectCache } = require('../src/inspectCache');

async function run() {
  console.log('--- Running Concurrency Gate & Server Queue Tests ---');

  // 1. Unit tests for FIFO queue, queue cap, AbortSignal cleanup, and idempotent release
  const gate = createConcurrencyGate({ maxConcurrent: 2, maxQueue: 2 });
  const r1 = await gate.acquire();
  const r2 = await gate.acquire();
  assert.strictEqual(gate.activeCount, 2);
  assert.strictEqual(gate.queuedCount, 0);

  const acAborted = new AbortController();
  const q1 = gate.acquire({ signal: acAborted.signal });
  const order = [];
  const q2 = gate.acquire().then((rel) => { order.push('q2'); return rel; });
  assert.strictEqual(gate.queuedCount, 2);

  await assert.rejects(() => gate.acquire(), (err) => err.code === 'SERVER_BUSY');

  acAborted.abort();
  await assert.rejects(() => q1, (err) => err.code === 'CLIENT_ABORTED');
  assert.strictEqual(gate.queuedCount, 1);

  r1();
  r1(); // idempotent double release
  const relQ2 = await q2;
  assert.deepStrictEqual(order, ['q2']);
  assert.strictEqual(gate.activeCount, 2);
  r2();
  relQ2();
  assert.strictEqual(gate.activeCount, 0);
  console.log('  ✓ Concurrency gate FIFO ordering, abort cleanup, and queue-full rejection verified.');

  // 2. Real Express /api/inspect HTTP gating, cached fast-path bypass, client abort, and HTTP 503 overflow
  const origInspectMax = config.maxConcurrentInspects;
  const origProtoInspect = YouTubeAdapter.prototype.inspect;
  const origProtoHasCached = YouTubeAdapter.prototype.hasCachedInspect;
  config.maxConcurrentInspects = 1;

  delete require.cache[require.resolve('../server')];
  const app = require('../server');
  const srv = http.createServer(app);
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;

  let inspectCalls = 0;
  let releaseFirst;
  let markFirstStarted;
  const firstStarted = new Promise((resolve) => { markFirstStarted = resolve; });
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });

  YouTubeAdapter.prototype.hasCachedInspect = function (url) {
    return url.includes('gatecache11');
  };
  YouTubeAdapter.prototype.inspect = async function (url) {
    if (url.includes('gatecache11')) {
      return { platform: 'YouTube', url, id: 'gatecache11', title: 'Cached Gate', status: 'replay', isLive: false, hasReplay: true, formats: [{ formatId: 'best', label: 'Best' }], verified: true };
    }
    inspectCalls += 1;
    const callIdx = inspectCalls;
    if (callIdx === 1) {
      markFirstStarted();
      await firstGate;
    }
    return { platform: 'YouTube', url, id: `slow_${callIdx}`, title: 'Queued Gate', status: 'replay', isLive: false, hasReplay: true, formats: [{ formatId: 'best', label: 'Best' }], verified: true };
  };

  try {
    const postInspect = (url, signal) => fetch(`http://127.0.0.1:${port}/api/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal
    });

    // Hold sole slot open with request 1
    const firstReq = postInspect('https://www.youtube.com/watch?v=slowreq0001');
    await firstStarted;

    // Cached URL must bypass the busy uncached queue immediately
    const cachedResp = await postInspect('https://www.youtube.com/watch?v=gatecache11');
    assert.strictEqual(cachedResp.status, 200);
    assert.strictEqual((await cachedResp.json()).id, 'gatecache11');

    // Fill the 8-slot inspect queue while request 1 still holds the active slot
    const abortIdx0 = new AbortController();
    const queuedReqs = [];
    for (let i = 0; i < 8; i++) {
      queuedReqs.push(postInspect(
        `https://www.youtube.com/watch?v=slowreq00${i + 2}`,
        i === 0 ? abortIdx0.signal : undefined
      ));
    }
    // Wait briefly for Express to parse bodies and park all 8 waiters in inspectGate
    await new Promise((resolve) => setTimeout(resolve, 60));

    // 9th waiting request must fail fast with HTTP 503 + Retry-After
    const overflowResp = await postInspect('https://www.youtube.com/watch?v=overflow001');
    assert.strictEqual(overflowResp.status, 503);
    assert.strictEqual(overflowResp.headers.get('retry-after'), '5');

    // Disconnect queued waiter 0 before slot 1 frees
    abortIdx0.abort();
    await assert.rejects(() => queuedReqs[0], (err) => err.name === 'AbortError');
    await new Promise((resolve) => setTimeout(resolve, 40));

    // Release slot 1 and verify the remaining 7 queued requests succeed while aborted waiter never runs
    releaseFirst();
    const settled = await Promise.all([firstReq, ...queuedReqs.slice(1)]);
    for (const r of settled) assert.strictEqual(r.status, 200);
    assert.strictEqual(inspectCalls, 8, 'Expected 1 initial + 7 non-aborted queued inspections');
    console.log('  ✓ Express /api/inspect queue, cached bypass, client-abort drop, and 503 overflow verified.');
  } finally {
    releaseFirst?.();
    inspectCache.clear();
    config.maxConcurrentInspects = origInspectMax;
    YouTubeAdapter.prototype.inspect = origProtoInspect;
    YouTubeAdapter.prototype.hasCachedInspect = origProtoHasCached;
    srv.close();
  }

  console.log('✓ All Concurrency Gate & Server Queue tests passed!');
  process.exit(0);
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
