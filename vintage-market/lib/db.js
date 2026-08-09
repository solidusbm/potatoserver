// Thin wrapper over node:sqlite. No ORM, no dependencies -- this has to run
// with `node server.js` on a laptop at a sales meeting with no wifi.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

export const DB_PATH = process.env.VM_DB || join(ROOT, 'data', 'market.db');

let db;

export function open() {
  if (db) return db;
  mkdirSync(dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(readFileSync(join(HERE, 'schema.sql'), 'utf8'));
  return db;
}

export function getDb() {
  return db || open();
}

// --- query helpers -------------------------------------------------------

// Positional params must be spread as individual arguments; named params go
// in as a single object. Normalising here keeps both call styles usable.
const args = params => (Array.isArray(params) ? params.map(coerce) : [normalize(params)]);

export function all(sql, params = {}) {
  return getDb().prepare(sql).all(...args(params));
}

export function get(sql, params = {}) {
  return getDb().prepare(sql).get(...args(params)) ?? null;
}

export function run(sql, params = {}) {
  return getDb().prepare(sql).run(...args(params));
}

export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (err) {
    try { d.exec('ROLLBACK'); } catch { /* already rolled back */ }
    throw err;
  }
}

// node:sqlite rejects booleans, undefined, and nested values outright. Callers
// build params from request bodies, so coerce here rather than at 40 call sites.
function normalize(params) {
  const out = {};
  for (const [k, v] of Object.entries(params)) out[k] = coerce(v);
  return out;
}

function coerce(v) {
  if (v === true) return 1;
  if (v === false) return 0;
  if (v === undefined) return null;
  return v;
}

// --- settings ------------------------------------------------------------

export function setting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

export function settingJson(key, fallback) {
  const raw = setting(key);
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export function setSetting(key, value) {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  run(
    `INSERT INTO settings (key, value) VALUES (:key, :value)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    { key, value: v }
  );
}

// --- audit ---------------------------------------------------------------

export function logEvent(itemId, event, detail = null, actor = 'system') {
  run(
    `INSERT INTO item_events (item_id, event, detail, actor)
     VALUES (:item_id, :event, :detail, :actor)`,
    { item_id: itemId, event, detail, actor }
  );
}
