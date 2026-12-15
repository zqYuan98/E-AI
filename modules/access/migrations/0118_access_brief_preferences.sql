CREATE TABLE access_brief_preferences (
  member_id integer PRIMARY KEY REFERENCES access_members(id),
  version integer NOT NULL DEFAULT 1,
  preferences jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
