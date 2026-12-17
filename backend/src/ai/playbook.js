/**
 * The built-in playbook: what an experienced cafe manager would do about each
 * kind of trigger, written from the numbers in the trigger itself.
 *
 * It is used whenever the language model is unavailable, so the suggestion
 * engine works out of the box, and its output has the same shape as the
 * model's, so the rest of the system does not care which one wrote it.
 */
import { hourLabel } from "../utils/dates.js";
import { formatAud, round2 } from "../utils/money.js";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function salesDrop({ details, context }) {
  const gap = Math.max(0, details.expectedSales - details.todaySales);
  const recoverable = round2(gap * 0.35);
  const where = details.branch ? `${details.branch} is` : "Sales are";
  const hero = context.topProducts?.[0]?.name ?? "your best seller";
  const pairing = context.topProducts?.find((product) => ["Pastry", "Food"].includes(product.category))?.name;
  const raining = context.weather?.current?.isRaining;
  const untilHour = hourLabel(Math.min(details.throughHour + 2, 17));

  return {
    suggestionType: "promotion",
    title: `${details.branch ? `${details.branch}: f` : "F"}lash offer on ${hero} until ${untilHour}`.slice(
      0,
      80,
    ),
    description:
      `${where} ${details.dropPercent}% below a normal ${details.weekday} so far ` +
      `(${formatAud(details.todaySales)} against a usual ${formatAud(details.expectedSales)}). ` +
      `A short, visible offer on a product people already want is the fastest way to pull foot traffic back today.`,
    actionItems: [
      pairing
        ? `Offer ${hero} with a ${pairing} as a combo at 15% off until ${untilHour}.`
        : `Offer 15% off ${hero} until ${untilHour}.`,
      "Put it on the A-frame and the counter display now, and brief the team to mention it at the till.",
      raining
        ? "It is raining: push the offer to delivery apps and post it to socials aimed at nearby offices."
        : "Post the offer to your Instagram story and tag the location.",
      "Ask the shift lead whether anything local explains it: roadworks, an outage, a competitor's opening.",
      "Check the sales page again in an hour and extend or end the offer based on the result.",
    ],
    reasoning:
      `The shortfall is against the last ${details.comparedWeeks ?? "several"} ${details.weekday}s at the same time of day, ` +
      `so it is not a normal quiet patch. ${hero} is this month's strongest seller, ` +
      `so discounting it gives up the least margin for the most additional orders.` +
      (raining ? " Wet weather usually moves demand to delivery rather than removing it." : ""),
    expectedImpact: `Recover about ${formatAud(recoverable)} of today's ${formatAud(gap)} shortfall`,
  };
}

function inventoryAlert({ details }) {
  const items = details.items ?? [];
  const urgent = items.filter((item) => item.status !== "low");
  const orderLines = items.slice(0, 5).map((item) => {
    const quantity = Math.max(0, round2(item.minStock * 2 - item.stock));
    return `Order ${quantity} ${item.unit} of ${item.name}${item.supplier ? ` from ${item.supplier}` : ""}.`;
  });
  const cost = round2(
    items.reduce(
      (sum, item) => sum + Math.max(0, item.minStock * 2 - item.stock) * (item.costPerUnit ?? 0),
      0,
    ),
  );
  const first = (urgent[0] ?? items[0])?.name ?? "low stock items";

  return {
    suggestionType: "inventory_action",
    title: `Reorder ${first}${items.length > 1 ? ` and ${items.length - 1} more` : ""} today`.slice(0, 60),
    description:
      `${plural(items.length, "item")} ${items.length === 1 ? "is" : "are"} at or below minimum stock` +
      (urgent.length ? `, ${urgent.length} of them critically low or out` : "") +
      ". Ordering today avoids running out during the next peak.",
    actionItems: [
      ...orderLines,
      urgent.length
        ? `Until the delivery lands, have the team offer an alternative when ${urgent[0].name} runs out.`
        : "Confirm delivery dates so the order arrives before the weekend.",
    ],
    reasoning:
      "Quantities bring each item back to twice its minimum level, which covers normal usage until the following delivery without overstocking perishables.",
    expectedImpact:
      cost > 0
        ? `About ${formatAud(cost)} of stock; avoids lost sales from stock-outs`
        : "Avoids lost sales from stock-outs",
  };
}

