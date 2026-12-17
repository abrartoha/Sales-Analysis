import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import supertest from "supertest";

const { LOGIN_ATTEMPT_LIMIT, createLimiters } = await import("../../src/middleware/rateLimiters.js");

/** A stand-in sign-in endpoint behind a real, unrelaxed limiter. */
function loginApp() {
  const { loginLimiter } = createLimiters();
  const app = express();
  app.use(express.json());
  app.post("/login", loginLimiter, (req, res) => {
    res.status(req.body.password === "correct" ? 200 : 401).json({});
  });
  return supertest(app);
}

const attempt = (client, email, password = "wrong") => client.post("/login").send({ email, password });

describe("sign-in rate limit", () => {
  it("locks an account out after ten failed attempts", async () => {
    const client = loginApp();
    for (let count = 1; count <= LOGIN_ATTEMPT_LIMIT; count += 1) {
      assert.equal((await attempt(client, "owner@example.com")).status, 401, `attempt ${count}`);
    }

    const locked = await attempt(client, "owner@example.com");
    assert.equal(locked.status, 429);
    assert.equal(locked.body.code, "RATE_LIMITED");
    assert.ok(Number(locked.headers["retry-after"]) > 0);

    // The right password does not get through either until the lockout ends.
    assert.equal((await attempt(client, "owner@example.com", "correct")).status, 429);
  });

  it("counts each account separately, whatever the case of the address", async () => {
    const client = loginApp();
    for (let count = 0; count < LOGIN_ATTEMPT_LIMIT; count += 1) await attempt(client, "owner@example.com");

    assert.equal((await attempt(client, "OWNER@example.com")).status, 429);
    assert.equal((await attempt(client, "manager@example.com")).status, 401);
  });

  it("does not count successful sign-ins", async () => {
    const client = loginApp();
    for (let count = 0; count < LOGIN_ATTEMPT_LIMIT * 2; count += 1) {
      assert.equal((await attempt(client, "owner@example.com", "correct")).status, 200);
    }
  });
});

describe("relaxed limits", () => {
  it("are out of reach, for the API's own test suite", async () => {
    const { loginLimiter } = createLimiters({ relaxed: true });
    const app = express();
    app.use(express.json());
    app.post("/login", loginLimiter, (_req, res) => res.status(401).json({}));
    const client = supertest(app);
    for (let count = 0; count < LOGIN_ATTEMPT_LIMIT + 5; count += 1) {
      assert.equal((await attempt(client, "owner@example.com")).status, 401);
    }
  });
});
