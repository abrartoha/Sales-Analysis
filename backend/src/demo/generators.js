/**
 * Idempotent writers for the demonstration dataset.
 *
 * Each function brings one part of the database up to date for a date range
 * and can be run any number of times: orders are keyed by their order number,
 * members by id, rosters by week and branch, ledger entries by source
 * reference, invoices by supplier and number. The seed calls them once over
 * the whole history; the live simulator calls them over "since last time".
 */
import { query, withTransaction } from "../db/pool.js";
import { postSalesToLedger } from "../services/ledgerService.js";
import { insertOrders, syncCustomerVisits } from "../services/orderBulk.js";
import { surchargeRateFor } from "../services/orderService.js";
import { postPayroll } from "../services/payrollService.js";
import { getSetting } from "../services/settingsService.js";
import {
  addDays,
  addMonths,
  diffDays,
  eachDay,
  endOfMonth,
  formatDate,
  startOfMonth,
  startOfWeek,
} from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { round2 } from "../utils/money.js";
import { campaignsBetween } from "./campaignCalendar.js";
import { BRANCHES, OVERHEADS, SHIFT_TYPES, STAFF, SUPPLIERS } from "./catalog.js";
import { memberCountOn, memberProfile } from "./members.js";
import { createRng, hashString } from "./random.js";
import { generateDay } from "./salesModel.js";

/** Key of the settings row that marks a database as holding demo data. */
export const DEMO_STATE_KEY = "demoData";

const FLUSH_AT = 8000;

/** The menu was repriced on this date; earlier orders use the old prices. */
const PRICE_REVIEW_DATE = "2026-07-01";
const PRICE_REVIEW_INCREASE = 1.04;
const COST_INCREASE = 1.03;

/** How far ahead of today upcoming campaigns are created. */
const CAMPAIGN_HORIZON_DAYS = 45;

/** Staff email addresses use a reserved top-level domain, so they can never be delivered. */
export function staffEmail(name) {
  return `${name
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .trim()
    .replace(/\s+/g, ".")}@insightbrew.example`;
}

/* ───────────────────────────── ORDERS ───────────────────────────── */

async function loadSalesContext() {
  const [branches, products, customers, surcharges] = await Promise.all([
    query("SELECT id, code FROM branches WHERE active"),
    query("SELECT id, name, category, price, cost, gst_free FROM products WHERE active"),
    query("SELECT id FROM customers"),
    getSetting("surcharges"),
  ]);
  const branchIds = new Map(branches.rows.map((row) => [row.code, row.id]));
  return {
    branches: BRANCHES.filter((branch) => branchIds.has(branch.code)).map((branch) => ({
      ...branch,
      id: branchIds.get(branch.code),
    })),
    products: new Map(products.rows.map((row) => [row.name, row])),
    customerIds: new Set(customers.rows.map((row) => row.id)),
    surcharges,
  };
}

const roundTo10c = (value) => Math.round(value * 10) / 10;

/** Turn a generated order into a row-ready one, priced from the live catalogue. */
function resolveOrder(raw, branch, context) {
  const beforeReview = raw.businessDate < PRICE_REVIEW_DATE;
  const items = [];
  for (const line of raw.items) {
    const product = context.products.get(line.name);
    if (!product) continue; // retired or renamed in the app since
    items.push({
      productId: product.id,
      name: product.name,
      category: product.category,
      quantity: line.quantity,
      price: beforeReview ? roundTo10c(product.price / PRICE_REVIEW_INCREASE) : product.price,
      cost: beforeReview ? round2(product.cost / COST_INCREASE) : product.cost,
      gstFree: product.gst_free,
    });
  }
  if (!items.length) return null;

  const memberId = raw.memberIndex === null ? null : memberProfile(raw.memberIndex).id;
  return {
    id: raw.id,
    orderNumber: raw.orderNumber,
    branchId: branch.id,
    customerId: memberId && context.customerIds.has(memberId) ? memberId : null,
    orderedAt: raw.orderedAt,
    businessDate: raw.businessDate,
    businessHour: raw.businessHour,
    channel: raw.channel,
    paymentMethod: raw.paymentMethod,
    discountPercent: raw.discountPercent,
    surchargePercent: surchargeRateFor(raw.businessDate, raw.channel, context.surcharges),
    promoCode: raw.promoCode,
    source: "pos",
    items,
  };
}

