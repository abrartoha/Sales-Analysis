/**
 * Local analyst: answers business questions without a language model.
 *
 * It recognises what a question is about from its wording, calls the same
 * read-only tools the model would use, and writes the answer from the figures
 * returned. It is not conversational, but it keeps "Chat with Data" useful
 * when no API key is configured or the AI service is unavailable.
 */
import { formatDate } from "../utils/dates.js";
import { formatAud } from "../utils/money.js";
import { executeTool } from "./tools.js";

const PERIOD_PATTERNS = [
  [/\btoday\b|\bso far\b|right now/, "today"],
  [/\byesterday\b/, "yesterday"],
  [/\blast week\b|previous week/, "last_week"],
  [/\bthis week\b|week so far/, "this_week"],
  [/\blast month\b|previous month/, "last_month"],
  [/\bthis month\b|month to date|\bmtd\b/, "this_month"],
  [/\bquarter\b|\bbas\b|\bgst\b/, "this_quarter"],
  [/\bthis year\b|year to date|\bytd\b|financial year/, "this_year"],
  [/\b(last|past) (7|seven) days\b/, "last_7_days"],
  [/\b(last|past) (30|thirty) days\b/, "last_30_days"],
  [/\b(last|past) (90|ninety) days\b|three months/, "last_90_days"],
];

const PERIOD_NAMES = {
  today: "today",
  yesterday: "yesterday",
  this_week: "this week",
  last_week: "last week",
  this_month: "this month",
  last_month: "last month",
  last_7_days: "the last 7 days",
  last_30_days: "the last 30 days",
  last_90_days: "the last 90 days",
  this_quarter: "this quarter",
  this_year: "this year",
};

function detectPeriod(question, fallback) {
  for (const [pattern, period] of PERIOD_PATTERNS) if (pattern.test(question)) return period;
  return fallback;
}

const change = (value) => {
  if (value === null || value === undefined) return "";
  return ` (${value >= 0 ? "up" : "down"} ${Math.abs(value)}% against the comparable earlier period)`;
};
const count = (value) => Number(value ?? 0).toLocaleString("en-AU");
const day = (date) => formatDate(date, { weekday: "short", day: "numeric", month: "short" });

/* ═══════════════════ Answer writers ═══════════════════ */

async function sales(question) {
  const period = detectPeriod(question, "this_month");
  const data = await executeTool("get_sales_summary", { period });
  if (!data.orders)
    return {
      tools: ["get_sales_summary"],
      reply: `No sales have been recorded for ${PERIOD_NAMES[period]} yet.`,
    };
  const lines = [
    `Here is how ${PERIOD_NAMES[period]} is going:`,
    `- **Revenue:** ${formatAud(data.revenue)}${change(data.changeVsPreviousPeriodPercent.revenue)}`,
    `- **Orders:** ${count(data.orders)}${change(data.changeVsPreviousPeriodPercent.orders)}`,
    `- **Average order:** ${formatAud(data.averageOrderValue)}`,
    `- **Gross margin:** ${data.grossMarginPercent}%`,
  ];
  if (data.bestDay && data.quietestDay && data.bestDay.date !== data.quietestDay.date) {
    lines.push(
      `- **Best day:** ${day(data.bestDay.date)} (${formatAud(data.bestDay.revenue)}); quietest: ${day(data.quietestDay.date)} (${formatAud(data.quietestDay.revenue)})`,
    );
  }
  return { tools: ["get_sales_summary"], reply: lines.join("\n") };
}

/** The row of a breakdown that fell furthest against the previous period. */
function biggestFaller(rows) {
  return rows
    .filter(
      (row) => typeof row.growthVsPreviousPeriodPercent === "number" && row.growthVsPreviousPeriodPercent < 0,
    )
    .sort((a, b) => a.growthVsPreviousPeriodPercent - b.growthVsPreviousPeriodPercent)[0];
}

const CHECKLIST = [
  "Things worth checking:",
  "- Weather and local events — rain usually moves sales to delivery rather than removing them.",
  "- Whether a best seller or key ingredient has run out (ask me what is running low).",
  "- The AI Insights page, which flags a drop automatically and suggests an offer to run.",
];

