/**
 * The sales model behind the demonstration dataset.
 *
 * `generateDay(branch, date)` returns every order a branch takes on a trading
 * day. It is a pure function: the same branch and date always produce the
 * same orders, down to the second and the order id. The seed uses it to build
 * history; the live simulator uses it to release today's orders as the clock
 * reaches them. Neither can ever disagree with, or duplicate, the other.
 *
 * Demand is built from layers a cafe owner would recognise: a weekly rhythm
 * per branch, year-on-year growth, the seasons, the weather, public holidays
 * and the Christmas lull, plus day-to-day noise.
 */
import { businessDateTimeToInstant, dayOfWeek, diffDays } from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { promosRunningOn } from "./campaignCalendar.js";
import { HOUR_PROFILES, MENU, TRADING_HOURS } from "./catalog.js";
import { membersVisiting } from "./members.js";
import { createRng, stableUuid } from "./random.js";

/** Branch volumes in the catalogue describe a normal week at this date. */
const REFERENCE_DATE = "2026-07-01";

// Indexed by month, January first.
const SEASONAL_TRADE = [0.88, 0.97, 1.03, 1.0, 1.02, 1.0, 0.99, 1.01, 1.03, 1.04, 1.07, 1.06];
const COLD_DRINK_DEMAND = [2.3, 2.2, 1.5, 1.0, 0.7, 0.45, 0.4, 0.5, 0.8, 1.1, 1.5, 2.1];
const HOT_DRINK_DEMAND = [0.7, 0.72, 0.9, 1.0, 1.15, 1.35, 1.4, 1.3, 1.1, 0.95, 0.85, 0.72];
const RAIN_PROBABILITY = [0.2, 0.18, 0.22, 0.27, 0.32, 0.34, 0.36, 0.36, 0.33, 0.31, 0.27, 0.23];

const DELIVERY_CHANNELS = new Set(["uber-eats", "doordash", "menulog"]);
const DRINK_CATEGORIES = new Set(["Coffee", "Specialty", "Cold Drinks"]);

// Likelihood of an order containing 0, 1, 2, 3 or 4 drinks.
const DRINK_COUNT_COUNTER = [5, 71, 18, 4.5, 1.5];
const DRINK_COUNT_DELIVERY = [6, 58, 26, 8, 2];
// By daypart: early, mid-morning, lunch, afternoon.
const PASTRY_CHANCE = [0.3, 0.24, 0.12, 0.18];
const FOOD_CHANCE = [0.1, 0.2, 0.44, 0.14];
const RETAIL_CHANCE = 0.014;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const monthIndex = (date) => Number(date.slice(5, 7)) - 1;
const daypartOf = (hour) => (hour <= 8 ? 0 : hour <= 10 ? 1 : hour <= 13 ? 2 : 3);
const groupOf = (category) =>
  DRINK_CATEGORIES.has(category)
    ? "drink"
    : category === "Pastry"
      ? "pastry"
      : category === "Food"
        ? "food"
        : "retail";

/**
 * Melbourne's weather on a day, shared by every branch.
 * @returns {{ raining: boolean, warmth: number, footfall: number }} warmth is how much warmer (+) or
 *   cooler (−) than usual for the month, from −1 to 1
 */
export function weatherOn(date) {
  const rng = createRng(`weather:${date}`);
  const raining = rng.chance(RAIN_PROBABILITY[monthIndex(date)]);
  const warmth = clamp(rng.normal(0, 0.45), -1, 1);
  return { raining, warmth, footfall: raining ? rng.float(0.84, 0.93) : rng.float(0.98, 1.05) };
}

/** Holidays and the Christmas lull. Zero means the branch is closed. */
function calendarFactor(branch, date) {
  const month = monthIndex(date) + 1;
  const day = Number(date.slice(8, 10));
  if (month === 12 && day === 25) return 0;

  let factor = isPublicHoliday(date).isHoliday ? branch.publicHolidayFactor : 1;
  const office = branch.profile === "office";
  if ((month === 12 && day >= 27) || (month === 1 && day <= 3)) factor *= office ? 0.45 : 0.85;
  else if (month === 1 && day <= 12) factor *= office ? 0.72 : 0.95;
  return factor;
}

/**
 * Orders a branch should expect on a day before weather and noise.
 * @param {(typeof import("./catalog.js").BRANCHES)[number]} branch
 * @param {string} date `YYYY-MM-DD`
 */
