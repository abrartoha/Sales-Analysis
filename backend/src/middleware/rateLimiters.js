import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { config } from "../config/env.js";

const MINUTE = 60_000;

/** Failed sign-ins allowed per address and account before the lockout. */
export const LOGIN_ATTEMPT_LIMIT = 10;
export const LOGIN_LOCKOUT_MS = 15 * MINUTE;

/**
 * Build the set of limiters. Each answers in the same JSON shape as every
 * other error.
 *
 * @param {{ relaxed?: boolean }} [options] `relaxed` lifts every ceiling out of
 *   reach. The API's own test suite runs that way so it can call endpoints
 *   freely; the limits themselves are tested against an unrelaxed set.
 */
export function createLimiters({ relaxed = false } = {}) {
  const limiter = ({ windowMs, limit, message, ...rest }) =>
    rateLimit({
      windowMs,
      limit: relaxed ? 100_000 : limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler(req, res) {
        res.status(429).json({ error: message, code: "RATE_LIMITED", requestId: req.id });
      },
      ...rest,
    });

  return {
    /** Ceiling for the API as a whole; a busy dashboard page makes about ten calls. */
    apiLimiter: limiter({
      windowMs: MINUTE,
      limit: 600,
      message: "Too many requests. Please slow down and try again shortly.",
    }),

    /**
     * Credential guessing. Counted per address and account, so one person
     * mistyping a password cannot lock a colleague out, and failures only:
     * signing in correctly never uses up an attempt.
     */
    loginLimiter: limiter({
      windowMs: LOGIN_LOCKOUT_MS,
      limit: LOGIN_ATTEMPT_LIMIT,
      skipSuccessfulRequests: true,
      keyGenerator: (req) =>
        `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? "")
          .toLowerCase()
          .slice(0, 320)}`,
      message: "Too many sign-in attempts. Please try again in 15 minutes.",
    }),

    /** Token refresh and other cookie-authenticated calls. */
    sessionLimiter: limiter({
      windowMs: MINUTE,
      limit: 60,
      message: "Too many session requests. Please try again shortly.",
    }),

    /** Outbound email is slow, costs sender reputation, and is easy to abuse. */
    emailLimiter: limiter({
      windowMs: 15 * MINUTE,
      limit: 20,
      message: "Too many emails sent. Please wait before sending more.",
    }),

    /** Unauthenticated availability links. */
    publicFormLimiter: limiter({
      windowMs: 15 * MINUTE,
      limit: 30,
      message: "Too many requests. Please try again later.",
    }),

    /** Assistant messages, counted per signed-in user rather than per address. */
    chatLimiter: limiter({
      windowMs: MINUTE,
      limit: 20,
      keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip),
      message: "Too many messages. Please wait a minute.",
    }),

    /** Bulk imports are heavy; a handful per minute is plenty. */
    importLimiter: limiter({
      windowMs: MINUTE,
      limit: 6,
      message: "Too many imports. Please wait a minute.",
    }),
  };
}

export const {
  apiLimiter,
  loginLimiter,
  sessionLimiter,
  emailLimiter,
  publicFormLimiter,
  chatLimiter,
  importLimiter,
} = createLimiters({ relaxed: config.isTest });
