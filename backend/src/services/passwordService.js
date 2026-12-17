import bcrypt from "bcryptjs";
import { z } from "zod";
import { config } from "../config/env.js";

/** bcrypt only reads the first 72 bytes, so longer inputs would be silently truncated. */
const MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 8;

/** The passwords attackers try first. Rejected regardless of length. */
const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password12",
  "password123",
  "passw0rd",
  "12345678",
  "123456789",
  "1234567890",
  "qwertyuiop",
  "qwerty123",
  "letmein123",
  "iloveyou",
  "admin123",
  "administrator",
  "welcome1",
  "welcome123",
  "changeme",
  "insightbrew",
  "insightbrew123",
  "coffee123",
]);

export const passwordSchema = z
  .string("password is required")
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
  .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES, "Password is too long.")
  .refine(
    (value) => !COMMON_PASSWORDS.has(value.toLowerCase()),
    "That password is too common. Choose another.",
  );

export function hashPassword(password) {
  return bcrypt.hash(password, config.auth.bcryptRounds);
}

// Compared against when an account does not exist (or has no password), so a
// failed sign-in takes the same time whether or not the email is registered.
const decoyHash = bcrypt.hashSync("decoy-password-never-matches", config.auth.bcryptRounds);

/**
 * Constant-shape password check.
 * @param {string} password
 * @param {string | null | undefined} hash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, hash) {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    await bcrypt.compare("x", decoyHash);
    return false;
  }
  if (!hash) {
    await bcrypt.compare(password, decoyHash);
    return false;
  }
  return bcrypt.compare(password, hash);
}
