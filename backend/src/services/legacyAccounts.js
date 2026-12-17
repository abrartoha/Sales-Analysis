/**
 * Accounts left behind by the first version of this application.
 *
 * That version created an administrator with a fixed email address and
 * password every time it started, and both are in its published source. A
 * database carried over from it may still hold the account unchanged, which
 * would let anyone who has read the old code sign in as an administrator.
 */
import { query } from "../db/pool.js";
import { verifyPassword } from "./passwordService.js";
import { revokeAllSessions } from "./tokenService.js";

const PUBLISHED_DEFAULT = Object.freeze({ email: "admin@insightbrew.com", password: "password123" });

/** Not a bcrypt hash, so no password can ever match it. */
export const LOCKED_PASSWORD_HASH = "locked:published-default-password";

/**
 * Lock the old default administrator if it still has its published password.
 * The account and everything attached to it are kept, but nobody can sign in
 * to it until a new password is set (`npm run user:create -- --reset-password`).
 * An account at that address whose password has been changed is left alone.
 * @returns {Promise<string | null>} the address that was locked, if one was
 */
export async function lockPublishedDefaultAccount() {
  const { rows } = await query("SELECT id, email, password_hash FROM users WHERE lower(email) = $1", [
    PUBLISHED_DEFAULT.email,
  ]);
  const account = rows[0];
  if (!account || account.password_hash === LOCKED_PASSWORD_HASH) return null;
  if (!(await verifyPassword(PUBLISHED_DEFAULT.password, account.password_hash))) return null;

  await query("UPDATE users SET password_hash = $2 WHERE id = $1", [account.id, LOCKED_PASSWORD_HASH]);
  await revokeAllSessions("user", account.id);
  return account.email;
}
