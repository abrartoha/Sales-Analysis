/**
 * Access and refresh tokens.
 *
 * Access tokens are short-lived signed JWTs held in memory by the client.
 * Refresh tokens are opaque random values delivered in an httpOnly cookie; the
 * database stores only a keyed hash of each one, so a leaked table cannot be
 * replayed.
 *
 * A session is a family of refresh tokens, one succeeding another. Each token
 * leaves service in one of two ways, recorded separately:
 *
 *   rotated_at  it was exchanged for its successor. Presenting it again is the
 *               sign of a stolen token, and ends the whole session.
 *   revoked_at  its session was ended: sign-out, a password change, account
 *               deactivation, or the reuse above. Final, with no grace period.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import { query, withTransaction } from "../db/pool.js";
import { unauthorized } from "../utils/httpError.js";
import { logger } from "../utils/logger.js";

const ISSUER = "insightbrew";
const ALGORITHM = "HS256";

/** Each audience has its own tokens, so a staff token can never open the admin API. */
export const AUDIENCE = Object.freeze({
  user: "insightbrew:app",
  staff: "insightbrew:staff-portal",
});

/**
 * Two requests can legitimately race with the same cookie (two tabs, or React
 * strict mode mounting twice). Within this window a just-rotated token is
 * honoured again instead of being treated as theft. It applies to rotation
 * only: a session that has been ended is ended at once.
 */
const ROTATION_LEEWAY_MS = 10_000;

/**
 * @param {"user"|"staff"} subjectType
 * @param {{ id: string, email: string, name: string, role: string }} subject
 */
export function signAccessToken(subjectType, subject) {
  return jwt.sign(
    { email: subject.email, name: subject.name, role: subject.role },
    config.auth.accessTokenSecret,
    {
      algorithm: ALGORITHM,
      expiresIn: Math.floor(config.auth.accessTokenTtlMs / 1000),
      issuer: ISSUER,
      audience: AUDIENCE[subjectType],
      subject: subject.id,
    },
  );
}

/** @returns {{ sub: string, email: string, name: string, role: string }} */
export function verifyAccessToken(token, subjectType) {
  try {
    return jwt.verify(token, config.auth.accessTokenSecret, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE[subjectType],
    });
  } catch {
    throw unauthorized("Invalid or expired access token.");
  }
}

function hashToken(rawToken) {
  return createHmac("sha256", config.auth.refreshTokenSecret).update(rawToken).digest("hex");
}

function clientContext(req) {
  return {
    userAgent: String(req?.headers?.["user-agent"] ?? "").slice(0, 300) || null,
    ip: req?.ip ?? null,
  };
}

async function insertToken(db, { subjectType, subjectId, familyId, req }) {
  const rawToken = randomBytes(48).toString("base64url");
  const { userAgent, ip } = clientContext(req);
  await db.query(
    `INSERT INTO refresh_tokens (subject_type, subject_id, family_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' milliseconds')::interval, $6, $7)`,
    [
      subjectType,
      subjectId,
      familyId,
      hashToken(rawToken),
      String(config.auth.refreshTokenTtlMs),
      userAgent,
      ip,
    ],
  );
  return rawToken;
}

/** Start a new session and return its refresh token. */
export async function issueRefreshToken(subjectType, subjectId, req) {
  return insertToken({ query }, { subjectType, subjectId, familyId: randomUUID(), req });
}

/**
 * Exchange a refresh token for a new one.
 * @returns {Promise<{ subjectId: string, refreshToken: string }>}
 */
export async function rotateRefreshToken(subjectType, rawToken, req) {
  if (!rawToken || typeof rawToken !== "string") throw unauthorized("Session expired. Please sign in again.");

  // The reuse case commits its revocation and then rejects, so the decision is
  // returned from the transaction rather than thrown inside it.
  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, subject_id, family_id, rotated_at, revoked_at, (expires_at <= NOW()) AS expired
       FROM refresh_tokens WHERE token_hash = $1 AND subject_type = $2 FOR UPDATE`,
      [hashToken(rawToken), subjectType],
    );
    const stored = rows[0];
    if (!stored || stored.expired || stored.revoked_at) return { ok: false };

    if (stored.rotated_at) {
      const age = Date.now() - new Date(stored.rotated_at).getTime();
      if (age > ROTATION_LEEWAY_MS) {
        await client.query(
          "UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL",
          [stored.family_id],
        );
        return { ok: false, reuse: { subjectId: stored.subject_id, familyId: stored.family_id } };
      }
    } else {
      await client.query("UPDATE refresh_tokens SET rotated_at = NOW() WHERE id = $1", [stored.id]);
    }

    const refreshToken = await insertToken(client, {
      subjectType,
      subjectId: stored.subject_id,
      familyId: stored.family_id,
      req,
    });
    return { ok: true, subjectId: stored.subject_id, refreshToken };
  });

  if (outcome.reuse) {
    logger.warn({ subjectType, ...outcome.reuse }, "Refresh token reuse detected; session family revoked");
  }
  if (!outcome.ok) throw unauthorized("Session expired. Please sign in again.");
  return { subjectId: outcome.subjectId, refreshToken: outcome.refreshToken };
}

/** End the session a refresh token belongs to (sign out on this device). */
export async function revokeSession(subjectType, rawToken) {
  if (!rawToken || typeof rawToken !== "string") return;
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW()
     WHERE revoked_at IS NULL AND family_id = (
       SELECT family_id FROM refresh_tokens WHERE token_hash = $1 AND subject_type = $2
     )`,
    [hashToken(rawToken), subjectType],
  );
}

/** End every session for an account, e.g. after a password change or deactivation. */
export async function revokeAllSessions(subjectType, subjectId) {
  await query(
    "UPDATE refresh_tokens SET revoked_at = NOW() WHERE subject_type = $1 AND subject_id = $2 AND revoked_at IS NULL",
    [subjectType, subjectId],
  );
}

/**
 * Housekeeping: drop tokens that expired or were revoked more than a week ago.
 * Rotated tokens are kept until they expire, which is as long as a replay of
 * one could matter.
 */
export async function purgeExpiredTokens() {
  const { rowCount } = await query(
    `DELETE FROM refresh_tokens
     WHERE expires_at < NOW() - INTERVAL '7 days'
        OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '7 days')`,
  );
  return rowCount;
}
