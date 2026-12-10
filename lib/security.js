'use strict';
/**
 * Markaziy xavfsizlik moduli: rate-limit, IP ban, CSRF, TOTP 2FA,
 * fayl magic-byte, security log, Cloudflare IP.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db } = require('./db');
const U = require('./util');

/* ---------- jadval ---------- */
db.exec(`
CREATE TABLE IF NOT EXISTS security_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT 'info'
);
CREATE INDEX IF NOT EXISTS idx_sec_ts ON security_events(ts);
CREATE INDEX IF NOT EXISTS idx_sec_ip ON security_events(ip);
CREATE TABLE IF NOT EXISTS ip_blocks(
  ip TEXT PRIMARY KEY,
  until_ts INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT ''
);
`);
try { db.exec(`ALTER TABLE admins ADD COLUMN totp_secret TEXT NOT NULL DEFAULT ''`); } catch { /* bor */ }
try { db.exec(`ALTER TABLE admins ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0`); } catch { /* bor */ }

/* ---------- sozlamalar ---------- */
const MAX_LOG = 5000;
const BAN_THRESHOLD = 25;       // bir oynada shuncha fail → ban
const BAN_MS = 30 * 60_000;     // 30 daqiqa
const LOGIN_WINDOW = 15 * 60_000;

/* ---------- IP (Cloudflare + proxy) ---------- */
function clientIp(req, trustProxy, trustCf) {
  if (trustCf) {
    const cf = String(req.headers['cf-connecting-ip'] || '').trim();
    if (cf && /^[\d.a-f:]+$/i.test(cf)) return cf.slice(0, 64);
  }
  if (trustProxy) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff && /^[\d.a-f:]+$/i.test(xff)) return xff.slice(0, 64);
    const real = String(req.headers['x-real-ip'] || '').trim();
    if (real && /^[\d.a-f:]+$/i.test(real)) return real.slice(0, 64);
  }
  return String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '').slice(0, 64) || '0.0.0.0';
}

/* ---------- log ---------- */
function logEvent(ip, action, detail = '', level = 'info') {
  try {
    db.prepare('INSERT INTO security_events(ts,ip,action,detail,level) VALUES(?,?,?,?,?)')
      .run(Date.now(), String(ip || '').slice(0, 64), String(action).slice(0, 80), String(detail).slice(0, 500), level);
    const n = db.prepare('SELECT COUNT(*) n FROM security_events').get().n;
    if (n > MAX_LOG) {
      db.prepare('DELETE FROM security_events WHERE id IN (SELECT id FROM security_events ORDER BY id ASC LIMIT ?)').run(n - MAX_LOG);
    }
  } catch (e) { console.error('[sec-log]', e.message); }
  if (level === 'warn' || level === 'critical') {
    console.warn(`[security:${level}] ${action} ip=${ip} ${detail}`);
  }
}

function recentEvents(limit = 50) {
  return db.prepare('SELECT * FROM security_events ORDER BY id DESC LIMIT ?').all(Math.min(200, limit));
}

/* ---------- IP ban ---------- */
function isBlocked(ip) {
  const row = db.prepare('SELECT until_ts, reason FROM ip_blocks WHERE ip=?').get(ip);
  if (!row) return false;
  if (row.until_ts < Date.now()) {
    db.prepare('DELETE FROM ip_blocks WHERE ip=?').run(ip);
    return false;
  }
  return true;
}

function blockIp(ip, reason = 'abuse', ms = BAN_MS) {
  const until = Date.now() + ms;
  db.prepare('INSERT INTO ip_blocks(ip,until_ts,reason) VALUES(?,?,?) ON CONFLICT(ip) DO UPDATE SET until_ts=excluded.until_ts, reason=excluded.reason')
    .run(ip, until, String(reason).slice(0, 120));
  logEvent(ip, 'ip_blocked', reason, 'critical');
}

function clearBlock(ip) {
  db.prepare('DELETE FROM ip_blocks WHERE ip=?').run(ip);
}

/* ---------- kuchaytirilgan rate limit ---------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset <= now) {
    b = { n: 0, reset: now + windowMs, fails: 0 };
    buckets.set(key, b);
  }
  b.n += 1;
  return b.n <= max;
}
function noteFail(key, ip) {
  const b = buckets.get(key);
  if (b) b.fails = (b.fails || 0) + 1;
  const fails = (b && b.fails) || 1;
  if (fails >= BAN_THRESHOLD) blockIp(ip, 'too_many_failures');
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  try { db.prepare('DELETE FROM ip_blocks WHERE until_ts<?').run(now); } catch { /* */ }
}, 60_000).unref();

/* ---------- CSRF (double-submit cookie) ---------- */
const CSRF_COOKIE = 'tq_csrf';
const CSRF_TTL = 8 * 3600; // sekund

function issueCsrf() {
  return U.token(24);
}
function csrfCookieHeader(token, secure) {
  return `${CSRF_COOKIE}=${token}; Path=/; Max-Age=${CSRF_TTL}; SameSite=Strict${secure ? '; Secure' : ''}`;
}
function readCsrfCookie(req) {
  return U.parseCookies(req)[CSRF_COOKIE] || '';
}
function checkCsrf(req) {
  const cookie = readCsrfCookie(req);
  const header = String(req.headers['x-csrf-token'] || '').trim();
  if (!cookie || !header || cookie.length < 16) return false;
  return U.safeEqual(cookie, header);
}

