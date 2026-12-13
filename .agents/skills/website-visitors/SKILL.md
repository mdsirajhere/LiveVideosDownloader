---
name: website-visitors
description: >-
  Check live and historical website visitor traffic, active users, country breakdown,
  and video platform usage for Live Video Downloader (livevideodownloader.com) using
  Cloudflare Analytics GraphQL and the lvd-analytics D1 database. Activate whenever the
  user asks how many people are visiting their website, asks for traffic, visitors,
  active users, pageviews, or analytics.
---

# Live Video Downloader Visitor Analytics

Use the `cloudflare_cloudflare` MCP server (`d1_studio` and `execute`) to gather real-time and historical visitor metrics for `https://livevideodownloader.com`, then present a clear summary.

## Known Identifiers
- **Cloudflare Account ID**: `fad8e6af9abc9645ea9007ca20700ead`
- **Cloudflare Zone ID (`livevideodownloader.com`)**: `1ecddd234f4e98b7050da816d3fff439`
- **Web Analytics RUM Site Tag**: `87f601935ccf4dbab7cabf8970428975`
- **Cloudflare D1 Database (`lvd-analytics`)**: `c26c050c-a905-49f0-9b4c-7ac9ca627d17`

## Step 1: Query First-Party D1 Visitor & Platform Counters (`d1_studio`)

Use `call_mcp_tool` -> `cloudflare_cloudflare` / `d1_studio` with `database_id: "c26c050c-a905-49f0-9b4c-7ac9ca627d17"` and pass these read-only queries:
1. **Active visitors & today's stats** (use Unix epoch ms for 5 min / 30 min cutoffs):
   - Active last 5m / 30m:
     `SELECT COALESCE(SUM(CASE WHEN last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 300000) THEN 1 ELSE 0 END), 0) AS active_5m, COALESCE(SUM(CASE WHEN last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 1800000) THEN 1 ELSE 0 END), 0) AS active_30m FROM active_sessions;`
   - Daily stats (last 14 days):
     `SELECT day, visits, pageviews FROM daily_stats ORDER BY day DESC LIMIT 14;`
   - Platform breakdown (last 7 days):
     `SELECT day, platform, count FROM daily_platforms WHERE day >= date('now', '-7 days') ORDER BY day DESC, count DESC;`
   - Top countries in active_sessions (last 24h):
     `SELECT country, COUNT(*) AS sessions FROM active_sessions WHERE last_seen >= (CAST(strftime('%s','now') AS INTEGER)*1000 - 86400000) AND country != '' GROUP BY country ORDER BY sessions DESC LIMIT 10;`

*(Note: If D1 tables return 0 rows, `ANALYTICS_DB` may not yet be deployed on the latest Git commit; rely on Step 2 and tell the user briefly.)*

## Step 2: Query Cloudflare Edge & Web Analytics (`execute`)

Run `call_mcp_tool` -> `cloudflare_cloudflare` / `execute` against `/graphql`:

```js
async () => {
  const accId = 'fad8e6af9abc9645ea9007ca20700ead';
  const zoneId = '1ecddd234f4e98b7050da816d3fff439';
  const siteTag = '87f601935ccf4dbab7cabf8970428975';
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);
  const dayAgoIso = new Date(Date.now() - 24 * 3600e3).toISOString();

  const query = `query {
    viewer {
      accounts(filter: { accountTag: "${accId}" }) {
        rumDaily: rumPageloadEventsAdaptiveGroups(
          limit: 14,
          filter: { siteTag: "${siteTag}", date_geq: "${weekAgo}", date_leq: "${today}" },
          orderBy: [date_ASC]
        ) {
          sum { visits }
          count
          dimensions { date }
        }
      }
      zones(filter: { zoneTag: "${zoneId}" }) {
        edgeDaily: httpRequests1dGroups(
          limit: 14,
          filter: { date_geq: "${weekAgo}", date_leq: "${today}" },
          orderBy: [date_ASC]
        ) {
          dimensions { date }
          sum { requests pageViews }
          uniq { uniques }
        }
        todayCountries: httpRequests1dGroups(limit: 1, filter: { date_geq: "${today}" }) {
          dimensions { date }
          sum { pageViews requests countryMap { clientCountryName requests } }
          uniq { uniques }
        }
        hourly24: httpRequests1hGroups(limit: 24, filter: { datetime_geq: "${dayAgoIso}" }, orderBy: [datetime_ASC]) {
          dimensions { datetime }
          sum { pageViews requests }
          uniq { uniques }
        }
      }
    }
  }`;
  return cloudflare.request({ method: 'POST', path: '/graphql', body: { query } });
}
```

## Step 3: Present Clear Summary

Always clearly distinguish:
1. **Right Now / Today (UTC)**: Active visitors (last 5m & 30m from D1), first-party browser visits/pageviews (D1), and Cloudflare Edge unique visitors + pageviews (`httpRequests1dGroups`).
2. **Last 7 Days Trend**: Clean Markdown table showing Date, Edge Unique Visitors, Edge Pageviews, and First-Party Visits / RUM Browser Visits. *(Remember: Brave Shields & ad-blockers can block Cloudflare RUM `beacon.min.js`, so D1 first-party visits + Cloudflare Edge uniques together give the fullest picture.)*
3. **Top Countries & Video Platforms**: Top countries today/24h and top inspected video platforms (YouTube, Instagram, etc.) from D1.
