import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  PASSWORD,
  agent,
  closeDatabase,
  query,
  request,
  resetData,
  setupDatabase,
  signedIn,
} from "../helpers/app.js";

const { addDays, startOfWeek, today } = await import("../../src/utils/dates.js");
const { createLinkToken } = await import("../../src/services/availabilityService.js");
const { hashPassword } = await import("../../src/services/passwordService.js");

before(setupDatabase);
after(closeDatabase);

const nextMonday = addDays(startOfWeek(today()), 7);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Free every day except the weekend, with a preferred morning shift on Monday. */
const weekAnswer = (overrides = {}) => ({
  ...Object.fromEntries(
    DAYS.map((day) => [
      day,
      { available: !["Saturday", "Sunday"].includes(day), preferredStart: "", preferredEnd: "" },
    ]),
  ),
  Monday: { available: true, preferredStart: "07:00", preferredEnd: "12:00", notes: "Uni in the afternoon" },
  ...overrides,
});

let admin;
let mia;
let sam;
beforeEach(async () => {
  await resetData();
  await query(
    "INSERT INTO branches (code, name) VALUES ('CBD', 'InsightBrew CBD'), ('Fitzroy', 'InsightBrew Fitzroy')",
  );
  const hash = await hashPassword(PASSWORD);
  const staff = await query(
    `INSERT INTO staff (name, email, role, employment_type, base_hourly_rate, branch, password_hash) VALUES
       ('Mia Chen', 'mia.chen@insightbrew.example', 'barista', 'part-time', 30, 'CBD', $1),
       ('Sam Okafor', 'sam.okafor@insightbrew.example', 'barista', 'casual', 30, 'Fitzroy', $1)
     RETURNING id, name, email`,
    [hash],
  );
  [mia, sam] = staff.rows;
  admin = await signedIn();
});

/** Sign a staff member in to the portal and return helpers that send their token. */
async function portal(member) {
  const client = agent();
  const login = await client.post("/auth/staff/login").send({ email: member.email, password: PASSWORD });
  assert.equal(login.status, 200);
  const authed = (method) => (url) =>
    client[method](url).set("Authorization", `Bearer ${login.body.accessToken}`);
  return { get: authed("get"), post: authed("post"), put: authed("put"), del: authed("delete") };
}

const ask = (overrides = {}) =>
  admin.post("/api/availability/request").send({ weekStartDate: nextMonday, ...overrides });

/** Create a request directly, keeping hold of the link token the email would have carried. */
async function requestWithLink(member, { week = nextMonday, expiresIn = "7 days", status = "pending" } = {}) {
  const { token, tokenHash } = createLinkToken();
  const { rows } = await query(
    `INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token_hash,
                                        token_expiry, status)
     VALUES ($1, $2, $3, $4, $5, $6, NOW() + $7::interval, $8) RETURNING id`,
    [member.id, member.name, member.email, week, addDays(week, 6), tokenHash, expiresIn, status],
  );
  return { id: rows[0].id, token };
}

