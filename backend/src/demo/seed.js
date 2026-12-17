/**
 * Builds the demonstration dataset.
 *
 * Reference data (branches, menu, team, stockroom) comes from the catalogue.
 * History (orders, customer visits, ledger, rosters, invoices, campaigns) is
 * produced by the same generators the live simulator uses. Insight history is
 * produced by running the real pattern detectors against that history.
 *
 * Dashboard accounts in the `users` table are never touched.
 */
import {
  detectDormantCustomers,
  detectSalesDrop,
  detectSlowPeriod,
  inventoryTrigger,
  runAllChecks,
} from "../ai/patternEngine.js";
import { writeFromPlaybook } from "../ai/playbook.js";
import { query, withTransaction } from "../db/pool.js";
import { refreshAlerts } from "../services/alertService.js";
import { createLinkToken } from "../services/availabilityService.js";
import { hashPassword } from "../services/passwordService.js";
import { getTopProducts } from "../services/salesAnalytics.js";
import { DEFAULT_SETTINGS, setSetting } from "../services/settingsService.js";
import {
  addDays,
  addMonths,
  businessDateTimeToInstant,
  dayOfWeek,
  startOfMonth,
  startOfWeek,
  today as businessToday,
} from "../utils/dates.js";
import { round2 } from "../utils/money.js";
import {
  BRANCHES,
  FICTIONAL_MOBILES,
  FIRST_NAMES,
  INVENTORY,
  LAST_NAMES,
  LEAVE_REQUESTS,
  MENU,
  SHIFT_TYPES,
  STAFF,
} from "./catalog.js";
import {
  DEMO_STATE_KEY,
  DISPUTED_INVOICE_NOTE,
  onLeave,
  staffEmail,
  syncCampaigns,
  syncLedger,
  syncMembers,
  syncOrders,
  syncRosters,
  syncSupplierInvoices,
} from "./generators.js";
import { createRng } from "./random.js";

const STOCK_HISTORY_WEEKS = 8;
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/* ───────────────────────────── RESET ───────────────────────────── */

async function wipeBusinessData() {
  await withTransaction(async (client) => {
    await client.query(`
      TRUNCATE order_items, orders, customer_visits, customers, roster_shifts, rosters, availability_requests,
               availability_submissions, staff, inventory_transactions, inventory_items, finance_entries, invoices,
               campaigns, notifications, ai_suggestions, ai_triggers, products, branches, settings
      RESTART IDENTITY CASCADE`);
    await client.query("DELETE FROM refresh_tokens WHERE subject_type = 'staff'");
    await client.query("ALTER SEQUENCE manual_order_number_seq RESTART");
    await client.query("ALTER SEQUENCE invoice_reference_seq RESTART");
  });
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) await setSetting(key, value);
}

/* ───────────────────────────── REFERENCE DATA ───────────────────────────── */

async function seedBranches() {
  for (const branch of BRANCHES) {
    await query(
      `INSERT INTO branches (code, name, address, suburb, state, postcode, phone, opened_on, seats)
       VALUES ($1, $2, $3, $4, 'VIC', $5, $6, $7, $8)`,
      [
        branch.code,
        branch.name,
        branch.address,
        branch.suburb,
        branch.postcode,
        branch.phone,
        branch.openedOn,
        branch.seats,
      ],
    );
  }
}

const skuFor = (item) =>
  `${item.category.slice(0, 3)}-${item.name}`
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

async function seedProducts() {
  await query(
    `INSERT INTO products (sku, name, category, price, cost, gst_free, description)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::numeric[], $5::numeric[], $6::boolean[], $7::text[])`,
    [
      MENU.map(skuFor),
      MENU.map((item) => item.name),
      MENU.map((item) => item.category),
      MENU.map((item) => item.price),
      MENU.map((item) => item.cost),
      MENU.map((item) => item.gstFree),
      MENU.map((item) => item.description),
    ],
  );
}

