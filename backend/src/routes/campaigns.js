/**
 * Marketing campaigns.
 *
 *   GET    /api/campaigns          campaigns with measured results
 *   POST   /api/campaigns
 *   PUT    /api/campaigns/:id
 *   DELETE /api/campaigns/:id
 *
 * Spend, impressions and clicks are entered from the ad platform. Conversions
 * and revenue are measured from the till: orders that used the campaign's
 * promo code between its start and end dates.
 */
import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateString, idParams, money, optionalText, requiredText, validate } from "../middleware/validate.js";
import { today } from "../utils/dates.js";
import { conflict, notFound } from "../utils/httpError.js";
import { percentOf, round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

export const PLATFORMS = ["Instagram", "Facebook", "TikTok", "Google", "Email", "SMS", "In-store", "Other"];
export const CAMPAIGN_STATUSES = ["draft", "active", "paused", "completed"];

const campaignBody = z
  .object({
    name: requiredText(200, "name"),
    platform: z.enum(PLATFORMS, `platform must be one of: ${PLATFORMS.join(", ")}`),
    objective: optionalText(300),
    status: z.enum(CAMPAIGN_STATUSES).default("draft"),
    startDate: dateString,
    endDate: dateString.nullish(),
    budget: money.default(0),
    spent: money.default(0),
    impressions: z.number().int().min(0).max(1_000_000_000).default(0),
    clicks: z.number().int().min(0).max(1_000_000_000).default(0),
    promoCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,40}$/, "promoCode may contain letters, digits and hyphens (3–40 characters)")
      .nullish()
      .or(z.literal("").transform(() => null)),
    discountPercent: z.number().min(0).max(100).default(0),
    notes: optionalText(2000),
  })
  .refine((body) => !body.endDate || body.endDate >= body.startDate, {
    message: "endDate must be on or after startDate",
    path: ["endDate"],
  })
  .refine((body) => body.clicks <= body.impressions || body.impressions === 0, {
    message: "clicks cannot exceed impressions",
    path: ["clicks"],
  });

const CAMPAIGNS_WITH_RESULTS = `
  SELECT c.*,
         COALESCE(r.conversions, 0)::int AS conversions,
         COALESCE(r.revenue, 0)::float8 AS revenue,
         COALESCE(r.discount_given, 0)::float8 AS discount_given
  FROM campaigns c
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS conversions, SUM(o.total) AS revenue, SUM(o.discount_total) AS discount_given
    FROM orders o
    WHERE c.promo_code IS NOT NULL
      AND upper(o.promo_code) = upper(c.promo_code)
      AND o.status = 'completed'
      AND o.business_date >= c.start_date
      AND (c.end_date IS NULL OR o.business_date <= c.end_date)
  ) r ON TRUE`;

/**
 * Where a campaign is in its life. An active campaign that has not started
 * yet is "scheduled", and one whose end date has passed is "completed" even
 * before the nightly job updates its stored status.
 */
function phaseOf(row, reference) {
  if (row.status !== "active") return row.status;
  if (row.start_date > reference) return "scheduled";
  if (row.end_date && row.end_date < reference) return "completed";
  return "active";
}

function mapCampaign(row, reference = today()) {
  const revenue = round2(row.revenue ?? 0);
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    objective: row.objective || "",
    status: row.status,
    phase: phaseOf(row, reference),
    startDate: row.start_date,
    endDate: row.end_date,
    budget: row.budget,
    spent: row.spent,
    impressions: row.impressions,
    clicks: row.clicks,
    promoCode: row.promo_code,
    discountPercent: row.discount_percent,
    notes: row.notes || "",
    conversions: row.conversions ?? 0,
    revenue,
    discountGiven: round2(row.discount_given ?? 0),
    clickThroughPct: percentOf(row.clicks, row.impressions),
    conversionPct: percentOf(row.conversions ?? 0, row.clicks),
    costPerConversion: row.conversions ? round2(row.spent / row.conversions) : null,
    // Return on ad spend: revenue earned per dollar spent.
    roi: row.spent > 0 ? round2(revenue / row.spent) : null,
  };
}

async function assertPromoCodeFree(promoCode, exceptId = null) {
  if (!promoCode) return;
  const { rows } = await query(
    "SELECT 1 FROM campaigns WHERE upper(promo_code) = upper($1) AND ($2::uuid IS NULL OR id <> $2)",
    [promoCode, exceptId],
  );
  if (rows.length) throw conflict("That promo code is already used by another campaign.");
}

async function loadCampaign(id) {
  const { rows } = await query(`${CAMPAIGNS_WITH_RESULTS} WHERE c.id = $1`, [id]);
  if (!rows.length) throw notFound("Campaign not found.");
  return mapCampaign(rows[0]);
}

router.get("/meta", (_req, res) => {
  res.json({ platforms: PLATFORMS, statuses: CAMPAIGN_STATUSES });
});

router.get("/", async (_req, res) => {
  const { rows } = await query(`${CAMPAIGNS_WITH_RESULTS} ORDER BY c.start_date DESC, c.created_at DESC`);
  const campaigns = rows.map((row) => mapCampaign(row));
  const sum = (key) => campaigns.reduce((total, campaign) => total + (campaign[key] ?? 0), 0);
  const spent = round2(sum("spent"));
  const revenue = round2(sum("revenue"));
  res.json({
    asOf: today(),
    campaigns,
    summary: {
      active: campaigns.filter((campaign) => campaign.phase === "active").length,
      totalBudget: round2(sum("budget")),
      totalSpent: spent,
      totalImpressions: sum("impressions"),
      totalClicks: sum("clicks"),
      totalConversions: sum("conversions"),
      totalRevenue: revenue,
      overallRoi: spent > 0 ? round2(revenue / spent) : null,
    },
  });
});

router.post("/", validate({ body: campaignBody }), async (req, res) => {
  const body = req.valid.body;
  await assertPromoCodeFree(body.promoCode);
  const { rows } = await query(
    `INSERT INTO campaigns (name, platform, objective, status, start_date, end_date, budget, spent, impressions,
                            clicks, promo_code, discount_percent, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [
      body.name,
      body.platform,
      body.objective,
      body.status,
      body.startDate,
      body.endDate ?? null,
      body.budget,
      body.spent,
      body.impressions,
      body.clicks,
      body.promoCode ?? null,
      body.discountPercent,
      body.notes,
    ],
  );
  res.status(201).json(await loadCampaign(rows[0].id));
});

router.put("/:id", validate({ params: idParams, body: campaignBody }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  await assertPromoCodeFree(body.promoCode, id);
  const { rowCount } = await query(
    `UPDATE campaigns
     SET name = $2, platform = $3, objective = $4, status = $5, start_date = $6, end_date = $7, budget = $8,
         spent = $9, impressions = $10, clicks = $11, promo_code = $12, discount_percent = $13, notes = $14
     WHERE id = $1`,
    [
      id,
      body.name,
      body.platform,
      body.objective,
      body.status,
      body.startDate,
      body.endDate ?? null,
      body.budget,
      body.spent,
      body.impressions,
      body.clicks,
      body.promoCode ?? null,
      body.discountPercent,
      body.notes,
    ],
  );
  if (!rowCount) throw notFound("Campaign not found.");
  res.json(await loadCampaign(id));
});

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const { rowCount } = await query("DELETE FROM campaigns WHERE id = $1", [req.valid.params.id]);
  if (!rowCount) throw notFound("Campaign not found.");
  res.json({ success: true });
});

export default router;
