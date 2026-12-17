import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { closeDatabase, query, resetData, setupDatabase, signedIn } from "../helpers/app.js";

before(setupDatabase);
after(closeDatabase);

// A fixed week: Monday 30 November to Sunday 6 December 2026.
const MONDAY = "2026-11-30";
const WEDNESDAY = "2026-12-02";
const SUNDAY = "2026-12-06";

let admin;
let mia;
let sam;
beforeEach(async () => {
  await resetData();
  await query(
    "INSERT INTO branches (code, name) VALUES ('CBD', 'InsightBrew CBD'), ('Fitzroy', 'InsightBrew Fitzroy')",
  );
  const staff = await query(
    `INSERT INTO staff (name, email, role, employment_type, base_hourly_rate, branch) VALUES
       ('Mia Chen', 'mia.chen@insightbrew.example', 'barista', 'part-time', 30, 'CBD'),
       ('Sam Okafor', 'sam.okafor@insightbrew.example', 'barista', 'casual', 30, 'Fitzroy')
     RETURNING id, name`,
  );
  [mia, sam] = staff.rows;
  admin = await signedIn();
});

const startRoster = async (overrides = {}) => {
  const response = await admin
    .post("/api/roster")
    .send({ weekStartDate: MONDAY, branch: "CBD", ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.roster;
};

const shift = (overrides = {}) => ({
  staffId: mia.id,
  date: WEDNESDAY,
  startTime: "07:00",
  endTime: "15:00",
  breakMinutes: 30,
  ...overrides,
});

const addShift = (rosterId, overrides) => admin.post(`/api/roster/${rosterId}/shifts`).send(shift(overrides));

describe("a week's roster", () => {
  it("belongs to one branch and starts on the Monday", async () => {
    // Any day of the week resolves to that week's Monday.
    const roster = await startRoster({ weekStartDate: "2026-12-03" });
    assert.equal(roster.weekStartDate, MONDAY);
    assert.equal(roster.weekEndDate, SUNDAY);
    assert.equal(roster.branch, "CBD");
    assert.equal(roster.status, "draft");

    const again = await admin.post("/api/roster").send({ weekStartDate: MONDAY, branch: "CBD" });
    assert.equal(again.status, 409);
    // The other branch has its own roster for the same week.
    await startRoster({ branch: "Fitzroy" });
    assert.equal(
      (await admin.post("/api/roster").send({ weekStartDate: MONDAY, branch: "Atlantis" })).status,
      400,
    );
  });

  it("is looked up by week and branch", async () => {
    const cbd = await startRoster();
    await addShift(cbd.id);

    const found = await admin.get(`/api/roster/current?monday=${WEDNESDAY}&branch=CBD`);
    assert.equal(found.body.exists, true);
    assert.equal(found.body.roster.id, cbd.id);
    assert.equal(found.body.roster.shifts.length, 1);

    const other = await admin.get(`/api/roster/current?monday=${MONDAY}&branch=Fitzroy`);
    assert.equal(other.body.exists, false);
    assert.equal(other.body.branch, "Fitzroy");
    assert.equal(other.body.weekStartDate, MONDAY);

    // With no branch named, the first one is used.
    assert.equal((await admin.get(`/api/roster/current?monday=${MONDAY}`)).body.branch, "CBD");
    assert.equal((await admin.get("/api/roster/current?monday=tomorrow")).status, 400);
    assert.equal((await admin.get(`/api/roster/current?monday=${MONDAY}&branch=Atlantis`)).status, 400);
  });
});

describe("shifts", () => {
  it("are priced under the award as they are added", async () => {
    const roster = await startRoster();
    const weekday = await addShift(roster.id);
    assert.equal(weekday.status, 201);
    assert.equal(weekday.body.shift.pay.hoursWorked, 7.5);
    assert.equal(weekday.body.shift.pay.grossPay, 225);

    const sunday = await addShift(roster.id, { date: SUNDAY });
    assert.equal(sunday.body.shift.pay.multiplier, 1.5);
    assert.equal(sunday.body.shift.pay.grossPay, 337.5);

    assert.deepEqual(
      {
        shifts: sunday.body.paySummary.totalShifts,
        hours: sunday.body.paySummary.totalHours,
        gross: sunday.body.paySummary.totalGross,
        penalty: sunday.body.paySummary.totalPenaltyPay,
      },
      { shifts: 2, hours: 15, gross: 562.5, penalty: 112.5 },
    );
    assert.equal(sunday.body.paySummary.byStaff[0].name, "Mia Chen");
  });

  it("are flagged on a public holiday", async () => {
    const roster = await startRoster({ weekStartDate: "2026-12-21" });
    const week = await admin.get("/api/roster/current?monday=2026-12-21&branch=CBD");
    assert.deepEqual(week.body.holidays, { "2026-12-25": "Christmas Day", "2026-12-26": "Boxing Day" });
    const christmas = await addShift(roster.id, { date: "2026-12-25" });
    assert.equal(christmas.body.shift.isPublicHoliday, true);
    assert.equal(christmas.body.shift.holidayName, "Christmas Day");
    assert.equal(christmas.body.shift.pay.multiplier, 2.25);
  });

  it("must make sense", async () => {
    const roster = await startRoster();
    const bad = [
      { endTime: "07:00" }, // no length
      { startTime: "15:00", endTime: "07:00" }, // ends before it starts
      { breakMinutes: 480 }, // all break
      { breakMinutes: -10 },
      { breakMinutes: "30" },
      { startTime: "7am" },
      { endTime: "25:00" },
      { date: "2026-12-07" }, // the following Monday
      { date: "2026-11-29" }, // the Sunday before
      { staffId: "mia" },
      { note: "x".repeat(201) },
    ];
    for (const overrides of bad) {
      assert.equal((await addShift(roster.id, overrides)).status, 400, JSON.stringify(overrides));
    }
    assert.equal((await addShift(roster.id, { staffId: randomUUID() })).status, 404);
    assert.equal((await addShift(randomUUID())).status, 404);
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM roster_shifts")).rows[0].count, 0);
  });

  it("cannot put one person in two places at once", async () => {
    const cbd = await startRoster();
    const fitzroy = await startRoster({ branch: "Fitzroy" });
    assert.equal((await addShift(cbd.id)).status, 201);

    // A second shift the same day on the same roster.
    assert.equal(
      (await addShift(cbd.id, { startTime: "15:30", endTime: "17:00", breakMinutes: 0 })).status,
      409,
    );
    // An overlapping shift at the other branch.
    const clash = await addShift(fitzroy.id, { startTime: "12:00", endTime: "17:00" });
    assert.equal(clash.status, 409);
    assert.match(clash.body.error, /CBD/);
    // A shift at the other branch after the first one finishes is fine.
    assert.equal(
      (await addShift(fitzroy.id, { startTime: "15:30", endTime: "17:00", breakMinutes: 0 })).status,
      201,
    );
  });

  it("stay one per person per day when requests race", async () => {
    const roster = await startRoster();
    const results = await Promise.all(Array.from({ length: 6 }, () => addShift(roster.id)));
    assert.equal(results.filter((response) => response.status === 201).length, 1);
    assert.equal(results.filter((response) => response.status === 409).length, 5);
  });

  it("can be changed and removed", async () => {
    const roster = await startRoster();
    const added = await addShift(roster.id);
    const url = `/api/roster/${roster.id}/shifts/${added.body.shift.id}`;

    const changed = await admin.put(url).send({ endTime: "12:00", note: "Covering the morning rush" });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.shift.startTime, "07:00");
    assert.equal(changed.body.shift.endTime, "12:00");
    assert.equal(changed.body.shift.pay.hoursWorked, 4.5);
    assert.equal(changed.body.shift.note, "Covering the morning rush");

    assert.equal((await admin.put(url).send({ endTime: "06:00" })).status, 400);
    assert.equal((await admin.put(url).send({ breakMinutes: 300 })).status, 400);

    const removed = await admin.del(url);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.roster.shifts.length, 0);
    assert.equal((await admin.del(url)).status, 404);
    assert.equal((await admin.put(url).send({ endTime: "13:00" })).status, 404);
  });
});

