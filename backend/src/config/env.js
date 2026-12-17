/**
 * Runtime configuration.
 *
 * Every setting the server reads from the environment is declared, validated
 * and documented here, and the rest of the code imports the frozen `config`
 * object instead of touching `process.env`. The process refuses to start when
 * a required value is missing or malformed, which is cheaper to debug than a
 * half-configured server failing on its first request.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// `.env.test` keeps the test database away from development data.
const envFile = process.env.NODE_ENV === "test" ? ".env.test" : ".env";
const envPath = path.join(backendRoot, envFile);
if (existsSync(envPath)) {
  dotenv.config({ path: envPath, quiet: true });
}

/** Secrets that have appeared in this repository's history or docs. */
const KNOWN_PLACEHOLDER_SECRETS = [
  "insightbrew_access_super_secret_change_in_production_2024",
  "insightbrew_refresh_super_secret_change_in_production_2024",
  "replace-with-a-long-random-string",
];

const DURATION_RE = /^(\d+)\s*(ms|s|m|h|d)$/;
const DURATION_UNITS = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** Accepts `15m`, `7d`, `3600s` … and yields milliseconds. */
const duration = (fallback) =>
  z
    .string()
    .trim()
    .default(fallback)
    .refine((value) => DURATION_RE.test(value), "must look like 15m, 12h or 7d")
    .transform((value) => {
      const [, amount, unit] = value.match(DURATION_RE);
      return Number(amount) * DURATION_UNITS[unit];
    });

const flag = (fallback) => z.stringbool().default(fallback);

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const timezone = z
  .string()
  .trim()
  .default("Australia/Melbourne")
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-AU", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "must be a valid IANA time zone, e.g. Australia/Melbourne");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  CLIENT_ORIGIN: z.string().trim().default("http://localhost:5173"),
  TRUST_PROXY: flag(false),

  DATABASE_URL: z
    .string({ error: "is required, e.g. postgresql://localhost:5432/insightbrew" })
    .trim()
    .refine((value) => /^postgres(ql)?:\/\//.test(value), "must be a postgresql:// connection string"),
  DATABASE_SSL: flag(false),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  SLOW_QUERY_MS: z.coerce.number().int().min(0).max(600_000).default(500),
  AUTO_MIGRATE: flag(false),

  ACCESS_TOKEN_SECRET: z.string({ error: "is required" }).min(32, "must be at least 32 characters"),
  REFRESH_TOKEN_SECRET: z.string({ error: "is required" }).min(32, "must be at least 32 characters"),
  ACCESS_TOKEN_EXPIRES_IN: duration("15m"),
  REFRESH_TOKEN_EXPIRES_IN: duration("7d"),
  ALLOW_REGISTRATION: flag(false),

  BUSINESS_NAME: z.string().trim().min(1).default("InsightBrew"),
  BUSINESS_TIMEZONE: timezone,

  EMAIL_HOST: z.string().trim().default("smtp.gmail.com"),
  EMAIL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  EMAIL_SECURE: flag(false),
  EMAIL_USER: optionalString,
  EMAIL_PASS: optionalString,
  EMAIL_FROM: optionalString,

  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: z.string().trim().min(1).default("claude-sonnet-5-5"),
  ANTHROPIC_BASE_URL: optionalString,

  AI_SCHEDULER_ENABLED: flag(true),
  DEMO_LIVE_SALES: flag(false),
  WEATHER_ENABLED: flag(true),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  LOG_PRETTY: z.stringbool().optional(),
});

/** Every environment variable the server reads. */
export const ENV_KEYS = Object.freeze(Object.keys(schema.shape));

