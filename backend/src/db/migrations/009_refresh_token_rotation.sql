-- A refresh token leaves service in one of two ways, and the two must not be
-- confused: it is exchanged for its successor (rotated), or its session is
-- ended (revoked) by sign-out, a password change, deactivation or the
-- detection of a replayed token.
--
-- Both used to set revoked_at. Rotation allows a few seconds' grace so two
-- tabs can refresh with the same cookie, and because that grace looked only at
-- revoked_at it also honoured tokens whose session had just been ended: for
-- ten seconds after signing out, the old cookie could still mint a new
-- session. Recording rotation separately closes that gap.

ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ;

-- Reclassify history. Ending a session revokes every token in its family, so
-- a family that still has a live token can only contain rotations.
UPDATE refresh_tokens t
SET rotated_at = t.revoked_at,
    revoked_at = NULL
WHERE t.revoked_at IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM refresh_tokens live
    WHERE live.family_id = t.family_id AND live.revoked_at IS NULL
  );
