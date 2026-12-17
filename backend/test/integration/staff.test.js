import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  PASSWORD,
  agent,
  closeDatabase,
  query,
  resetData,
  seedCatalogue,
  setupDatabase,
  signedIn,
} from "../helpers/app.js";

const { addDays, startOfWeek, today } = await import("../../src/utils/dates.js");

before(setupDatabase);
after(closeDatabase);

let admin;
beforeEach(async () => {
  await resetData();
  await seedCatalogue(); // provides the CBD branch
  admin = await signedIn();
});

const barista = (overrides = {}) => ({
  name: "Mia Chen",
  email: "mia.chen@insightbrew.example",
  phone: "0491 570 156",
  role: "barista",
  employmentType: "casual",
  baseHourlyRate: 33.05,
  branch: "CBD",
  ...overrides,
});

const hire = async (overrides) => {
  const response = await admin.post("/api/staff").send(barista(overrides));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
};

const portalLogin = (email, password = PASSWORD) =>
  agent().post("/auth/staff/login").send({ email, password });

describe("adding staff", () => {
  it("returns the record without anything secret in it", async () => {
    const member = await hire({ tfnLastFour: "4821", password: PASSWORD, startDate: "2026-03-02" });

    assert.equal(member.email, "mia.chen@insightbrew.example");
    assert.equal(member.tfnHint, "***-***-***-4821");
    assert.equal(member.hasPortalAccess, true);
    assert.equal(member.startDate, "2026-03-02");
    const text = JSON.stringify(member);
    assert.equal(text.includes("password"), false);
    assert.equal(text.includes("tfnLastFour"), false);

    const { rows } = await query("SELECT password_hash FROM staff WHERE id = $1", [member.id]);
    assert.match(rows[0].password_hash, /^\$2[aby]\$/);
  });

  it("defaults the start date to today and the branch to the first one", async () => {
    const member = await hire({ branch: "", startDate: "" });
    assert.equal(member.startDate, today());
    assert.equal(member.branch, "CBD");
    assert.equal(member.hasPortalAccess, false);
  });

  it("will not pay below the national minimum wage", async () => {
    const response = await admin.post("/api/staff").send(barista({ baseHourlyRate: 20 }));
    assert.equal(response.status, 400);
    assert.match(response.body.error, /National Minimum Wage/);
  });

  it("checks every field", async () => {
    const bad = [
      barista({ name: "" }),
      barista({ email: "not-an-email" }),
      barista({ phone: "12345" }),
      barista({ role: "astronaut" }),
      barista({ employmentType: "volunteer" }),
      barista({ baseHourlyRate: "33.05" }),
      barista({ branch: "Atlantis" }),
      barista({ startDate: "02/03/2026" }),
      barista({ tfnLastFour: "48211" }),
      barista({ tfnLastFour: "abcd" }),
      barista({ password: "short" }),
      barista({ password: "password123" }),
      barista({ password: 12345678 }),
      barista({ notes: { $ne: null } }),
    ];
    for (const body of bad) {
      assert.equal((await admin.post("/api/staff").send(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM staff")).rows[0].count, 0);
  });

  it("allows one record per email address, whatever its case", async () => {
    await hire();
    const again = await admin.post("/api/staff").send(barista({ email: "Mia.Chen@InsightBrew.example" }));
    assert.equal(again.status, 409);
  });
});

describe("editing staff", () => {
  it("changes what is sent and keeps the rest", async () => {
    const member = await hire({ tfnLastFour: "4821", notes: "Opens on Mondays" });

    // The edit form sends blank for the tax digits (it never shows them) and for an empty start date.
    const updated = await admin.put(`/api/staff/${member.id}`).send({
      ...barista(),
      role: "senior-barista",
      baseHourlyRate: 35.5,
      tfnLastFour: "",
      startDate: "",
      notes: "Opens on Mondays",
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.role, "senior-barista");
    assert.equal(updated.body.baseHourlyRate, 35.5);
    assert.equal(updated.body.tfnHint, "***-***-***-4821");
    assert.equal(updated.body.startDate, today());
    assert.equal(updated.body.notes, "Opens on Mondays");
  });

  it("removes a detail the form sends back empty", async () => {
    const member = await hire({ notes: "Opens on Mondays", emergencyContactName: "Li Chen" });
    const updated = await admin
      .put(`/api/staff/${member.id}`)
      .send({ phone: "", notes: "", emergencyContactName: "" });

    assert.equal(updated.body.phone, null);
    assert.equal(updated.body.notes, null);
    assert.equal(updated.body.emergencyContact.name, null);
    assert.equal(updated.body.name, "Mia Chen");
  });

  it("cannot change the sign-in email, lower the rate below the minimum, or reach a missing record", async () => {
    const member = await hire();
    const renamed = await admin.put(`/api/staff/${member.id}`).send({ email: "someone.else@example.com" });
    assert.equal(renamed.body.email, "mia.chen@insightbrew.example");

    assert.equal((await admin.put(`/api/staff/${member.id}`).send({ baseHourlyRate: 10 })).status, 400);
    assert.equal((await admin.put(`/api/staff/${member.id}`).send({ branch: "Atlantis" })).status, 400);
    assert.equal((await admin.put(`/api/staff/${randomUUID()}`).send({ name: "Nobody" })).status, 404);
  });
});

describe("portal access", () => {
  it("is granted, changed and removed by a manager", async () => {
    const member = await hire();
    assert.equal((await portalLogin(member.email)).status, 401);

    const granted = await admin.put(`/api/staff/${member.id}/password`).send({ password: PASSWORD });
    assert.equal(granted.status, 200);
    assert.equal((await portalLogin(member.email)).status, 200);

    assert.equal(
      (await admin.put(`/api/staff/${member.id}/password`).send({ password: "password123" })).status,
      400,
    );

    await admin.put(`/api/staff/${member.id}/password`).send({ password: "Fresh-Beans-2027" });
    assert.equal((await portalLogin(member.email)).status, 401);
    assert.equal((await portalLogin(member.email, "Fresh-Beans-2027")).status, 200);

    const removed = await admin.put(`/api/staff/${member.id}/password`).send({ password: "" });
    assert.equal(removed.body.message, "Portal access removed.");
    assert.equal((await portalLogin(member.email, "Fresh-Beans-2027")).status, 401);
  });

  it("signs the staff member out when their password changes", async () => {
    const member = await hire({ password: PASSWORD });
    const session = agent();
    await session.post("/auth/staff/login").send({ email: member.email, password: PASSWORD });

    await admin.put(`/api/staff/${member.id}/password`).send({ password: "Fresh-Beans-2027" });
    assert.equal((await session.post("/auth/staff/refresh")).status, 401);
  });
});

describe("deactivating staff", () => {
  async function rosterShift(staff, date) {
    const weekStart = startOfWeek(date);
    const roster = await query(
      `INSERT INTO rosters (week_start_date, week_end_date, branch) VALUES ($1, $2, 'CBD')
       ON CONFLICT (week_start_date, branch) DO UPDATE SET branch = EXCLUDED.branch RETURNING id`,
      [weekStart, addDays(weekStart, 6)],
    );
    await query(
      `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes)
       VALUES ($1, $2, $3, $4, '07:00', '15:00', 30)`,
      [roster.rows[0].id, staff.id, staff.name, date],
    );
  }

  it("keeps worked shifts for payroll, frees future ones and closes the portal", async () => {
    const member = await hire({ password: PASSWORD, baseHourlyRate: 33.1 });
    await rosterShift(member, addDays(today(), -7));
    await rosterShift(member, addDays(today(), 3));
    await rosterShift(member, addDays(today(), 9));

    const removed = await admin.del(`/api/staff/${member.id}`);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.removedShifts, 2);

    assert.deepEqual((await admin.get("/api/staff")).body, []);
    assert.equal((await admin.get(`/api/staff/${member.id}`)).status, 404);
    assert.equal((await portalLogin(member.email)).status, 401);
    assert.equal((await admin.del(`/api/staff/${member.id}`)).status, 404);

    const { body: former } = await admin.get("/api/staff/inactive");
    assert.equal(former.length, 1);
    assert.equal(former[0].totalShifts, 1);
    assert.equal(former[0].totalHours, 7.5);
    assert.equal(former[0].estimatedPay, 248.25);
  });

  it("brings a returning staff member back under their old record", async () => {
    const member = await hire();
    await rosterShift(member, addDays(today(), -7));
    await admin.del(`/api/staff/${member.id}`);

    const back = await hire({ role: "supervisor", baseHourlyRate: 36 });
    assert.equal(back.id, member.id);
    assert.equal(back.role, "supervisor");
    assert.equal(back.hasPortalAccess, false);
    assert.equal((await admin.get("/api/staff/inactive")).body.length, 0);
  });
});

describe("a staff member's pay", () => {
  it("is worked out shift by shift from the roster", async () => {
    const member = await hire({ employmentType: "part-time", baseHourlyRate: 30 });
    const roster = await query(
      "INSERT INTO rosters (week_start_date, week_end_date, branch) VALUES ('2026-11-30', '2026-12-06', 'CBD') RETURNING id",
    );
    for (const date of ["2026-12-02", "2026-12-05", "2026-12-06"]) {
      await query(
        `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes)
         VALUES ($1, $2, $3, $4, '07:00', '15:00', 30)`,
        [roster.rows[0].id, member.id, member.name, date],
      );
    }

    const { body } = await admin.get(`/api/staff/${member.id}/pay?startDate=2026-12-01&endDate=2026-12-31`);
    // 7.5 hours each: Wednesday at 100%, Saturday at 125%, Sunday at 150%.
    assert.deepEqual(
      body.shifts.map((shift) => shift.grossPay),
      [225, 281.25, 337.5],
    );
    assert.deepEqual(body.summary, {
      totalShifts: 3,
      totalHours: 22.5,
      totalGross: 843.75,
      totalOrdinaryPay: 675,
      totalPenaltyPay: 168.75,
    });
  });

  it("needs a sensible period", async () => {
    const member = await hire();
    const pay = (queryString) => admin.get(`/api/staff/${member.id}/pay?${queryString}`);
    assert.equal((await pay("")).status, 400);
    assert.equal((await pay("startDate=2026-12-31&endDate=2026-12-01")).status, 400);
    assert.equal((await pay("startDate=2020-01-01&endDate=2026-12-01")).status, 400);
    assert.equal((await pay("startDate=2026-12-01&endDate=2026-12-31")).status, 200);
  });
});

describe("reference data", () => {
  it("lists roles, employment types, branches and the minimum rate", async () => {
    const { body } = await admin.get("/api/staff/roles");
    assert.ok(body.roles.includes("barista"));
    assert.deepEqual(body.employmentTypes, ["full-time", "part-time", "casual"]);
    assert.deepEqual(body.branches, ["CBD"]);
    assert.equal(body.minimumHourlyRate, 26.44);

    const rates = await admin.get("/api/staff/meta/penalty-rates");
    assert.equal(rates.body.length, 3);
  });
});
