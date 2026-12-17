/**
 * Create backend/.env from .env.example with freshly generated secrets.
 *
 *   npm run env:init                       create .env if it does not exist
 *   npm run env:init -- --rotate-secrets   replace the two token secrets in an existing .env
 *
 * An existing .env is never overwritten; only the secret lines are touched
 * when rotation is requested.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(backendRoot, ".env");
const examplePath = path.join(backendRoot, ".env.example");
const SECRET_KEYS = ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"];

const newSecret = () => randomBytes(48).toString("base64url");

function setKey(contents, key, value) {
  const line = new RegExp(`^${key}=.*$`, "m");
  return line.test(contents)
    ? contents.replace(line, `${key}=${value}`)
    : `${contents.trimEnd()}\n${key}=${value}\n`;
}

const rotate = process.argv.includes("--rotate-secrets");

if (existsSync(envPath) && !rotate) {
  process.stdout.write("backend/.env already exists — left unchanged.\n");
  process.stdout.write("Run `npm run env:init -- --rotate-secrets` to replace its token secrets.\n");
  process.exit(0);
}

let contents = readFileSync(existsSync(envPath) ? envPath : examplePath, "utf8");
for (const key of SECRET_KEYS) contents = setKey(contents, key, newSecret());

// Owner read/write only: the file holds credentials.
writeFileSync(envPath, contents, { mode: 0o600 });

process.stdout.write(
  rotate
    ? "Token secrets rotated in backend/.env. Everyone will need to sign in again.\n"
    : "Created backend/.env with new token secrets. Review DATABASE_URL, then add any optional keys.\n",
);