describe("leave and availability", () => {
  const leave = (status, from = WEDNESDAY, to = WEDNESDAY) =>
    query(
      `INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, status)
       VALUES ($1, 'Mia Chen', 'unavailable', $2, $3, 'annual-leave', $4)`,
      [mia.id, from, to, status],
    );

  it("are shown against the week being rostered", async () => {
    await leave("approved", "2026-11-28", "2026-12-01");
    await leave("pending", "2026-12-05", "2026-12-05");
    await query(
      `INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token_hash,
                                          token_expiry, status, availability)
       VALUES ($1, 'Sam Okafor', 'sam.okafor@insightbrew.example', $2, $3, $4, NOW() + INTERVAL '7 days', 'submitted', $5)`,
      [
        sam.id,
        MONDAY,
        SUNDAY,
        "a".repeat(64),
        JSON.stringify({
          Monday: { available: true, preferredStart: "08:00", preferredEnd: "14:00" },
          Tuesday: { available: false },
        }),
      ],
    );

    const { body } = await admin.get(`/api/roster/current?monday=${MONDAY}&branch=CBD`);
    assert.deepEqual(body.availability[mia.id], {
      "2026-11-30": { kind: "leave", label: "Annual leave" },
      "2026-12-01": { kind: "leave", label: "Annual leave" },
      "2026-12-05": { kind: "leave-requested", label: "Leave requested" },
    });
    assert.deepEqual(body.availability[sam.id], {
      "2026-11-30": { kind: "preferred", label: "Prefers 08:00–14:00" },
      "2026-12-01": { kind: "unavailable", label: "Not available" },
    });
  });

  it("raise a warning, not a refusal, when someone on leave is rostered", async () => {
    await leave("approved");
    const roster = await startRoster();

    const onLeave = await addShift(roster.id);
    assert.equal(onLeave.status, 201);
    assert.deepEqual(onLeave.body.warnings, ["This person has approved leave on that day."]);

    const clear = await addShift(roster.id, { date: "2026-12-03" });
    assert.deepEqual(clear.body.warnings, []);
  });
});

