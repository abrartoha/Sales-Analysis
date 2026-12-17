import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import jwt from "jsonwebtoken";
import {
  PASSWORD,
  TEST_ORIGIN,
  agent,
  closeDatabase,
  createStaff,
  createUser,
  query,
  refreshCookie,
  request,
  resetData,
  setupDatabase,
  signIn,
  signedIn,
} from "../helpers/app.js";

const { AUDIENCE } = await import("../../src/services/tokenService.js");

before(setupDatabase);
beforeEach(resetData);
after(closeDatabase);

const owner = { name: "Test Owner", email: "owner@example.com", password: PASSWORD };

/** Make every rotated token look older than the grace period for concurrent refreshes. */
const ageRotatedTokens = () =>
  query(
    "UPDATE refresh_tokens SET rotated_at = rotated_at - INTERVAL '1 minute' WHERE rotated_at IS NOT NULL",
  );

describe("first-run registration", () => {
  it("makes the first account the administrator, then closes", async () => {
    const client = agent();
    const before = await client.get("/auth/status");
    assert.deepEqual(before.body, { registrationOpen: true, firstRun: true });

    const created = await client.post("/auth/register").send(owner);
    assert.equal(created.status, 201);
    assert.equal(created.body.user.role, "admin");
    assert.equal(created.body.user.email, owner.email);
    assert.ok(created.body.accessToken);

    const after = await client.get("/auth/status");
    assert.deepEqual(after.body, { registrationOpen: false, firstRun: false });

    const second = await client
      .post("/auth/register")
      .send({ name: "Someone Else", email: "else@example.com", password: PASSWORD });
    assert.equal(second.status, 403);
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM users")).rows[0].count, 1);
  });

  it("stores the password as a bcrypt hash", async () => {
    await agent().post("/auth/register").send(owner);
    const { rows } = await query("SELECT password_hash FROM users");
    assert.match(rows[0].password_hash, /^\$2[aby]\$\d{2}\$/);
    assert.ok(!rows[0].password_hash.includes(PASSWORD));
  });

  it("turns away weak passwords", async () => {
    const attempt = (password) =>
      agent()
        .post("/auth/register")
        .send({ ...owner, password });

    for (const password of ["short1", "password123", "Owner-2026-x"]) {
      const response = await attempt(password);
      assert.equal(response.status, 400, `"${password}" was accepted`);
    }
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM users")).rows[0].count, 0);
  });
});

describe("signing in", () => {
  it("returns an access token in the body and the refresh token in an httpOnly cookie", async () => {
    await createUser();
    const response = await agent().post("/auth/login").send({ email: owner.email, password: PASSWORD });

    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(response.body.user).sort(), ["email", "id", "name", "role"]);

    const cookie = response.headers["set-cookie"].find((value) => value.startsWith("ib_refresh="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Path=\/auth(;|$)/i);

    const claims = jwt.decode(response.body.accessToken, { complete: true });
    assert.equal(claims.header.alg, "HS256");
    assert.equal(claims.payload.role, "admin");
    assert.equal(claims.payload.exp - claims.payload.iat, 15 * 60);
    // Nothing secret travels in a token the browser can read.
    assert.equal(JSON.stringify(claims.payload).includes("password"), false);
  });

  it("ignores the case of the email address", async () => {
    await createUser();
    const response = await agent()
      .post("/auth/login")
      .send({ email: "OWNER@Example.com", password: PASSWORD });
    assert.equal(response.status, 200);
  });

  it("gives the same answer for a wrong password and an unknown account", async () => {
    await createUser();
    const wrongPassword = await agent()
      .post("/auth/login")
      .send({ email: owner.email, password: "not-the-password" });
    const unknownAccount = await agent()
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: PASSWORD });

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownAccount.status, 401);
    assert.equal(wrongPassword.body.error, unknownAccount.body.error);
    assert.equal(wrongPassword.headers["set-cookie"], undefined);
  });

  it("refuses a deactivated account, including its open sessions", async () => {
    const session = await signedIn();
    await query("UPDATE users SET is_active = FALSE WHERE id = $1", [session.user.id]);

    const login = await agent().post("/auth/login").send({ email: owner.email, password: PASSWORD });
    assert.equal(login.status, 401);

    const refresh = await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN);
    assert.equal(refresh.status, 401);
    assert.equal((await session.get("/auth/me")).status, 401);
  });
});

