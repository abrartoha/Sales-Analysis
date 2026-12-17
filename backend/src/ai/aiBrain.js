// AI Brain — sends trigger context to Claude API, returns structured suggestion
import Anthropic from "@anthropic-ai/sdk";

let client = null;

function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!client) client = new Anthropic();
  return client;
}

const SYSTEM_PROMPT = `You are an AI business advisor for InsightBrew, a Melbourne CBD cafe.
Your role is to generate actionable, specific business suggestions based on detected patterns.

Rules:
- Always respond with ONLY valid JSON (no markdown, no code fences)
- Suggestions must be specific to the data provided — never generic
- Suggestions must be immediately actionable right now
- Consider weather, time of day, inventory levels, and customer behaviour
- Be creative but practical for a small cafe operation
- Use Australian English and AUD currency

Response JSON format:
{
  "suggestion_type": "promotion" | "inventory_action" | "customer_outreach" | "staffing" | "menu_change",
  "title": "Short punchy title (under 60 chars)",
  "description": "2-3 sentence explanation of what to do and why",
  "action_items": ["Step 1...", "Step 2...", "Step 3..."],
  "reasoning": "Why this will work based on the data",
  "expected_impact": "Estimated revenue/cost impact in AUD"
}`;

export async function generateSuggestion(triggerData) {
  const anthropic = getClient();
  if (!anthropic) {
    console.warn("[AI Brain] No ANTHROPIC_API_KEY set — skipping AI suggestion");
    return null;
  }

  try {
    const userPrompt = buildPrompt(triggerData);

    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
    });

    const text = message.content[0].text;
    // Strip any accidental markdown code fences
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(cleaned);

    return {
      suggestionType: parsed.suggestion_type,
      title: parsed.title,
      description: parsed.description,
      actionItems: parsed.action_items || [],
      reasoning: parsed.reasoning,
      expectedImpact: parsed.expected_impact,
    };
  } catch (err) {
    console.error("[AI Brain] Suggestion generation failed:", err.message);
    return null;
  }
}

function buildPrompt(triggerData) {
  const { triggerType, title, details, cafeContext } = triggerData;
  const now = new Date();
  const timeStr = now.toLocaleTimeString("en-AU", { timeZone: "Australia/Melbourne", hour: "2-digit", minute: "2-digit" });
  const dayStr = now.toLocaleDateString("en-AU", { timeZone: "Australia/Melbourne", weekday: "long" });

  let contextBlock = `Current time: ${timeStr} on ${dayStr}\n`;

  if (cafeContext) {
    contextBlock += `Today's total sales so far: $${cafeContext.todaySales}\n`;
    contextBlock += `Total orders today: ${cafeContext.todayOrders}\n`;
    if (cafeContext.topProducts) {
      contextBlock += `Top products today: ${cafeContext.topProducts}\n`;
    }
    if (cafeContext.weather) {
      const w = cafeContext.weather;
      contextBlock += `Weather: ${w.current.condition}, ${w.current.temperature}C`;
      if (w.current.isRaining) contextBlock += " (raining)";
      if (w.current.isCold) contextBlock += " (cold)";
      if (w.current.isHot) contextBlock += " (hot)";
      contextBlock += "\n";
    }
  }

  switch (triggerType) {
    case "sales_drop":
      return `${contextBlock}
TRIGGER: ${title}
Current hour sales: $${details.currentSales} (${details.currentOrders} orders)
Historical average for this hour: $${details.avgSales} (${details.avgOrders} orders)
Drop: ${details.dropPercent}% below average

Inventory with low stock: ${JSON.stringify(details.lowStockItems || [])}
${details.dormantCustomerCount ? `Dormant loyal customers (haven't visited in 14+ days): ${details.dormantCustomerCount}` : ""}

Generate a specific, actionable suggestion to boost sales right now.`;

    case "inventory_alert":
      return `${contextBlock}
TRIGGER: ${title}
Critical/low inventory items:
${(details.items || []).map((i) => `- ${i.name}: ${i.stock} ${i.unit} remaining (min: ${i.minStock}, supplier: ${i.supplier})`).join("\n")}

Generate a suggestion — either an urgent reorder action, a menu adjustment to use alternatives, or a promotion to sell through items about to spoil.`;

    case "dormant_customer":
      return `${contextBlock}
TRIGGER: ${title}
Dormant loyal customers (3+ visits, inactive 14+ days): ${details.count}
Sample customers:
${(details.sampleCustomers || []).map((c) => `- ${c.name}: ${c.visits} visits, $${c.totalSpent} spent, favourite: ${c.favorite}, last visit: ${c.lastVisit}`).join("\n")}

Generate a re-engagement campaign suggestion. Be specific about what offer to send and through which channel.`;

    case "slow_period_prediction":
      return `${contextBlock}
TRIGGER: ${title}
Predicted slow hours tomorrow: ${(details.slowHours || []).map((h) => `${h.hour}:00 (avg $${h.avgSales})`).join(", ")}
Tomorrow's weather: ${details.tomorrowWeather || "Unknown"}

Generate a proactive promotion or event suggestion to boost foot traffic during these predicted slow periods.`;

    default:
      return `${contextBlock}\nTRIGGER: ${title}\nDetails: ${JSON.stringify(details)}\n\nGenerate a specific, actionable business suggestion.`;
  }
}