/** Payment webhook va o'qish so'rovlari uchun CSRF talab qilinmaydi */
const CSRF_EXEMPT = new Set([
  '/api/payments/payme',
  '/api/payments/click',
  '/api/telegram/webhook',
]);

function needsCsrf(method, pathname) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return false;
  if (!pathname.startsWith('/api/')) return false;
  if (CSRF_EXEMPT.has(pathname)) return false;
  // login/register: hali cookie yo'q — alohida rate-limit yetarli
  if (pathname === '/api/auth/login' || pathname === '/api/auth/register' || pathname === '/api/admin/login') return false;
  return true;
}

/* ---------- TOTP 2FA (RFC 6238, pure crypto) ---------- */
function base32Encode(buf) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    const idx = alphabet.indexOf(c);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totpCode(secretB32, step = 30, digits = 6, at = Date.now()) {
  const key = base32Decode(secretB32);
  const counter = Math.floor(at / 1000 / step);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter & 0xffffffff, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = ((hmac[offset] & 0x7f) << 24 | hmac[offset + 1] << 16 | hmac[offset + 2] << 8 | hmac[offset + 3]) % (10 ** digits);
  return String(code).padStart(digits, '0');
}
function verifyTotp(secretB32, code, window = 1) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return false;
  const now = Date.now();
  for (let w = -window; w <= window; w++) {
    if (U.safeEqual(totpCode(secretB32, 30, 6, now + w * 30_000), c)) return true;
  }
  return false;
}
function newTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}
function totpUri(email, secret, issuer = 'Texnoqurilma') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/* ---------- Fayl magic-byte tekshiruvi ---------- */
const MAGIC = [
  { ext: '.png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { ext: '.jpg', bytes: [0xff, 0xd8, 0xff] },
  { ext: '.jpeg', bytes: [0xff, 0xd8, 0xff] },
  { ext: '.webp', test: (b) => b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
  { ext: '.pdf', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
];
function detectSafeImage(buf, claimedExt) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const ext = String(claimedExt || '').toLowerCase();
  for (const m of MAGIC) {
    if (m.ext !== ext && !(ext === '.jpeg' && m.ext === '.jpg') && !(ext === '.jpg' && m.ext === '.jpeg')) {
      // allow matching any known image type by content
    }
    let ok = false;
    if (m.test) ok = m.test(buf);
    else ok = m.bytes.every((v, i) => buf[i] === v);
    if (ok) {
      // claimed ext must match detected family
      if (m.ext === '.pdf') return ext === '.pdf' ? '.pdf' : null;
      if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || !ext) {
        if (m.ext === '.jpg' || m.ext === '.jpeg') return '.jpg';
        return m.ext;
      }
    }
  }
  return null;
}

/* ---------- Backup ---------- */
function backupDatabase(dbPath, backupDir) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, `shop-${stamp}.db`);
  // WAL rejimida barcha tranzaksiyalar nusxaga tushishi uchun VACUUM INTO ishlatamiz
  try {
    const escaped = dest.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
  } catch {
    fs.copyFileSync(dbPath, dest);
  }
  // eski backuplarni tozalash (7 tadan ortiq)
  const files = fs.readdirSync(backupDir).filter((f) => f.startsWith('shop-') && f.endsWith('.db')).sort();
  while (files.length > 7) {
    const old = files.shift();
    try { fs.unlinkSync(path.join(backupDir, old)); } catch { /* */ }
  }
  logEvent('system', 'backup_ok', dest, 'info');
  return dest;
}

/* ---------- Login himoya yordamchisi ---------- */
function assertNotBlocked(ip) {
  if (isBlocked(ip)) {
    logEvent(ip, 'blocked_request', '', 'warn');
    throw U.httpError(429, 'rate_limited');
  }
}

function guardLogin(ip, kind) {
  assertNotBlocked(ip);
  const key = `login:${kind}:${ip}`;
  if (!rateLimit(key, 8, LOGIN_WINDOW)) {
    noteFail(key, ip);
    logEvent(ip, 'login_rate', kind, 'warn');
    throw U.httpError(429, 'rate_limited');
  }
  return key;
}

function loginFailed(key, ip, kind) {
  noteFail(key, ip);
  logEvent(ip, 'login_fail', kind, 'warn');
}

function loginOk(ip, kind) {
  logEvent(ip, 'login_ok', kind, 'info');
}

module.exports = {
  clientIp,
  logEvent,
  recentEvents,
  isBlocked,
  blockIp,
  clearBlock,
  rateLimit,
  noteFail,
  issueCsrf,
  csrfCookieHeader,
  readCsrfCookie,
  checkCsrf,
  needsCsrf,
  CSRF_COOKIE,
  totpCode,
  verifyTotp,
  newTotpSecret,
  totpUri,
  detectSafeImage,
  backupDatabase,
  assertNotBlocked,
  guardLogin,
  loginFailed,
  loginOk,
};