describe("asking for a week's availability", () => {
  it("creates one request per person and says how staff will hear about it", async () => {
    const response = await ask();
    assert.equal(response.status, 201);
    assert.equal(response.body.requestsCreated, 2);
    assert.equal(response.body.email.skipped, true);
    assert.match(response.body.message, /staff portal/);

    const { body } = await admin.get(`/api/availability/requests?week=${nextMonday}`);
    assert.equal(body.week, nextMonday);
    assert.deepEqual(body.summary, { asked: 2, responded: 0, waiting: 2 });
    assert.deepEqual(
      body.requests.map((entry) => [entry.staffName, entry.branch, entry.status]),
      [
        ["Mia Chen", "CBD", "pending"],
        ["Sam Okafor", "Fitzroy", "pending"],
      ],
    );
  });

  it("stores only a hash of each link token, and never returns one", async () => {
    const response = await ask();
    assert.equal(JSON.stringify(response.body).includes("token"), false);
    const list = await admin.get(`/api/availability/requests?week=${nextMonday}`);
    assert.equal(JSON.stringify(list.body).includes("token"), false);

    const { rows } = await query("SELECT token_hash FROM availability_requests");
    assert.equal(new Set(rows.map((row) => row.token_hash)).size, 2);
    for (const row of rows) assert.match(row.token_hash, /^[0-9a-f]{64}$/);
  });

  it("can be limited to a branch or to named people, and skips anyone already asked", async () => {
    const cbdOnly = await ask({ branch: "CBD" });
    assert.equal(cbdOnly.body.requestsCreated, 1);

    const everyone = await ask();
    assert.equal(everyone.body.requestsCreated, 1);
    assert.equal(everyone.body.alreadyAsked, 1);

    assert.equal((await ask()).status, 409);
    assert.equal((await ask({ staffIds: [randomUUID()] })).status, 404);
  });

  it("opens on the next week to be rostered when no week is named", async () => {
    const empty = await admin.get("/api/availability/requests");
    assert.equal(empty.body.week, nextMonday);
    assert.deepEqual(empty.body.requests, []);

    await ask({ weekStartDate: addDays(nextMonday, 14), staffIds: [mia.id] });
    await ask({ weekStartDate: nextMonday, staffIds: [sam.id] });
    await ask({ weekStartDate: addDays(nextMonday, 7), staffIds: [mia.id] });

    const { body } = await admin.get("/api/availability/requests");
    assert.equal(body.week, nextMonday);
    assert.equal(body.open, true);
    assert.deepEqual(
      body.weeks.map((entry) => entry.week),
      [addDays(nextMonday, 14), addDays(nextMonday, 7), nextMonday],
    );
  });

  it("is only for a week that has not started", async () => {
    assert.equal((await ask({ weekStartDate: today() })).status, 400);
    assert.equal((await ask({ weekStartDate: "next week" })).status, 400);
    assert.equal((await ask({ message: "x".repeat(501) })).status, 400);
  });

  it("can be withdrawn", async () => {
    await ask({ staffIds: [mia.id] });
    const { body } = await admin.get(`/api/availability/requests?week=${nextMonday}`);
    const id = body.requests[0].id;

    assert.equal((await admin.del(`/api/availability/requests/${id}`)).status, 200);
    assert.equal((await admin.del(`/api/availability/requests/${id}`)).status, 404);
    assert.equal((await admin.get(`/api/availability/requests?week=${nextMonday}`)).body.requests.length, 0);
    // Having withdrawn it, the manager can ask again.
    assert.equal((await ask({ staffIds: [mia.id] })).status, 201);
  });
});

describe("answering from the staff portal", () => {
  it("shows the staff member their open requests and records the answer", async () => {
    await ask();
    const miaPortal = await portal(mia);

    const open = await miaPortal.get("/api/staff-portal/availability-requests");
    assert.equal(open.body.requests.length, 1);
    assert.equal(open.body.requests[0].requestedWeek, nextMonday);
    assert.equal(open.body.requests[0].open, true);

    const answered = await miaPortal
      .put(`/api/staff-portal/availability-requests/${open.body.requests[0].id}`)
      .send({ availability: weekAnswer() });
    assert.equal(answered.status, 200);
    assert.equal(answered.body.status, "submitted");
    assert.deepEqual(answered.body.availability.Monday, {
      available: true,
      preferredStart: "07:00",
      preferredEnd: "12:00",
      notes: "Uni in the afternoon",
    });
    // Preferred hours are dropped on a day the person cannot work.
    assert.deepEqual(answered.body.availability.Sunday, {
      available: false,
      preferredStart: null,
      preferredEnd: null,
      notes: null,
    });

    const { body } = await admin.get(`/api/availability/requests?week=${nextMonday}`);
    assert.deepEqual(body.summary, { asked: 2, responded: 1, waiting: 1 });
  });

  it("lets an answer be changed until the week begins", async () => {
    await ask({ staffIds: [mia.id] });
    const miaPortal = await portal(mia);
    const { body } = await miaPortal.get("/api/staff-portal/availability-requests");
    const url = `/api/staff-portal/availability-requests/${body.requests[0].id}`;

    await miaPortal.put(url).send({ availability: weekAnswer() });
    const changed = await miaPortal
      .put(url)
      .send({ availability: weekAnswer({ Tuesday: { available: false } }) });
    assert.equal(changed.body.availability.Tuesday.available, false);

    await query("UPDATE availability_requests SET requested_week = $1, week_end_date = $2", [
      startOfWeek(today()),
      addDays(startOfWeek(today()), 6),
    ]);
    assert.equal((await miaPortal.put(url).send({ availability: weekAnswer() })).status, 409);
  });

  it("rejects an incomplete or malformed week", async () => {
    await ask({ staffIds: [mia.id] });
    const miaPortal = await portal(mia);
    const { body } = await miaPortal.get("/api/staff-portal/availability-requests");
    const url = `/api/staff-portal/availability-requests/${body.requests[0].id}`;

    const sixDays = Object.fromEntries(Object.entries(weekAnswer()).filter(([day]) => day !== "Sunday"));
    const bad = [
      sixDays,
      { ...weekAnswer(), Funday: { available: true } },
      weekAnswer({ Monday: { available: "yes" } }),
      weekAnswer({ Monday: { available: true, preferredStart: "12:00", preferredEnd: "07:00" } }),
      weekAnswer({ Monday: { available: true, preferredStart: "7am" } }),
      weekAnswer({ Monday: { available: true, notes: "x".repeat(201) } }),
      "all week",
    ];
    for (const availability of bad) {
      const response = await miaPortal.put(url).send({ availability });
      assert.equal(response.status, 400, JSON.stringify(availability));
    }
  });

  it("keeps each person's requests to themselves", async () => {
    await ask();
    const samPortal = await portal(sam);
    const { rows } = await query("SELECT id FROM availability_requests WHERE staff_id = $1", [mia.id]);

    const response = await samPortal
      .put(`/api/staff-portal/availability-requests/${rows[0].id}`)
      .send({ availability: weekAnswer() });
    assert.equal(response.status, 404);
    assert.equal((await samPortal.get("/api/staff-portal/availability-requests")).body.requests.length, 1);
  });
});