describe("the session", () => {
  it("keeps only a hash of the refresh token", async () => {
    const session = await signedIn();
    const token = refreshCookie(session.response).split("=")[1];

    const { rows } = await query("SELECT token_hash FROM refresh_tokens");
    assert.equal(rows.length, 1);
    assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(rows[0].token_hash, token);
  });

  it("issues a new refresh token every time one is used", async () => {
    const session = await signedIn();
    const first = refreshCookie(session.response);

    const refreshed = await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN);
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.body.accessToken);
    assert.equal(refreshed.body.user.email, owner.email);
    assert.notEqual(refreshCookie(refreshed), first);
  });

  it("treats a replayed refresh token as stolen and ends the whole session", async () => {
    const session = await signedIn();
    const stolen = refreshCookie(session.response);

    // The real browser refreshes, which retires the first token.
    assert.equal((await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN)).status, 200);
    await ageRotatedTokens();

    const replay = await request().post("/auth/refresh").set("Cookie", stolen);
    assert.equal(replay.status, 401);

    // Whoever holds the newer token is signed out as well: the two cannot be told apart.
    const genuine = await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN);
    assert.equal(genuine.status, 401);
    const { rows } = await query("SELECT COUNT(*)::int AS live FROM refresh_tokens WHERE revoked_at IS NULL");
    assert.equal(rows[0].live, 0);
  });

  it("tolerates two tabs refreshing with the same token at the same moment", async () => {
    const session = await signedIn();
    const shared = refreshCookie(session.response);

    const [first, second] = await Promise.all([
      request().post("/auth/refresh").set("Cookie", shared),
      request().post("/auth/refresh").set("Cookie", shared),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
  });

  it("will not rotate a session for a request from another site", async () => {
    const session = await signedIn();

    const foreign = await session.client.post("/auth/refresh").set("Origin", "https://evil.example");
    assert.equal(foreign.status, 403);

    // The refusal did not consume the token.
    const own = await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN);
    assert.equal(own.status, 200);
  });

  it("ends on sign-out", async () => {
    const session = await signedIn();
    const cookie = refreshCookie(session.response);

    const signOut = await session.client.post("/auth/logout").set("Origin", TEST_ORIGIN);
    assert.equal(signOut.status, 200);

    const reuse = await request().post("/auth/refresh").set("Cookie", cookie);
    assert.equal(reuse.status, 401);
  });

  it("rejects a refresh with no cookie at all", async () => {
    assert.equal((await request().post("/auth/refresh")).status, 401);
  });
});