async function seedStaff(password) {
  // Everyone shares the demo password, so one hash is enough.
  const passwordHash = await hashPassword(password);
  for (const [index, member] of STAFF.entries()) {
    const rng = createRng(`staff:${member.name}`);
    // Step past the member's own first name: nobody is their own emergency contact.
    let pick = (index * 7 + 3) % FIRST_NAMES.length;
    if (FIRST_NAMES[pick] === member.name.split(" ")[0]) pick = (pick + 1) % FIRST_NAMES.length;
    const contactFirst = FIRST_NAMES[pick];
    const contactLast = rng.chance(0.6) ? member.name.split(" ").at(-1) : rng.pick(LAST_NAMES);
    await query(
      `INSERT INTO staff (name, email, phone, role, employment_type, base_hourly_rate, start_date, tfn_last_four,
                          emergency_contact_name, emergency_contact_phone, branch, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        member.name,
        staffEmail(member.name),
        FICTIONAL_MOBILES[index % FICTIONAL_MOBILES.length],
        member.role,
        member.employmentType,
        member.rate,
        member.startDate,
        String(rng.int(0, 9999)).padStart(4, "0"),
        `${contactFirst} ${contactLast}`,
        FICTIONAL_MOBILES[(index + 11) % FICTIONAL_MOBILES.length],
        member.branch,
        passwordHash,
      ],
    );
  }
}

/* ───────────────────────────── STOCKROOM ───────────────────────────── */

const WHOLE_UNITS = new Set(["pcs", "rolls", "g", "mL", "packets", "boxes", "bottles", "cans"]);
const roundStock = (value, unit) => (WHOLE_UNITS.has(unit) ? Math.round(value) : Math.round(value * 10) / 10);

/**
 * Eight weeks of deliveries, usage and the odd spoilage for one item.
 * Returned oldest first with running balances, so the movement history always
 * reconciles with the stock level shown.
 *
 * A well-run stockroom keeps every line above its minimum, so the opening
 * balance is chosen to make that true. Lines meant to be running low got
 * there the usual way: their latest deliveries arrived short, or not at all.
 */
function stockHistory(item, today) {
  const rng = createRng(`stock:${item.name}`);

  // Fast-moving lines are delivered several times a week.
  const deliveriesPerWeek = Math.min(3, Math.max(1, Math.ceil(item.weekly / (item.min * 1.5))));
  const deliveryDays = [[1], [0, 3], [0, 2, 4]][deliveriesPerWeek - 1];
  const perishable = ["milk-dairy", "food-ingredients"].includes(item.category);

  const events = [];
  const firstWeek = addDays(startOfWeek(today), -7 * (STOCK_HISTORY_WEEKS - 1));
  for (let week = 0; week < STOCK_HISTORY_WEEKS; week += 1) {
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDays(firstWeek, week * 7 + offset);
      if (date > today) break;
      if (deliveryDays.includes(offset)) {
        const change = (item.weekly / deliveriesPerWeek) * rng.float(0.92, 1.1);
        events.push({ date, change, reason: "supplier-delivery", notes: null });
      }
      if (offset === 2 || offset === 6) {
        const share = offset === 2 ? 3 / 7 : 4 / 7;
        events.push({
          date,
          change: -item.weekly * share * rng.float(0.9, 1.08),
          reason: "daily-usage",
          notes: null,
        });
      }
      if (perishable && offset === 4 && rng.chance(0.14)) {
        const change = -item.weekly * rng.float(0.02, 0.05);
        events.push({
          date,
          change,
          reason: "waste-spoilage",
          notes: "Past use-by date at Friday stocktake.",
        });
      }
    }
  }
  for (const event of events) event.change = roundStock(event.change, item.unit);

  // Opening balance: enough that the lowest point of the period sits above the minimum.
  let running = 0;
  let lowest = 0;
  for (const event of events) {
    running += event.change;
    lowest = Math.min(lowest, running);
  }
  const opening = roundStock(item.min * rng.float(1.15, 1.6) - lowest, item.unit);

  if (item.state !== "ok") {
    // Take the shortfall out of the most recent deliveries until the closing
    // level lands where this line is meant to be.
    const target = roundStock(
      { low: item.min * rng.float(0.62, 0.92), critical: item.min * rng.float(0.2, 0.45), out: 0 }[
        item.state
      ],
      item.unit,
    );
    let shortfall = opening + running - target;
    for (const event of events.toReversed()) {
      if (shortfall <= 0) break;
      if (event.reason !== "supplier-delivery") continue;
      // A delivery that would arrive mostly empty did not arrive at all.
      const cut = shortfall > event.change * 0.7 ? event.change : shortfall;
      event.change = roundStock(event.change - cut, item.unit);
      event.notes = event.change > 0 ? "Short delivery: supplier was out of stock." : null;
      shortfall -= cut;
    }
  }

  let level = opening;
  const movements = [];
  for (const event of events) {
    // Usage can never exceed what is on the shelf.
    const change = level + event.change < 0 ? -level : event.change;
    if (change === 0) continue;
    const next = roundStock(level + change, item.unit);
    movements.push({ ...event, change, previous: level, next });
    level = next;
  }
  return { target: level, movements };
}

/** @returns {Promise<Array<{ date: string, rows: object[] }>>} days in the history when several items sat at or below minimum */
async function seedInventory(today) {
  const lowByDate = new Map();

  for (const item of INVENTORY) {
    const { target, movements } = stockHistory(item, today);
    const lastIn = movements.findLast((movement) => movement.change > 0)?.date ?? null;
    const lastOut = movements.findLast((movement) => movement.change < 0)?.date ?? null;
    const { rows } = await query(
      `INSERT INTO inventory_items (name, unit, category, current_stock, min_stock, cost_per_unit, supplier, last_stock_in, last_stock_out)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [item.name, item.unit, item.category, target, item.min, item.cost, item.supplier, lastIn, lastOut],
    );
    if (!movements.length) continue;

    await query(
      `INSERT INTO inventory_transactions (item_id, item_name, type, quantity, unit, previous_stock, new_stock,
                                           cost_per_unit, total_cost, reason, date, notes, created_at)
       SELECT $1, $2, t.type, t.quantity, $3, t.previous, t.next, $4, ROUND(t.quantity * $4, 2), t.reason, t.date, t.notes,
              -- Deliveries are booked in at opening; the minute keeps same-day movements in order.
              t.date + TIME '07:30' + t.position * INTERVAL '1 minute'
       FROM UNNEST($5::text[], $6::numeric[], $7::numeric[], $8::numeric[], $9::text[], $10::date[], $11::text[])
         WITH ORDINALITY AS t(type, quantity, previous, next, reason, date, notes, position)`,
      [
        rows[0].id,
        item.name,
        item.unit,
        item.cost,
        movements.map((movement) => (movement.change > 0 ? "stock-in" : "stock-out")),
        movements.map((movement) => Math.abs(movement.change)),
        movements.map((movement) => movement.previous),
        movements.map((movement) => movement.next),
        movements.map((movement) => movement.reason),
        movements.map((movement) => movement.date),
        movements.map((movement) => movement.notes),
      ],
    );

    // Remember where each item stood at the end of every day, for the insight history.
    const closing = new Map();
    for (const movement of movements) closing.set(movement.date, movement.next);
    for (const [date, stock] of closing) {
      if (stock > item.min) continue;
      if (!lowByDate.has(date)) lowByDate.set(date, []);
      lowByDate.get(date).push({
        name: item.name,
        unit: item.unit,
        current_stock: stock,
        min_stock: item.min,
        cost_per_unit: item.cost,
        supplier: item.supplier,
      });
    }
  }

  return [...lowByDate].map(([date, rows]) => ({ date, rows })).sort((a, b) => a.date.localeCompare(b.date));
}

