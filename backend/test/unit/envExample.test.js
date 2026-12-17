import "../helpers/env.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ENV_KEYS } from "../../src/config/env.js";

const example = readFileSync(new URL("../../.env.example", import.meta.url), "utf8");

/** Settings in the file, whether active (`KEY=value`) or shown as an option (`# KEY=value`). */
const documented = new Set(
  example
    .split("\n")
    .map((line) => line.match(/^(?:#\s*)?([A-Z][A-Z0-9_]*)=/)?.[1])
    .filter(Boolean),
);
/** Settings a fresh `.env` would actually set. */
const active = new Map(
  example
    .split("\n")
    .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/))
    .filter(Boolean)
    .map(([, key, value]) => [key, value]),
);

test(".env.example documents every setting the server reads", () => {
  const missing = ENV_KEYS.filter((key) => !documented.has(key));
  assert.deepEqual(missing, []);
});

test(".env.example has no settings the server would ignore", () => {
  const unknown = [...documented].filter((key) => !ENV_KEYS.includes(key));
  assert.deepEqual(unknown, []);
});

test(".env.example ships without credentials", () => {
  for (const key of ["EMAIL_USER", "EMAIL_PASS", "ANTHROPIC_API_KEY"]) {
    assert.equal(active.get(key), "", `${key} must be blank`);
  }
  // Present so `npm run env:init` has lines to fill, but never a usable value.
  for (const key of ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"]) {
    assert.ok(active.has(key), `${key} must be listed`);
    assert.ok(active.get(key).length < 32, `${key} must not hold a real secret`);
  }
});