/**
 * Make sure every order the model produces for a date range, up to a moment
 * in time, is in the database; then bring customer histories and the ledger
 * into line with them.
 * @param {{ from: string, to: string, until?: Date, fresh?: boolean, onProgress?: (date: string) => void }} options
 *   `fresh` skips the existing-order lookup when the tables are known to be empty
 * @returns {Promise<{ orders: number, revenue: number, dates: string[] }>}
 */
export async function syncOrders({ from, to, until = new Date(), fresh = false, onProgress }) {
  const context = await loadSalesContext();
  if (!context.branches.length || from > to) return { orders: 0, revenue: 0, dates: [] };

  let existing = null;
  if (!fresh) {
    const { rows } = await query(
      "SELECT order_number FROM orders WHERE source = 'pos' AND business_date BETWEEN $1 AND $2",
      [from, to],
    );
    existing = new Set(rows.map((row) => row.order_number));
  }

  const touched = new Set();
  let buffer = [];
  let orders = 0;
  let revenue = 0;
  const flush = async () => {
    if (!buffer.length) return;
    const batch = buffer;
    buffer = [];
    const result = await withTransaction((client) => insertOrders(client, batch));
    orders += result.orders;
    revenue += result.revenue;
  };

  for (const date of eachDay(from, to)) {
    for (const branch of context.branches) {
      for (const raw of generateDay(branch, date)) {
        if (raw.orderedAt > until) break; // orders are in time order
        if (existing?.has(raw.orderNumber)) continue;
        const order = resolveOrder(raw, branch, context);
        if (!order) continue;
        buffer.push(order);
        touched.add(date);
      }
    }
    if (buffer.length >= FLUSH_AT) await flush();
    onProgress?.(date);
  }
  await flush();

  const dates = [...touched].sort();
  if (dates.length) {
    await syncCustomerVisits({ query }, dates[0], dates.at(-1));
    await postSalesToLedger(dates[0], dates.at(-1));
  }
  return { orders, revenue: round2(revenue), dates };
}

/* ───────────────────────────── MEMBERS ───────────────────────────── */

/**
 * Create the loyalty members who had joined by a date.
 * @param {string} through `YYYY-MM-DD`
 * @param {string|null} [after] only members who joined after this date
 * @returns {Promise<number>} customers created
 */
export async function syncMembers(through, after = null) {
  const first = after ? memberCountOn(after) : 0;
  const count = memberCountOn(through);
  if (count <= first) return 0;

  const { rows } = await query("SELECT id, code FROM branches");
  const branchIds = new Map(rows.map((row) => [row.code, row.id]));
  const members = [];
  for (let index = first; index < count; index += 1) members.push(memberProfile(index));

  const { rowCount } = await query(
    `INSERT INTO customers (id, name, email, phone, notes, marketing_opt_in, joined_on, home_branch_id, segment, created_at)
     SELECT t.id, t.name, t.email, t.phone, t.notes, t.opt_in, t.joined_on, t.branch_id, 'Low', t.joined_on + TIME '09:00'
     FROM UNNEST($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::boolean[], $7::date[], $8::uuid[])
       AS t(id, name, email, phone, notes, opt_in, joined_on, branch_id)
     ON CONFLICT DO NOTHING`,
    [
      members.map((member) => member.id),
      members.map((member) => member.name),
      members.map((member) => member.email),
      members.map((member) => member.phone),
      members.map((member) => member.notes),
      members.map((member) => member.marketingOptIn),
      members.map((member) => member.joinedOn),
      members.map((member) => branchIds.get(member.homeBranch) ?? null),
    ],
  );
  return rowCount;
}

/* ───────────────────────────── CAMPAIGNS ───────────────────────────── */

// Typical reach per dollar and click-through by platform, used to fill in the
// figures an owner would copy across from each ad platform's own dashboard.
const PLATFORM_REACH = {
  Instagram: { perDollar: 85, clickRate: 0.011, expense: "social-media-ads" },
  Facebook: { perDollar: 95, clickRate: 0.013, expense: "social-media-ads" },
  TikTok: { perDollar: 140, clickRate: 0.008, expense: "social-media-ads" },
  Google: { perDollar: 40, clickRate: 0.034, expense: "social-media-ads" },
  Email: { perDollar: 14, clickRate: 0.045, expense: "email-marketing" },
  "In-store": { perDollar: 6, clickRate: 0, expense: "local-marketing" },
};

