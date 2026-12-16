-- Each project has one current owner. Concurrent edits must claim the same next revision.
CREATE TABLE access_market_events (
  target text NOT NULL,
  revision integer NOT NULL,
  member_id integer NOT NULL REFERENCES access_members(id),
  stage text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target, revision)
);
