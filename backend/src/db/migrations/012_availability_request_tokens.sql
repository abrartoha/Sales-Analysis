-- An availability request carries a one-time link that lets a staff member
-- answer without signing in. The token in that link is a credential, so only
-- its SHA-256 hash is kept: a copy of this table cannot be turned back into
-- working links. Tokens are 256 random bits, so a plain hash is enough.

ALTER TABLE availability_requests RENAME COLUMN token TO token_hash;

-- Links already issued keep working: the stored value becomes the hash of the
-- token that was sent out.
UPDATE availability_requests SET token_hash = encode(sha256(convert_to(token_hash, 'UTF8')), 'hex');

ALTER TABLE availability_requests ALTER COLUMN token_hash TYPE CHAR(64);

ALTER INDEX IF EXISTS idx_avail_req_token RENAME TO idx_avail_req_token_hash;

-- One open request per person per week. Where an older version asked the same
-- person more than once, the answered request is kept (failing that, the most
-- recent) and the others are closed.
UPDATE availability_requests request
SET status = 'cancelled'
WHERE request.status IN ('pending', 'submitted')
  AND EXISTS (
    SELECT 1 FROM availability_requests better
    WHERE better.staff_id = request.staff_id
      AND better.requested_week = request.requested_week
      AND better.status IN ('pending', 'submitted')
      AND ((better.status = 'submitted')::int, better.created_at, better.id)
        > ((request.status = 'submitted')::int, request.created_at, request.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_avail_req_open
  ON availability_requests (staff_id, requested_week)
  WHERE status IN ('pending', 'submitted');
CREATE INDEX IF NOT EXISTS idx_avail_req_week ON availability_requests (requested_week);