/**
 * Create the campaigns on the marketing calendar from a start date to a
 * little beyond today, and book the spend of finished ones to the ledger.
 * @returns {Promise<number>} campaigns created
 */
export async function syncCampaigns(from, today) {
  let created = 0;
  for (const campaign of campaignsBetween(from, addDays(today, CAMPAIGN_HORIZON_DAYS))) {
    const reach = PLATFORM_REACH[campaign.platform];
    const rng = createRng(`campaign:${campaign.name}`);
    const length = diffDays(campaign.startDate, campaign.endDate) + 1;
    const elapsed = Math.min(length, Math.max(0, diffDays(campaign.startDate, today) + 1));
    const ended = campaign.endDate < today;
    const spent = round2(campaign.budget * rng.float(0.9, 1) * (elapsed / length));
    const impressions = Math.round(spent * reach.perDollar * rng.float(0.85, 1.15));
    const clicks = Math.round(impressions * reach.clickRate * rng.float(0.8, 1.2));

    const { rowCount } = await query(
      `INSERT INTO campaigns (name, platform, objective, status, start_date, end_date, budget, spent, impressions,
                              clicks, promo_code, discount_percent)
       SELECT $1::text, $2::text, $3::text, $4::text, $5::date, $6::date, $7::numeric, $8::numeric, $9::int,
              $10::int, $11::text, $12::numeric
       WHERE NOT EXISTS (
         SELECT 1 FROM campaigns WHERE name = $1::text OR ($11::text IS NOT NULL AND upper(promo_code) = upper($11::text))
       )`,
      [
        campaign.name,
        campaign.platform,
        campaign.objective,
        ended ? "completed" : "active",
        campaign.startDate,
        campaign.endDate,
        campaign.budget,
        spent,
        impressions,
        clicks,
        campaign.promoCode,
        campaign.discountPercent,
      ],
    );
    created += rowCount;

    if (ended) {
      await insertLedgerExpenses([
        {
          category: "marketing-advertising",
          subcategory: reach.expense,
          description: `${campaign.name} — ${campaign.platform} campaign`,
          amount: spent,
          date: campaign.endDate,
          gst: true,
          ref: `demo|campaign|${campaign.name}`,
        },
      ]);
    }
  }
  return created;
}

/* ───────────────────────────── ROSTERS ───────────────────────────── */

/** Roughly a week and a half of leave a year, taken a week at a time. */
export function onLeave(staffName, weekStart) {
  return hashString(`leave:${staffName}:${weekStart}`) / 4294967296 < 0.03;
}

const closedOn = (date) => date.endsWith("-12-25");

function shiftsForWeek(member, branch, weekStart) {
  if (onLeave(member.name, weekStart)) return [];
  const shifts = [];
  member.week.forEach((code, offset) => {
    if (code === "-") return;
    const date = addDays(weekStart, offset);
    if (date < member.startDate || closedOn(date)) return;
    const holiday = isPublicHoliday(date);
    // Branches that are quiet on public holidays run a skeleton crew.
    if (holiday.isHoliday && branch.publicHolidayFactor < 0.5 && !["A", "B"].includes(code)) return;
    const [startTime, endTime, breakMinutes] = SHIFT_TYPES[code];
    shifts.push({ date, startTime, endTime, breakMinutes, holiday: holiday.isHoliday ? holiday.name : null });
  });
  return shifts;
}

/**
 * Create the roster for every branch and week from a start date through the
 * week after `today`. Weeks that have started are published; next week is
 * left as a draft for the manager to review.
 * @returns {Promise<number>} rosters created
 */