async function whySalesLow(question) {
  const period = detectPeriod(question, "today");

  if (period !== "today") {
    // A finished period: find where the shortfall against the one before it came from.
    const [summary, branches, categories] = await Promise.all([
      executeTool("get_sales_summary", { period }),
      executeTool("get_sales_breakdown", { by: "branch", period }),
      executeTool("get_sales_breakdown", { by: "category", period }),
    ]);
    const tools = ["get_sales_summary", "get_sales_breakdown"];
    if (!summary.orders) return { tools, reply: `No sales were recorded for ${PERIOD_NAMES[period]}.` };

    const revenueChange = summary.changeVsPreviousPeriodPercent?.revenue;
    const lines = [
      `For ${PERIOD_NAMES[period]} you took **${formatAud(summary.revenue)}** from ${count(summary.orders)} orders${change(revenueChange)}.`,
    ];
    const branch = biggestFaller(branches.rows);
    const category = biggestFaller(categories.rows);
    if (branch) {
      lines.push(
        `- **${branch.name}** fell the most: ${formatAud(branch.revenue)}, down ${Math.abs(branch.growthVsPreviousPeriodPercent)}%.`,
      );
    }
    if (category) {
      lines.push(
        `- By category, **${category.name}** fell the most: ${formatAud(category.revenue)}, down ${Math.abs(category.growthVsPreviousPeriodPercent)}%.`,
      );
    }
    if (!branch && !category)
      lines.push(
        "Every branch and category matched or beat the period before, so this was not a weak period.",
      );
    lines.push("", ...CHECKLIST);
    return { tools, reply: lines.join("\n") };
  }

  const [today, forecast, hours] = await Promise.all([
    executeTool("get_sales_summary", { period: "today" }),
    executeTool("get_sales_forecast", { days: 1 }),
    executeTool("get_sales_by_hour", { period: "last_30_days" }),
  ]);
  const expected = forecast.days[0]?.forecastRevenue ?? 0;
  const lines = [
    `So far today you have taken **${formatAud(today.revenue)}** from ${count(today.orders)} orders.`,
    expected
      ? `A typical ${forecast.days[0].day === "Today" ? "day like today" : forecast.days[0].day} finishes around **${formatAud(expected)}** (usually between ${formatAud(forecast.days[0].likelyRange[0])} and ${formatAud(forecast.days[0].likelyRange[1])}).`
      : "There is not enough history yet to say what a normal day looks like.",
    `Your busiest hours are normally ${hours.peakHours.join(", ")}, and the quietest are ${hours.quietestHours.join(", ")}.`,
    "",
    ...CHECKLIST,
  ];
  return { tools: ["get_sales_summary", "get_sales_forecast", "get_sales_by_hour"], reply: lines.join("\n") };
}

async function topSellers(question) {
  const period = detectPeriod(question, "last_30_days");
  const sort = /profit|margin|money/.test(question)
    ? "profit"
    : /unit|most sold|quantity|volume/.test(question)
      ? "units"
      : "revenue";
  const data = await executeTool("get_top_sellers", { period, sort, limit: 6 });
  if (!data.products.length)
    return { tools: ["get_top_sellers"], reply: `No product sales recorded for ${PERIOD_NAMES[period]}.` };
  const lines = [`Top sellers for ${PERIOD_NAMES[period]}, ranked by ${sort}:`];
  data.products.forEach((product, index) => {
    lines.push(
      `${index + 1}. **${product.name}** — ${count(product.unitsSold)} sold, ${formatAud(product.revenue)}, ${product.marginPercent}% margin`,
    );
  });
  const rising = data.products
    .filter((product) => (product.unitsChangeVsPreviousPeriodPercent ?? 0) >= 10)
    .sort((a, b) => b.unitsChangeVsPreviousPeriodPercent - a.unitsChangeVsPreviousPeriodPercent)[0];
  if (rising) {
    lines.push(
      "",
      `**${rising.name}** is climbing fastest (up ${rising.unitsChangeVsPreviousPeriodPercent}%), so it is a good candidate to promote.`,
    );
  }
  return { tools: ["get_top_sellers"], reply: lines.join("\n") };
}

