/**
 * Cloudflare Pages Function: Universal Edge Gateway for Live Video Downloader
 * Automatically executed on Cloudflare Workers edge network.
 * Handles API inspection, streaming video proxying, health checks, and first-party visitor analytics.
 */
const BOT_UA_RE = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptimerobot|curl\/|wget|python-requests/i;
const SID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const RESTRICTION_ERR_RE = /sign[\s-]?in|log[\s-]?in|confirm you|not a bot|verification|403|429|too many requests|rate limit|refused|private|restricted|age[\s-]?restricted|copyright|blocked|geo|region|checkpoint|empty media|unauthorized|protected account|requires authentication|drm|official app|unavailable/i;

function isBotRequest(request) {
  const ua = request.headers.get('user-agent') || '';
  return !ua || BOT_UA_RE.test(ua);
}

const EDGE_PLATFORM_PATTERNS = [
  [['youtube.com', 'youtu.be'], 'YouTube'],
  [['instagram.com', 'instagr.am'], 'Instagram'],
  [['tiktok.com'], 'TikTok'],
  [['x.com', 'twitter.com', 't.co'], 'X'],
  [['facebook.com', 'fb.watch', 'fb.com'], 'Facebook'],
  [['twitch.tv'], 'Twitch'],
  [['reddit.com', 'redd.it', 'v.redd.it'], 'Reddit'],
  [['pinterest.', 'pin.it'], 'Pinterest'],
  [['threads.net', 'threads.com'], 'Threads'],
  [['vimeo.com'], 'Vimeo'],
  [['dailymotion.com', 'dai.ly'], 'Dailymotion'],
  [['snapchat.com'], 'Snapchat'],
  [['linkedin.com', 'lnkd.in'], 'LinkedIn'],
  [['bilibili.com', 'b23.tv'], 'Bilibili'],
  [['rumble.com'], 'Rumble'],
  [['kick.com'], 'Kick'],
  [['soundcloud.com'], 'SoundCloud'],
  [['streamable.com'], 'Streamable'],
  [['imgur.com'], 'Imgur'],
  [['tumblr.com'], 'Tumblr'],
  [['vk.com', 'vkvideo.ru'], 'VK'],
  [['ok.ru'], 'OK.ru'],
  [['ted.com'], 'TED'],
  [['bandcamp.com'], 'Bandcamp'],
  [['bsky.app'], 'Bluesky'],
  [['t.me', 'telegram.org', 'telegram.me'], 'Telegram'],
  [['sharechat.com'], 'ShareChat'],
  [['drive.google.com'], 'Google Drive'],
  [['terabox.com', '1024terabox.com', 'teraboxapp.com'], 'Terabox']
];

function detectPlatform(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    for (const [patterns, label] of EDGE_PLATFORM_PATTERNS) {
      if (patterns.some((p) => (p.endsWith('.') ? host.includes(p) : host === p || host.endsWith(`.${p}`)))) {
        return label;
      }
    }
    if (rawUrl.includes('.m3u8')) return 'HLS';
  } catch {}
  return 'Other';
}

function normalizePlatform(rawPlatform, rawUrl) {
  if (rawUrl) {
    const detected = detectPlatform(rawUrl);
    if (detected !== 'Other') return detected;
  }
  const p = String(rawPlatform || '').trim();
  if (!p) return 'Other';
  const low = p.toLowerCase();
  if (low.includes('youtube')) return 'YouTube';
  if (low.includes('instagram')) return 'Instagram';
  if (low.includes('tiktok')) return 'TikTok';
  if (low === 'x' || low.includes('twitter') || low.startsWith('x ')) return 'X';
  if (low.includes('facebook')) return 'Facebook';
  if (low.includes('twitch')) return 'Twitch';
  if (low.includes('hls')) return 'HLS';
  if (low.includes('subscription')) return 'Subscription Streaming';
  if (low.includes('vimeo')) return 'Vimeo';
  return p.slice(0, 32);
}

