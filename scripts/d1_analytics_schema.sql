-- Schema for Live Video Downloader D1 Analytics (lvd-analytics)
-- Tracks aggregate privacy-safe session presence, video download tries, completions, and restriction denials.

CREATE TABLE IF NOT EXISTS video_flows (
  flow_id TEXT PRIMARY KEY,
  sid TEXT NOT NULL,
  day TEXT NOT NULL,
  ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'Other',
  inspect_status TEXT NOT NULL DEFAULT 'pending',
  download_status TEXT NOT NULL DEFAULT 'none',
  outcome TEXT NOT NULL DEFAULT 'tried',
  restriction_reason TEXT NOT NULL DEFAULT '',
  download_count INTEGER NOT NULL DEFAULT 0,
  denied_count INTEGER NOT NULL DEFAULT 0,
  media_type TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_video_flows_day_ts ON video_flows(day, ts);
CREATE INDEX IF NOT EXISTS idx_video_flows_sid ON video_flows(sid);
CREATE INDEX IF NOT EXISTS idx_video_flows_outcome ON video_flows(outcome, day);

CREATE TABLE IF NOT EXISTS download_events (
  event_id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL DEFAULT '',
  sid TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  ts INTEGER NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'Other',
  method TEXT NOT NULL DEFAULT 'direct',
  media_type TEXT NOT NULL DEFAULT 'video',
  status TEXT NOT NULL DEFAULT 'started',
  reason TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_download_events_day ON download_events(day, status);
CREATE INDEX IF NOT EXISTS idx_download_events_sid ON download_events(sid);
CREATE INDEX IF NOT EXISTS idx_download_events_flow ON download_events(flow_id);