async function busyHours(question) {
  const period = detectPeriod(question, "last_30_days");
  const data = await executeTool("get_sales_by_hour", { period });
  if (!data.hours.length) return { tools: ["get_sales_by_hour"], reply: "No hourly sales data yet." };
  const lines = [
    `Across ${PERIOD_NAMES[period]}, on an average day:`,
    `- **Peak hours:** ${data.peakHours.join(", ")}`,
    `- **Quietest hours:** ${data.quietestHours.join(", ")}`,
    "",
    "Average sales by hour:",
    ...data.hours.map(
      (hour) => `- ${hour.time}: ${formatAud(hour.averageSales)} (${hour.averageOrders} orders)`,
    ),
  ];
  return { tools: ["get_sales_by_hour"], reply: lines.join("\n") };
}

async function breakdown(question, by) {
  const period = detectPeriod(question, "this_month");
  const data = await executeTool("get_sales_breakdown", { by, period });
  if (!data.rows.length)
    return { tools: ["get_sales_breakdown"], reply: `No sales recorded for ${PERIOD_NAMES[period]}.` };
  const lines = [`Sales by ${by} for ${PERIOD_NAMES[period]}:`];
  for (const row of data.rows) {
    const extras = [
      row.orders !== undefined && `${count(row.orders)} orders`,
      row.units !== undefined && `${count(row.units)} items`,
      row.marginPercent !== undefined && `${row.marginPercent}% margin`,
      row.growthVsPreviousPeriodPercent !== null &&
        row.growthVsPreviousPeriodPercent !== undefined &&
        `${row.growthVsPreviousPeriodPercent >= 0 ? "up" : "down"} ${Math.abs(row.growthVsPreviousPeriodPercent)}%`,
    ].filter(Boolean);
    lines.push(
      `- **${row.name}:** ${formatAud(row.revenue)} (${row.shareOfSalesPercent}% of sales${extras.length ? `, ${extras.join(", ")}` : ""})`,
    );
  }
  return { tools: ["get_sales_breakdown"], reply: lines.join("\n") };
}

async function forecast() {
  const data = await executeTool("get_sales_forecast", { days: 7 });
  const lines = [
    `Forecast for the next 7 days: **${formatAud(data.totalForecast)}** in total.`,
    ...data.days.map(
      (entry) =>
        `- ${day(entry.date)}: ${formatAud(entry.forecastRevenue)} (${formatAud(entry.likelyRange[0])}–${formatAud(entry.likelyRange[1])})${entry.publicHoliday ? ` — ${entry.publicHoliday}` : ""}`,
    ),
    "",
    `Method: ${data.method.toLowerCase()}. The recent trend is ${data.recentTrendPercent >= 0 ? "+" : ""}${data.recentTrendPercent}%.`,
  ];
  return { tools: ["get_sales_forecast"], reply: lines.join("\n") };
}

async function inventory() {
  const data = await executeTool("get_inventory_status", { filter: "attention" });
  if (!data.items.length) {
    return {
      tools: ["get_inventory_status"],
      reply: `All ${data.totalItems} stock items are above their minimum levels. Stock on hand is worth ${formatAud(data.totalStockValue)}.`,
    };
  }
  const label = { "out-of-stock": "OUT", critical: "critical", low: "low" };
  const lines = [
    `**${data.items.length}** of ${data.totalItems} stock items need attention:`,
    ...data.items
      .slice(0, 12)
      .map(
        (item) =>
          `- **${item.name}** (${label[item.status]}): ${item.onHand} ${item.unit} on hand, minimum ${item.minimum}${item.supplier ? ` — ${item.supplier}` : ""}`,
      ),
    "",
    "Reordering to twice the minimum level covers normal use until the next delivery.",
  ];
  return { tools: ["get_inventory_status"], reply: lines.join("\n") };
}