export function expectedOrders(branch, date) {
  const growth = (1 + branch.annualGrowth) ** (diffDays(REFERENCE_DATE, date) / 365);
  return (
    branch.dailyOrders[dayOfWeek(date)] *
    growth *
    SEASONAL_TRADE[monthIndex(date)] *
    calendarFactor(branch, date)
  );
}

/** Product weights for one branch on one day, per group and daypart. */
function menuWeights(branch, date, weather) {
  const month = monthIndex(date);
  const cold = COLD_DRINK_DEMAND[month] * (1 + 0.35 * weather.warmth);
  const hot = HOT_DRINK_DEMAND[month] * (1 - 0.2 * weather.warmth);
  const gifting = month === 11 ? 1.8 : 1;

  const groups = { drink: { items: [], weights: [[], [], [], []] }, pastry: null, food: null, retail: null };
  for (const key of ["pastry", "food", "retail"]) groups[key] = { items: [], weights: [[], [], [], []] };

  for (const item of MENU) {
    const group = groups[groupOf(item.category)];
    const seasonal = item.season === "cold" ? cold : item.season === "hot" ? hot : 1;
    const bias = (branch.productBias[item.name] ?? 1) * (item.category === "Retail" ? gifting : 1);
    group.items.push(item.name);
    for (let daypart = 0; daypart < 4; daypart += 1) {
      group.weights[daypart].push(item.weight * item.dayparts[daypart] * seasonal * bias);
    }
  }
  return groups;
}

function pickChannel(rng, branch, { daypart, weekend, raining }) {
  const delivery = (raining ? 1.55 : 1) * [0.45, 0.9, 1.4, 1.1][daypart];
  const names = Object.keys(branch.channelMix);
  const weights = names.map((name) => {
    const base = branch.channelMix[name];
    if (DELIVERY_CHANNELS.has(name)) return base * delivery;
    if (name === "online") return base * [0.8, 1, 1.3, 0.9][daypart];
    if (name === "in-store") return base * (weekend ? 1.15 : 1) * (raining ? 0.92 : 1);
    return base;
  });
  return names[rng.weightedIndex(weights)];
}

function pickPayment(rng, channel, month) {
  if (DELIVERY_CHANNELS.has(channel)) return "card";
  if (channel === "online") return rng.chance(0.6) ? "card" : "mobile-wallet";
  // Gift cards circulate after Christmas.
  const giftCards = month === 11 || month === 0 ? 8 : 3.5;
  return ["card", "mobile-wallet", "cash", "gift-card"][rng.weightedIndex([50, 38, 8, giftCards])];
}

function pickItems(rng, menu, branch, { daypart, weekend, channel }) {
  const delivery = DELIVERY_CHANNELS.has(channel);
  const basket = new Map();
  const add = (group, quantity = 1) => {
    const name = menu[group].items[rng.weightedIndex(menu[group].weights[daypart])];
    basket.set(name, (basket.get(name) ?? 0) + quantity);
  };

  const drinks = rng.weightedIndex(delivery ? DRINK_COUNT_DELIVERY : DRINK_COUNT_COUNTER);
  for (let index = 0; index < drinks; index += 1) add("drink");

  const pastryChance = PASTRY_CHANCE[daypart] * (delivery ? 1.2 : 1);
  if (rng.chance(pastryChance)) add("pastry", rng.chance(0.1) ? 2 : 1);

  const foodChance = FOOD_CHANCE[daypart] * branch.foodFactor * (weekend ? 1.25 : 1) * (delivery ? 1.3 : 1);
  if (rng.chance(Math.min(foodChance, 0.85))) add("food", rng.chance(0.09) ? 2 : 1);

  if (!delivery && rng.chance(RETAIL_CHANCE)) add("retail");

  if (!basket.size) add("drink");
  return [...basket].map(([name, quantity]) => ({ name, quantity }));
}

const CATEGORY_BY_NAME = new Map(MENU.map((item) => [item.name, item.category]));

/** Swap a member's usual drink into their order. */
function withUsualOrder(items, usualOrder) {
  const result = items.map((item) => ({ ...item }));
  const drink = result.find((item) => DRINK_CATEGORIES.has(CATEGORY_BY_NAME.get(item.name)));
  if (drink) drink.name = usualOrder;
  else result.unshift({ name: usualOrder, quantity: 1 });

  // The swap can leave two lines for the same product; merge them.
  const merged = new Map();
  for (const item of result) merged.set(item.name, (merged.get(item.name) ?? 0) + item.quantity);
  return [...merged].map(([name, quantity]) => ({ name, quantity }));
}

