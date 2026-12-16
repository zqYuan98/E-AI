CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS access_source_pending
  ON access_source_requests (member_id, address) WHERE state = 'pending';
