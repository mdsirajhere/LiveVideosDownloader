---
name: website-visitors
description: >-
  Check realtime active users right now on Live Video Downloader
  (livevideodownloader.com) using the lvd-analytics D1 active_sessions heartbeat and
  Cloudflare live edge analytics. Activate whenever the user asks how many people are
  visiting, online, or active on their website right now.
---

# Live Video Downloader — Realtime Users

Default to reporting **realtime active users right now** using the `cloudflare_cloudflare` MCP server (`d1_studio` and `execute`). Do **not** show overall or 7-day totals unless the user asks for daily/historical stats.

## Known Identifiers
- **Cloudflare Account ID**: `fad8e6af9abc9645ea9007ca20700ead`
- **Cloudflare Zone ID (`livevideodownloader.com`)**: `1ecddd234f4e98b7050da816d3fff439`
- **Cloudflare D1 Database (`lvd-analytics`)**: `c26c050c-a905-49f0-9b4c-7ac9ca627d17`

## Step 1: Query Realtime Active Sessions in D1 (`d1_studio`)

Use `call_mcp_tool` -> `cloudflare_cloudflare` / `d1_studio` with `database_id: "c26c050c-a905-49f0-9b4c-7ac9ca627d17"`:
- Active users right now (45s visible-tab heartbeat with 90s / 5m windows):
  `SELECT COALESCE(SUM(CASE WHEN last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 90000) THEN 1 ELSE 0 END), 0) AS active_90s, COALESCE(SUM(CASE WHEN last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 300000) THEN 1 ELSE 0 END), 0) AS active_5m FROM active_sessions;`
- Active pages & countries right now (last 2 minutes):
  `SELECT path, COALESCE(NULLIF(country, ''), 'Unknown') AS country, COUNT(*) AS users FROM active_sessions WHERE last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 120000) GROUP BY path, country ORDER BY users DESC LIMIT 15;`

## Step 2: Query Cloudflare Edge Realtime Activity (`execute`)

Also run `call_mcp_tool` -> `cloudflare_cloudflare` / `execute` on `/graphql` (`httpRequestsAdaptiveGroups` for the last 5 and 15 minutes on real site paths, excluding scanner 404s):

```js
async () => {
  const zoneId = '1ecddd234f4e98b7050da816d3fff439';
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const query = `query { viewer { zones(filter: { zoneTag: "${zoneId}" }) {
    last5m: httpRequestsAdaptiveGroups(
      limit: 50,
      filter: {
        datetime_geq: "${fiveMinAgo}",
        edgeResponseStatus: 200,
        clientRequestPath_in: ["/", "/about", "/contact", "/privacy", "/terms", "/dmca", "/api/inspect"]
      }
    ) { count dimensions { clientCountryName clientRequestPath } }
    last15m: httpRequestsAdaptiveGroups(
      limit: 50,
      filter: {
        datetime_geq: "${fifteenMinAgo}",
        edgeResponseStatus: 200,
        clientRequestPath_in: ["/", "/about", "/contact", "/privacy", "/terms", "/dmca", "/api/inspect"]
      }
    ) { count dimensions { clientCountryName clientRequestPath } }
  } } }`;
  return cloudflare.request({ method: 'POST', path: '/graphql', body: { query } });
}
```

## Step 3: Present Realtime Summary Only

Report concisely:
1. **Online Right Now (`active_90s`)** & **Last 5 Minutes (`active_5m`)** from `lvd-analytics` D1.
2. **Active Pages & Countries Right Now** (which page & country active sessions are on).
3. **Edge Activity (Last 5 min / Last 15 min)** from `httpRequestsAdaptiveGroups`.
*(If the user explicitly asks for today/weekly totals, query `daily_stats`, `daily_platforms`, and `httpRequests1dGroups` separately. For video download tries, completed downloads, and restriction blocks, use the `website-downloads` skill.)*
