'use strict';
const { DatabaseSync } = require('node:sqlite');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

fs.mkdirSync(path.dirname(cfg.dbPath), { recursive: true });
fs.mkdirSync(cfg.uploadDir, { recursive: true });
const db = new DatabaseSync(cfg.dbPath);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS categories(
  slug TEXT PRIMARY KEY, name_uz TEXT NOT NULL, name_ru TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'grid', tint TEXT NOT NULL DEFAULT '#E6EBFF', sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE NOT NULL, category TEXT NOT NULL REFERENCES categories(slug),
  brand TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '',
  name_uz TEXT NOT NULL, name_ru TEXT NOT NULL, short_uz TEXT NOT NULL DEFAULT '', short_ru TEXT NOT NULL DEFAULT '',
  benefits_uz TEXT NOT NULL DEFAULT '[]', benefits_ru TEXT NOT NULL DEFAULT '[]',
  specs_uz TEXT NOT NULL DEFAULT '[]', specs_ru TEXT NOT NULL DEFAULT '[]',
  colors TEXT NOT NULL DEFAULT '[]',
  price INTEGER NOT NULL CHECK(price>=0), old_price INTEGER NOT NULL DEFAULT 0, stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0),
  popularity INTEGER NOT NULL DEFAULT 0, is_new INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  icon TEXT NOT NULL DEFAULT 'phone', image TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT UNIQUE NOT NULL, status TEXT NOT NULL, payment_status TEXT NOT NULL,
  payment_method TEXT NOT NULL, customer_name TEXT NOT NULL, phone TEXT NOT NULL, region TEXT NOT NULL, address TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '', subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, delivery_fee INTEGER NOT NULL,
  total INTEGER NOT NULL, promo_code TEXT NOT NULL DEFAULT '', stock_reserved INTEGER NOT NULL DEFAULT 1,
  lang TEXT NOT NULL DEFAULT 'uz', created_at INTEGER NOT NULL,
  pay_token TEXT NOT NULL DEFAULT '', receipt_url TEXT NOT NULL DEFAULT '', receipt_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, qty INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id), provider TEXT NOT NULL,
  provider_tx_id TEXT NOT NULL, amount INTEGER NOT NULL, state INTEGER NOT NULL,
  create_time INTEGER NOT NULL, perform_time INTEGER NOT NULL DEFAULT 0, cancel_time INTEGER NOT NULL DEFAULT 0,
  reason INTEGER, extra TEXT NOT NULL DEFAULT '', UNIQUE(provider, provider_tx_id)
);
CREATE TABLE IF NOT EXISTS promos(
  code TEXT PRIMARY KEY, percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 90), min_total INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, expires_at INTEGER NOT NULL DEFAULT 0, uses_limit INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pages(
  slug TEXT PRIMARY KEY, title_uz TEXT NOT NULL, body_uz TEXT NOT NULL, title_ru TEXT NOT NULL, body_ru TEXT NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL CHECK(role IN ('buyer','seller')), name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL, shop TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','blocked','pending')), created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS user_sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pay_cards(
  id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL, holder TEXT NOT NULL DEFAULT '',
  bank TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category, active);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_cards_active ON pay_cards(active);
CREATE TABLE IF NOT EXISTS admin_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tg_id TEXT NOT NULL, tg_name TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL
);
`);

// eski bazalar uchun ustunlarni qo'shish
const addCol = (t, c, def) => { if (!db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
addCol('products', 'seller_id', 'INTEGER');
addCol('products', 'hidden', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_enabled', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_percent', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_months', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_monthly', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_total', 'INTEGER NOT NULL DEFAULT 0');
addCol('products', 'inst_note', "TEXT NOT NULL DEFAULT ''");
addCol('orders', 'user_id', 'INTEGER');
addCol('orders', 'pay_token', "TEXT NOT NULL DEFAULT ''");
addCol('orders', 'receipt_url', "TEXT NOT NULL DEFAULT ''");
addCol('orders', 'receipt_at', 'INTEGER NOT NULL DEFAULT 0');
addCol('orders', 'inst_months', 'INTEGER NOT NULL DEFAULT 0');
addCol('orders', 'inst_monthly', 'INTEGER NOT NULL DEFAULT 0');
addCol('orders', 'inst_total', 'INTEGER NOT NULL DEFAULT 0');
addCol('orders', 'jshshir', "TEXT NOT NULL DEFAULT ''");
addCol('users', 'tg_username', "TEXT NOT NULL DEFAULT ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id)');
// Botga /start bosgan har bir Telegram foydalanuvchi (username > chat_id). Bot faqat shunday odamga birinchi bo'lib xabar yubora oladi.
db.exec(`
CREATE TABLE IF NOT EXISTS tg_contacts(
  username TEXT PRIMARY KEY, chat_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS restock_requests(
  id INTEGER PRIMARY KEY AUTOINCREMENT, supplier TEXT NOT NULL, buyer TEXT NOT NULL, text TEXT NOT NULL,
  created_at INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_restock_supplier ON restock_requests(supplier, delivered);
`);

// Eski buyurtmalarga ham to'lov havolasi uchun token beramiz.
for (const o of db.prepare("SELECT id FROM orders WHERE pay_token='' OR pay_token IS NULL").all()) {
  db.prepare('UPDATE orders SET pay_token=? WHERE id=?').run(crypto.randomBytes(16).toString('hex'), o.id);
}

// Sotuvga chiqadigan mahsulot: faol, admin yashirmagan, sotuvchisi bloklanmagan
const LIVE = "active=1 AND hidden=0 AND (seller_id IS NULL OR seller_id IN (SELECT id FROM users WHERE status='active'))";

const DEFAULTS = { signup_mode: 'open', free_from: '100000', delivery_fee: '30000', order_ttl_min: '30', contact_phone: '', contact_telegram: '', contact_address: '', contact_hours: '' };
for (const [k, v] of Object.entries(DEFAULTS)) db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').run(k, v);

let depth = 0;
function tx(fn) {
  if (depth > 0) return fn(); // ichma-ich chaqiruv tashqi tranzaksiyaga qo'shiladi
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } throw e; }
  finally { depth--; }
}
const getSetting = (k) => db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value;
const settingInt = (k) => parseInt(getSetting(k) ?? DEFAULTS[k], 10);
const setSetting = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));

module.exports = { LIVE, db, tx, getSetting, settingInt, setSetting, DEFAULTS };
