CREATE TABLE IF NOT EXISTS miss_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  query TEXT,
  country TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_miss_logs_path ON miss_logs(path);
CREATE INDEX IF NOT EXISTS idx_miss_logs_created_at ON miss_logs(created_at);

CREATE TABLE IF NOT EXISTS kv_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
