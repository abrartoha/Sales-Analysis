import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { config } from "../config/env.js";

const MINUTE = 60_000;

/**
 * Build a limiter that answers in the same JSON shape as every other error.
 * Limits are relaxed under test so suites can hammer endpoints freely.
 */
function limiter({ windowMs, limit, message, ...rest }) {
  return rateLimit({
    windowMs,
    limit: config.isTest ? 10_000 : limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({ error: message, code: "RATE_LIMITED", requestId: req.id });
    },
    ...rest,
  });
}

/** Ceiling for the API as a whole; a busy dashboard page makes about ten calls. */
export const apiLimiter = limiter({
  windowMs: MINUTE,
  limit: 600,
  message: "Too many requests. Please slow down and try again shortly.",
});

/** Credential guessing: ten failed attempts per address and account in fifteen minutes. */
export const loginLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) =>
    `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? "")
      .toLowerCase()
      .slice(0, 320)}`,
  message: "Too many sign-in attempts. Please try again in 15 minutes.",
});

/** Token refresh and other cookie-authenticated calls. */
export const sessionLimiter = limiter({
  windowMs: MINUTE,
  limit: 60,
  message: "Too many session requests. Please try again shortly.",
});

/** Outbound email is slow, costs sender reputation, and is easy to abuse. */
export const emailLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 20,
  message: "Too many emails sent. Please wait before sending more.",
});

/** Unauthenticated availability links. */
export const publicFormLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 30,
  message: "Too many requests. Please try again later.",
});

/** Assistant messages, counted per signed-in user rather than per address. */
export const chatLimiter = limiter({
  windowMs: MINUTE,
  limit: 20,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
  message: "Too many messages. Please wait a minute.",
});

/** Bulk imports are heavy; a handful per minute is plenty. */
export const importLimiter = limiter({
  windowMs: MINUTE,
  limit: 6,
  message: "Too many imports. Please wait a minute.",
});