async function stockMovements(question) {
  const days = /month/.test(question) ? 30 : 7;
  const data = await executeTool("get_stock_movements", { days });
  const lines = [
    `Stock movements over the last ${days} days:`,
    `- **Delivered:** ${formatAud(data.stockInValue)}`,
    `- **Used:** ${formatAud(data.stockOutValue)}`,
    `- **Waste and losses:** ${formatAud(data.wasteValue)}`,
  ];
  if (data.movements.length) {
    lines.push("", "Most recent:");
    for (const move of data.movements.slice(0, 6)) {
      lines.push(
        `- ${day(move.date)}: ${move.type === "stock-in" ? "+" : "−"}${move.quantity} ${move.unit} ${move.item}`,
      );
    }
  }
  return { tools: ["get_stock_movements"], reply: lines.join("\n") };
}

async function customers(question) {
  const focus = /lapsed|dormant|inactive|haven'?t (visited|been)|stopped|churn|win.?back/.test(question)
    ? "lapsed"
    : /top|best|vip|loyal|biggest|highest/.test(question)
      ? "top"
      : "overview";
  const data = await executeTool("get_customer_insights", { focus, limit: 8 });
  const lines = [
    `You have **${count(data.totalMembers)}** loyalty members with a combined lifetime spend of ${formatAud(data.lifetimeValue)}.`,
    `- **New in the last 30 days:** ${data.joinedLast30Days}`,
    `- **Lapsed regulars:** ${data.lapsedRegulars} (${data.lapsedDefinition})`,
    ...data.tiers.map(
      (tier) => `- **${tier.tier}:** ${tier.customers} members, ${tier.shareOfSpendPercent}% of spend`,
    ),
  ];
  const list = data.topCustomers ?? data.lapsedCustomers;
  if (list?.length) {
    lines.push("", data.topCustomers ? "Top customers:" : "Lapsed regulars worth contacting:");
    list.forEach((customer, index) => {
      lines.push(
        `${index + 1}. **${customer.name}** — ${customer.visits} visits, ${formatAud(customer.lifetimeSpend)}, last in ${customer.lastVisit ? day(customer.lastVisit) : "never"}`,
      );
    });
  }
  return { tools: ["get_customer_insights"], reply: lines.join("\n") };
}

async function roster(question) {
  const week = /next week|upcoming/.test(question) ? "next" : "current";
  const data = await executeTool("get_roster_summary", { week });
  if (!data.exists) return { tools: ["get_roster_summary"], reply: `${data.message} (${data.week})` };
  const lines = [
    `Roster for ${data.week} (${data.status}):`,
    `- **Shifts:** ${data.totalShifts} across ${data.staffRostered} staff`,
    `- **Hours:** ${data.totalHours}`,
    `- **Estimated wages:** ${formatAud(data.estimatedWages)} including penalty rates`,
  ];
  if (week === "current" && data.today.length)
    lines.push("", "On today:", ...data.today.map((shift) => `- ${shift}`));
  return { tools: ["get_roster_summary"], reply: lines.join("\n") };
}

async function staff() {
  const data = await executeTool("get_staff_overview", {});
  const types = Object.entries(data.byEmploymentType)
    .filter(([, total]) => total)
    .map(([type, total]) => `${total} ${type}`)
    .join(", ");
  const lines = [
    `You have **${data.totalStaff}** active staff (${types}).`,
    ...data.staff
      .slice(0, 15)
      .map(
        (member) =>
          `- **${member.name}** — ${member.role}, ${member.employment}, ${member.branch}, ${member.shiftsThisWeek} shift${member.shiftsThisWeek === 1 ? "" : "s"} this week`,
      ),
  ];
  return { tools: ["get_staff_overview"], reply: lines.join("\n") };
}

async function availability() {
  const data = await executeTool("get_availability_status", { status: "pending" });
  if (!data.count)
    return {
      tools: ["get_availability_status"],
      reply: "There are no pending leave or availability requests.",
    };
  return {
    tools: ["get_availability_status"],
    reply: [
      `**${data.count}** request${data.count === 1 ? "" : "s"} waiting for review:`,
      ...data.requests.map(
        (request) =>
          `- **${request.staff}** — ${request.type}${request.reason ? ` (${request.reason.replace(/-/g, " ")})` : ""}, ${day(request.from)} to ${day(request.to)}`,
      ),
      "",
      "Approve or decline them on the Availability page.",
    ].join("\n"),
  };
}