describe("answering through the emailed link", () => {
  it("works once, without signing in", async () => {
    const { token } = await requestWithLink(mia);

    const form = await request().get(`/api/availability/form?token=${token}`);
    assert.equal(form.status, 200);
    assert.equal(form.body.staffName, "Mia Chen");
    assert.equal(form.body.requestedWeek, nextMonday);
    // Nothing about anyone else, and no identifiers, comes back to an anonymous caller.
    assert.deepEqual(Object.keys(form.body).sort(), [
      "days",
      "existingAvailability",
      "requestedWeek",
      "staffName",
      "status",
      "weekEndDate",
    ]);

    const submitted = await request()
      .post("/api/availability/submit")
      .send({ token, availability: weekAnswer() });
    assert.equal(submitted.status, 200);

    assert.equal(
      (await request().post("/api/availability/submit").send({ token, availability: weekAnswer() })).status,
      410,
    );
    assert.equal((await request().get(`/api/availability/form?token=${token}`)).status, 410);
  });

  it("stops working when it expires, when the week begins, or when the request is withdrawn", async () => {
    const expired = await requestWithLink(mia, { expiresIn: "-1 minute" });
    assert.equal((await request().get(`/api/availability/form?token=${expired.token}`)).status, 410);

    const started = await requestWithLink(sam, { week: startOfWeek(today()) });
    assert.equal((await request().get(`/api/availability/form?token=${started.token}`)).status, 410);

    await query("DELETE FROM availability_requests");
    const withdrawn = await requestWithLink(mia);
    await admin.del(`/api/availability/requests/${withdrawn.id}`);
    assert.equal((await request().get(`/api/availability/form?token=${withdrawn.token}`)).status, 404);
  });

  it("gives nothing away about tokens that do not exist", async () => {
    assert.equal((await request().get(`/api/availability/form?token=${"0".repeat(64)}`)).status, 404);
    assert.equal((await request().get("/api/availability/form?token=short")).status, 400);
    assert.equal((await request().get("/api/availability/form")).status, 400);
    const injection = await request().get(
      `/api/availability/form?token=${encodeURIComponent("' OR '1'='1")}`,
    );
    assert.equal(injection.status, 400);
    assert.equal(
      (
        await request()
          .post("/api/availability/submit")
          .send({ token: ["a"], availability: {} })
      ).status,
      400,
    );
  });

  it("is not reachable for the manager-only endpoints", async () => {
    assert.equal((await request().get("/api/availability/requests")).status, 401);
    assert.equal((await request().get("/api/availability/submissions")).status, 401);
    assert.equal(
      (await request().post("/api/availability/request").send({ weekStartDate: nextMonday })).status,
      401,
    );
  });
});