export async function syncRosters(from, today) {
  const { rows: staffRows } = await query("SELECT id, name, email FROM staff WHERE active");
  const staffByEmail = new Map(staffRows.map((row) => [row.email, row]));
  const nextWeek = addDays(startOfWeek(today), 7);

  let created = 0;
  for (let weekStart = startOfWeek(from); weekStart <= nextWeek; weekStart = addDays(weekStart, 7)) {
    const weekEnd = addDays(weekStart, 6);
    const published = weekStart <= today;
    // Rosters go out on the Thursday before the week starts.
    const publishedAt = published ? `${addDays(weekStart, -4)}T05:00:00Z` : null;

    for (const branch of BRANCHES) {
      await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO rosters (week_start_date, week_end_date, branch, status, published_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (week_start_date, branch) DO NOTHING RETURNING id`,
          [weekStart, weekEnd, branch.code, published ? "published" : "draft", publishedAt],
        );
        if (!rows.length) return;
        created += 1;

        const shifts = [];
        for (const member of STAFF) {
          if (member.branch !== branch.code) continue;
          const row = staffByEmail.get(staffEmail(member.name));
          if (!row) continue;
          for (const shift of shiftsForWeek(member, branch, weekStart)) shifts.push({ ...shift, staff: row });
        }
        if (!shifts.length) return;

        await client.query(
          `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes,
                                      is_public_holiday, holiday_name)
           SELECT $1, t.staff_id, t.staff_name, t.date, t.start_time, t.end_time, t.break_minutes,
                  t.holiday_name IS NOT NULL, t.holiday_name
           FROM UNNEST($2::uuid[], $3::text[], $4::date[], $5::time[], $6::time[], $7::int[], $8::text[])
             AS t(staff_id, staff_name, date, start_time, end_time, break_minutes, holiday_name)`,
          [
            rows[0].id,
            shifts.map((shift) => shift.staff.id),
            shifts.map((shift) => shift.staff.name),
            shifts.map((shift) => shift.date),
            shifts.map((shift) => shift.startTime),
            shifts.map((shift) => shift.endTime),
            shifts.map((shift) => shift.breakMinutes),
            shifts.map((shift) => shift.holiday),
          ],
        );
      });
    }
  }

  // The simulator stands in for the manager: last week's draft goes live when its week begins.
  await query(
    "UPDATE rosters SET status = 'published', published_at = NOW() WHERE status = 'draft' AND week_start_date <= $1",
    [today],
  );
  return created;
}

/* ───────────────────────────── LEDGER ───────────────────────────── */

/**
 * Insert expense entries that are not already present.
 * @param {Array<{ category: string, subcategory: string, description: string, amount: number, date: string,
 *                 gst: boolean, ref: string, type?: "income"|"expense" }>} entries
 */
async function insertLedgerExpenses(entries) {
  const rows = entries.filter((entry) => entry.amount > 0);
  if (!rows.length) return 0;
  const { rowCount } = await query(
    `INSERT INTO finance_entries
       (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
     SELECT t.type, t.category, t.subcategory, t.description, t.amount, t.date, 'one-time', t.gst, t.type = 'expense',
            'manual', t.ref, TRUE
     FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::numeric[], $6::date[], $7::boolean[], $8::text[])
       AS t(type, category, subcategory, description, amount, date, gst, ref)
     ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL DO NOTHING`,
    [
      rows.map((entry) => entry.type ?? "expense"),
      rows.map((entry) => entry.category),
      rows.map((entry) => entry.subcategory),
      rows.map((entry) => entry.description.slice(0, 500)),
      rows.map((entry) => round2(entry.amount)),
      rows.map((entry) => entry.date),
      rows.map((entry) => entry.gst),
      rows.map((entry) => entry.ref),
    ],
  );
  return rowCount;
}

const CATERING_JOBS = [
  ["corporate-catering", "Breakfast catering for a law firm's quarterly briefing"],
  ["corporate-catering", "Coffee cart for a co-working space open day"],
  ["corporate-catering", "Morning tea platters for an architecture studio"],
  ["event-catering", "Coffee and pastries for a gallery opening"],
  ["corporate-catering", "Weekly team breakfast for a software company"],
  ["bulk-orders", "Pastry boxes for a school fundraiser"],
  ["event-catering", "Espresso bar for a weekend makers' market"],
  ["corporate-catering", "All-day coffee service for a conference"],
];

/** Fixed costs and catering income falling due in a date range. */
function scheduledEntries(from, to) {
  const entries = [];
  const dueIn = (date) => date >= from && date <= to;

  for (let month = startOfMonth(from); month <= to; month = addMonths(month, 1)) {
    const monthNumber = Number(month.slice(5, 7));
    const label = formatDate(month, { month: "short", year: "numeric" });
    const stamp = month.slice(0, 7);

    for (const overhead of OVERHEADS) {
      if (overhead.every !== "month" && !overhead.months.includes(monthNumber)) continue;
      const date = addDays(month, overhead.day - 1);
      if (!dueIn(date)) continue;
      const rng = createRng(`overhead:${overhead.key}:${stamp}`);
      const variation = overhead.vary ? 1 + overhead.vary * (rng.next() * 2 - 1) : 1;

      if (overhead.perBranch) {
        for (const branch of BRANCHES) {
          entries.push({
            category: overhead.category,
            subcategory: overhead.subcategory,
            description: `${overhead.label} — ${branch.name}, ${label}`,
            amount: branch[overhead.perBranch],
            date,
            gst: overhead.gst,
            ref: `demo|${overhead.key}|${branch.code}|${stamp}`,
          });
        }
      } else {
        entries.push({
          category: overhead.category,
          subcategory: overhead.subcategory,
          description: `${overhead.label} — ${label}`,
          amount: overhead.amount * variation,
          date,
          gst: overhead.gst,
          ref: `demo|${overhead.key}|${stamp}`,
        });
      }
    }

    // One to three catering jobs a month.
    const rng = createRng(`catering:${stamp}`);
    const jobs = rng.int(1, 3);
    for (let index = 0; index < jobs; index += 1) {
      const [subcategory, description] = rng.pick(CATERING_JOBS);
      const date = addDays(month, rng.int(2, 26));
      const amount = rng.int(9, 48) * 50;
      if (!dueIn(date)) continue;
      entries.push({
        type: "income",
        category: "catering",
        subcategory,
        description,
        amount,
        date,
        gst: true,
        ref: `demo|catering|${stamp}|${index}`,
      });
    }
  }
  return entries;
}

/** Card processing fees and delivery platform commissions for each finished month. */
async function salesDrivenEntries(from, to) {
  const firstMonth = startOfMonth(from);
  // Only months that have ended: their sales are final.
  const lastMonthEnd = endOfMonth(to) === to ? to : addDays(startOfMonth(to), -1);
  if (lastMonthEnd < firstMonth) return [];

  const [{ rows }, platforms] = await Promise.all([
    query(
      `SELECT to_char(business_date, 'YYYY-MM') AS month,
              COALESCE(SUM(total) FILTER (WHERE payment_method IN ('card', 'mobile-wallet')
                                           AND channel NOT IN ('uber-eats', 'doordash', 'menulog')), 0)::float8 AS card_sales,
              COALESCE(SUM(total) FILTER (WHERE channel = 'uber-eats'), 0)::float8 AS "uber-eats",
              COALESCE(SUM(total) FILTER (WHERE channel = 'doordash'), 0)::float8 AS doordash,
              COALESCE(SUM(total) FILTER (WHERE channel = 'menulog'), 0)::float8 AS menulog
       FROM orders WHERE status = 'completed' AND business_date BETWEEN $1 AND $2
       GROUP BY 1`,
      [firstMonth, lastMonthEnd],
    ),
    getSetting("deliveryPlatforms"),
  ]);

  const entries = [];
  for (const row of rows) {
    const date = endOfMonth(`${row.month}-01`);
    const label = formatDate(date, { month: "short", year: "numeric" });
    entries.push({
      category: "technology-software",
      subcategory: "merchant-fees",
      description: `Card processing fees at 1.15% — ${label}`,
      amount: row.card_sales * 0.0115,
      date,
      gst: true,
      ref: `demo|merchant-fees|${row.month}`,
    });
    for (const platform of platforms) {
      entries.push({
        category: "marketing-advertising",
        subcategory: "platform-commissions",
        description: `${platform.name} commission at ${platform.commissionRate}% — ${label}`,
        amount: (row[platform.id] ?? 0) * (platform.commissionRate / 100),
        date,
        gst: true,
        ref: `demo|commission|${platform.id}|${row.month}`,
      });
    }
  }
  return entries;
}

/**
 * Bring the expense side of the ledger up to date: wages for each finished
 * day, fixed overheads, card fees, platform commissions, and the occasional
 * catering job on the income side.
 * @returns {Promise<number>} ledger entries created
 */
export async function syncLedger(from, today) {
  const payroll = await postPayroll({ from, through: today });
  const scheduled = await insertLedgerExpenses(scheduledEntries(from, today));
  const salesDriven = await insertLedgerExpenses(await salesDrivenEntries(from, today));
  return payroll + scheduled + salesDriven;
}

/* ───────────────────────────── SUPPLIER INVOICES ───────────────────────────── */

/** Invoice cycles are counted from this date so numbering is stable. */
const INVOICE_EPOCH = "2025-01-06";

/** The note the seed leaves on invoices it deliberately holds back. */
export const DISPUTED_INVOICE_NOTE =
  "Payment on hold: delivery was short. Credit note requested from the supplier.";

/**
 * Raise each supplier's invoices for the cycles ending in a date range, sized
 * from what was actually sold in the period they cover, and pay those that
 * have fallen due.
 * @returns {Promise<number>} invoices created
 */
export async function syncSupplierInvoices(from, today) {
  const { rows: costRows } = await query(
    `SELECT business_date AS date, SUM(cost_total)::float8 AS cost
     FROM orders WHERE status = 'completed' AND business_date BETWEEN $1 AND $2 GROUP BY 1`,
    [addDays(from, -31), today],
  );
  const costByDate = new Map(costRows.map((row) => [row.date, row.cost]));
  const costBetween = (start, end) =>
    eachDay(start, end).reduce((sum, date) => sum + (costByDate.get(date) ?? 0), 0);

  let created = 0;
  for (const [supplierIndex, supplier] of SUPPLIERS.entries()) {
    // Stagger suppliers through the week.
    const firstIssue = addDays(INVOICE_EPOCH, supplierIndex);
    const firstCycle = Math.max(0, Math.ceil(diffDays(firstIssue, from) / supplier.everyDays));

    for (let cycle = firstCycle; ; cycle += 1) {
      const issueDate = addDays(firstIssue, cycle * supplier.everyDays);
      if (issueDate > today) break;

      const rng = createRng(`invoice:${supplier.prefix}:${cycle}`);
      const goodsCost = costBetween(addDays(issueDate, -supplier.everyDays + 1), issueDate);
      const amount = round2(goodsCost * supplier.share * rng.float(0.97, 1.08) * (supplier.gst ? 1.1 : 1));
      if (amount <= 0) continue;

      const invoiceNumber = `${supplier.prefix}-${10000 + cycle * 4 + rng.int(0, 3)}`;
      const dueDate = addDays(issueDate, supplier.terms);
      // Usually paid a day or two before the due date, now and then a little late.
      const paidOn = addDays(dueDate, rng.chance(0.08) ? rng.int(1, 6) : -rng.int(0, 2));
      const paid = paidOn <= today;

      await withTransaction(async (client) => {
        // Skip invoices that already exist, including ones the owner has voided.
        const inserted = await client.query(
          `INSERT INTO invoices (invoice_number, supplier, description, category, subcategory, amount, gst_included,
                                 issue_date, due_date, status, paid_on)
           SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::numeric, $7::boolean, $8::date, $9::date,
                  $10::text, $11::date
           WHERE NOT EXISTS (
             SELECT 1 FROM invoices WHERE lower(supplier) = lower($2::text) AND lower(invoice_number) = lower($1::text)
           )
           RETURNING id, amount`,
          [
            invoiceNumber,
            supplier.name,
            supplier.description,
            supplier.category,
            supplier.subcategory,
            amount,
            supplier.gst,
            issueDate,
            dueDate,
            paid ? "paid" : "pending",
            paid ? paidOn : null,
          ],
        );
        created += inserted.rowCount;

        // An invoice raised earlier and since fallen due is paid now, unless it is in dispute.
        const { rows } = inserted.rowCount
          ? inserted
          : await client.query(
              `UPDATE invoices SET status = 'paid', paid_on = $3
               WHERE lower(supplier) = lower($1) AND lower(invoice_number) = lower($2)
                 AND status = 'pending' AND notes IS NULL AND $4::boolean
               RETURNING id, amount`,
              [supplier.name, invoiceNumber, paidOn, paid],
            );
        if (!paid || !rows.length) return;

        await client.query(
          `INSERT INTO finance_entries
             (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
           VALUES ('expense', $1, $2, $3, $4, $5, 'one-time', $6, TRUE, 'invoice', $7, TRUE)
           ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL DO NOTHING`,
          [
            supplier.category,
            supplier.subcategory,
            `${supplier.name} — invoice ${invoiceNumber}`,
            rows[0].amount,
            paidOn,
            supplier.gst,
            rows[0].id,
          ],
        );
      });
    }
  }
  return created;
}
