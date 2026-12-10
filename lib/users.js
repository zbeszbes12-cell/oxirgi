'use strict';
// Haridor / sotuvchi hisoblari va sessiyalari. Admin alohida (admins jadvali).
const { db, getSetting } = require('./db');
const U = require('./util');
const { httpError } = U;

const DAY = 86400_000;
const view = (u) => ({ id: u.id, role: u.role, name: u.name, phone: u.phone, shop: u.shop, telegram: u.tg_username || '', status: u.status, createdAt: u.created_at });

// Telegram username: "@ali_uz", "t.me/ali_uz" yoki "ali_uz" > "ali_uz". Bo'sh bo'lsa ruxsat (ixtiyoriy maydon).
function cleanTelegram(v, { required = false } = {}) {
  const t = String(v ?? '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^t\.me\//i, '').replace(/^@+/, '');
  if (!t) { if (required) throw httpError(400, 'validation', { field: 'telegram' }); return ''; }
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(t)) throw httpError(400, 'validation', { field: 'telegram' });
  return t;
}

function checkPassword(p) {
  p = String(p || '');
  if (p.length < 6 || p.length > 100) throw httpError(400, 'validation', { field: 'password' });
  return p;
}
function checkName(n, field = 'name') {
  n = String(n || '').trim();
  if (n.length < 2 || n.length > 80) throw httpError(400, 'validation', { field });
  return n;
}
function checkPhone(v) {
  const p = U.normalizePhone(v);
  if (!p) throw httpError(400, 'validation', { field: 'phone' });
  return p;
}

// Haridor o'zi ro'yxatdan o'tadi. Admin "tasdiqlash" rejimini yoqsa, hisob 'pending' bo'ladi.
function registerBuyer(b) {
  const name = checkName(b.name), phone = checkPhone(b.phone), pass = checkPassword(b.password);
  if (db.prepare('SELECT 1 FROM users WHERE phone=?').get(phone)) throw httpError(409, 'phone_taken');
  const status = getSetting('signup_mode') === 'approval' ? 'pending' : 'active';
  const r = db.prepare("INSERT INTO users(role,name,phone,pass_hash,shop,status,created_at) VALUES('buyer',?,?,?,'',?,?)")
    .run(name, phone, U.hashPassword(pass), status, Date.now());
  return db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid));
}
// Sotuvchini faqat admin qo'shadi.
function createSeller(b) {
  const name = checkName(b.name), phone = checkPhone(b.phone), pass = checkPassword(b.password);
  const shop = checkName(b.shop, 'shop');
  const tg = cleanTelegram(b.telegram);
  if (db.prepare('SELECT 1 FROM users WHERE phone=?').get(phone)) throw httpError(409, 'phone_taken');
  const r = db.prepare("INSERT INTO users(role,name,phone,pass_hash,shop,tg_username,status,created_at) VALUES('seller',?,?,?,?,?,'active',?)")
    .run(name, phone, U.hashPassword(pass), shop, tg, Date.now());
  return db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid));
}
// Savdogar o'z Telegram username'ini keyinroq ham kiritishi/almashtirishi mumkin.
function setTelegram(id, v) {
  const tg = cleanTelegram(v);
  db.prepare("UPDATE users SET tg_username=? WHERE id=? AND role='seller'").run(tg, id);
  return tg;
}
function authenticate(phoneRaw, password, role) {
  const phone = U.normalizePhone(phoneRaw);
  const u = phone ? db.prepare('SELECT * FROM users WHERE phone=?').get(phone) : null;
  const ok = u ? U.verifyPassword(String(password || ''), u.pass_hash) : (U.verifyPassword('x', 'scrypt$00$00'), false);
  if (!ok) throw httpError(401, 'bad_credentials');
  if (u.status === 'blocked') throw httpError(403, 'blocked');
  if (u.status === 'pending') throw httpError(403, 'pending');
  // Haridor tabidan sotuvchi kira olmaydi va aksincha (sotuvchi ikkala tabdan kira oladi)
  if (role === 'seller' && u.role !== 'seller') throw httpError(403, 'wrong_role');
  if (role === 'buyer' && u.role === 'seller') throw httpError(403, 'wrong_role_seller');
  return u;
}
function newSession(userId) {
  const t = U.token();
  db.prepare('DELETE FROM user_sessions WHERE expires<?').run(Date.now());
  db.prepare('INSERT INTO user_sessions(token,user_id,expires) VALUES(?,?,?)').run(t, userId, Date.now() + 14 * DAY);
  return t;
}
function userFrom(req) {
  const t = U.parseCookies(req).tq_user;
  if (!t) return null;
  const u = db.prepare(`SELECT u.*, s.token FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?`).get(t, Date.now());
  return u && u.status === 'active' ? u : null;
}
const dropSessions = (userId) => db.prepare('DELETE FROM user_sessions WHERE user_id=?').run(userId);

function listUsers() {
  return db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM products p WHERE p.seller_id=u.id) products,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) orders FROM users u ORDER BY u.id DESC`).all()
    .map((u) => ({ ...view(u), products: Number(u.products), orders: Number(u.orders) }));
}
function setStatus(id, status) {
  if (!['active', 'blocked', 'pending'].includes(status)) throw httpError(400, 'validation', { field: 'status' });
  const r = db.prepare('UPDATE users SET status=? WHERE id=?').run(status, id);
  if (!r.changes) throw httpError(404, 'not_found');
  if (status !== 'active') dropSessions(id);
}
function setPassword(id, password) {
  const r = db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(U.hashPassword(checkPassword(password)), id);
  if (!r.changes) throw httpError(404, 'not_found');
  dropSessions(id);
}

module.exports = { cleanTelegram, setTelegram, view, registerBuyer, createSeller, authenticate, newSession, userFrom, dropSessions, listUsers, setStatus, setPassword };
