CREATE INDEX CONCURRENTLY IF NOT EXISTS frontier_time ON frontier_news (discovered_at DESC, id DESC);
