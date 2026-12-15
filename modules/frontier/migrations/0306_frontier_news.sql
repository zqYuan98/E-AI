CREATE TABLE frontier_news (
  id text PRIMARY KEY,
  discovered_at timestamptz NOT NULL,
  item jsonb NOT NULL
);
