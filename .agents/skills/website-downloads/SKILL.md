---
name: website-downloads
description: >-
  Check how many people tried to download videos (regardless of platform), how many
  videos/files were successfully downloaded, and how many were denied by platform
  restrictions on Live Video Downloader (livevideodownloader.com) using lvd-analytics D1
  (video_flows and download_events). Activate whenever the user asks about download
  attempts, download volume/counts, platform restrictions/blocks, or success rates.
---

# Live Video Downloader — Downloads & Restrictions

Report **regardless-of-platform totals** first (`people_tried`, `videos_tried`, `videos_downloaded`, `files_downloaded`, `denied_by_restrictions`), followed by the breakdown by platform, download method, and restriction reason using `cloudflare_cloudflare` (`d1_studio`).

## Known Identifiers
- **Cloudflare Account ID**: `fad8e6af9abc9645ea9007ca20700ead`
- **Cloudflare Zone ID (`livevideodownloader.com`)**: `1ecddd234f4e98b7050da816d3fff439`
- **Cloudflare D1 Database (`lvd-analytics`)**: `c26c050c-a905-49f0-9b4c-7ac9ca627d17`

## Step 1: Query `lvd-analytics` (`d1_studio`)

Use `call_mcp_tool` -> `cloudflare_cloudflare` / `d1_studio` with `database_id: "c26c050c-a905-49f0-9b4c-7ac9ca627d17"` and pass the supporting breakdown queries in `steps` (do **not** use long `UNION ALL` compound selects):

1. **Overall summary (All Time — Regardless of Platform)**:
   ```sql
   SELECT
     COUNT(DISTINCT sid) AS people_tried,
     COUNT(*) AS videos_tried,
     COUNT(DISTINCT CASE WHEN outcome = 'downloaded' THEN sid END) AS people_downloaded,
     COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videos_downloaded,
     COALESCE(SUM(download_count), 0) AS files_downloaded,
     COUNT(DISTINCT CASE WHEN outcome = 'denied_restricted' THEN sid END) AS people_denied,
     COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS denied_by_restrictions,
     COALESCE(SUM(CASE WHEN outcome IN ('failed_timeout', 'failed_error', 'unsupported', 'not_found') THEN 1 ELSE 0 END), 0) AS other_failures
   FROM video_flows;
   ```

2. **Daily breakdown (Last 7 days + Today)**:
   ```sql
   SELECT
     day,
     COUNT(DISTINCT sid) AS people_tried,
     COUNT(*) AS videos_tried,
     COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS videos_downloaded,
     COALESCE(SUM(download_count), 0) AS files_downloaded,
     COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS denied_by_restrictions
   FROM video_flows
   WHERE day >= date('now', '-6 days')
   GROUP BY day
   ORDER BY day DESC;
   ```

3. **By Platform (All Time or Filter `WHERE day >= date('now', '-6 days')`)**:
   ```sql
   SELECT
     platform,
     COUNT(DISTINCT sid) AS people_tried,
     COUNT(*) AS videos_tried,
     COALESCE(SUM(CASE WHEN outcome = 'downloaded' THEN 1 ELSE 0 END), 0) AS downloaded,
     COALESCE(SUM(CASE WHEN outcome = 'denied_restricted' THEN 1 ELSE 0 END), 0) AS denied_by_restrictions
   FROM video_flows
   GROUP BY platform
   ORDER BY videos_tried DESC;
   ```

4. **Why Denied (Restriction Reasons)**:
   ```sql
   SELECT
     platform,
     COALESCE(NULLIF(restriction_reason, ''), 'unspecified') AS restriction_reason,
     COUNT(DISTINCT sid) AS people_affected,
     COUNT(*) AS denied_attempts
   FROM video_flows
   WHERE outcome = 'denied_restricted'
   GROUP BY platform, restriction_reason
   ORDER BY denied_attempts DESC
   LIMIT 25;
   ```

5. **Download Methods & Media Types (`download_events`)**:
   ```sql
   SELECT
     method,
     media_type,
     COUNT(DISTINCT NULLIF(sid, '')) AS people,
     COUNT(*) AS completed_files
   FROM download_events
   WHERE status = 'downloaded'
   GROUP BY method, media_type
   ORDER BY completed_files DESC;
   ```

## Step 2: Optional Edge Transfer Volume (`execute` GraphQL)

If the user also asks how many MB/GB were transferred from Cloudflare Edge:
Run `cloudflare_cloudflare` / `execute` on `/graphql` (`httpRequestsAdaptiveGroups` summing `sum { edgeResponseBytes }` where `clientRequestPath_like: "/api/%download%"`).

## Step 3: Present Clear Takeaway

Highlight in concise bullets right below the `d1_studio` result:
1. **Total People Who Tried (All Platforms Combined)** & **Total Videos Tried**
2. **Downloaded Videos / Files** (unique people who downloaded + total videos/files downloaded)
3. **Denied by Restrictions** (unique people blocked + total denied tries + top restriction reasons)
*(Also clarify if `video_flows` tracking only started from Dec 20, 2026 onward, whereas earlier inspect counts remain in `daily_platforms`.)*