describe("access tokens", () => {
  const secret = () => process.env.ACCESS_TOKEN_SECRET;
  const call = (token) => request().get("/api/products").set("Authorization", `Bearer ${token}`);

  it("are required on the API", async () => {
    assert.equal((await request().get("/api/products")).status, 401);
    assert.equal((await call("not-a-token")).status, 401);
    assert.equal((await request().get("/api/products").set("Authorization", "Basic abc")).status, 401);
  });

  it("must be signed with this server's secret", async () => {
    const user = await createUser();
    const forged = jwt.sign({ email: user.email, name: user.name, role: "admin" }, "x".repeat(48), {
      algorithm: "HS256",
      subject: user.id,
      audience: AUDIENCE.user,
      issuer: "insightbrew",
      expiresIn: 900,
    });
    assert.equal((await call(forged)).status, 401);
  });

  it("cannot be unsigned", async () => {
    const user = await createUser();
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${encode({ alg: "none", typ: "JWT" })}.${encode({
      sub: user.id,
      role: "admin",
      aud: AUDIENCE.user,
      iss: "insightbrew",
      iat: now,
      exp: now + 900,
    })}.`;
    assert.equal((await call(unsigned)).status, 401);
  });

  it("stop working when they expire", async () => {
    const session = await signedIn();
    const live = jwt.decode(session.token);
    const expired = jwt.sign(
      { email: live.email, name: live.name, role: live.role, iat: live.iat - 3600, exp: live.iat - 2700 },
      secret(),
      { algorithm: "HS256", subject: live.sub, audience: live.aud, issuer: live.iss },
    );
    assert.equal((await call(session.token)).status, 200);
    assert.equal((await call(expired)).status, 401);
  });

  it("issued to staff do not open the dashboard, and the reverse", async () => {
    await createStaff();
    const staffLogin = await agent()
      .post("/auth/staff/login")
      .send({ email: "sam@insightbrew.example", password: PASSWORD });
    assert.equal(staffLogin.status, 200);
    const staffToken = staffLogin.body.accessToken;

    const portal = (token) => request().get("/api/staff-portal/me").set("Authorization", `Bearer ${token}`);
    assert.equal((await portal(staffToken)).status, 200);
    assert.equal((await call(staffToken)).status, 401);

    const dashboard = await signedIn();
    assert.equal((await call(dashboard.token)).status, 200);
    assert.equal((await portal(dashboard.token)).status, 401);
  });

  it("keep the staff refresh cookie away from the dashboard's refresh endpoint", async () => {
    await createStaff();
    const staffLogin = await agent()
      .post("/auth/staff/login")
      .send({ email: "sam@insightbrew.example", password: PASSWORD });
    const staffCookie = refreshCookie(staffLogin, "ib_staff_refresh");
    assert.match(staffLogin.headers["set-cookie"].join(";"), /Path=\/auth\/staff/i);

    // Presented under the dashboard's cookie name, a staff token is still a staff token.
    const crossed = await request()
      .post("/auth/refresh")
      .set("Cookie", `ib_refresh=${staffCookie.split("=")[1]}`);
    assert.equal(crossed.status, 401);
  });
});

describe("changing a password", () => {
  const change = (session, body) =>
    session.post("/auth/change-password").set("Origin", TEST_ORIGIN).send(body);

  it("needs the current password, and a new one that passes the policy", async () => {
    const session = await signedIn();

    const wrongCurrent = await change(session, {
      currentPassword: "nope-nope-nope",
      newPassword: "Another-Horse-77",
    });
    // 400 rather than 401: the session itself is still good.
    assert.equal(wrongCurrent.status, 400);

    const unchanged = await change(session, { currentPassword: PASSWORD, newPassword: PASSWORD });
    assert.equal(unchanged.status, 400);

    const weak = await change(session, { currentPassword: PASSWORD, newPassword: "password123" });
    assert.equal(weak.status, 400);
  });

  it("signs out every other device", async () => {
    const laptop = await signedIn();
    const phone = await signIn(owner.email);

    const changed = await change(laptop, { currentPassword: PASSWORD, newPassword: "Another-Horse-77" });
    assert.equal(changed.status, 200);
    assert.ok(changed.body.accessToken);

    assert.equal((await phone.client.post("/auth/refresh").set("Origin", TEST_ORIGIN)).status, 401);
    // The device that made the change carries on with its new session.
    assert.equal((await laptop.client.post("/auth/refresh").set("Origin", TEST_ORIGIN)).status, 200);

    assert.equal(
      (await agent().post("/auth/login").send({ email: owner.email, password: PASSWORD })).status,
      401,
    );
    assert.equal(
      (await agent().post("/auth/login").send({ email: owner.email, password: "Another-Horse-77" })).status,
      200,
    );
  });
});
