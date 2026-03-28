/**
 * File-based JSON persistence layer.
 * Stores collections as individual JSON files in data/db/
 * Thread-safe for single-process Node.js — uses synchronous I/O
 * to avoid race conditions without a database.
 *
 * Collections: staff, rosters, availabilityRequests, deliveryOrders
 * Settings: surcharges, gstConfig
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_DIR = resolve(__dirname, "db");

// Ensure db directory exists on module load
if (!existsSync(DB_DIR)) {
  mkdirSync(DB_DIR, { recursive: true });
}

/** @param {string} name collection name */
function collectionPath(name) {
  // Whitelist allowed collection names to prevent path traversal
  const allowed = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
  if (!allowed.test(name)) throw new Error(`Invalid collection name: ${name}`);
  return resolve(DB_DIR, `${name}.json`);
}

function settingPath(name) {
  const allowed = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
  if (!allowed.test(name)) throw new Error(`Invalid setting name: ${name}`);
  return resolve(DB_DIR, `setting_${name}.json`);
}

/** Read all items in a collection */
function readCol(name) {
  const file = collectionPath(name);
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }
}

/** Write entire collection */
function writeCol(name, data) {
  writeFileSync(collectionPath(name), JSON.stringify(data, null, 2), "utf8");
}

// ─── Collection CRUD ──────────────────────────────────────────────────────────

/** Returns all documents in a collection. */
export function getAll(collection) {
  return readCol(collection);
}

/** Returns a single document by id, or null. */
export function getById(collection, id) {
  return readCol(collection).find((item) => item.id === id) ?? null;
}

/**
 * Inserts a new document. Generates id + createdAt/updatedAt if not provided.
 * @returns {object} the inserted document
 */
export function insert(collection, item) {
  const items = readCol(collection);
  const now = new Date().toISOString();
  const doc = {
    id: item.id || randomUUID(),
    ...item,
    createdAt: item.createdAt || now,
    updatedAt: now,
  };
  items.push(doc);
  writeCol(collection, items);
  return doc;
}

/**
 * Updates a document by id (shallow merge). Sets updatedAt.
 * @returns {object|null} updated document or null if not found
 */
export function update(collection, id, updates) {
  const items = readCol(collection);
  const idx = items.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  items[idx] = { ...items[idx], ...updates, id, updatedAt: new Date().toISOString() };
  writeCol(collection, items);
  return items[idx];
}

/**
 * Soft deletes by setting active: false (preferred) or hard deletes.
 * @param {"soft"|"hard"} mode
 */
export function remove(collection, id, mode = "soft") {
  if (mode === "hard") {
    const items = readCol(collection).filter((item) => item.id !== id);
    writeCol(collection, items);
    return true;
  }
  return update(collection, id, { active: false }) !== null;
}

/**
 * Returns all documents matching a predicate function.
 * @param {function} predicate
 */
export function findWhere(collection, predicate) {
  return readCol(collection).filter(predicate);
}

/**
 * Returns the first document matching a predicate, or null.
 */
export function findOne(collection, predicate) {
  return readCol(collection).find(predicate) ?? null;
}

/**
 * Replace a full document (used for complex nested updates like roster shifts).
 */
export function replace(collection, id, newDoc) {
  const items = readCol(collection);
  const idx = items.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  items[idx] = { ...newDoc, id, updatedAt: newDoc.updatedAt ?? new Date().toISOString() };
  writeCol(collection, items);
  return items[idx];
}

// ─── Settings (single-document store) ─────────────────────────────────────────

/** Gets a named setting document. Returns defaultValue if not set. */
export function getSetting(name, defaultValue = null) {
  const file = settingPath(name);
  if (!existsSync(file)) return defaultValue;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return defaultValue;
  }
}

/** Saves a named setting document. */
export function setSetting(name, data) {
  writeFileSync(settingPath(name), JSON.stringify(data, null, 2), "utf8");
  return data;
}
