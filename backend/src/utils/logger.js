import pino from "pino";
import { config } from "../config/env.js";

/**
 * Application logger. Structured JSON in production, human-readable in
 * development. Anything that could carry a credential is redacted before it
 * reaches a log line.
 */
const redact = {
  paths: [
    "req.headers.authorization",
    "req.headers.cookie",
    'res.headers["set-cookie"]',
    "*.password",
    "*.passwordHash",
    "*.password_hash",
    "*.token",
    "*.refreshToken",
    "*.accessToken",
    "*.apiKey",
  ],
  censor: "[redacted]",
};

function buildTransport() {
  if (!config.log.pretty) return undefined;
  return {
    target: "pino-pretty",
    options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname,service" },
  };
}

function createLogger() {
  const options = { level: config.log.level, redact, base: { service: "insightbrew-api" } };
  try {
    return pino({ ...options, transport: buildTransport() });
  } catch {
    // pino-pretty is a dev dependency; fall back to JSON when it is absent.
    return pino(options);
  }
}

export const logger = createLogger();
export default logger;
