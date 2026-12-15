CREATE TABLE access_bookmarks (
  owner text NOT NULL,
  target text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, target)
);
