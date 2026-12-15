CREATE TABLE frontier_claims (
  owner text NOT NULL,
  offer text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, offer)
);
