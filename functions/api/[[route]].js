/**
 * Cloudflare Pages Function: Universal Edge Gateway for Live Video Downloader
 * Automatically executed on Cloudflare Workers edge network.
 * Handles API inspection, streaming video proxying, health checks, and first-party visitor analytics.
 */
const BOT_UA_RE = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptimerobot|curl\/|wget|python-requests/i;
const SID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

function isBotRequest(request) {
  const ua = request.headers.get('user-agent') || '';
  return !ua || BOT_UA_RE.test(ua);
}

function detectPlatform(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube';
    if (host.includes('instagram.com') || host.includes('instagr.am')) return 'Instagram';
    if (host.includes('tiktok.com')) return 'TikTok';
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) return 'X';
    if (host.includes('facebook.com') || host.includes('fb.watch')) return 'Facebook';
    if (host.includes('twitch.tv')) return 'Twitch';
    if (rawUrl.includes('.m3u8')) return 'HLS';
  } catch {}
  return 'Other';
}

async function recordPageVisit(db, request, body) {
  if (!db || isBotRequest(request)) return false;
  const sid = typeof body?.sid === 'string' && SID_RE.test(body.sid) ? body.sid : null;
  if (!sid) return false;
  if (body?.leaving === true) {
    await db.prepare('DELETE FROM active_sessions WHERE sid = ?').bind(sid).run();
    return true;
  }

  const rawPath = typeof body?.path === 'string' ? body.path.trim() : '/';
  const path = (rawPath.startsWith('/') ? rawPath : `/${rawPath}`).slice(0, 64) || '/';
  const country = request.cf?.country ? String(request.cf.country).slice(0, 8) : '';
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);

  const upsertSession = db.prepare(
    'INSERT INTO active_sessions (sid, day, path, country, last_seen) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT(sid) DO UPDATE SET day = excluded.day, path = excluded.path, country = excluded.country, last_seen = excluded.last_seen'
  ).bind(sid, day, path, country, now);

  if (body?.heartbeat === true) {
    await upsertSession.run();
    return true;
  }

  const existing = await db.prepare('SELECT day FROM active_sessions WHERE sid = ?').bind(sid).first();
  const countVisit = body?.isNewSession === true && (!existing || existing.day !== day) ? 1 : 0;

  await db.batch([
    upsertSession,
    db.prepare(
      'INSERT INTO daily_stats (day, visits, pageviews) VALUES (?, ?, 1) ' +
      'ON CONFLICT(day) DO UPDATE SET visits = visits + excluded.visits, pageviews = pageviews + 1'
    ).bind(day, countVisit)
  ]);

  if (Math.random() < 0.04) {
    await db.prepare('DELETE FROM active_sessions WHERE last_seen < ?').bind(now - 172800000).run();
  }
  return true;
}

async function recordPlatformInspect(db, rawUrl) {
  if (!db || !rawUrl) return;
  const day = new Date().toISOString().slice(0, 10);
  const platform = detectPlatform(rawUrl);
  await db.prepare(
    'INSERT INTO daily_platforms (day, platform, count) VALUES (?, ?, 1) ' +
    'ON CONFLICT(day, platform) DO UPDATE SET count = count + 1'
  ).bind(day, platform).run();
}

