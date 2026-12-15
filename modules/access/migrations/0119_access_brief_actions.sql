CREATE TABLE access_brief_actions (
  token text NOT NULL REFERENCES access_brief_deliveries(token) ON DELETE CASCADE,
  member_id integer NOT NULL REFERENCES access_members(id),
  opened_at timestamptz NOT NULL DEFAULT now(),
  following text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (token, member_id)
);
