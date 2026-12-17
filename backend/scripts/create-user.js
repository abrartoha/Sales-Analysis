/**
 * Create a dashboard account, or reset the password of an existing one.
 *
 *   npm run user:create -- --email owner@example.com --name "Sam Owner"
 *   npm run user:create -- --email viewer@example.com --name "Accountant" --role viewer
 *   npm run user:create -- --email owner@example.com --reset-password
 *
 * The password is typed at a hidden prompt, or read from USER_PASSWORD when
 * the script runs without a terminal.
 */
import { parseArgs } from "node:util";
import { closePool, query } from "../src/db/pool.js";
import { email as emailSchema } from "../src/middleware/validate.js";
import { hashPassword, passwordSchema } from "../src/services/passwordService.js";
import { revokeAllSessions } from "../src/services/tokenService.js";
import { fail, out, promptHidden } from "./lib/cli.js";

async function readPassword() {
  if (process.env.USER_PASSWORD) return process.env.USER_PASSWORD;
  const first = await promptHidden("Password: ");
  const second = await promptHidden("Repeat password: ");
  if (first !== second) throw new Error("The two passwords do not match.");
  return first;
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      role: { type: "string", default: "admin" },
      "reset-password": { type: "boolean", default: false },
    },
  });

  const address = emailSchema.safeParse(values.email ?? "");
  if (!address.success) throw new Error("--email must be a valid email address.");
  if (!["admin", "viewer"].includes(values.role)) throw new Error("--role must be admin or viewer.");

  const existing = await query("SELECT id FROM users WHERE lower(email) = $1", [address.data]);
  if (existing.rows.length && !values["reset-password"]) {
    throw new Error(
      "An account with that email already exists. Add --reset-password to change its password.",
    );
  }
  if (!existing.rows.length && values["reset-password"])
    throw new Error("No account with that email exists.");
  if (!existing.rows.length && !values.name?.trim()) throw new Error("--name is required for a new account.");

  const password = passwordSchema.safeParse(await readPassword());
  if (!password.success) throw new Error(password.error.issues[0].message);
  const passwordHash = await hashPassword(password.data);

  if (existing.rows.length) {
    await query("UPDATE users SET password_hash = $2, is_active = TRUE WHERE id = $1", [
      existing.rows[0].id,
      passwordHash,
    ]);
    // A password reset signs the account out everywhere.
    await revokeAllSessions("user", existing.rows[0].id);
    out(`Password updated for ${address.data}.`);
    return;
  }
  await query("INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)", [
    values.name.trim().slice(0, 200),
    address.data,
    passwordHash,
    values.role,
  ]);
  out(`Created ${values.role} account ${address.data}.`);
}

main()
  .catch((err) => fail(err.message))
  .finally(closePool);
