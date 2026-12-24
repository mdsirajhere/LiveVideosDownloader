const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const app = require('../server');

function createD1Adapter(sqliteDb) {
  class PreparedStatement {
    constructor(sql, params = []) {
      this.sql = sql;
      this.params = params;
    }
    bind(...params) {
      return new PreparedStatement(this.sql, params);
    }
    async first() {
      const stmt = sqliteDb.prepare(this.sql);
      const row = stmt.get(...this.params);
      return row === undefined ? null : row;
    }
    async all() {
      const stmt = sqliteDb.prepare(this.sql);
      return { results: stmt.all(...this.params), success: true };
    }
    async run() {
      const stmt = sqliteDb.prepare(this.sql);
      const info = stmt.run(...this.params);
      return { success: true, meta: { changes: info.changes } };
    }
  }

  return {
    prepare(sql) {
      return new PreparedStatement(sql);
    },
    async batch(statements) {
      const results = [];
      sqliteDb.exec('BEGIN');
      try {
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sqliteDb.exec('COMMIT');
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
      return results;
    }
  };
}

function initAnalyticsDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE daily_stats (
      day TEXT PRIMARY KEY,
      visits INTEGER NOT NULL DEFAULT 0,
      pageviews INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE active_sessions (
      sid TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      path TEXT NOT NULL DEFAULT '/',
      country TEXT NOT NULL DEFAULT '',
      last_seen INTEGER NOT NULL
    );
    CREATE TABLE daily_platforms (
      day TEXT NOT NULL,
      platform TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, platform)
    );
  `);
  const schemaSql = fs.readFileSync(
    path.join(__dirname, '../scripts/d1_analytics_schema.sql'),
    'utf8'
  );
  sqlite.exec(schemaSql);
  return { sqlite, d1: createD1Adapter(sqlite) };
}

function makeRequest(urlPath, { method = 'GET', headers = {}, body, country = 'US' } = {}) {
  const reqHeaders = new Headers({
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
    ...headers
  });
  const init = { method, headers: reqHeaders };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
    if (!reqHeaders.has('Content-Type')) reqHeaders.set('Content-Type', 'application/json');
  }
  const req = new Request(`https://livevideodownloader.com${urlPath}`, init);
  Object.defineProperty(req, 'cf', { value: { country, colo: 'EWR' } });
  return req;
}

