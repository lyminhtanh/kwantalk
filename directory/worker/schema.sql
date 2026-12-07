-- KwanTalk Directory (ADR 0014). Standard SQLite, applied to D1 with `wrangler d1 execute --file`.
-- It stores pointers to lessons (title, topic, level, dates), never lesson text.

CREATE TABLE IF NOT EXISTS feeds (
  host TEXT PRIMARY KEY,          -- "<name>.workers.dev"
  feed_url TEXT NOT NULL,
  banned INTEGER NOT NULL DEFAULT 0,
  last_ok_at TEXT,                -- last successful resync (ISO)
  last_try_at TEXT,               -- last attempt, ok or not (ISO)
  registered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  key TEXT PRIMARY KEY,           -- "<host>/<id>"
  host TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT '',
  sentence_count INTEGER NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  date_published TEXT NOT NULL,
  date_modified TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  hidden_reason TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_host ON entries (host);
CREATE INDEX IF NOT EXISTS entries_hidden ON entries (hidden);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_key TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  reporter_hash TEXT NOT NULL,    -- sha256(salt + UTC day + IP); the IP itself is never stored
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_entry ON reports (entry_key);

-- Rate counters. D1 has no TTL, so the bucket name carries the hour or day and old ones are swept daily.
CREATE TABLE IF NOT EXISTS limits (
  bucket TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
