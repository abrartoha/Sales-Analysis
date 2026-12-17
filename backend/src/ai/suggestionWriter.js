/**
 * Turns a detected trigger into a concrete recommendation.
 *
 * With an API key the language model writes it from the trigger's data; the
 * response is parsed and validated, and anything malformed is discarded.
 * Without a key — or if the call fails — the built-in playbook writes it.
 */
import { z } from "zod";
import { config } from "../config/env.js";
import { businessParts } from "../utils/dates.js";
import { logger } from "../utils/logger.js";
import { AI_MODEL, getAnthropic, noteApiFailure, responseText } from "./anthropicClient.js";
import { writeFromPlaybook } from "./playbook.js";
import { describeWeather } from "./weather.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const SYSTEM_PROMPT = `You are a business advisor for ${config.business.name}, an Australian cafe group.
You turn a detected business signal into one specific, practical recommendation the owner can act on today.

Rules:
- Respond with ONLY a JSON object. No markdown, no code fences, no commentary.
- Base every claim on the data provided. Never invent figures, customers or products.
- Be specific: name the products, quantities, times and channels involved.
- Keep it realistic for a small cafe team with limited time.
- Use Australian English and AUD.

JSON shape:
{
  "suggestion_type": "promotion" | "inventory_action" | "customer_outreach" | "staffing" | "menu_change",
  "title": "under 60 characters",
  "description": "2-3 sentences: what to do and why",
  "action_items": ["3 to 5 concrete steps"],
  "reasoning": "why this should work, grounded in the data",
  "expected_impact": "estimated revenue or cost effect in AUD"
}`;

const suggestionSchema = z.object({
  suggestion_type: z.enum(["promotion", "inventory_action", "customer_outreach", "staffing", "menu_change"]),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1200),
  action_items: z.array(z.string().trim().min(1).max(400)).min(1).max(8),
  reasoning: z.string().trim().max(1200).default(""),
  expected_impact: z.string().trim().max(200).default(""),
});

/** Pull the first JSON object out of a model reply, tolerating stray fences. */
function parseJsonObject(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON object in response");
  return JSON.parse(text.slice(start, end + 1));
}

function buildPrompt(trigger, context) {
  const now = businessParts();
  const lines = [
    `Local time: ${String(now.hour).padStart(2, "0")}:${String(now.minute).padStart(2, "0")} on ${WEEKDAYS[now.dayOfWeek]}.`,
  ];
  const weather = describeWeather(context.weather);
  if (weather) lines.push(`Weather: ${weather}.`);
  if (context.todaySales !== undefined) {
    lines.push(`Sales so far today: $${context.todaySales} from ${context.todayOrders} orders.`);
  }
  if (context.topProducts?.length) {
    lines.push(
      `Best sellers (last 30 days): ${context.topProducts
        .slice(0, 5)
        .map((product) => `${product.name} (${product.units} sold, ${product.marginPct}% margin)`)
        .join("; ")}.`,
    );
  }
  lines.push(
    "",
    `SIGNAL: ${trigger.title}`,
    `Type: ${trigger.triggerType}`,
    "Data:",
    JSON.stringify(trigger.details, null, 2),
  );
  lines.push("", "Write one recommendation for this signal.");
  return lines.join("\n");
}

async function writeWithModel(trigger, context) {
  const anthropic = getAnthropic();
  if (!anthropic) return null;
  try {
    const response = await anthropic.messages.create({
      model: AI_MODEL,
      max_tokens: 900,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(trigger, context) }],
    });
    const parsed = suggestionSchema.parse(parseJsonObject(responseText(response)));
    return {
      suggestionType: parsed.suggestion_type,
      title: parsed.title,
      description: parsed.description,
      actionItems: parsed.action_items,
      reasoning: parsed.reasoning,
      expectedImpact: parsed.expected_impact,
      generatedBy: "ai",
    };
  } catch (err) {
    if (err?.status) noteApiFailure(err);
    else logger.warn({ err: err.message }, "Discarded an unusable AI suggestion");
    return null;
  }
}

/**
 * @param {{ triggerType: string, title: string, details: object }} trigger
 * @param {object} context shared facts about today (weather, best sellers, sales so far)
 * @returns {Promise<null | object>} a suggestion, tagged with who wrote it
 */
export async function writeSuggestion(trigger, context = {}) {
  const fromModel = await writeWithModel(trigger, context);
  if (fromModel) return fromModel;
  const fromPlaybook = writeFromPlaybook(trigger, context);
  return fromPlaybook ? { ...fromPlaybook, generatedBy: "rules" } : null;
}