async function resolveActorSid(request, day, explicitSid) {
  if (typeof explicitSid === 'string' && SID_RE.test(explicitSid)) return explicitSid;
  const headerSid = request.headers.get('X-LVD-Session');
  if (typeof headerSid === 'string' && SID_RE.test(headerSid)) return headerSid;
  const ip = request.headers.get('cf-connecting-ip') || '';
  const ua = request.headers.get('user-agent') || '';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${day}|${ip}|${ua}|lvd-edge-session`)
  );
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `edge_${hex.slice(0, 20)}`;
}

function getValidId(val) {
  return typeof val === 'string' && ID_RE.test(val) ? val : null;
}

async function timingSafeTokenMatch(provided, expected) {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(provided))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(expected)))
  ]);
  if (typeof crypto.subtle?.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(a, b);
  }
  const va = new Uint8Array(a);
  const vb = new Uint8Array(b);
  let diff = va.length ^ vb.length;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

function detectRestrictionReason(code, errText) {
  const err = String(errText || '');
  if (code === 'source_verification_required' || /not a bot|confirm your identity|verification required/i.test(err)) {
    return 'bot_verification';
  }
  if (code === 'source_refused' || /403|429|refused|too many requests|rate limit/i.test(err)) {
    return 'platform_refused';
  }
  if (/region|geo|blocked by network/i.test(err)) return 'region_blocked';
  if (/login|sign[\s-]?in|log[\s-]?in|checkpoint|empty media|private|protected account|requires authentication/i.test(err)) {
    return 'login_or_private';
  }
  if (/drm|subscription|privacy settings|paid showcase|official app|third-party/i.test(err)) {
    return 'drm_or_unsupported';
  }
  if (code === 'source_unavailable' || /unavailable/i.test(err)) return 'unavailable_or_removed';
  return 'platform_restricted';
}

function classifyInspectOutcome(statusCode, data) {
  if (statusCode === 400) {
    const err = String(data?.error || '');
    if (/unsupported platform/i.test(err)) {
      return { trackable: true, inspectStatus: 'unsupported', outcome: 'unsupported', reason: 'unsupported_platform', mediaType: '' };
    }
    return { trackable: false };
  }

  if (!data || typeof data !== 'object') {
    if (statusCode === 502 || statusCode === 503) {
      return { trackable: true, inspectStatus: 'error', outcome: 'failed_error', reason: 'backend_unavailable', mediaType: '' };
    }
    if (statusCode === 504) {
      return { trackable: true, inspectStatus: 'error', outcome: 'failed_timeout', reason: 'timeout', mediaType: '' };
    }
    return { trackable: true, inspectStatus: 'error', outcome: 'failed_error', reason: 'server_error', mediaType: '' };
  }

  const st = String(data.status || '');
  const code = String(data.code || '');
  const err = String(data.error || '');

  if (st === 'replay' || st === 'live') {
    return {
      trackable: true,
      inspectStatus: st,
      outcome: 'tried_ready',
      reason: '',
      mediaType: data.isLive || st === 'live' ? 'live' : 'video'
    };
  }

  if (st === 'unverified') {
    if (code === 'source_timeout') {
      return { trackable: true, inspectStatus: 'unverified', outcome: 'failed_timeout', reason: 'timeout', mediaType: 'video' };
    }
    if (code === 'engine_configuration') {
      return { trackable: true, inspectStatus: 'unverified', outcome: 'failed_error', reason: 'server_config', mediaType: 'video' };
    }
    return {
      trackable: true,
      inspectStatus: 'unverified',
      outcome: 'denied_restricted',
      reason: code === 'source_refused' ? 'platform_refused' : (code === 'source_verification_required' ? 'bot_verification' : 'verification_unconfirmed'),
      mediaType: 'video'
    };
  }

  if (st === 'restricted') {
    return {
      trackable: true,
      inspectStatus: 'restricted',
      outcome: 'denied_restricted',
      reason: detectRestrictionReason(code, err),
      mediaType: ''
    };
  }

  if (st === 'unsupported') {
    if (/not found|does not exist/i.test(err)) {
      return { trackable: true, inspectStatus: 'not_found', outcome: 'not_found', reason: '', mediaType: '' };
    }
    if (data.officialAppOnly || data.platform === 'Subscription Streaming' || data.platform === 'Vimeo' || /drm|subscription|protected|privacy|paid|official app|third-party/i.test(err)) {
      return { trackable: true, inspectStatus: 'unsupported', outcome: 'denied_restricted', reason: 'drm_or_unsupported', mediaType: '' };
    }
    return { trackable: true, inspectStatus: 'unsupported', outcome: 'unsupported', reason: 'unsupported_platform', mediaType: '' };
  }

  if (st === 'not_found' || st === 'ended') {
    return { trackable: true, inspectStatus: st, outcome: 'not_found', reason: '', mediaType: '' };
  }

  if (/waking up|backend engine/i.test(err) || statusCode === 502 || statusCode === 503) {
    return { trackable: true, inspectStatus: 'error', outcome: 'failed_error', reason: 'backend_unavailable', mediaType: '' };
  }
  if (RESTRICTION_ERR_RE.test(err)) {
    return {
      trackable: true,
      inspectStatus: 'error',
      outcome: 'denied_restricted',
      reason: detectRestrictionReason(code, err),
      mediaType: ''
    };
  }
  if (/timeout|timed out/i.test(err) || statusCode === 504) {
    return { trackable: true, inspectStatus: 'error', outcome: 'failed_timeout', reason: 'timeout', mediaType: '' };
  }
  return { trackable: true, inspectStatus: 'error', outcome: 'failed_error', reason: 'extraction_failed', mediaType: '' };
}

function classifyDownloadError(statusCode, data) {
  const code = String(data?.code || '');
  const err = String(data?.error || '');

  if (code === 'source_verification_required' || /not a bot|verification/i.test(err)) {
    return { status: 'denied_restricted', reason: 'bot_verification' };
  }
  if (code === 'source_refused' || /403|429|refused|sign[\s-]?in|log[\s-]?in|bot|private|restricted|did not expose an audio/i.test(err)) {
    return { status: 'denied_restricted', reason: /audio/i.test(err) ? 'ig_audio_restricted' : 'platform_refused' };
  }
  if (code === 'source_unavailable' || /unavailable/i.test(err)) {
    return { status: 'denied_restricted', reason: 'unavailable_or_removed' };
  }
  if (code === 'quality_unavailable') {
    return { status: 'failed_error', reason: 'quality_unavailable' };
  }
  if (code === 'source_timeout' || statusCode === 504 || /timeout|too long/i.test(err)) {
    return { status: 'failed_timeout', reason: 'timeout' };
  }
  if (statusCode === 502 || statusCode === 503 || /waking|backend|temporarily unavailable|failed to connect/i.test(err)) {
    return { status: 'failed_error', reason: 'backend_unavailable' };
  }
  if (RESTRICTION_ERR_RE.test(err)) {
    return { status: 'denied_restricted', reason: detectRestrictionReason(code, err) };
  }
  return { status: 'failed_error', reason: 'stream_failed' };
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

function buildSyncVideoFlowStmt(flowId, status, reason, mediaType, now) {
  return db => db.prepare(
    'UPDATE video_flows SET ' +
    'download_count = COALESCE((SELECT COUNT(*) FROM download_events WHERE flow_id = ?1 AND status = \'downloaded\'), 0), ' +
    'denied_count = COALESCE((SELECT COUNT(*) FROM download_events WHERE flow_id = ?1 AND status = \'denied_restricted\'), 0), ' +
    'download_status = CASE ' +
      'WHEN EXISTS(SELECT 1 FROM download_events WHERE flow_id = ?1 AND status = \'downloaded\') THEN \'downloaded\' ' +
      'WHEN ?2 != \'\' AND ?2 != \'pending\' THEN ?2 ' +
      'ELSE download_status END, ' +
    'outcome = CASE ' +
      'WHEN EXISTS(SELECT 1 FROM download_events WHERE flow_id = ?1 AND status = \'downloaded\') THEN \'downloaded\' ' +
      'WHEN outcome = \'downloaded\' THEN \'downloaded\' ' +
      'WHEN ?2 IN (\'denied_restricted\', \'failed_timeout\', \'failed_error\') THEN ?2 ' +
      'ELSE outcome END, ' +
    'restriction_reason = CASE ' +
      'WHEN EXISTS(SELECT 1 FROM download_events WHERE flow_id = ?1 AND status = \'downloaded\') OR outcome = \'downloaded\' THEN \'\' ' +
      'WHEN ?3 != \'\' THEN ?3 ' +
      'ELSE restriction_reason END, ' +
    'media_type = CASE WHEN ?4 != \'\' THEN ?4 ELSE media_type END, ' +
    'updated_ts = ?5 ' +
    'WHERE flow_id = ?1'
  ).bind(flowId, status, reason || '', mediaType || '', now);
}

async function recordInspectFlow(db, request, { streamUrl, responseStatus, data, flowIdOverride }) {
  if (!db || isBotRequest(request)) return;
  const classified = classifyInspectOutcome(responseStatus, data);
  if (!classified.trackable) return;

  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const country = request.cf?.country ? String(request.cf.country).slice(0, 8) : '';
  const platform = normalizePlatform(data?.platform, streamUrl);
  const flowId = flowIdOverride || getValidId(request.headers.get('X-LVD-Flow')) || `flow_${crypto.randomUUID().replace(/-/g, '')}`;
  const sid = await resolveActorSid(request, day);
  const deniedInc = classified.outcome === 'denied_restricted' ? 1 : 0;

  await db.batch([
    db.prepare(
      'INSERT INTO video_flows (flow_id, sid, day, ts, updated_ts, country, platform, inspect_status, download_status, outcome, restriction_reason, download_count, denied_count, media_type) ' +
      'VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, \'none\', ?8, ?9, 0, ?10, ?11) ' +
      'ON CONFLICT(flow_id) DO UPDATE SET ' +
        'sid = COALESCE(NULLIF(excluded.sid, \'\'), video_flows.sid), ' +
        'platform = CASE WHEN excluded.platform != \'Other\' THEN excluded.platform ELSE video_flows.platform END, ' +
        'inspect_status = excluded.inspect_status, ' +
        'outcome = CASE WHEN video_flows.outcome = \'downloaded\' THEN \'downloaded\' ELSE excluded.outcome END, ' +
        'restriction_reason = CASE WHEN video_flows.outcome = \'downloaded\' THEN \'\' ELSE excluded.restriction_reason END, ' +
        'media_type = COALESCE(NULLIF(excluded.media_type, \'\'), video_flows.media_type), ' +
        'updated_ts = excluded.updated_ts'
    ).bind(flowId, sid, day, now, country, platform, classified.inspectStatus, classified.outcome, classified.reason || '', deniedInc, classified.mediaType || ''),
    db.prepare(
      'INSERT INTO daily_platforms (day, platform, count) VALUES (?1, ?2, 1) ' +
      'ON CONFLICT(day, platform) DO UPDATE SET count = count + 1'
    ).bind(day, platform)
  ]);
}

async function recordLiveJobStart(db, request, { rawUrl, platformHint, jobId }) {
  if (!db || !jobId || isBotRequest(request)) return;
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const country = request.cf?.country ? String(request.cf.country).slice(0, 8) : '';
  const sid = await resolveActorSid(request, day);
  const flowId = getValidId(request.headers.get('X-LVD-Flow')) || '';
  const platform = normalizePlatform(platformHint, rawUrl);
  const eventId = `live_dl_${jobId}`;

  const statements = [
    db.prepare(
      'INSERT INTO download_events (event_id, flow_id, sid, day, ts, country, platform, method, media_type, status, reason) ' +
      'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, \'live_job\', \'live\', \'recording\', \'\') ' +
      'ON CONFLICT(event_id) DO UPDATE SET ' +
        'flow_id = COALESCE(NULLIF(excluded.flow_id, \'\'), download_events.flow_id), ' +
        'sid = COALESCE(NULLIF(excluded.sid, \'\'), download_events.sid)'
    ).bind(eventId, flowId, sid, day, now, country, platform)
  ];
  if (flowId) {
    statements.push(
      db.prepare(
        'UPDATE video_flows SET download_status = CASE WHEN download_status = \'downloaded\' THEN \'downloaded\' ELSE \'recording_started\' END, updated_ts = ?2 WHERE flow_id = ?1'
      ).bind(flowId, now)
    );
  }
  await db.batch(statements);
}

async function recordEdgeDownloadOutcome(db, request, { eventId, streamUrl, platformHint, method, mediaType, status, reason, createFlowIfMissing }) {
  if (!db || !eventId || isBotRequest(request)) return;
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const country = request.cf?.country ? String(request.cf.country).slice(0, 8) : '';
  const existing = await db.prepare('SELECT flow_id, sid, platform FROM download_events WHERE event_id = ?1').bind(eventId).first();
  const flowId = existing?.flow_id || getValidId(request.headers.get('X-LVD-Flow')) || (createFlowIfMissing ? `direct_${eventId}` : '');
  const sid = existing?.sid || await resolveActorSid(request, day);
  const platform = existing?.platform && existing.platform !== 'Other' ? existing.platform : normalizePlatform(platformHint, streamUrl);

  const statements = [];
  if (createFlowIfMissing && flowId) {
    statements.push(
      db.prepare(
        'INSERT OR IGNORE INTO video_flows (flow_id, sid, day, ts, updated_ts, country, platform, inspect_status, download_status, outcome, restriction_reason, download_count, denied_count, media_type) ' +
        'VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, \'direct_only\', \'pending\', \'tried_ready\', \'\', 0, 0, ?7)'
      ).bind(flowId, sid, day, now, country, platform, mediaType || 'video')
    );
  }

  statements.push(
    db.prepare(
      'INSERT INTO download_events (event_id, flow_id, sid, day, ts, country, platform, method, media_type, status, reason) ' +
      'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) ' +
      'ON CONFLICT(event_id) DO UPDATE SET ' +
        'flow_id = COALESCE(NULLIF(download_events.flow_id, \'\'), excluded.flow_id), ' +
        'sid = COALESCE(NULLIF(download_events.sid, \'\'), excluded.sid), ' +
        'platform = CASE WHEN excluded.platform != \'Other\' THEN excluded.platform ELSE download_events.platform END, ' +
        'status = CASE WHEN download_events.status = \'downloaded\' THEN \'downloaded\' ELSE excluded.status END, ' +
        'reason = CASE WHEN download_events.status = \'downloaded\' THEN \'\' ELSE excluded.reason END'
    ).bind(eventId, flowId, sid, day, now, country, platform, method || 'direct', mediaType || 'video', status, reason || '')
  );

  if (flowId) {
    statements.push(buildSyncVideoFlowStmt(flowId, status, reason, mediaType, now)(db));
  }
  await db.batch(statements);
}

async function handleClientAnalyticsEvent(db, request, body) {
  if (!db || isBotRequest(request)) return false;
  const kind = String(body?.kind || '');
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const country = request.cf?.country ? String(request.cf.country).slice(0, 8) : '';
  const sid = typeof body?.sid === 'string' && SID_RE.test(body.sid) ? body.sid : await resolveActorSid(request, day);
  const flowId = getValidId(body?.flowId) || '';
  const platform = normalizePlatform(body?.platform, body?.url);

  if (kind === 'inspect_companion_rescue' && flowId) {
    await db.prepare(
      'UPDATE video_flows SET ' +
      'inspect_status = \'ready_companion\', ' +
      'outcome = CASE WHEN outcome = \'downloaded\' THEN \'downloaded\' ELSE \'tried_ready\' END, ' +
      'restriction_reason = CASE WHEN outcome = \'downloaded\' THEN restriction_reason ELSE \'\' END, ' +
      'platform = CASE WHEN ?2 != \'Other\' THEN ?2 ELSE platform END, ' +
      'updated_ts = ?3 ' +
      'WHERE flow_id = ?1'
    ).bind(flowId, platform, now).run();
    return true;
  }

  if (kind === 'download_intent' || kind === 'download_result') {
    const eventId = getValidId(body?.eventId) || `dl_${crypto.randomUUID().replace(/-/g, '')}`;
    const method = ['direct', 'companion', 'live_job'].includes(body?.method) ? body.method : 'direct';
    const mediaType = ['video', 'audio', 'live'].includes(body?.mediaType) ? body.mediaType : 'video';
    let status = kind === 'download_intent' ? 'pending' : String(body?.status || 'failed_error');
    if (!['pending', 'downloaded', 'denied_restricted', 'failed_timeout', 'failed_error'].includes(status)) {
      status = 'failed_error';
    }
    const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 64) : '';

    const statements = [];
    if (flowId) {
      statements.push(
        db.prepare(
          'INSERT OR IGNORE INTO video_flows (flow_id, sid, day, ts, updated_ts, country, platform, inspect_status, download_status, outcome, restriction_reason, download_count, denied_count, media_type) ' +
          'VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, \'ready\', \'pending\', \'tried_ready\', \'\', 0, 0, ?7)'
        ).bind(flowId, sid, day, now, country, platform, mediaType)
      );
    }

    statements.push(
      db.prepare(
        'INSERT INTO download_events (event_id, flow_id, sid, day, ts, country, platform, method, media_type, status, reason) ' +
        'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) ' +
        'ON CONFLICT(event_id) DO UPDATE SET ' +
          'flow_id = COALESCE(NULLIF(excluded.flow_id, \'\'), download_events.flow_id), ' +
          'sid = COALESCE(NULLIF(excluded.sid, \'\'), download_events.sid), ' +
          'platform = CASE WHEN excluded.platform != \'Other\' THEN excluded.platform ELSE download_events.platform END, ' +
          'method = CASE WHEN excluded.method != \'direct\' THEN excluded.method ELSE download_events.method END, ' +
          'media_type = COALESCE(NULLIF(excluded.media_type, \'\'), download_events.media_type), ' +
          'status = CASE ' +
            'WHEN download_events.status = \'downloaded\' THEN \'downloaded\' ' +
            'WHEN excluded.status = \'pending\' AND download_events.status IN (\'denied_restricted\', \'failed_timeout\', \'failed_error\') THEN download_events.status ' +
            'ELSE excluded.status END, ' +
          'reason = CASE ' +
            'WHEN download_events.status = \'downloaded\' OR excluded.status = \'downloaded\' THEN \'\' ' +
            'WHEN excluded.status = \'pending\' AND download_events.status IN (\'denied_restricted\', \'failed_timeout\', \'failed_error\') THEN download_events.reason ' +
            'ELSE COALESCE(NULLIF(excluded.reason, \'\'), download_events.reason) END'
      ).bind(eventId, flowId, sid, day, now, country, platform, method, mediaType, status, reason)
    );

    if (flowId) {
      const effectiveRow = await db.prepare('SELECT status, reason FROM download_events WHERE event_id = ?1').bind(eventId).first();
      const syncStatus = (status === 'pending' && effectiveRow?.status && effectiveRow.status !== 'pending')
        ? effectiveRow.status
        : status;
      const syncReason = (status === 'pending' && effectiveRow?.reason) ? effectiveRow.reason : reason;
      statements.push(buildSyncVideoFlowStmt(flowId, syncStatus, syncReason, mediaType, now)(db));
    }

    await db.batch(statements);
    return true;
  }

  return false;
}

async function readAnalyticsSummary(db) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const weekAgo = new Date(now - 6 * 86400000).toISOString().slice(0, 10);

  const [
    active90s, active5m, activeList, todayRow, totalsRow, dailyRows, platformRows, countryRows,
    dlTodayRow, dlTotalsRow, dlFilesTodayRow, dlFilesTotalsRow, dlDailyRows, dlPlatformsToday, dlReasons7d
  ] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS count FROM active_sessions WHERE last_seen >= ?').bind(now - 90000).first(),
    db.prepare('SELECT COUNT(*) AS count FROM active_sessions WHERE last_seen >= ?').bind(now - 300000).first(),
    db.prepare('SELECT path, country, last_seen FROM active_sessions WHERE last_seen >= ? ORDER BY last_seen DESC LIMIT 25').bind(now - 120000).all(),
    db.prepare('SELECT visits, pageviews FROM daily_stats WHERE day = ?').bind(day).first(),
    db.prepare('SELECT COALESCE(SUM(visits), 0) AS totalVisits, COALESCE(SUM(pageviews), 0) AS totalPageviews FROM daily_stats').first(),
    db.prepare('SELECT day, visits, pageviews FROM daily_stats WHERE day >= ? ORDER BY day DESC LIMIT 14').bind(weekAgo).all(),
    db.prepare('SELECT platform, count FROM daily_platforms WHERE day = ? ORDER BY count DESC').bind(day).all(),
    db.prepare("SELECT country, COUNT(*) AS sessions FROM active_sessions WHERE last_seen >= ? AND country != '' GROUP BY country ORDER BY sessions DESC LIMIT 15").bind(now - 300000).all(),
    db.prepare(
      "SELECT COUNT(DISTINCT sid) AS peopleTried, COUNT(*) AS videosTried, " +
      "COUNT(DISTINCT CASE WHEN outcome = 'downloaded' THEN sid END) AS peopleDownloaded, " +
      "COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videosDownloaded, " +
      "COUNT(DISTINCT CASE WHEN outcome = 'denied_restricted' THEN sid END) AS peopleDenied, " +
      "COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS deniedRestricted, " +
      "COALESCE(SUM(CASE WHEN outcome IN ('failed_timeout', 'failed_error', 'unsupported', 'not_found') THEN 1 ELSE 0 END), 0) AS failedOther " +
      "FROM video_flows WHERE day = ?"
    ).bind(day).first().catch(() => null),
    db.prepare(
      "SELECT COUNT(DISTINCT sid) AS peopleTried, COUNT(*) AS videosTried, " +
      "COUNT(DISTINCT CASE WHEN outcome = 'downloaded' THEN sid END) AS peopleDownloaded, " +
      "COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videosDownloaded, " +
      "COUNT(DISTINCT CASE WHEN outcome = 'denied_restricted' THEN sid END) AS peopleDenied, " +
      "COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS deniedRestricted, " +
      "COALESCE(SUM(CASE WHEN outcome IN ('failed_timeout', 'failed_error', 'unsupported', 'not_found') THEN 1 ELSE 0 END), 0) AS failedOther " +
      "FROM video_flows"
    ).first().catch(() => null),
    db.prepare("SELECT COUNT(*) AS count FROM download_events WHERE day = ? AND status = 'downloaded'").bind(day).first().catch(() => null),
    db.prepare("SELECT COUNT(*) AS count FROM download_events WHERE status = 'downloaded'").first().catch(() => null),
    db.prepare(
      "SELECT day, COUNT(DISTINCT sid) AS peopleTried, COUNT(*) AS videosTried, " +
      "COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videosDownloaded, " +
      "COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS deniedRestricted " +
      "FROM video_flows WHERE day >= ? GROUP BY day ORDER BY day DESC LIMIT 14"
    ).bind(weekAgo).all().catch(() => ({ results: [] })),
    db.prepare(
      "SELECT platform, COUNT(DISTINCT sid) AS peopleTried, COUNT(*) AS videosTried, " +
      "COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS downloaded, " +
      "COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS deniedRestricted " +
      "FROM video_flows WHERE day = ? GROUP BY platform ORDER BY videosTried DESC"
    ).bind(day).all().catch(() => ({ results: [] })),
    db.prepare(
      "SELECT platform, COALESCE(NULLIF(restriction_reason, ''), 'unspecified') AS reason, COUNT(*) AS count " +
      "FROM video_flows WHERE day >= ? AND outcome = 'denied_restricted' " +
      "GROUP BY platform, reason ORDER BY count DESC LIMIT 20"
    ).bind(weekAgo).all().catch(() => ({ results: [] }))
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
    activeCountries5m: countryRows?.results || [],
    downloads: {
      today: {
        peopleTried: dlTodayRow?.peopleTried || 0,
        videosTried: dlTodayRow?.videosTried || 0,
        peopleDownloaded: dlTodayRow?.peopleDownloaded || 0,
        videosDownloaded: dlTodayRow?.videosDownloaded || 0,
        filesDownloaded: dlFilesTodayRow?.count || 0,
        peopleDenied: dlTodayRow?.peopleDenied || 0,
        deniedByRestrictions: dlTodayRow?.deniedRestricted || 0,
        failedOther: dlTodayRow?.failedOther || 0
      },
      totals: {
        peopleTried: dlTotalsRow?.peopleTried || 0,
        videosTried: dlTotalsRow?.videosTried || 0,
        peopleDownloaded: dlTotalsRow?.peopleDownloaded || 0,
        videosDownloaded: dlTotalsRow?.videosDownloaded || 0,
        filesDownloaded: dlFilesTotalsRow?.count || 0,
        peopleDenied: dlTotalsRow?.peopleDenied || 0,
        deniedByRestrictions: dlTotalsRow?.deniedRestricted || 0,
        failedOther: dlTotalsRow?.failedOther || 0
      },
      last7Days: dlDailyRows?.results || [],
      byPlatformToday: dlPlatformsToday?.results || [],
      restrictionReasons7d: dlReasons7d?.results || []
    }
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const route = Array.isArray(params.route) ? params.route.join('/') : (params.route || '');
  const backendUrl = env.BACKEND_URL ? env.BACKEND_URL.replace(/\/+$/, '') : null;

  // 0. First-Party Visitor & Download Analytics Beacons + Protected Stats Endpoint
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

  if (route === 'analytics/event' && request.method === 'POST') {
    try {
      const body = await request.json().catch(() => ({}));
      const tracked = await handleClientAnalyticsEvent(env.ANALYTICS_DB, request, body);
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
    const authorized = await timingSafeTokenMatch(token, env.STATS_TOKEN);
    if (!authorized) {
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
    const isJobsPost = route === 'jobs' && request.method === 'POST';
    const isStreamGet = route === 'stream-download' && request.method === 'GET';
    const isLiveDownloadGet = route.startsWith('download/') && request.method === 'GET';
    const rawBody = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();
    let parsedReq = null;
    if ((isInspectPost || isJobsPost) && rawBody) {
      try { parsedReq = JSON.parse(rawBody); } catch {}
    }

    try {
      const response = await fetch(targetUrl.toString(), {
        method: request.method,
        headers: newHeaders,
        body: rawBody,
        redirect: 'follow'
      });

      const respContentType = (response.headers.get('content-type') || '').toLowerCase();
      const disp = (response.headers.get('content-disposition') || '').toLowerCase();
      const isJsonResp = respContentType.includes('application/json');
      const isGatewayHtmlError = [502, 503, 504].includes(response.status) && !isJsonResp;

      if (env.ANALYTICS_DB && typeof context.waitUntil === 'function') {
        if (isInspectPost && parsedReq?.url) {
          const jsonClone = isJsonResp ? response.clone().json().catch(() => null) : Promise.resolve(null);
          context.waitUntil(
            jsonClone.then((data) => recordInspectFlow(env.ANALYTICS_DB, request, {
              streamUrl: parsedReq.url,
              responseStatus: response.status,
              data
            })).catch(() => {})
          );
        } else if (isJobsPost && response.ok && isJsonResp && parsedReq?.url) {
          const jsonClone = response.clone().json().catch(() => null);
          context.waitUntil(
            jsonClone.then((data) => recordLiveJobStart(env.ANALYTICS_DB, request, {
              rawUrl: parsedReq.url,
              platformHint: parsedReq.platform,
              jobId: data?.jobId
            })).catch(() => {})
          );
        } else if (isStreamGet) {
          const bdId = url.searchParams.get('browserDownload');
          const hasValidBd = Boolean(bdId && /^[a-f0-9]{32}$/.test(bdId));
          const eventId = hasValidBd ? `dl_${bdId}` : `dl_${crypto.randomUUID().replace(/-/g, '')}`;
          const targetMediaUrl = url.searchParams.get('url') || '';
          const mediaType = url.searchParams.get('audioOnly') === 'true' ? 'audio' : 'video';
          const isMediaStream = response.ok && (
            respContentType.startsWith('video/') ||
            respContentType.startsWith('audio/') ||
            respContentType.includes('octet-stream') ||
            disp.includes('attachment')
          );

          if (isMediaStream) {
            context.waitUntil(
              recordEdgeDownloadOutcome(env.ANALYTICS_DB, request, {
                eventId,
                streamUrl: targetMediaUrl,
                method: 'direct',
                mediaType,
                status: 'downloaded',
                reason: '',
                createFlowIfMissing: !hasValidBd
              }).catch(() => {})
            );
          } else if (!response.ok) {
            const errClone = isJsonResp ? response.clone().json().catch(() => null) : Promise.resolve(null);
            context.waitUntil(
              errClone.then((errData) => {
                const { status, reason } = classifyDownloadError(response.status, errData);
                return recordEdgeDownloadOutcome(env.ANALYTICS_DB, request, {
                  eventId,
                  streamUrl: targetMediaUrl,
                  method: 'direct',
                  mediaType,
                  status,
                  reason,
                  createFlowIfMissing: !hasValidBd
                });
              }).catch(() => {})
            );
          }
        } else if (isLiveDownloadGet && response.ok) {
          const jobId = getValidId(route.slice('download/'.length));
          const isMediaFile = respContentType.startsWith('video/') || respContentType.startsWith('audio/') || disp.includes('attachment');
          if (jobId && isMediaFile) {
            context.waitUntil(
              recordEdgeDownloadOutcome(env.ANALYTICS_DB, request, {
                eventId: `live_dl_${jobId}`,
                streamUrl: '',
                method: 'live_job',
                mediaType: 'live',
                status: 'downloaded',
                reason: '',
                createFlowIfMissing: false
              }).catch(() => {})
            );
          }
        }
      }

      if (isGatewayHtmlError) {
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
      if (env.ANALYTICS_DB && typeof context.waitUntil === 'function') {
        if (isInspectPost && parsedReq?.url) {
          context.waitUntil(
            recordInspectFlow(env.ANALYTICS_DB, request, {
              streamUrl: parsedReq.url,
              responseStatus: 502,
              data: null
            }).catch(() => {})
          );
        } else if (isStreamGet) {
          const bdId = url.searchParams.get('browserDownload');
          const hasValidBd = Boolean(bdId && /^[a-f0-9]{32}$/.test(bdId));
          const eventId = hasValidBd ? `dl_${bdId}` : `dl_${crypto.randomUUID().replace(/-/g, '')}`;
          context.waitUntil(
            recordEdgeDownloadOutcome(env.ANALYTICS_DB, request, {
              eventId,
              streamUrl: url.searchParams.get('url') || '',
              method: 'direct',
              mediaType: url.searchParams.get('audioOnly') === 'true' ? 'audio' : 'video',
              status: 'failed_error',
              reason: 'backend_unreachable',
              createFlowIfMissing: !hasValidBd
            }).catch(() => {})
          );
        }
      }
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
          const hlsData = {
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
          };
          if (env.ANALYTICS_DB && typeof context.waitUntil === 'function') {
            context.waitUntil(
              recordInspectFlow(env.ANALYTICS_DB, request, {
                streamUrl,
                responseStatus: 200,
                data: hlsData
              }).catch(() => {})
            );
          }
          return new Response(JSON.stringify(hlsData), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }

      const fallbackData = {
        status: 'unsupported',
        officialAppOnly: true,
        officialAppUrl: streamUrl,
        error: 'To download YouTube and Twitch streams on Cloudflare Pages, link your backend engine in Cloudflare Pages Environment Variables (set BACKEND_URL).'
      };
      if (env.ANALYTICS_DB && typeof context.waitUntil === 'function' && streamUrl) {
        context.waitUntil(
          recordInspectFlow(env.ANALYTICS_DB, request, {
            streamUrl,
            responseStatus: 200,
            data: fallbackData
          }).catch(() => {})
        );
      }
      // Guidance if backend is not yet linked
      return new Response(JSON.stringify(fallbackData), {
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
