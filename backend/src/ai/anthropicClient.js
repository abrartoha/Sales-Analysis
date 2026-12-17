/**
 * Shared Anthropic client.
 *
 * The assistant and the suggestion engine both work without the API (they
 * fall back to built-in logic), so a missing, expired or misconfigured key
 * must degrade the experience rather than break it. When the API rejects our
 * credentials or model, that is remembered for a few minutes so every request
 * does not pay for a doomed round trip.
 */
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

const UNAVAILABLE_BACKOFF_MS = 5 * 60_000;

let client = null;
let unavailableUntil = 0;
let unavailableReason = null;

export const AI_MODEL = config.ai.model;

/** The client, or null when no key is configured or the API recently refused us. */
export function getAnthropic() {
  if (!config.ai.isConfigured) return null;
  if (Date.now() < unavailableUntil) return null;
  if (!client) {
    client = new Anthropic({
      apiKey: config.ai.apiKey,
      baseURL: config.ai.baseUrl,
      timeout: 30_000,
      maxRetries: 1,
    });
  }
  return client;
}

/**
 * Why the assistant is running without the language model, in words suitable
 * for the person using it. Null when the model is available.
 */
export function aiUnavailableReason() {
  if (!config.ai.isConfigured) return "No ANTHROPIC_API_KEY is configured.";
  if (Date.now() < unavailableUntil) return unavailableReason;
  return null;
}

export function aiStatus() {
  const reason = aiUnavailableReason();
  return { mode: reason ? "local" : "ai", model: reason ? null : AI_MODEL, reason };
}

/**
 * Classify an API failure. Configuration problems (bad key, retired model, no
 * credit) switch the app to local mode for a while; transient ones do not.
 * @returns {string} a short, user-safe description
 */
export function noteApiFailure(err) {
  const status = err?.status;
  const configurationProblems = {
    401: "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in backend/.env.",
    402: "The Anthropic account has no available credit.",
    403: "The Anthropic API key is not permitted to use this model.",
    404: `The model "${AI_MODEL}" is not available. Set ANTHROPIC_MODEL in backend/.env to a current model.`,
  };
  if (configurationProblems[status]) {
    unavailableReason = configurationProblems[status];
    unavailableUntil = Date.now() + UNAVAILABLE_BACKOFF_MS;
    logger.warn({ status }, `AI unavailable: ${unavailableReason}`);
    return unavailableReason;
  }
  logger.warn({ status, err: err?.message }, "AI request failed");
  if (status === 429) return "The AI service is busy.";
  return "The AI service could not be reached.";
}

/** Join the text blocks of a Messages API response. */
export function responseText(response) {
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}
