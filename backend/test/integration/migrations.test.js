import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { closeDatabase, query, setupDatabase } from "../helpers/app.js";

const { migrationStatus, runMigrations } = await import("../../src/db/migrate.js");

before(setupDatabase);
after(closeDatabase);

describe("database migrations", () => {
  it("have all been applied, in file order", async () => {
    const files = (await readdir(new URL("../../src/db/migrations/", import.meta.url)))
      .filter((file) => file.endsWith(".sql"))
      .map((file) => file.replace(/\.sql$/, ""))
      .sort();

    const status = await migrationStatus();
    assert.deepEqual(
      status.map((migration) => migration.version),
      files,
    );
    for (const migration of status) assert.ok(migration.appliedAt, `${migration.version} is pending`);
  });

  it("are numbered without gaps or repeats", async () => {
    const numbers = (await migrationStatus()).map((migration) => Number(migration.version.slice(0, 3)));
    assert.deepEqual(
      numbers,
      numbers.map((_, index) => index + 1),
    );
  });

  it("do nothing when run again", async () => {
    assert.deepEqual(await runMigrations(), []);
  });

  it("record a checksum for every file", async () => {
    const { rows } = await query("SELECT checksum FROM schema_migrations");
    for (const row of rows) assert.match(row.checksum, /^[0-9a-f]{64}$/);
  });

  it("leave no table without a primary key", async () => {
    const { rows } = await query(
      `SELECT t.tablename
       FROM pg_tables t
       WHERE t.schemaname = 'public'
         AND NOT EXISTS (
           SELECT 1 FROM pg_constraint c
           WHERE c.conrelid = format('public.%I', t.tablename)::regclass AND c.contype = 'p'
         )`,
    );
    assert.deepEqual(rows, []);
  });
});
