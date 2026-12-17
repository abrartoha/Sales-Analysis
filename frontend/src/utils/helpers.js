export function formatCurrency(value) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(value);
}

export function formatNumber(value) {
  return new Intl.NumberFormat("en-AU").format(value);
}

export function getHealthScore(data) {
  const revenueScore = Math.min(30, (data.revenue / 50000) * 30);
  const growthScore = data.growth > 0 ? Math.min(25, data.growth * 2.5) : 0;
  const customerScore = Math.min(25, (data.customers / 200) * 25);
  const inventoryScore = data.inventoryOk ? 20 : 8;
  return Math.round(
    revenueScore + growthScore + customerScore + inventoryScore,
  );
}

export function getScoreColor(score) {
  if (score >= 80) return "text-green-600";
  if (score >= 60) return "text-yellow-600";
  return "text-red-600";
}

export function getScoreBg(score) {
  if (score >= 80) return "bg-green-100";
  if (score >= 60) return "bg-yellow-100";
  return "bg-red-100";
}

export function classNames(...classes) {
  return classes.filter(Boolean).join(" ");
}

export function generateAIResponse(question) {
  const q = question.toLowerCase();

  if (
    q.includes("sales") &&
    (q.includes("low") || q.includes("drop") || q.includes("down"))
  ) {
    return 'Your sales dipped 25% on Monday, which is a recurring pattern. Mondays are consistently your slowest day. I recommend launching a "Monday Motivation" deal \u2014 10% off all drinks before 10 AM. This could recover ~$180/week based on similar cafe data in Melbourne.';
  }
  if (
    q.includes("promote") ||
    q.includes("best seller") ||
    q.includes("popular")
  ) {
    return "Your top 3 sellers this month are: 1) Flat White (1,245 sold), 2) Cappuccino (1,102 sold), 3) Croissant (890 sold). However, Iced Matcha Lattes have the highest growth rate (+40% this week). I recommend promoting Matcha Lattes on social media \u2014 it's trending in Melbourne right now.";
  }
  if (q.includes("customer") || q.includes("loyalty") || q.includes("vip")) {
    return "You have 10 VIP customers who generate 35% of your revenue. Sarah Chen leads with 89 visits and $1,245.50 spent. 2 VIP customers haven't visited in over a week \u2014 consider sending them a personalized offer to re-engage.";
  }
  if (q.includes("inventory") || q.includes("stock") || q.includes("reorder")) {
    return "Critical: Oat Milk is at 3L (need 10L minimum). You'll run out by tomorrow morning. Also low: Takeaway Cups (150/200 min), Banana Bread (8/10 min), and Matcha Powder (250g/200g min). I recommend placing an urgent order with Dairy Direct for Oat Milk today.";
  }
  if (q.includes("profit") || q.includes("margin") || q.includes("cost")) {
    return "Your overall profit margin this month is 38.6%. Best margin items: Long Black (73% margin), Flat White (70% margin). Lowest margin: Eggs Benedict (61% margin). Consider adjusting portions on lower-margin items or negotiating with suppliers.";
  }
  if (q.includes("weekend") || q.includes("saturday") || q.includes("sunday")) {
    return "Weekends account for 41% of your weekly revenue. Saturday is your peak day ($2,800 average). This Saturday is predicted to be 18% busier than average due to a local event. I recommend scheduling an extra barista and pre-prepping 20% more pastries.";
  }
  if (
    q.includes("competitor") ||
    q.includes("market") ||
    q.includes("benchmark")
  ) {
    return "Melbourne CBD cafe average: $5.50 for a Flat White (you charge $5.00), $7.50 for specialty drinks (you charge $6-7). Your prices are 8-10% below market average. A modest price increase could add $370/week without significant demand drop.";
  }
  return "Based on your current data, here's what I see: Revenue is trending up 12% this week, but Monday sales remain a weak spot. Your best opportunity right now is the 2-4 PM afternoon slump \u2014 a combo deal could boost that window by 15%. Want me to dive deeper into any specific area?";
}

export function exportToCSV(data, filename) {
  const headers = Object.keys(data[0]);
  const csv = [
    headers.join(","),
    ...data.map((row) =>
      headers.map((h) => JSON.stringify(row[h] ?? "")).join(","),
    ),
  ].join("\n");

  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
