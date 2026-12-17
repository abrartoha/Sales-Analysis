/**
 * Test environment. Imported first by every test file, before any application
 * module, so configuration is validated against these values.
 *
 * Tests run against their own database: the development database's name with
 * `_test` appended (or TEST_DATABASE_URL). Secrets are generated per run.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function developmentDatabaseUrl() {
  const envPath = path.join(backendRoot, ".env");
  if (!existsSync(envPath)) return "postgresql://localhost:5432/insightbrew";
  return dotenv.parse(readFileSync(envPath)).DATABASE_URL ?? "postgresql://localhost:5432/insightbrew";
}

function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(developmentDatabaseUrl());
  url.pathname = `${url.pathname.replace(/_test$/, "")}_test`;
  return url.toString();
}

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = testDatabaseUrl();
process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString("base64url");
process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString("base64url");
process.env.CLIENT_ORIGIN = "http://localhost:5173";
process.env.BUSINESS_TIMEZONE = "Australia/Melbourne";
process.env.ALLOW_REGISTRATION = "false";
process.env.LOG_LEVEL = "silent";
// The assistant and email must never reach a real service from a test.
process.env.ANTHROPIC_API_KEY = "";
process.env.EMAIL_USER = "";
process.env.EMAIL_PASS = "";

export const TEST_ORIGIN = process.env.CLIENT_ORIGIN;