async function run() {
  console.log('--- Running Analytics Tracking & Edge Integration Tests ---');
  const routeSource = fs.readFileSync(
    path.join(__dirname, '../functions/api/[[route]].js'),
    'utf8'
  );
  const routeMod = await import(
    `data:text/javascript;base64,${Buffer.from(routeSource, 'utf8').toString('base64')}`
  );
  const { onRequest } = routeMod;
  const { sqlite, d1 } = initAnalyticsDb();
  const STATS_TOKEN = 'test-secret-token-12345';
  const origFetch = global.fetch;

  async function callEdge(urlPath, options = {}) {
    const routeStr = urlPath.replace(/^\/api\//, '').split('?')[0];
    const pending = [];
    const context = {
      request: makeRequest(urlPath, options),
      env: {
        BACKEND_URL: options.noBackend ? '' : 'https://mock-backend.test',
        ANALYTICS_DB: d1,
        STATS_TOKEN
      },
      params: { route: routeStr ? routeStr.split('/') : [] },
      waitUntil(p) {
        pending.push(Promise.resolve(p));
      }
    };
    const res = await onRequest(context);
    await Promise.all(pending);
    return res;
  }

  let backendHandler = async () => new Response(JSON.stringify({ status: 'error' }), {
    status: 500,
    headers: { 'Content-Type': 'application/json' }
  });

  global.fetch = async (url, init) => backendHandler(String(url), init);

  try {
    // 1. Person s1: YouTube ready inspect -> direct MP4 stream + MP3 stream (no double count!)
    backendHandler = async (url) => {
      if (url.includes('/api/inspect')) {
        return new Response(JSON.stringify({ platform: 'YouTube', status: 'replay', verified: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.includes('/api/stream-download')) {
        return new Response('fake-mp4-bytes', {
          status: 200,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Disposition': 'attachment; filename="vid.mp4"'
          }
        });
      }
      return new Response('{}', { status: 404 });
    };

    const flow1 = 'flow0001aaaaaaaa';
    const sid1 = 'session01aaaaaaa';
    const bd1 = '11111111111111111111111111111111';
    const bd2 = '22222222222222222222222222222222';

    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid1, 'X-LVD-Flow': flow1 },
      body: { url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ' }
    });
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_intent', eventId: `dl_${bd1}`, flowId: flow1, sid: sid1, platform: 'YouTube', method: 'direct', mediaType: 'video' }
    });
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://www.youtube.com/watch?v=LXb3EKWsInQ')}&browserDownload=${bd1}`);
    // Client also confirms completion — must stay 1 download, never 2!
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_result', eventId: `dl_${bd1}`, flowId: flow1, sid: sid1, platform: 'YouTube', method: 'direct', mediaType: 'video', status: 'downloaded', reason: '' }
    });
    // HEAD probe must be ignored!
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://www.youtube.com/watch?v=LXb3EKWsInQ')}&browserDownload=${bd1}`, {
      method: 'HEAD'
    });
    // Same person downloads MP3 audio on same flow1 -> 2nd file on same video!
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_intent', eventId: `dl_${bd2}`, flowId: flow1, sid: sid1, platform: 'YouTube', method: 'direct', mediaType: 'audio' }
    });
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://www.youtube.com/watch?v=LXb3EKWsInQ')}&audioOnly=true&browserDownload=${bd2}`);

    // 2. Person s2: YouTube unverified (bot_verification) + clicks Download -> 424 source_verification_required
    backendHandler = async (url) => {
      if (url.includes('/api/inspect')) {
        return new Response(JSON.stringify({ platform: 'YouTube', status: 'unverified', verified: false, code: 'source_verification_required' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.includes('/api/stream-download')) {
        return new Response(JSON.stringify({ code: 'source_verification_required', error: 'YouTube requires verification before our server can download this video.' }), {
          status: 424,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('{}', { status: 404 });
    };

    const flow2 = 'flow0002bbbbbbbb';
    const sid2 = 'session02bbbbbbb';
    const bd3 = '33333333333333333333333333333333';

    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid2, 'X-LVD-Flow': flow2 },
      body: { url: 'https://www.youtube.com/watch?v=blocked123' }
    });
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_intent', eventId: `dl_${bd3}`, flowId: flow2, sid: sid2, platform: 'YouTube', method: 'direct', mediaType: 'video' }
    });
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://www.youtube.com/watch?v=blocked123')}&browserDownload=${bd3}`);

    // 3. Reverse-order race check on Person s3: Edge 424 source_refused arrives BEFORE download_intent
    backendHandler = async (url) => {
      if (url.includes('/api/inspect')) {
        return new Response(JSON.stringify({ platform: 'YouTube', status: 'unverified', verified: false, code: 'source_timeout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ code: 'source_refused', error: 'YouTube refused request' }), {
        status: 424,
        headers: { 'Content-Type': 'application/json' }
      });
    };
    const flow3 = 'flow0003cccccccc';
    const sid3 = 'session03ccccccc';
    const bd4 = '44444444444444444444444444444444';
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid3, 'X-LVD-Flow': flow3 },
      body: { url: 'https://www.youtube.com/watch?v=refused123' }
    });
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://www.youtube.com/watch?v=refused123')}&browserDownload=${bd4}`);
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_intent', eventId: `dl_${bd4}`, flowId: flow3, sid: sid3, platform: 'YouTube', method: 'direct', mediaType: 'video' }
    });

    // 4. Instagram restricted on server -> rescued & downloaded via Companion Extension (s4)
    backendHandler = async () => new Response(JSON.stringify({
      platform: 'Instagram',
      status: 'restricted',
      error: 'This Instagram post requires sign-in, is age-restricted, or is blocked from public access.'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const flow4 = 'flow0004dddddddd';
    const sid4 = 'session04ddddddd';
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid4, 'X-LVD-Flow': flow4 },
      body: { url: 'https://www.instagram.com/reels/Demo123/' }
    });
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'inspect_companion_rescue', flowId: flow4, sid: sid4, platform: 'Instagram' }
    });
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_result', eventId: 'comp_demo_ig_1', flowId: flow4, sid: sid4, platform: 'Instagram', method: 'companion', mediaType: 'video', status: 'downloaded', reason: '' }
    });

    // 5. Instagram restricted WITHOUT Companion (s5) + s1 trying TikTok (region blocked) & X (downloaded)
    const flow5 = 'flow0005eeeeeeee';
    const sid5 = 'session05eeeeeee';
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid5, 'X-LVD-Flow': flow5 },
      body: { url: 'https://www.instagram.com/reels/PrivateReel/' }
    });

    // s1 tries TikTok region-blocked
    backendHandler = async () => new Response(JSON.stringify({
      platform: 'TikTok',
      status: 'restricted',
      error: 'TikTok is region-restricted or blocked by network providers in this server\'s hosting region.'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid1, 'X-LVD-Flow': 'flow0006ffffffff' },
      body: { url: 'https://www.tiktok.com/@demo/video/123' }
    });

    // s1 tries X and downloads via direct link
    backendHandler = async (url) => {
      if (url.includes('/api/inspect')) {
        return new Response(JSON.stringify({ platform: 'X (Twitter)', status: 'replay', verified: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('x-mp4', { status: 200, headers: { 'Content-Type': 'video/mp4' } });
    };
    const bd5 = '55555555555555555555555555555555';
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid1, 'X-LVD-Flow': 'flow0007gggggggg' },
      body: { url: 'https://x.com/demo/status/999' }
    });
    await callEdge('/api/analytics/event', {
      method: 'POST',
      body: { kind: 'download_intent', eventId: `dl_${bd5}`, flowId: 'flow0007gggggggg', sid: sid1, platform: 'X', method: 'direct', mediaType: 'video' }
    });
    await callEdge(`/api/stream-download?url=${encodeURIComponent('https://x.com/demo/status/999')}&browserDownload=${bd5}`);

    // 6. Live recording Twitch (s6)
    const jobUuid = 'job1234567890abcdef';
    backendHandler = async (url) => {
      if (url.includes('/api/inspect')) {
        return new Response(JSON.stringify({ platform: 'Twitch', status: 'live', isLive: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.includes('/api/jobs')) {
        return new Response(JSON.stringify({ jobId: jobUuid, status: 'recording' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.includes('/api/download/')) {
        return new Response('live-mp4', {
          status: 200,
          headers: { 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="live.mp4"' }
        });
      }
      return new Response('{}', { status: 404 });
    };
    const sid6 = 'session06hhhhhhh';
    const flow8 = 'flow0008hhhhhhhh';
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid6, 'X-LVD-Flow': flow8 },
      body: { url: 'https://www.twitch.tv/shroud' }
    });
    await callEdge('/api/jobs', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid6, 'X-LVD-Flow': flow8 },
      body: { url: 'https://www.twitch.tv/shroud', platform: 'Twitch', isLive: true }
    });
    await callEdge(`/api/download/${jobUuid}?token=valid`);

    // 7. Bot request + malformed 400 inspect must be ignored
    backendHandler = async () => new Response(JSON.stringify({ error: 'Invalid URL' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': sid1, 'X-LVD-Flow': 'flow0009badinput' },
      body: { url: 'not-a-url' }
    });
    backendHandler = async () => new Response(JSON.stringify({ platform: 'YouTube', status: 'replay' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
      body: { url: 'https://www.youtube.com/watch?v=botignored' }
    });

    // Verify stats endpoint auth + summary
    const unauth = await callEdge('/api/analytics/stats', { headers: { Authorization: 'Bearer wrong' } });
    assert.strictEqual(unauth.status, 403);

    const statsRes = await callEdge('/api/analytics/stats', {
      headers: { Authorization: `Bearer ${STATS_TOKEN}` }
    });
    assert.strictEqual(statsRes.status, 200);
    const stats = await statsRes.json();

    console.log('Summary totals:', stats.downloads.totals);
    console.log('Platforms today:', stats.downloads.byPlatformToday);
    console.log('Restriction reasons 7d:', stats.downloads.restrictionReasons7d);

    // Expect: 6 unique people (s1..s6); 8 valid flows (flow1..flow8)
    assert.strictEqual(stats.downloads.totals.peopleTried, 6, '6 unique sessions tried regardless of platform');
    assert.strictEqual(stats.downloads.totals.videosTried, 8, '8 valid video tries across all platforms');
    // Downloaded videos: flow1 (YouTube MP4+MP3), flow4 (IG companion), flow7 (X), flow8 (Twitch live) -> 4 videos, 5 files!
    assert.strictEqual(stats.downloads.totals.videosDownloaded, 4, '4 unique video flows downloaded');
    assert.strictEqual(stats.downloads.totals.filesDownloaded, 5, '5 total downloaded files (2 on YouTube flow1 + IG + X + Twitch)');
    assert.strictEqual(stats.downloads.totals.peopleDownloaded, 3, '3 distinct people downloaded (s1, s4, s6)');
    // Denied by restrictions: flow2 (s2 bot_verification), flow3 (s3 platform_refused), flow5 (s5 login_or_private), flow6 (s1 TikTok region_blocked) -> 4 denied!
    assert.strictEqual(stats.downloads.totals.deniedByRestrictions, 4, '4 video tries denied by restrictions');
    assert.strictEqual(stats.downloads.totals.peopleDenied, 4, '4 distinct people hit a restriction');

    // Run SKILL.md queries directly on SQLite to confirm 100% SQL compatibility with D1/SQLite
    const skillSummary = sqlite.prepare(`
      SELECT
        COUNT(DISTINCT sid) AS people_tried,
        COUNT(*) AS videos_tried,
        COUNT(DISTINCT CASE WHEN outcome = 'downloaded' THEN sid END) AS people_downloaded,
        COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videos_downloaded,
        COALESCE(SUM(download_count), 0) AS files_downloaded,
        COUNT(DISTINCT CASE WHEN outcome = 'denied_restricted' THEN sid END) AS people_denied,
        COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS denied_by_restrictions
      FROM video_flows
    `).get();
    assert.strictEqual(skillSummary.people_tried, 6);
    assert.strictEqual(skillSummary.files_downloaded, 5);
    assert.strictEqual(skillSummary.denied_by_restrictions, 4);

    // 8. Additional platforms supported via generic yt-dlp fallback (Reddit, Pinterest, Vimeo)
    backendHandler = async () => new Response(JSON.stringify({ platform: 'Reddit', status: 'replay', verified: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': 'session07iiiiiii', 'X-LVD-Flow': 'flow0009reddit01' },
      body: { url: 'https://v.redd.it/demo123' }
    });
    const redditRow = sqlite.prepare("SELECT platform, outcome FROM video_flows WHERE flow_id = 'flow0009reddit01'").get();
    assert.strictEqual(redditRow.platform, 'Reddit');
    assert.strictEqual(redditRow.outcome, 'tried_ready');

    // Ensure netflix.com never matches 'x.com' pattern
    backendHandler = async () => new Response(JSON.stringify({ platform: 'Subscription Streaming', status: 'unsupported', officialAppOnly: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
    await callEdge('/api/inspect', {
      method: 'POST',
      headers: { 'X-LVD-Session': 'session07iiiiiii', 'X-LVD-Flow': 'flow0010netflix1' },
      body: { url: 'https://www.netflix.com/watch/123' }
    });
    const netflixRow = sqlite.prepare("SELECT platform, outcome FROM video_flows WHERE flow_id = 'flow0010netflix1'").get();
    assert.strictEqual(netflixRow.platform, 'Subscription Streaming');
    assert.strictEqual(netflixRow.outcome, 'denied_restricted');

    // Check Express local fallback /api/analytics/event
    await new Promise((resolve, reject) => {
      const srv = app.listen(0, '127.0.0.1', () => {
        const port = srv.address().port;
        const req = http.request(
          `http://127.0.0.1:${port}/api/analytics/event`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' } },
          (res) => {
            let txt = '';
            res.on('data', (d) => { txt += d.toString(); });
            res.on('end', () => {
              srv.close();
              try {
                assert.strictEqual(res.statusCode, 200);
                assert.deepStrictEqual(JSON.parse(txt), { ok: true, tracked: false });
                resolve();
              } catch (e) {
                reject(e);
              }
            });
          }
        );
        req.on('error', (e) => { srv.close(); reject(e); });
        req.write(JSON.stringify({ kind: 'download_result' }));
        req.end();
      });
    });

    console.log('✓ All Analytics Tracking & Edge Integration tests passed!');
    process.exit(0);
  } finally {
    global.fetch = origFetch;
    sqlite.close();
  }
}

run().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
