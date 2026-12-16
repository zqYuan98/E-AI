CREATE TABLE access_source_requests (
  id serial PRIMARY KEY,
  member_id integer NOT NULL REFERENCES access_members(id),
  name text NOT NULL,
  address text NOT NULL,
  state text NOT NULL DEFAULT 'pending',
  source_id text,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
