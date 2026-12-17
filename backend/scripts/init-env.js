/**
 * Create backend/.env from .env.example with freshly generated secrets.
 *
 *   npm run env:init                       create .env, or repair the one that is there
 *   npm run env:init -- --rotate-secrets   replace the two token secrets in an existing .env
 *
 * An existing .env is never overwritten. The only lines this script changes in
 * one are the two token secrets: when rotation is asked for, or when a secret
 * is missing or still set to a value that has been published (see
 * src/config/publishedSecrets.js), which the server would refuse anyway.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replaceSecrets, unsafeSecretKeys } from "./lib/envFile.js";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(backendRoot, ".env");
const examplePath = path.join(backendRoot, ".env.example");

const say = (message) => process.stdout.write(`${message}\n`);

/** Owner read/write only: the file holds credentials. */
function save(contents) {
  writeFileSync(envPath, contents, { mode: 0o600 });
  // `mode` above only applies to a new file; an existing one keeps whatever it had.
  chmodSync(envPath, 0o600);
}

const rotate = process.argv.includes("--rotate-secrets");

if (!existsSync(envPath)) {
  save(replaceSecrets(readFileSync(examplePath, "utf8")));
  say("Created backend/.env with new token secrets. Review DATABASE_URL, then add any optional keys.");
} else if (rotate) {
  save(replaceSecrets(readFileSync(envPath, "utf8")));
  say("Token secrets rotated in backend/.env. Everyone will need to sign in again.");
} else {
  const contents = readFileSync(envPath, "utf8");
  const unsafe = unsafeSecretKeys(contents);
  if (unsafe.length) {
    save(replaceSecrets(contents, unsafe));
    say(
      `backend/.env already exists. ${unsafe.join(" and ")} ${unsafe.length > 1 ? "were" : "was"} missing or`,
    );
    say("still set to a value published with an earlier version, so new random ones were generated.");
    say("Nothing else in the file was changed.");
  } else {
    chmodSync(envPath, 0o600);
    say("backend/.env already exists — left unchanged.");
    say("Run `npm run env:init -- --rotate-secrets` to replace its token secrets.");
  }
}
