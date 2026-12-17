/**
 * The marketing calendar for the demonstration dataset.
 *
 * Campaigns repeat each year on the same seasonal rhythm, so the set of
 * campaigns running on any date can be worked out from the date alone. The
 * sales model uses that to apply promo codes to a share of orders, which is
 * what makes each campaign's measured results appear on the Marketing page.
 */
import { addDays, dayOfWeek } from "../utils/dates.js";

const pad = (value) => String(value).padStart(2, "0");

/** The nth given weekday (0 = Sunday) of a month. */
function nthWeekday(year, month, weekday, n) {
  const first = `${year}-${pad(month)}-01`;
  const offset = (weekday - dayOfWeek(first) + 7) % 7;
  return addDays(first, offset + 7 * (n - 1));
}

const cache = new Map();

/**
 * @param {number} year
 * @returns {Array<{ name: string, platform: string, objective: string, startDate: string, endDate: string,
 *                   budget: number, promoCode: string|null, discountPercent: number, uptake: number }>}
 */
export function campaignsForYear(year) {
  if (cache.has(year)) return cache.get(year);
  const yy = String(year).slice(2);
  const mothersDay = nthWeekday(year, 5, 0, 2);
  const cupDay = nthWeekday(year, 11, 2, 1);

  const campaign = (
    name,
    platform,
    objective,
    startDate,
    endDate,
    budget,
    code,
    discountPercent,
    uptake,
  ) => ({
    name: `${name} ${year}`,
    platform,
    objective,
    startDate,
    endDate,
    budget,
    promoCode: code ? `${code}${yy}` : null,
    discountPercent,
    uptake,
  });

  const campaigns = [
    campaign(
      "New Year Reset",
      "Instagram",
      "Lift January lunch trade with smoothie and salad bowl combos.",
      `${year}-01-06`,
      `${year}-01-31`,
      900,
      "FRESH",
      10,
      0.035,
    ),
    campaign(
      "Back to Work Coffee Club",
      "Email",
      "Bring office regulars back after the summer break.",
      `${year}-02-02`,
      `${year}-02-27`,
      350,
      "WORK",
      10,
      0.05,
    ),
    campaign(
      "Autumn Single Origin Launch",
      "Instagram",
      "Introduce the new season's single origin and grow retail bean sales.",
      `${year}-03-16`,
      `${year}-04-12`,
      1200,
      "ORIGIN",
      15,
      0.025,
    ),
    campaign(
      "Mother's Day Brunch",
      "Facebook",
      "Fill weekend brunch sittings in the fortnight before Mother's Day.",
      addDays(mothersDay, -13),
      mothersDay,
      800,
      "MUM",
      10,
      0.045,
    ),
    campaign(
      "Winter Warmers",
      "Instagram",
      "Promote chai, hot chocolate and toasties through the coldest weeks.",
      `${year}-06-01`,
      `${year}-07-12`,
      1500,
      "WARM",
      10,
      0.04,
    ),
    campaign(
      "EOFY Bean Sale",
      "Email",
      "Clear retail coffee stock before the new financial year.",
      `${year}-06-15`,
      `${year}-06-30`,
      300,
      "EOFY",
      20,
      0.02,
    ),
    campaign(
      "Loyalty Card Sign-up Drive",
      "In-store",
      "Sign up walk-in customers to the loyalty programme at the till.",
      `${year}-08-03`,
      `${year}-08-30`,
      450,
      null,
      0,
      0,
    ),
    campaign(
      "Spring Iced Menu Launch",
      "TikTok",
      "Launch the iced range to a younger audience ahead of summer.",
      `${year}-09-07`,
      `${year}-10-04`,
      1400,
      "ICED",
      10,
      0.05,
    ),
    campaign(
      "Cup Day Brunch",
      "Google",
      "Capture brunch bookings for the Melbourne Cup long weekend.",
      addDays(cupDay, -15),
      cupDay,
      700,
      "CUP",
      10,
      0.03,
    ),
    campaign(
      "Festive Blend & Gift Cards",
      "Instagram",
      "Sell the Christmas blend and gift cards in the run-up to the holidays.",
      `${year}-11-23`,
      `${year}-12-24`,
      1600,
      "FESTIVE",
      10,
      0.045,
    ),
  ];
  cache.set(year, campaigns);
  return campaigns;
}

/** Every campaign that overlaps an inclusive date range. */
export function campaignsBetween(from, to) {
  const result = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
    for (const campaign of campaignsForYear(year)) {
      if (campaign.endDate >= from && campaign.startDate <= to) result.push(campaign);
    }
  }
  return result;
}

/** Campaigns with a promo code that customers can use on a given day. */
export function promosRunningOn(date) {
  return campaignsForYear(Number(date.slice(0, 4))).filter(
    (campaign) => campaign.promoCode && campaign.startDate <= date && campaign.endDate >= date,
  );
}