function dormantCustomers({ details }) {
  const count = details.count ?? 0;
  const averageVisitSpend = details.averageVisitSpend ?? 12;
  const expectedReturns = Math.max(1, Math.round(count * 0.15));
  const favourite = details.sampleCustomers?.[0]?.favorite;

  return {
    suggestionType: "customer_outreach",
    title: `Win back ${plural(count, "lapsed regular")}`.slice(0, 60),
    description:
      `${plural(count, "regular")} ${count === 1 ? "has" : "have"} gone quiet: each has been away at least ` +
      `${details.inactiveDays} days and at least three times longer than their usual gap between visits. ` +
      `Together they have spent ${formatAud(details.lifetimeValue ?? 0)} with you, ` +
      "so a personal nudge is worth far more than acquiring someone new.",
    actionItems: [
      "Open Customers, filter to lapsed regulars and select them.",
      `Send a short "we miss you" email with a free size upgrade${favourite ? ` on their usual order (for example, ${favourite})` : ""}, valid for 7 days.`,
      "Create a campaign with a promo code so redemptions are measured automatically.",
      "Review who came back in a week and send one reminder to those who have not.",
    ],
    reasoning:
      "Lapsed regulars already like the product; the usual cause is a broken routine rather than dissatisfaction. " +
      "The estimate below assumes a conservative 15% respond, which you can check against the promo code's redemptions.",
    expectedImpact: `About ${plural(expectedReturns, "returning customer")}, worth ${formatAud(expectedReturns * averageVisitSpend * 4)} over the next month`,
  };
}

function slowPeriod({ details, context }) {
  const hours = details.slowHours ?? [];
  const first = hours[0]?.hour ?? 14;
  const last = hours[hours.length - 1]?.hour ?? first;
  const window = first === last ? hourLabel(first) : `${hourLabel(first)}–${hourLabel(last + 1)}`;
  const uplift = round2(hours.reduce((sum, hour) => sum + hour.avgSales, 0) * 0.2);
  const pastry = context.topProducts?.find((product) => product.category === "Pastry")?.name ?? "a pastry";

  return {
    suggestionType: "promotion",
    title: `${details.day} ${window} coffee + pastry deal`.slice(0, 60),
    description:
      `${details.day} usually goes quiet around ${window}, trading well below the rest of the day. ` +
      "A fixed-time combo gives nearby workers a reason to make a second visit.",
    actionItems: [
      `Run "any coffee + ${pastry}" at a bundle price between ${window} tomorrow.`,
      "Schedule a social post for mid-morning tomorrow announcing the deal.",
      "Use the quiet hour for prep and cleaning if the deal does not lift traffic, and trim one rostered hour next week.",
    ],
    reasoning:
      `The last eight ${details.day}s show the same dip, so it is a pattern rather than a one-off. ` +
      "Bundling a high-margin drink with bakery items that would otherwise be marked down protects margin." +
      (details.tomorrowWeather ? ` Tomorrow's forecast: ${details.tomorrowWeather}.` : ""),
    expectedImpact: `Around ${formatAud(uplift)} extra revenue in the slow window`,
  };
}

const WRITERS = {
  sales_drop: salesDrop,
  inventory_alert: inventoryAlert,
  dormant_customer: dormantCustomers,
  slow_period_prediction: slowPeriod,
};

/**
 * @param {{ triggerType: string, title: string, details: object }} trigger
 * @param {{ topProducts?: object[], weather?: object|null }} context
 * @returns {null | { suggestionType: string, title: string, description: string, actionItems: string[],
 *                    reasoning: string, expectedImpact: string }}
 */
export function writeFromPlaybook(trigger, context = {}) {
  const writer = WRITERS[trigger.triggerType];
  return writer ? writer({ details: trigger.details ?? {}, context }) : null;
}