/* ───────────────────────────── AVAILABILITY ───────────────────────────── */

/** Fisher–Yates shuffle driven by the given generator. */
function shuffled(list, rng) {
  const result = [...list];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = rng.int(0, index);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

async function seedAvailability(today) {
  const { rows: staff } = await query("SELECT id, name, email FROM staff ORDER BY name");
  const byName = new Map(staff.map((row) => [row.name, row]));
  const rng = createRng(`availability:${startOfWeek(today)}`);
  const thisWeek = startOfWeek(today);

  const submit = (member, type, from, to, reason, notes, status, submittedOn) =>
    query(
      `INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, notes, status,
                                             submitted_at, reviewed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date + TIME '18:20', $10)`,
      [
        member.id,
        member.name,
        type,
        from,
        to,
        reason,
        notes,
        status,
        submittedOn,
        status === "pending" ? null : `${addDays(submittedOn, 1)}T23:00:00Z`,
      ],
    );

  // Leave that the rosters already honour: approved, recent or coming up.
  for (let week = addDays(thisWeek, -21); week <= addDays(thisWeek, 35); week = addDays(week, 7)) {
    for (const member of STAFF) {
      if (!onLeave(member.name, week)) continue;
      const request = rng.pick(LEAVE_REQUESTS.filter((entry) => entry.reason === "annual-leave"));
      await submit(
        byName.get(member.name),
        "unavailable",
        week,
        addDays(week, 6),
        "annual-leave",
        request.notes,
        "approved",
        addDays(week, -24),
      );
    }
  }

  // Requests waiting for the manager.
  const waiting = shuffled(STAFF, rng).slice(0, 4);
  for (const [index, member] of waiting.entries()) {
    const row = byName.get(member.name);
    if (index === 3) {
      const from = addDays(thisWeek, 7);
      await submit(
        row,
        "available",
        from,
        addDays(from, 13),
        null,
        "Happy to pick up extra shifts over the next fortnight.",
        "pending",
        addDays(today, -1),
      );
      continue;
    }
    const request = rng.pick(LEAVE_REQUESTS);
    const from = addDays(thisWeek, 14 + index * 7 + rng.int(0, 4));
    await submit(
      row,
      "unavailable",
      from,
      addDays(from, request.days - 1),
      request.reason,
      request.notes,
      "pending",
      addDays(today, -index - 1),
    );
  }

  // One that was turned down.
  const declined = byName.get(STAFF[rng.int(0, STAFF.length - 1)].name);
  const declinedFrom = addDays(thisWeek, -2); // last Saturday
  await submit(
    declined,
    "unavailable",
    declinedFrom,
    addDays(declinedFrom, 1),
    "personal",
    "Concert on Saturday night, would like Sunday off too.",
    "rejected",
    addDays(declinedFrom, -9),
  );

  // Next week's availability forms: most are in, a few are still outstanding.
  const nextWeek = addDays(thisWeek, 7);
  const expiry = `${addDays(today, 5)}T13:00:00Z`;
  for (const member of STAFF) {
    const row = byName.get(member.name);
    const submitted = rng.chance(0.68);
    const availability = {};
    WEEKDAY_NAMES.forEach((day, index) => {
      const shift = SHIFT_TYPES[member.week[index]];
      // Casuals often offer more days than they are usually rostered.
      const extra = !shift && member.employmentType === "casual" && rng.chance(0.4);
      availability[day] = {
        available: Boolean(shift) || extra,
        preferredStart: shift ? shift[0] : extra ? "08:00" : null,
        preferredEnd: shift ? shift[1] : extra ? "15:00" : null,
        notes: null,
      };
    });
    await query(
      `INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token_hash,
                                          token_expiry, status, submitted_at, availability)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        row.id,
        row.name,
        row.email,
        nextWeek,
        addDays(nextWeek, 6),
        // Nobody is sent these links, so the tokens themselves are thrown away.
        createLinkToken().tokenHash,
        expiry,
        submitted ? "submitted" : "pending",
        submitted ? `${addDays(today, -rng.int(1, 3))}T08:${String(rng.int(10, 59))}:00Z` : null,
        submitted ? JSON.stringify(availability) : null,
      ],
    );
  }
}

/* ───────────────────────────── INSIGHT HISTORY ───────────────────────────── */

/**
 * Point the real detectors at the last few weeks and record what they would
 * have raised, with the decision the owner made on each. Nothing here is
 * invented: every figure comes from the generated history.
 */
async function seedInsightHistory(today, lowStockDays) {
  const candidates = [];
  const at = (date, hour) => ({ date, hour, dayOfWeek: dayOfWeek(date) });

  // The strongest branch shortfalls of the past six weeks, as they stood at 2 pm.
  const dips = [];
  for (let back = 2; back <= 42; back += 1) {
    const moment = at(addDays(today, -back), 14);
    const trigger = await detectSalesDrop(moment);
    if (trigger) dips.push({ moment, trigger });
  }
  dips.sort((a, b) => b.trigger.details.dropPercent - a.trigger.details.dropPercent);
  const outcomes = [
    { status: "approved" },
    {
      status: "rejected",
      feedback: "Road works outside the shop that day. A promotion would not have fixed it.",
    },
    { status: "expired" },
  ];
  dips.slice(0, 3).forEach((dip, index) => candidates.push({ ...dip, ...outcomes[index] }));

  for (const [back, outcome] of [
    [9, { status: "approved" }],
    [30, { status: "rejected", feedback: "Too close to the last win-back email. Try again next month." }],
  ]) {
    const moment = at(addDays(today, -back), 10);
    const trigger = await detectDormantCustomers(moment);
    if (trigger) candidates.push({ moment, trigger, ...outcome });
  }

  for (const [back, outcome] of [
    [5, { status: "approved" }],
    [19, { status: "expired" }],
  ]) {
    const moment = at(addDays(today, -back), 15);
    const trigger = await detectSlowPeriod(moment);
    if (trigger) candidates.push({ moment, trigger, ...outcome });
  }

  // Two earlier days when several stock lines were at or below minimum at once.
  const stockDays = lowStockDays.filter((day) => day.date <= addDays(today, -4) && day.rows.length >= 2);
  const pickedStockDays = new Set([stockDays.at(-1), stockDays.at(Math.floor(stockDays.length / 2))]);
  for (const day of pickedStockDays) {
    if (day)
      candidates.push({ moment: at(day.date, 16), trigger: inventoryTrigger(day.rows), status: "approved" });
  }

  for (const { moment, trigger, status, feedback } of candidates) {
    const detectedAt = businessDateTimeToInstant(moment.date, moment.hour, 12);
    const decidedAt = new Date(detectedAt.getTime() + 47 * 60_000);
    const topProducts = await getTopProducts(
      { from: addDays(moment.date, -30), to: moment.date },
      { limit: 8 },
    );
    const suggestion = writeFromPlaybook(trigger, { topProducts, weather: null });
    if (!suggestion) continue;

    const { rows } = await query(
      `INSERT INTO ai_triggers (trigger_type, severity, title, details, resolved, detected_at)
       VALUES ($1, $2, $3, $4, TRUE, $5) RETURNING id`,
      [trigger.triggerType, trigger.severity, trigger.title, JSON.stringify(trigger.details), detectedAt],
    );
    await query(
      `INSERT INTO ai_suggestions (trigger_id, suggestion_type, title, description, action_items, reasoning,
                                   expected_impact, status, generated_by, rejection_feedback, approved_at, rejected_at,
                                   expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'rules', $9, $10, $11, $12, $13)`,
      [
        rows[0].id,
        suggestion.suggestionType,
        suggestion.title.slice(0, 300),
        suggestion.description,
        JSON.stringify(suggestion.actionItems),
        suggestion.reasoning,
        suggestion.expectedImpact.slice(0, 200),
        status,
        feedback ?? null,
        status === "approved" ? decidedAt : null,
        status === "rejected" ? decidedAt : null,
        new Date(detectedAt.getTime() + 24 * 3600_000),
        detectedAt,
      ],
    );
  }
  return candidates.length;
}

/* ───────────────────────────── FINISHING TOUCHES ───────────────────────────── */

/**
 * Put two recent supplier invoices in dispute, so there is always something
 * overdue to chase. Invoices that are merely running late get paid by the
 * simulator within a few days; these stay until the owner settles them.
 * @returns {Promise<number>} invoices overdue once this is done
 */
async function holdBackInvoices(today) {
  // The cost stays in the ledger: an unpaid invoice is still an expense of its period.
  await query(
    `UPDATE invoices SET status = 'pending', paid_on = NULL, notes = $1
     WHERE id IN (
       SELECT id FROM invoices WHERE status = 'paid' AND due_date BETWEEN $2 AND $3 ORDER BY amount DESC LIMIT 2
     )`,
    [DISPUTED_INVOICE_NOTE, addDays(today, -12), addDays(today, -3)],
  );
  const overdue = await query(
    "SELECT COUNT(*)::int AS count FROM invoices WHERE status = 'pending' AND due_date < $1",
    [today],
  );
  return overdue.rows[0].count;
}

async function ensureAdmin(admin) {
  if (!admin) return null;
  const passwordHash = await hashPassword(admin.password);
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', is_active = TRUE
     RETURNING email`,
    [admin.name, admin.email.toLowerCase(), passwordHash],
  );
  return rows[0].email;
}

/**
 * Replace all business data with a freshly generated demonstration dataset.
 * @param {{ months?: number, staffPassword: string, admin?: { name: string, email: string, password: string }|null,
 *           log?: (message: string) => void }} options
 */
export async function seedDatabase({ months = 14, staffPassword, admin = null, log = () => {} }) {
  const startedAt = Date.now();
  const now = new Date();
  const today = businessToday(now);
  const historyFrom = startOfMonth(addMonths(today, -months));

  log("Clearing existing business data");
  await wipeBusinessData();

  log("Branches, menu and team");
  await seedBranches();
  await seedProducts();
  await seedStaff(staffPassword);
  const members = await syncMembers(today);
  const campaigns = await syncCampaigns(historyFrom, today);

  log(`Sales history from ${historyFrom} to ${today}`);
  let lastMonth = "";
  const sales = await syncOrders({
    from: historyFrom,
    to: today,
    until: now,
    fresh: true,
    onProgress: (date) => {
      if (date.slice(0, 7) !== lastMonth) {
        lastMonth = date.slice(0, 7);
        log(`  ${lastMonth}`);
      }
    },
  });

  log("Rosters, payroll, overheads and supplier invoices");
  const rosters = await syncRosters(historyFrom, today);
  const invoices = await syncSupplierInvoices(historyFrom, today);
  const overdue = await holdBackInvoices(today);
  await syncLedger(historyFrom, today);

  log("Stockroom and staff availability");
  const lowStockDays = await seedInventory(today);
  await seedAvailability(today);

  log("Insights and notifications");
  const insights = await seedInsightHistory(today, lowStockDays);
  const scan = await runAllChecks();
  await refreshAlerts();

  await setSetting(DEMO_STATE_KEY, {
    enabled: true,
    seededAt: now.toISOString(),
    historyFrom,
    syncedThrough: today,
  });
  const adminEmail = await ensureAdmin(admin);
  const accounts = await query("SELECT COUNT(*)::int AS count FROM users WHERE is_active");
  await query("ANALYZE");

  return {
    historyFrom,
    today,
    branches: BRANCHES.length,
    products: MENU.length,
    staff: STAFF.length,
    members,
    campaigns,
    orders: sales.orders,
    revenue: round2(sales.revenue),
    rosters,
    invoices,
    overdueInvoices: overdue,
    inventoryItems: INVENTORY.length,
    insights: insights + scan.suggestions.length,
    adminEmail,
    accounts: accounts.rows[0].count,
    seconds: Math.round((Date.now() - startedAt) / 1000),
  };
}
