/** Reading and rewriting the token secrets in an env file. Pure functions, so they can be tested. */
import { randomBytes } from "node:crypto";
import { PUBLISHED_SECRETS } from "../../src/config/publishedSecrets.js";

export const SECRET_KEYS = Object.freeze(["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"]);

export const newSecret = () => randomBytes(48).toString("base64url");

const lineFor = (key) => new RegExp(`^${key}=(.*)$`, "m");

/** The value of `key`, without surrounding quotes or trailing space; undefined when the key is absent. */
export function readKey(contents, key) {
  const match = contents.match(lineFor(key));
  if (!match) return undefined;
  return match[1].trim().replace(/^(["'])(.*)\1$/, "$2");
}

/** Set `key`, replacing its line if there is one and appending it otherwise. */
export function setKey(contents, key, value) {
  return lineFor(key).test(contents)
    ? contents.replace(lineFor(key), () => `${key}=${value}`)
    : `${contents.trimEnd()}\n${key}=${value}\n`;
}

/** Secret keys that are missing, blank, or still set to a value that has been published. */
export function unsafeSecretKeys(contents) {
  return SECRET_KEYS.filter((key) => {
    const value = readKey(contents, key);
    return !value || PUBLISHED_SECRETS.includes(value);
  });
}

/** Give each of `keys` a new random value. Every other line is returned untouched. */
export function replaceSecrets(contents, keys = SECRET_KEYS) {
  return keys.reduce((text, key) => setKey(text, key, newSecret()), contents);
}