async function readAnalyticsSummary(db) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const weekAgo = new Date(now - 6 * 86400000).toISOString().slice(0, 10);

  const [active90s, active5m, activeList, todayRow, totalsRow, dailyRows, platformRows, countryRows] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS count FROM active_sessions WHERE last_seen >= ?').bind(now - 90000).first(),
    db.prepare('SELECT COUNT(*) AS count FROM active_sessions WHERE last_seen >= ?').bind(now - 300000).first(),
    db.prepare('SELECT path, country, last_seen FROM active_sessions WHERE last_seen >= ? ORDER BY last_seen DESC LIMIT 25').bind(now - 120000).all(),
    db.prepare('SELECT visits, pageviews FROM daily_stats WHERE day = ?').bind(day).first(),
    db.prepare('SELECT COALESCE(SUM(visits), 0) AS totalVisits, COALESCE(SUM(pageviews), 0) AS totalPageviews FROM daily_stats').first(),
    db.prepare('SELECT day, visits, pageviews FROM daily_stats WHERE day >= ? ORDER BY day DESC LIMIT 14').bind(weekAgo).all(),
    db.prepare('SELECT platform, count FROM daily_platforms WHERE day = ? ORDER BY count DESC').bind(day).all(),
    db.prepare("SELECT country, COUNT(*) AS sessions FROM active_sessions WHERE last_seen >= ? AND country != '' GROUP BY country ORDER BY sessions DESC LIMIT 15").bind(now - 300000).all()
  ]);

  return {
    day,
    activeNow90s: active90s?.count || 0,
    activeNow5m: active5m?.count || 0,
    activeSessions: activeList?.results || [],
    today: {
      visits: todayRow?.visits || 0,
      pageviews: todayRow?.pageviews || 0
    },
    totals: {
      visits: totalsRow?.totalVisits || 0,
      pageviews: totalsRow?.totalPageviews || 0
    },
    last7Days: dailyRows?.results || [],
    platformsToday: platformRows?.results || [],
    activeCountries5m: countryRows?.results || []
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const route = Array.isArray(params.route) ? params.route.join('/') : (params.route || '');
  const backendUrl = env.BACKEND_URL ? env.BACKEND_URL.replace(/\/+$/, '') : null;

  // 0. First-Party Visitor Beacon & Protected Stats Endpoint (Cloudflare Edge + D1)
  if (route === 'analytics/visit' && request.method === 'POST') {
    try {
      const body = await request.json().catch(() => ({}));
      const tracked = await recordPageVisit(env.ANALYTICS_DB, request, body);
      return new Response(JSON.stringify({ ok: true, tracked }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    } catch {
      return new Response(JSON.stringify({ ok: true, tracked: false }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }
  }

  if (route === 'analytics/stats' && request.method === 'GET') {
    const authHeader = request.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || url.searchParams.get('token') || '';
    if (!env.STATS_TOKEN || token !== env.STATS_TOKEN) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }
    if (!env.ANALYTICS_DB) {
      return new Response(JSON.stringify({ error: 'ANALYTICS_DB is not bound' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }
    const summary = await readAnalyticsSummary(env.ANALYTICS_DB);
    return new Response(JSON.stringify(summary), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }

  // 1. Edge Health & Status Check
  if (route === 'health') {
    if (backendUrl) {
      try {
        const backendHealth = await fetch(`${backendUrl}/api/health`, {
          headers: { 'User-Agent': 'Cloudflare-Pages-Edge' }
        });
        const data = await backendHealth.json();
        return new Response(JSON.stringify({
          status: 'ok',
          runtime: 'cloudflare-pages-fullstack',
          edgeLocation: request.cf ? request.cf.colo : 'local',
          backendConnected: true,
          analyticsConnected: Boolean(env.ANALYTICS_DB),
          backendStatus: data
        }), {
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (err) {
        return new Response(JSON.stringify({
          status: 'degraded',
          runtime: 'cloudflare-pages-edge',
          backendConnected: false,
          analyticsConnected: Boolean(env.ANALYTICS_DB),
          error: 'Backend engine unreachable: ' + err.message
        }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    return new Response(JSON.stringify({
      status: 'ok',
      runtime: 'cloudflare-pages-edge-standalone',
      edgeLocation: request.cf ? request.cf.colo : 'local',
      backendConnected: false,
      analyticsConnected: Boolean(env.ANALYTICS_DB),
      message: 'Running directly on Cloudflare Workers edge. For YouTube & Twitch audio remuxing, set BACKEND_URL in Cloudflare Pages Settings.'
    }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 2. Full-Stack Mode: Seamlessly proxy media inspection, streaming downloads, and jobs
  if (backendUrl) {
    const targetUrl = new URL(`${backendUrl}/api/${route}${url.search}`);

    // Clean headers for proxying: strip incoming browser Host and Cloudflare internal headers
    const newHeaders = new Headers();
    const allowedHeaders = ['content-type', 'accept', 'range', 'cache-control'];
    for (const [key, value] of request.headers.entries()) {
      if (allowedHeaders.includes(key.toLowerCase())) {
        newHeaders.set(key, value);
      }
    }
    newHeaders.set('Host', targetUrl.host);
    newHeaders.set('User-Agent', 'LiveVideoDownloader-Edge/2.0');
    newHeaders.set('X-Forwarded-Host', url.host);
    newHeaders.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
    if (request.headers.get('cf-connecting-ip')) {
      newHeaders.set('X-Forwarded-For', request.headers.get('cf-connecting-ip'));
    }

    const isInspectPost = route === 'inspect' && request.method === 'POST';
    const rawBody = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();

    try {
      const response = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: newHeaders,
        body: rawBody,
        redirect: 'follow'
      });

      if (isInspectPost && response.ok && env.ANALYTICS_DB && rawBody) {
        try {
          const parsedReq = JSON.parse(rawBody);
          if (parsedReq?.url) {
            const trackPromise = recordPlatformInspect(env.ANALYTICS_DB, parsedReq.url).catch(() => {});
            if (typeof context.waitUntil === 'function') context.waitUntil(trackPromise);
          }
        } catch {}
      }

      const respContentType = response.headers.get('content-type') || '';
      if ([502, 503, 504].includes(response.status) && !respContentType.includes('application/json')) {
        return new Response(JSON.stringify({
          status: 'error',
          error: 'The video backend is temporarily unavailable. Please try again shortly.'
        }), {
          status: response.status,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      // Stream the response directly to client (supports on-the-fly chunked video streaming)
      const respHeaders = new Headers(response.headers);
      respHeaders.set('Access-Control-Allow-Origin', '*');

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: respHeaders
      });
    } catch (err) {
      return new Response(JSON.stringify({
        status: 'error',
        error: 'Failed to connect to Live Video Downloader video backend: ' + err.message
      }), {
        status: 502,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
  }

  // 3. Standalone Edge Mode (Direct HLS on Cloudflare Workers)
  if (route === 'inspect' && request.method === 'POST') {
    try {
      const body = await request.json();
      const streamUrl = body.url ? body.url.trim() : '';

      // Direct HLS Master Playlist inspection at the Edge
      if (streamUrl.includes('.m3u8')) {
        if (env.ANALYTICS_DB && typeof context.waitUntil === 'function') {
          context.waitUntil(recordPlatformInspect(env.ANALYTICS_DB, streamUrl).catch(() => {}));
        }
        const hlsRes = await fetch(streamUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
        });
        if (hlsRes.ok) {
          const m3u8Text = await hlsRes.text();
          const isLive = !m3u8Text.includes('#EXT-X-ENDLIST');
          return new Response(JSON.stringify({
            platform: 'Standard HLS Stream',
            url: streamUrl,
            title: 'Direct HLS Stream',
            creator: 'Public Broadcaster',
            status: isLive ? 'live' : 'replay',
            isLive,
            hasReplay: !isLive,
            formats: [{
              formatId: 'best',
              resolution: 'Source',
              ext: 'mp4',
              label: 'Original Stream Feed'
            }],
            recordingNotice: 'Processed via Cloudflare Edge Network.'
          }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }

      // Guidance if backend is not yet linked
      return new Response(JSON.stringify({
        status: 'unsupported',
        officialAppOnly: true,
        officialAppUrl: streamUrl,
        error: 'To download YouTube and Twitch streams on Cloudflare Pages, link your backend engine in Cloudflare Pages Environment Variables (set BACKEND_URL).'
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), { status: 400 });
    }
  }

  return new Response(JSON.stringify({
    error: 'Endpoint requires BACKEND_URL configured in Cloudflare Pages environment variables.'
  }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' }
  });
}