async function finance(question) {
  const gst = /\bgst\b|\bbas\b|\btax\b/.test(question);
  const period = detectPeriod(question, gst ? "this_quarter" : "this_month");
  const data = await executeTool("get_finance_summary", { period });
  if (!data.income && !data.expenses)
    return {
      tools: ["get_finance_summary"],
      reply: `No income or expenses recorded for ${PERIOD_NAMES[period]}.`,
    };
  if (gst) {
    return {
      tools: ["get_finance_summary"],
      reply: [
        `GST position for ${PERIOD_NAMES[period]}:`,
        `- **GST collected on sales (1A):** ${formatAud(data.gst.collectedOnSales)}`,
        `- **GST credits on purchases (1B):** ${formatAud(data.gst.creditsOnPurchases)}`,
        `- **Net GST ${data.gst.netPayable >= 0 ? "payable" : "refundable"}:** ${formatAud(Math.abs(data.gst.netPayable))}`,
        "",
        "The Compliance page has the full BAS worksheet. Consider checking with your accountant for specific tax advice.",
      ].join("\n"),
    };
  }
  const ratios = data.costRatiosPercentOfIncome;
  return {
    tools: ["get_finance_summary"],
    reply: [
      `Profit and loss for ${PERIOD_NAMES[period]}:`,
      `- **Income:** ${formatAud(data.income)}`,
      `- **Expenses:** ${formatAud(data.expenses)}`,
      `- **Net profit:** ${formatAud(data.netProfit)} (${data.netMarginPercent}% margin)`,
      "",
      "Cost ratios as a share of income:",
      `- **Labour:** ${ratios.labour}% (healthy: 28–35%)`,
      `- **Cost of goods:** ${ratios.costOfGoods}% (healthy: 25–35%)`,
      `- **Rent:** ${ratios.rent}% (healthy: 10–15%)`,
    ].join("\n"),
  };
}

async function expenses(question) {
  const period = detectPeriod(question, "this_month");
  const category = /labou?r|wage|staff cost|payroll/.test(question)
    ? "labour-costs"
    : /rent|lease/.test(question)
      ? "rent-occupancy"
      : /cogs|ingredient|supplier|cost of goods/.test(question)
        ? "cogs"
        : undefined;
  const data = await executeTool("get_expense_breakdown", { period, category });
  if (!data.lines.length)
    return { tools: ["get_expense_breakdown"], reply: `No expenses recorded for ${PERIOD_NAMES[period]}.` };
  return {
    tools: ["get_expense_breakdown"],
    reply: [
      `Expenses for ${PERIOD_NAMES[period]} total **${formatAud(data.totalExpenses)}**. Largest lines:`,
      ...data.lines
        .slice(0, 8)
        .map(
          (line) =>
            `- **${line.line.replace(/-/g, " ")}:** ${formatAud(line.amount)} (${line.shareOfExpensesPercent}%)`,
        ),
    ].join("\n"),
  };
}

async function invoices() {
  const data = await executeTool("get_invoices_due", {});
  if (!data.unpaidCount)
    return { tools: ["get_invoices_due"], reply: "There are no unpaid supplier invoices." };
  return {
    tools: ["get_invoices_due"],
    reply: [
      `**${data.unpaidCount}** unpaid supplier invoice${data.unpaidCount === 1 ? "" : "s"} totalling ${formatAud(data.unpaidTotal)}${data.overdueCount ? `, of which **${data.overdueCount}** (${formatAud(data.overdueTotal)}) are overdue` : ""}.`,
      ...data.invoices
        .slice(0, 8)
        .map(
          (invoice) =>
            `- **${invoice.supplier}** ${invoice.number}: ${formatAud(invoice.amount)}, due ${day(invoice.dueDate)}${invoice.overdue ? " — overdue" : ""}`,
        ),
    ].join("\n"),
  };
}