function attachMembers(orders, branch, date) {
  const visitors = membersVisiting(branch.code, date);
  if (!visitors.length) return;
  const rng = createRng(`members:${branch.code}:${date}`);
  let free = orders.filter((order) => !DELIVERY_CHANNELS.has(order.channel));

  for (const member of visitors) {
    if (!free.length) break;
    const nearby = free.filter((order) => Math.abs(order.businessHour - member.usualHour) <= 1);
    const pool = nearby.length ? nearby : free;
    const order = pool[rng.int(0, pool.length - 1)];
    order.memberIndex = member.index;
    if (rng.chance(0.7)) order.items = withUsualOrder(order.items, member.usualOrder);
    free = free.filter((candidate) => candidate !== order);
  }
}

/**
 * Every order a branch takes on a trading day, in time order.
 *
 * Items are named, not priced: the caller resolves them against the live
 * catalogue so repricing or retiring a product in the app takes effect.
 *
 * @param {(typeof import("./catalog.js").BRANCHES)[number]} branch
 * @param {string} date `YYYY-MM-DD`
 * @returns {Array<{ id: string, orderNumber: string, orderedAt: Date, businessDate: string, businessHour: number,
 *                   channel: string, paymentMethod: string, promoCode: string|null, discountPercent: number,
 *                   memberIndex: number|null, items: Array<{ name: string, quantity: number }> }>}
 */
export function generateDay(branch, date) {
  const expected = expectedOrders(branch, date);
  if (expected <= 0) return [];

  const rng = createRng(`day:${branch.code}:${date}`);
  const weather = weatherOn(date);
  const noise = clamp(rng.normal(1, 0.055), 0.86, 1.14);
  // Now and then something goes wrong: roadworks, a broken grinder, a power cut.
  const disruption = rng.chance(0.012) ? rng.float(0.55, 0.7) : 1;
  const count = Math.round(expected * weather.footfall * noise * disruption);

  const dow = dayOfWeek(date);
  const weekend = dow === 0 || dow === 6 || isPublicHoliday(date).isHoliday;
  const hourWeights = HOUR_PROFILES[branch.profile][weekend ? "weekend" : "weekday"];

  // Draw the arrival times first, then fill in each order in time order.
  const arrivals = [];
  for (let index = 0; index < count; index += 1) {
    arrivals.push({
      hour: TRADING_HOURS[rng.weightedIndex(hourWeights)],
      minute: rng.int(0, 59),
      second: rng.int(0, 59),
    });
  }
  arrivals.sort((a, b) => a.hour - b.hour || a.minute - b.minute || a.second - b.second);

  const menu = menuWeights(branch, date, weather);
  const promos = promosRunningOn(date);
  const month = monthIndex(date);
  const stamp = date.replace(/-/g, "").slice(2);
  // Daylight saving changes at 2 am, outside trading hours, so one conversion
  // of the opening time fixes the UTC offset for the whole trading day.
  const openingHour = TRADING_HOURS[0];
  const openingInstant = businessDateTimeToInstant(date, openingHour).getTime();

  const orders = arrivals.map((arrival, index) => {
    const daypart = daypartOf(arrival.hour);
    const channel = pickChannel(rng, branch, { daypart, weekend, raining: weather.raining });
    const items = pickItems(rng, menu, branch, { daypart, weekend, channel });
    const paymentMethod = pickPayment(rng, channel, month);

    let promo = null;
    if (!DELIVERY_CHANNELS.has(channel)) {
      for (const candidate of promos) {
        if (rng.chance(candidate.uptake)) promo ??= candidate;
      }
    }

    const orderNumber = `${branch.orderPrefix}-${stamp}-${String(index + 1).padStart(4, "0")}`;
    return {
      id: stableUuid(`order:${orderNumber}`),
      orderNumber,
      orderedAt: new Date(
        openingInstant + ((arrival.hour - openingHour) * 3600 + arrival.minute * 60 + arrival.second) * 1000,
      ),
      businessDate: date,
      businessHour: arrival.hour,
      channel,
      paymentMethod,
      promoCode: promo?.promoCode ?? null,
      discountPercent: promo?.discountPercent ?? 0,
      memberIndex: null,
      items,
    };
  });

  attachMembers(orders, branch, date);
  return orders;
}
