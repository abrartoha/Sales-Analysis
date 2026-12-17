-- Account roles, account state, and server-side refresh-token sessions.

-- Dashboard accounts are either administrators or read-only viewers.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'viewer' WHERE role = 'user';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'viewer'));
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'viewer';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Emails are compared case-insensitively everywhere.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));

-- One row per issued refresh token. Only a keyed hash of the token is stored.
-- Tokens issued by rotating one another share a family, so a replayed token
-- can revoke every descendant in one statement.
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type VARCHAR(10) NOT NULL CHECK (subject_type IN ('user', 'staff')),
  subject_id UUID NOT NULL,
  family_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  user_agent VARCHAR(300),
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_subject ON refresh_tokens (subject_type, subject_id);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens (expires_at);
