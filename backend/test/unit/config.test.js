import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { PUBLISHED_SECRETS } from "../../src/config/publishedSecrets.js";

const backendRoot = new URL("../../", import.meta.url);
const strong = (seed) => seed.repeat(40);

/**
 * Configuration is read once, when the module loads, and a bad one ends the
 * process. So each case loads it in a process of its own. NODE_ENV=test keeps
 * a developer's own backend/.env out of the picture.
 */
function load(overrides = {}) {
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'const { config } = await import("./src/config/env.js"); console.log(JSON.stringify(config));',
    ],
    {
      cwd: backendRoot,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        DATABASE_URL: "postgresql://localhost:5432/never_connected_test",
        ACCESS_TOKEN_SECRET: strong("a"),
        REFRESH_TOKEN_SECRET: strong("r"),
        ...overrides,
      },
    },
  );
  return {
    status: result.status,
    stderr: result.stderr,
    config: result.status === 0 ? JSON.parse(result.stdout) : null,
  };
}

describe("configuration", () => {
  it("loads with sensible defaults when only the essentials are set", () => {
    const { status, config } = load();
    assert.equal(status, 0);
    assert.equal(config.port, 4000);
    // Only this computer can reach the API unless HOST says otherwise.
    assert.equal(config.host, "127.0.0.1");
    assert.deepEqual(config.clientOrigins, ["http://localhost:5173"]);
    assert.equal(config.business.timezone, "Australia/Melbourne");
    assert.equal(config.auth.allowRegistration, false);
    assert.equal(config.ai.isConfigured, false);
    assert.equal(config.email.isConfigured, false);
  });

  it("refuses a token secret that has been published, in any environment", () => {
    for (const NODE_ENV of ["test", "production"]) {
      for (const published of PUBLISHED_SECRETS) {
        const { status, stderr } = load({ NODE_ENV, ACCESS_TOKEN_SECRET: published });
        assert.equal(status, 1, `${NODE_ENV}: ${published}`);
        assert.match(stderr, /ACCESS_TOKEN_SECRET/);
      }
    }
    const { status, stderr } = load({ REFRESH_TOKEN_SECRET: PUBLISHED_SECRETS[1] });
    assert.equal(status, 1);
    assert.match(stderr, /REFRESH_TOKEN_SECRET is a published value/);
  });

  it("refuses secrets that are missing, short or the same as each other", () => {
    assert.match(
      load({ ACCESS_TOKEN_SECRET: "" }).stderr,
      /ACCESS_TOKEN_SECRET must be at least 32 characters/,
    );
    assert.match(
      load({ REFRESH_TOKEN_SECRET: "too-short" }).stderr,
      /REFRESH_TOKEN_SECRET must be at least 32/,
    );
    assert.match(load({ REFRESH_TOKEN_SECRET: strong("a") }).stderr, /must be different values/);
  });

  it("names every problem at once and never echoes a secret", () => {
    const secret = "do-not-print-this-secret";
    const { status, stderr } = load({
      ACCESS_TOKEN_SECRET: secret,
      DATABASE_URL: "mysql://localhost/shop",
      PORT: "70000",
      BUSINESS_TIMEZONE: "Mars/Olympus",
    });
    assert.equal(status, 1);
    for (const name of ["ACCESS_TOKEN_SECRET", "DATABASE_URL", "PORT", "BUSINESS_TIMEZONE"]) {
      assert.match(stderr, new RegExp(name));
    }
    assert.ok(!stderr.includes(secret));
  });

  it("reads the optional settings", () => {
    const { config } = load({
      HOST: "0.0.0.0",
      CLIENT_ORIGIN: "http://localhost:5173, https://cafe.example/",
      ALLOW_REGISTRATION: "true",
      ACCESS_TOKEN_EXPIRES_IN: "5m",
      SLOW_QUERY_MS: "0",
    });
    assert.equal(config.host, "0.0.0.0");
    assert.deepEqual(config.clientOrigins, ["http://localhost:5173", "https://cafe.example"]);
    assert.equal(config.auth.allowRegistration, true);
    assert.equal(config.auth.accessTokenTtlMs, 300_000);
    assert.equal(config.db.slowQueryMs, 0);
  });
});
