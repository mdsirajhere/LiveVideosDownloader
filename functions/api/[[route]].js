/**
 * Cloudflare Pages Function: Universal Edge Gateway for Live Video Downloader
 * Automatically executed on Cloudflare Workers edge network.
 * Handles API inspection, streaming video proxying, and health checks.
 */
export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const route = Array.isArray(params.route) ? params.route.join('/') : (params.route || '');
  const backendUrl = env.BACKEND_URL ? env.BACKEND_URL.replace(/\/+$/, '') : null;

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
          backendStatus: data
        }), {
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (err) {
        return new Response(JSON.stringify({
          status: 'degraded',
          runtime: 'cloudflare-pages-edge',
          backendConnected: false,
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

    try {
      const response = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: newHeaders,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        redirect: 'follow'
      });

      // If backend returns an HTML error (e.g. Render waking up 502/503), convert to clean JSON
      const respContentType = response.headers.get('content-type') || '';
      if (!response.ok && respContentType.includes('text/html')) {
        return new Response(JSON.stringify({
          status: 'error',
          error: 'Backend engine is currently waking up or temporarily unavailable. Please retry in 10-20 seconds.'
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