describe("leave and extra-shift offers", () => {
  const leave = (overrides = {}) => ({
    type: "unavailable",
    dateFrom: addDays(today(), 10),
    dateTo: addDays(today(), 12),
    reason: "annual-leave",
    notes: "Family trip",
    ...overrides,
  });

  it("go to the manager, who approves or declines", async () => {
    const miaPortal = await portal(mia);
    const submitted = await miaPortal.post("/api/staff-portal/availability").send(leave());
    assert.equal(submitted.status, 201);
    assert.equal(submitted.body.status, "pending");
    assert.equal(submitted.body.staffName, "Mia Chen");

    const queue = await admin.get("/api/availability/submissions?status=pending");
    assert.equal(queue.body.length, 1);

    const approved = await admin
      .patch(`/api/availability/submissions/${submitted.body.id}`)
      .send({ status: "approved" });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, "approved");
    assert.ok(approved.body.reviewedAt);

    assert.equal((await miaPortal.get("/api/staff-portal/availability")).body[0].status, "approved");
    assert.equal(
      (await admin.patch(`/api/availability/submissions/${submitted.body.id}`).send({ status: "maybe" }))
        .status,
      400,
    );
    assert.equal(
      (await admin.patch(`/api/availability/submissions/${randomUUID()}`).send({ status: "approved" }))
        .status,
      404,
    );
  });

  it("can be withdrawn by the person who made them, while still pending", async () => {
    const miaPortal = await portal(mia);
    const samPortal = await portal(sam);
    const mine = await miaPortal.post("/api/staff-portal/availability").send(leave());

    // Someone else cannot withdraw it, or even learn that it exists.
    assert.equal((await samPortal.del(`/api/staff-portal/availability/${mine.body.id}`)).status, 404);

    assert.equal((await miaPortal.del(`/api/staff-portal/availability/${mine.body.id}`)).status, 200);
    assert.equal((await miaPortal.del(`/api/staff-portal/availability/${mine.body.id}`)).status, 409);
    // A manager cannot approve something that has been withdrawn.
    assert.equal(
      (await admin.patch(`/api/availability/submissions/${mine.body.id}`).send({ status: "approved" }))
        .status,
      409,
    );
  });

  it("must be for sensible dates and cannot overlap a pending one", async () => {
    const miaPortal = await portal(mia);
    const submit = (overrides) => miaPortal.post("/api/staff-portal/availability").send(leave(overrides));

    const bad = [
      { dateFrom: addDays(today(), 12), dateTo: addDays(today(), 10) },
      { dateFrom: addDays(today(), -5), dateTo: addDays(today(), -3) },
      { dateFrom: addDays(today(), 400), dateTo: addDays(today(), 401) },
      { dateFrom: addDays(today(), 10), dateTo: addDays(today(), 90) },
      { type: "maybe" },
      { reason: "wanderlust" },
      { dateFrom: "soon" },
      { notes: "x".repeat(401) },
    ];
    for (const overrides of bad) {
      assert.equal((await submit(overrides)).status, 400, JSON.stringify(overrides));
    }

    assert.equal((await submit()).status, 201);
    const overlapping = await submit({ dateFrom: addDays(today(), 12), dateTo: addDays(today(), 14) });
    assert.equal(overlapping.status, 409);
    // An offer to work extra carries no leave reason.
    const offer = await submit({
      type: "available",
      dateFrom: addDays(today(), 20),
      dateTo: addDays(today(), 21),
      reason: "annual-leave",
    });
    assert.equal(offer.body.reason, null);
  });

  it("are refused from a dashboard account, and a staff account cannot review them", async () => {
    const miaPortal = await portal(mia);
    const mine = await miaPortal.post("/api/staff-portal/availability").send(leave());

    assert.equal((await admin.post("/api/staff-portal/availability").send(leave())).status, 401);
    const selfApprove = await miaPortal
      .put(`/api/availability/submissions/${mine.body.id}`)
      .send({ status: "approved" });
    assert.equal(selfApprove.status, 401);
  });
});

describe("a staff member's roster", () => {
  async function roster(status, weekStart, member = mia) {
    const { rows } = await query(
      "INSERT INTO rosters (week_start_date, week_end_date, branch, status, note) VALUES ($1, $2, 'CBD', $3, 'Stocktake Friday') RETURNING id",
      [weekStart, addDays(weekStart, 6), status],
    );
    await query(
      `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes)
       VALUES ($1, $2, $3, $4, '07:00', '15:00', 30)`,
      [rows[0].id, member.id, member.name, weekStart],
    );
  }

  it("shows published and sent rosters, but not drafts or other people's shifts", async () => {
    const thisWeek = startOfWeek(today());
    await roster("published", thisWeek);
    await roster("sent", addDays(thisWeek, -7));
    await roster("draft", addDays(thisWeek, 7));
    await roster("published", addDays(thisWeek, 14), sam);

    const { body } = await (await portal(mia)).get("/api/staff-portal/roster");
    assert.deepEqual(
      body.upcoming.map((week) => week.weekStartDate),
      [thisWeek],
    );
    assert.deepEqual(
      body.past.map((week) => week.weekStartDate),
      [addDays(thisWeek, -7)],
    );
    assert.equal(body.upcoming[0].note, "Stocktake Friday");
    assert.deepEqual(body.upcoming[0].shifts[0], {
      id: body.upcoming[0].shifts[0].id,
      date: thisWeek,
      startTime: "07:00",
      endTime: "15:00",
      breakMinutes: 30,
      isPublicHoliday: false,
      holidayName: null,
      note: null,
    });
  });

  it("returns the staff member's own profile, with the tax digits masked", async () => {
    await query("UPDATE staff SET tfn_last_four = '4821' WHERE id = $1", [mia.id]);
    const { body } = await (await portal(mia)).get("/api/staff-portal/me");
    assert.equal(body.name, "Mia Chen");
    assert.equal(body.tfnHint, "***-***-***-4821");
    assert.equal(JSON.stringify(body).includes("password"), false);
    assert.equal(body.baseHourlyRate, undefined);
  });
});