async function campaigns() {
  const data = await executeTool("get_campaign_performance", {});
  if (!data.campaigns.length)
    return { tools: ["get_campaign_performance"], reply: "No marketing campaigns have been recorded yet." };
  return {
    tools: ["get_campaign_performance"],
    reply: [
      "Campaign results (orders and revenue are measured from promo-code redemptions):",
      ...data.campaigns
        .slice(0, 6)
        .map(
          (campaign) =>
            `- **${campaign.name}** (${campaign.platform}, ${campaign.status}): spent ${formatAud(campaign.spent)}, ${campaign.ordersUsingPromoCode} orders, ${formatAud(campaign.revenueFromPromoCode)} revenue${campaign.returnOnAdSpend ? `, ${campaign.returnOnAdSpend}× return` : ""}`,
        ),
    ].join("\n"),
  };
}

const HELP = [
  "I can answer questions from your live data. Try:",
  "- How are my sales this month?",
  "- What are my top sellers?",
  "- When are my busiest hours?",
  "- What's running low in stock?",
  "- Show me my profit and expenses",
  "- How much GST do I owe?",
  "- Who's working this week?",
  "- Which customers have stopped visiting?",
  "- What's the forecast for the next week?",
].join("\n");

/** Ordered from most to least specific; the first match answers. */
const INTENTS = [
  [
    /forecast|predict|projection|expect|outlook|tomorrow|next (week|few days|\d+ days)|will (sales|revenue|we|i)\b|going to (be|make|take)/,
    forecast,
  ],
  [
    /(why|reason).*(sales|revenue|quiet|slow|down|low)|(sales|revenue).*(low|drop|down|slow|quiet)/,
    whySalesLow,
  ],
  [
    /best.?sell|top.?sell|popular|top product|most sold|promote|what.*sell(s|ing)? (best|well|most)/,
    topSellers,
  ],
  [/busiest|busy|peak|quiet(est)? (hour|time|period)|slow (hour|time|period)|what time|rush/, busyHours],
  [
    /branch|location|\bcbd\b|fitzroy|south yarra|which (store|shop|cafe)/,
    (question) => breakdown(question, "branch"),
  ],
  [
    /channel|delivery|uber|doordash|menulog|takeaway|dine.?in|online order/,
    (question) => breakdown(question, "channel"),
  ],
  [/categor|coffee vs|food vs|product mix|sales mix/, (question) => breakdown(question, "category")],
  [/waste|wastage|spoil|stock (movement|usage)|deliver(y|ies) (received|this)|used this/, stockMovements],
  [/stock|inventory|reorder|running (low|out)|out of|supplies|need to order/, inventory],
  [/customer|loyal|vip|member|regulars|lapsed|dormant|churn/, customers],
  [/roster|shift|who('?s| is) (working|on)|schedule|rostered/, roster],
  [/leave|availability|time off|unavailable|day off/, availability],
  [/staff|team|employee|barista|how many people/, staff],
  [/invoice|bill|supplier payment|what do (i|we) owe|payable/, invoices],
  [/campaign|marketing|promo|advert|instagram|facebook|tiktok|roi/, campaigns],
  [/\bgst\b|\bbas\b|\btax\b|profit|margin|p&l|income vs|net (profit|income)|break.?even/, finance],
  [/expense|spend|spent|cost|labou?r|wage|rent|payroll|where.*money/, expenses],
  [/sale|revenue|turnover|takings|how (are|is) (we|i|the|my)|doing|performance|orders|average order/, sales],
];

/**
 * Answer a question from live data.
 * @param {string} message
 * @returns {Promise<{ reply: string, toolsUsed: string[] }>}
 */
export async function answerLocally(message) {
  const question = message.toLowerCase();
  if (/^(hi|hello|hey|g'?day|help|what can you do)\b/.test(question.trim()) && question.length < 40) {
    return { reply: `G'day! ${HELP}`, toolsUsed: [] };
  }
  for (const [pattern, answer] of INTENTS) {
    if (!pattern.test(question)) continue;
    const { reply, tools } = await answer(question);
    return { reply, toolsUsed: tools };
  }
  return { reply: `I couldn't match that to your business data. ${HELP}`, toolsUsed: [] };
}
