-- 只留标识和去重依据，打开时按当前可见性重新取标题。
CREATE TABLE access_brief_deliveries (
  token text PRIMARY KEY,
  destination text NOT NULL,
  day date NOT NULL,
  slot text NOT NULL,
  area_ids integer[] NOT NULL,
  entries jsonb NOT NULL,
  state text NOT NULL,
  problem text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (day, destination, slot)
);
