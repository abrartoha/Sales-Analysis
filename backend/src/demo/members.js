/**
 * Loyalty members for the demonstration dataset.
 *
 * A member is a pure function of their index: who they are, when they joined,
 * how often they visit and when (if ever) they drift away. Nothing is stored
 * about them outside the customers table, so the seed and the live simulator
 * always agree on who visits on a given day.
 */
import { addDays, dayOfWeek, diffDays } from "../utils/dates.js";
import {
  BRANCHES,
  CUSTOMER_NOTES,
  FICTIONAL_MOBILES,
  FIRST_NAMES,
  LAST_NAMES,
  MENU,
  TRADING_HOURS,
} from "./catalog.js";
import { createRng, hashString, stableUuid } from "./random.js";

/** The day the loyalty programme launched. */
export const MEMBER_EPOCH = "2025-03-03";

// Sign-ups accelerate: member n joins on day K * sqrt(n), so the number of
// members grows with the square of the programme's age.
const SIGNUP_CURVE = 20.5;

/** How often each kind of member visits, and how common each kind is. */
const HABITS = [
  { share: 0.1, visitsPerWeek: [3, 5.5] }, // daily coffee
  { share: 0.26, visitsPerWeek: [0.8, 2] }, // weekly
  { share: 0.36, visitsPerWeek: [0.2, 0.6] }, // every few weeks
  { share: 0.28, visitsPerWeek: [0.03, 0.12] }, // occasional
];

const LAPSE_PROBABILITY = 0.09;

const USUAL_ORDERS = MENU.filter((item) => ["Coffee", "Specialty", "Cold Drinks"].includes(item.category));

const cache = new Map();

/** How many members had joined by the end of a given day. */
export function memberCountOn(date) {
  const age = diffDays(MEMBER_EPOCH, date);
  if (age < 0) return 0;
  return Math.ceil(((age + 1) / SIGNUP_CURVE) ** 2);
}

/**
 * @param {number} index 0-based order of joining
 * @returns {{ index: number, id: string, name: string, email: string, phone: string|null, homeBranch: string,
 *             joinedOn: string, lapsesOn: string|null, visitsPerWeek: number, usualOrder: string,
 *             usualHour: number, marketingOptIn: boolean, notes: string|null }}
 */
export function memberProfile(index) {
  if (cache.has(index)) return cache.get(index);
  const rng = createRng(`member:${index}`);

  // The two name lists have coprime lengths, so every pair is distinct for
  // the first 3,904 members and email addresses never collide.
  const first = FIRST_NAMES[(index * 37 + 11) % FIRST_NAMES.length];
  const last = LAST_NAMES[(index * 23 + 5) % LAST_NAMES.length];
  const emailName = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "");

  const homeBranch = BRANCHES[rng.weightedIndex(BRANCHES.map((branch) => branch.memberShare))];
  const habit = HABITS[rng.weightedIndex(HABITS.map((entry) => entry.share))];
  const joinedOn = addDays(MEMBER_EPOCH, Math.floor(SIGNUP_CURVE * Math.sqrt(index)));
  const lapses = rng.chance(LAPSE_PROBABILITY);

  const hourWeights = [1, 5, 8, 6, 4, 3, 4, 3, 2, 1.5, 1];
  const profile = {
    index,
    id: stableUuid(`member:${index}`),
    name: `${first} ${last}`,
    email: `${emailName}@example.com`,
    phone: rng.chance(0.62) ? rng.pick(FICTIONAL_MOBILES) : null,
    homeBranch: homeBranch.code,
    joinedOn,
    lapsesOn: lapses ? addDays(joinedOn, rng.int(40, 420)) : null,
    visitsPerWeek: rng.float(habit.visitsPerWeek[0], habit.visitsPerWeek[1]),
    usualOrder: USUAL_ORDERS[rng.weightedIndex(USUAL_ORDERS.map((item) => item.weight))].name,
    usualHour: TRADING_HOURS[rng.weightedIndex(hourWeights)],
    marketingOptIn: rng.chance(0.86),
    notes: rng.chance(0.07) ? rng.pick(CUSTOMER_NOTES) : null,
  };
  cache.set(index, profile);
  return profile;
}

const branchRhythm = new Map(
  BRANCHES.map((branch) => {
    const mean = branch.dailyOrders.reduce((sum, value) => sum + value, 0) / 7;
    return [branch.code, branch.dailyOrders.map((value) => value / mean)];
  }),
);

/**
 * The members who call in at a branch on a given day.
 * @param {string} branchCode
 * @param {string} date
 * @returns {ReturnType<typeof memberProfile>[]}
 */
export function membersVisiting(branchCode, date) {
  const rhythm = branchRhythm.get(branchCode)[dayOfWeek(date)];
  const visiting = [];
  const count = memberCountOn(date);
  for (let index = 0; index < count; index += 1) {
    const member = memberProfile(index);
    if (member.homeBranch !== branchCode) continue;
    // People join at the till, so the day they join is always a visit.
    if (member.joinedOn === date) {
      visiting.push(member);
      continue;
    }
    if (member.lapsesOn && date >= member.lapsesOn) continue;
    const probability = (member.visitsPerWeek / 7) * rhythm;
    if (hashString(`visit:${index}:${date}`) / 4294967296 < probability) visiting.push(member);
  }
  return visiting;
}
