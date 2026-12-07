import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = join(here, '..');
export const SITE_ROOT = join(SERVER_ROOT, '..');

const DB_PATH = process.env.TEMPE_DB || join(SERVER_ROOT, 'data', 'tempe.db');
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT    NOT NULL UNIQUE,
  name        TEXT    NOT NULL,
  size        TEXT    NOT NULL DEFAULT '',
  wrap        TEXT    NOT NULL DEFAULT '',
  price       INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  unit        TEXT    NOT NULL DEFAULT 'papan',
  stock       INTEGER NOT NULL DEFAULT 0,
  badge       TEXT,
  note        TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT    NOT NULL UNIQUE,
  customer_name  TEXT    NOT NULL,
  phone          TEXT    NOT NULL,
  address        TEXT,
  note           TEXT,
  delivery_date  TEXT,
  pickup         INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'baru',
  total          INTEGER NOT NULL DEFAULT 0,
  stock_reserved INTEGER NOT NULL DEFAULT 1,
  source         TEXT    NOT NULL DEFAULT 'web',
  created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id  INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER,
  slug      TEXT    NOT NULL,
  name      TEXT    NOT NULL,
  price     INTEGER NOT NULL,
  qty       INTEGER NOT NULL,
  subtotal  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS admin_users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  last_login    TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_items_order    ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user  ON sessions(user_id);
`;

db.exec(SCHEMA);

/** Jalankan fn di dalam transaksi, rollback kalau error. */
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }
}

const DEFAULT_PRODUCTS = [
  ['tempe-jumbo', 'Tempe Jumbo', 'Besar', 'Plastik', 8000, 'papan', 20, '★ Best Seller', 'Paling laris', 1],
  ['tempe-sedang-plastik', 'Tempe Sedang Plastik', 'Sedang', 'Plastik', 6000, 'papan', 30, null, 'Favorit harian', 2],
  ['tempe-kecil-plastik', 'Tempe Kecil Plastik', 'Kecil', 'Plastik', 4000, 'papan', 30, null, 'Porsi praktis', 3],
  ['tempe-sedang-daun', 'Tempe Sedang Daun', 'Sedang', 'Daun', 7000, 'papan', 25, null, 'Bungkus daun', 4],
  ['tempe-kecil-daun', 'Tempe Kecil Daun', 'Kecil', 'Daun', 5000, 'papan', 25, null, 'Hemat', 5],
];

const DEFAULT_SETTINGS = {
  business_name: 'Tempe DD',
  tagline: 'Sejak Dapur Kami',
  wa_number: '6281234567890',
  email: 'email@tempedd.id',
  address: 'Alamat lengkap — ganti di panel admin',
  hours: 'Setiap hari, 06.00 – 18.00',
  order_open: '1',
  min_order: '0',
  delivery_note: 'Antar area sekitar produsen, pesan sebelum 15.00 untuk kirim besok pagi.',
  shipping_fee: '0',
  announcement: '',
};

/** Isi data awal kalau database masih kosong. Aman dipanggil berulang. */
export function seedIfEmpty() {
  const productCount = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (productCount === 0) {
    const insert = db.prepare(`
      INSERT INTO products (slug, name, size, wrap, price, unit, stock, badge, note, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    tx(() => {
      for (const row of DEFAULT_PRODUCTS) insert.run(...row);
    });
  }

  const setStmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING');
  tx(() => {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) setStmt.run(key, value);
  });
}

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now','localtime'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, String(value ?? ''));
}

export function dbPath() {
  return DB_PATH;
}