describe("copying last week", () => {
  it("moves each shift forward seven days and leaves out anyone on leave or no longer here", async () => {
    const lastWeek = await startRoster();
    await addShift(lastWeek.id, { note: "Opens" });
    await addShift(lastWeek.id, { date: "2026-12-04" });
    await addShift(lastWeek.id, { staffId: sam.id, date: "2026-12-04" });

    // Mia is on leave next Friday; Sam has left.
    await query(
      `INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, status)
       VALUES ($1, 'Mia Chen', 'unavailable', '2026-12-11', '2026-12-11', 'annual-leave', 'approved')`,
      [mia.id],
    );
    await admin.del(`/api/staff/${sam.id}`);

    const before = await admin.get("/api/roster/current?monday=2026-12-07&branch=CBD");
    assert.equal(before.body.canCopyPreviousWeek, true);

    const copied = await startRoster({ weekStartDate: "2026-12-07", copyFrom: "previous-week" });
    assert.equal(copied.status, "draft");
    assert.deepEqual(
      copied.shifts.map((entry) => [entry.staffName, entry.date, entry.startTime, entry.note]),
      [["Mia Chen", "2026-12-09", "07:00", "Opens"]],
    );
  });

  it("needs a week to copy from", async () => {
    const response = await admin
      .post("/api/roster")
      .send({ weekStartDate: MONDAY, branch: "CBD", copyFrom: "previous-week" });
    assert.equal(response.status, 400);
    // The failed attempt did not leave an empty roster behind.
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM rosters")).rows[0].count, 0);
  });
});

describe("publishing", () => {
  it("makes a draft visible, once it has shifts", async () => {
    const roster = await startRoster();
    assert.equal((await admin.post(`/api/roster/${roster.id}/publish`)).status, 400);

    await addShift(roster.id);
    const published = await admin.post(`/api/roster/${roster.id}/publish`);
    assert.equal(published.status, 200);
    assert.equal(published.body.roster.status, "published");
    assert.ok(published.body.roster.publishedAt);
    assert.equal((await admin.post(`/api/roster/${roster.id}/publish`)).status, 409);

    const withdrawn = await admin.post(`/api/roster/${roster.id}/unpublish`);
    assert.equal(withdrawn.body.roster.status, "draft");
    assert.equal(withdrawn.body.roster.publishedAt, null);
    assert.equal((await admin.post(`/api/roster/${roster.id}/unpublish`)).status, 409);
  });

  it("cannot email the roster when no mail server is configured, and says what to do instead", async () => {
    const roster = await startRoster();
    await addShift(roster.id);
    const response = await admin.post(`/api/roster/${roster.id}/send`);
    assert.equal(response.status, 503);
    assert.match(response.body.error, /Publish it instead/);
    assert.equal((await admin.get(`/api/roster/${roster.id}`)).body.roster.status, "draft");
  });

  it("records the note to staff and when the roster last changed", async () => {
    const roster = await startRoster();
    const noted = await admin
      .put(`/api/roster/${roster.id}`)
      .send({ note: "  Briefing at 6.45 on Monday.  " });
    assert.equal(noted.body.roster.note, "Briefing at 6.45 on Monday.");

    // Sending nothing changes nothing.
    assert.equal(
      (await admin.put(`/api/roster/${roster.id}`).send({})).body.roster.note,
      "Briefing at 6.45 on Monday.",
    );
    assert.equal((await admin.put(`/api/roster/${roster.id}`).send({ note: "" })).body.roster.note, null);
    assert.equal((await admin.put(`/api/roster/${roster.id}`).send({ note: "x".repeat(401) })).status, 400);
    assert.equal((await admin.put(`/api/roster/${randomUUID()}`).send({ note: "Hello" })).status, 404);
  });
});

describe("the roster list", () => {
  it("shows recent rosters with their size, newest first", async () => {
    const older = await startRoster();
    await addShift(older.id);
    await startRoster({ weekStartDate: "2026-12-07" });
    await startRoster({ branch: "Fitzroy" });

    const { body } = await admin.get("/api/roster?branch=CBD");
    assert.deepEqual(
      body.map((entry) => [entry.weekStartDate, entry.shiftCount, entry.staffCount]),
      [
        ["2026-12-07", 0, 0],
        [MONDAY, 1, 1],
      ],
    );
    assert.equal((await admin.get("/api/roster")).body.length, 3);
  });
});