function fail(lines) {
  const message = [
    "",
    "Invalid environment configuration:",
    ...lines.map((line) => `  - ${line}`),
    "",
    `Copy backend/.env.example to backend/${envFile} (or run \`npm run env:init\`) and fill in the values.`,
    "",
  ].join("\n");
  // The logger depends on this module, so this is the one place we write to stderr directly.
  process.stderr.write(message);
  process.exit(1);
}

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    fail(parsed.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`));
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === "production";
  const isTest = env.NODE_ENV === "test";

  const problems = [];
  const warnings = [];

  if (env.ACCESS_TOKEN_SECRET === env.REFRESH_TOKEN_SECRET) {
    problems.push("ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different values");
  }
  for (const name of ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"]) {
    if (KNOWN_PLACEHOLDER_SECRETS.includes(env[name])) {
      const text = `${name} is a published placeholder value — generate a new one with \`npm run env:init -- --rotate-secrets\``;
      (isProduction ? problems : warnings).push(text);
    }
  }

  const origins = env.CLIENT_ORIGIN.split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
  for (const origin of origins) {
    if (!/^https?:\/\/[^/]+$/.test(origin)) {
      problems.push(`CLIENT_ORIGIN entry "${origin}" must be an origin such as http://localhost:5173`);
    }
  }
  if (isProduction && origins.some((origin) => origin.startsWith("http://"))) {
    warnings.push(
      "CLIENT_ORIGIN uses http:// in production; refresh cookies are marked Secure and need https",
    );
  }

  if (problems.length) fail(problems);

  return Object.freeze({
    env: env.NODE_ENV,
    isProduction,
    isTest,
    isDevelopment: env.NODE_ENV === "development",
    port: env.PORT,
    /** Interface the server listens on. Loopback by default: this computer only. */
    host: env.HOST,
    trustProxy: env.TRUST_PROXY,
    clientOrigins: Object.freeze(origins),
    /** Origin used when building links in outgoing emails. */
    primaryClientOrigin: origins[0],
    warnings: Object.freeze(warnings),

    db: Object.freeze({
      url: env.DATABASE_URL,
      ssl: env.DATABASE_SSL,
      poolMax: env.DB_POOL_MAX,
      /** Statements slower than this are logged as warnings; 0 turns that off. */
      slowQueryMs: env.SLOW_QUERY_MS,
      autoMigrate: env.AUTO_MIGRATE,
    }),

    auth: Object.freeze({
      accessTokenSecret: env.ACCESS_TOKEN_SECRET,
      refreshTokenSecret: env.REFRESH_TOKEN_SECRET,
      accessTokenTtlMs: env.ACCESS_TOKEN_EXPIRES_IN,
      refreshTokenTtlMs: env.REFRESH_TOKEN_EXPIRES_IN,
      allowRegistration: env.ALLOW_REGISTRATION,
      bcryptRounds: isTest ? 4 : 12,
    }),

    business: Object.freeze({
      name: env.BUSINESS_NAME,
      timezone: env.BUSINESS_TIMEZONE,
    }),

    email: Object.freeze({
      host: env.EMAIL_HOST,
      port: env.EMAIL_PORT,
      secure: env.EMAIL_SECURE,
      user: env.EMAIL_USER,
      pass: env.EMAIL_PASS,
      from: env.EMAIL_FROM ?? (env.EMAIL_USER ? `${env.BUSINESS_NAME} <${env.EMAIL_USER}>` : undefined),
      isConfigured: Boolean(env.EMAIL_USER && env.EMAIL_PASS),
    }),

    ai: Object.freeze({
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ANTHROPIC_MODEL,
      baseUrl: env.ANTHROPIC_BASE_URL,
      isConfigured: Boolean(env.ANTHROPIC_API_KEY),
      schedulerEnabled: env.AI_SCHEDULER_ENABLED && !isTest,
      weatherEnabled: env.WEATHER_ENABLED && !isTest,
    }),

    demo: Object.freeze({
      liveSales: env.DEMO_LIVE_SALES && !isTest,
    }),

    log: Object.freeze({
      level: env.LOG_LEVEL ?? (isTest ? "silent" : isProduction ? "info" : "debug"),
      pretty: env.LOG_PRETTY ?? env.NODE_ENV === "development",
    }),
  });
}

export const config = load();
export default config;
