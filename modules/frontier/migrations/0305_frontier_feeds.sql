CREATE TABLE frontier_feeds (
  feed text PRIMARY KEY,
  url text NOT NULL,
  etag text,
  last_modified text,
  next_at timestamptz NOT NULL,
  checked_at timestamptz,
  updated_at timestamptz,
  payload jsonb,
  fault text
);
