CREATE TABLE access_brief_areas (
  id serial PRIMARY KEY,
  version integer NOT NULL DEFAULT 1,
  settings jsonb NOT NULL,
  group_id integer UNIQUE,
  enabled_at timestamptz
);
