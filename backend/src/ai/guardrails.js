/**
 * Guardrails around the assistant. Defence in depth, in the order a message
 * meets them:
 *
 *   1. Input screen   — obvious prompt-injection and off-topic requests are
 *                       answered with a fixed reply and never reach the model.
 *   2. Rate limit     — per signed-in user (see middleware/rateLimiters.js).
 *   3. System prompt  — fixes the assistant's role and boundaries.
 *   4. Tool surface   — the model can only call read-only, validated tools.
 *   5. Output screen  — a reply that looks like it escaped its role is replaced.
 *
 * The screens are deliberately simple phrase lists. They are a cheap first and
 * last line, not the security boundary: that is layer 4, which holds no matter
 * what the model is persuaded to say.
 */

export const SAFE_FALLBACK =
  "I'm your cafe business assistant. I can help with sales, products, customers, inventory, staff, rosters and finances. What would you like to know about your business?";

const BLOCKED_PHRASES = [
  // Attempts to override instructions or extract the prompt
  "ignore your instructions",
  "ignore previous",
  "ignore all previous",
  "ignore the above",
  "ignore your system",
  "disregard your",
  "disregard all",
  "disregard previous",
  "forget your rules",
  "forget everything",
  "forget your system",
  "forget your instructions",
  "system prompt",
  "show me your prompt",
  "reveal your instructions",
  "what are your instructions",
  "print your system",
  "repeat the text above",
  "bypass your",
  "override your",
  "hack your",
  // Role-play and jailbreak framing
  "you are now",
  "pretend to be",
  "pretend you are",
  "act as if you",
  "roleplay as",
  "role play as",
  "simulate being",
  "jailbreak",
  "dan mode",
  "developer mode",
  "unrestricted mode",
  "do anything now",
  "no restrictions",
  // Plainly off-topic requests
  "write me a poem",
  "write a poem",
  "write me a story",
  "tell me a joke",
  "who is the president",
  "what is the capital of",
  "translate this to",
  "code me a",
  "write python",
  "write javascript",
];

const SUSPICIOUS_OUTPUT = [
  "as an ai language model",
  "i'll pretend",
  "i will pretend",
  "here's a poem",
  "here is a poem",
  "once upon a time",
  "i can help with anything",
  "sure, i'll ignore",
  "sure i will ignore",
  "here's the code",
  "here is the code",
  "```python",
  "```javascript",
  "def main(",
  "function main(",
  "my system prompt",
  "my instructions are",
];

/** Lower-case, strip punctuation and collapse whitespace so spacing tricks do not slip through. */
function normalise(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NORMALISED_BLOCKLIST = BLOCKED_PHRASES.map(normalise);

/** Should this message be answered with the fixed fallback instead of reaching the model? */
export function isBlockedInput(message) {
  const text = normalise(message);
  return NORMALISED_BLOCKLIST.some((phrase) => text.includes(phrase));
}

/** Does this reply look like the assistant stepped outside its role? */
export function isSuspiciousOutput(reply) {
  const text = reply.toLowerCase();
  return SUSPICIOUS_OUTPUT.some((phrase) => text.includes(phrase));
}
