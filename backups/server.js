'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./lib/config');
const { db, tx, getSetting, setSetting, settingInt, LIVE } = require('./lib/db');
const U = require('./lib/util');
const { listProducts, publicConfig, adminProduct, parse, linkLocalImages } = require('./lib/catalog');
const O = require('./lib/orders');
const Pg = require('./lib/pages');
const Site = require('./lib/site');
const Us = require('./lib/users');
const RS = require('./lib/restock');
const P = require('./lib/payments');
const QR = require('./lib/qrcode');
const { GEMINI_MODELS, resolveModel } = require('./lib/gemini');
const { productChat } = require('./lib/product-ai');
const { findProductImage } = require('./lib/web-image');
const { notify, orderText, contactText, notifyReceipt } = require('./lib/telegram');
require('./lib/seed').init();

const { json, send, httpError } = U;
const ICONS = ['phone', 'plug', 'headphones', 'watch', 'house', 'mouse', 'gamepad', 'cam', 'battery', 'grid'];

const clientIp = (req) => (cfg.trustProxy && req.headers['x-forwarded-for']
  ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';

/* ---------- admin sessiya ---------- */
function adminFrom(req) {
  const t = U.parseCookies(req).tq_admin;
  if (!t) return null;
  const s = db.prepare('SELECT s.token, a.id, a.email FROM sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token=? AND s.expires>?').get(t, Date.now());
  return s || null;
}
function checkOrigin(req) {
  if (['GET', 'HEAD'].includes(req.method)) return;
  // CSRF: so'rov faqat o'z saytimizdan kelishi kerak
  const origin = req.headers.origin;
  if (origin && origin !== cfg.baseUrl && new URL(origin).host !== req.headers.host) throw httpError(403, 'bad_origin');
}
function requireAdmin(req) {
  const a = adminFrom(req);
  if (!a) throw httpError(401, 'unauthorized');
  checkOrigin(req);
  return a;
}
function requireUser(req) {
  const u = Us.userFrom(req);
  if (!u) throw httpError(401, 'unauthorized');
  checkOrigin(req);
  return u;
}
function requireSeller(req) {
  const u = requireUser(req);
  if (u.role !== 'seller') throw httpError(403, 'forbidden');
  return u;
}
const cookieAttrs = () => `Path=/; HttpOnly; SameSite=Strict${cfg.secureCookies ? '; Secure' : ''}`;
const userCookieAttrs = () => `Path=/; HttpOnly; SameSite=Lax${cfg.secureCookies ? '; Secure' : ''}`;

/* ---------- kiritish tekshiruvlari ---------- */
const int = (v, min, max, def) => {
  const n = v === undefined || v === '' ? def : Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw httpError(400, 'validation', { field: 'number' });
  return n;
};
const str = (v, max, required = false) => {
  const s = String(v ?? '').trim();
  if ((required && !s) || s.length > max) throw httpError(400, 'validation', { field: 'text' });
  return s;
};
const strList = (v, maxItems, maxLen) => {
  if (!Array.isArray(v) || v.length > maxItems) throw httpError(400, 'validation', { field: 'list' });
  return v.map((x) => str(x, maxLen)).filter(Boolean);
};
const pairList = (v) => {
  if (!Array.isArray(v) || v.length > 30) throw httpError(400, 'validation', { field: 'specs' });
  return v.map((x) => [str(x && x[0], 80), str(x && x[1], 160)]).filter((x) => x[0] && x[1]);
};
const slugify = (s) => s.toLowerCase().replace(/[ʻ'’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'mahsulot';

function productInput(b, isNew, role = 'admin') {
  const category = str(b.category, 40, true);
  if (!db.prepare('SELECT 1 FROM categories WHERE slug=?').get(category)) throw httpError(400, 'validation', { field: 'category' });
  const colors = Array.isArray(b.colors) ? b.colors.slice(0, 12).map((c) => ({ uz: str(c && c.uz, 30), ru: str(c && c.ru, 30) })).filter((c) => c.uz && c.ru) : [];
  const image = str(b.image, 200);
  if (image && !/^\/(uploads|images)\/[\w.\-]+$/i.test(image)) throw httpError(400, 'validation', { field: 'image' });
  const price = int(b.price, 0, 1_000_000_000);
  const instEnabled = b.inst_enabled === true || b.inst_enabled === 1 || b.inst_enabled === '1';
  const instPercent = int(b.inst_percent, 0, 200, 0);
  const instMonths = int(b.inst_months, 0, 60, 0);
  const inst = instEnabled && instMonths > 0
    ? (() => {
      const total = Math.round(price * (100 + instPercent) / 100);
      const monthly = Math.ceil(total / instMonths);
      return { inst_enabled: 1, inst_percent: instPercent, inst_months: instMonths, inst_monthly: monthly, inst_total: total, inst_note: str(b.inst_note, 500) };
    })()
    : { inst_enabled: 0, inst_percent: 0, inst_months: 0, inst_monthly: 0, inst_total: 0, inst_note: '' };
  const out = {
    category, brand: str(b.brand, 60), sku: str(b.sku, 60),
    name_uz: str(b.name_uz, 160, true), name_ru: str(b.name_ru, 160, true),
    short_uz: str(b.short_uz, 300), short_ru: str(b.short_ru, 300),
    benefits_uz: JSON.stringify(strList(b.benefits_uz ?? [], 8, 160)), benefits_ru: JSON.stringify(strList(b.benefits_ru ?? [], 8, 160)),
    specs_uz: JSON.stringify(pairList(b.specs_uz ?? [])), specs_ru: JSON.stringify(pairList(b.specs_ru ?? [])),
    colors: JSON.stringify(colors),
    price, old_price: int(b.old_price, 0, 1_000_000_000, 0), stock: int(b.stock, 0, 1_000_000),
    popularity: int(b.popularity, 0, 1000, 0), is_new: b.is_new ? 1 : 0, active: b.active === false || b.active === 0 ? 0 : 1,
    icon: ICONS.includes(b.icon) ? b.icon : 'phone', image,
    ...inst,
  };
  if (out.old_price && out.old_price <= out.price) out.old_price = 0;
  if (role === 'seller') delete out.popularity; else out.hidden = b.hidden ? 1 : 0;
  if (isNew) {
    let base = slugify(str(b.slug || b.name_uz, 120, true)), slug = base, n = 2;
    while (db.prepare('SELECT 1 FROM products WHERE slug=?').get(slug)) slug = `${base}-${n++}`;
    out.slug = slug;
  }
  return out;
}

/* ---------- API ---------- */
const routes = []; // [method, regex, handler]
const route = (method, pattern, handler) => routes.push([method, new RegExp('^' + pattern + '$'), handler]);

route('GET', '/healthz', async () => ({ status: 200, body: { ok: true } }));
route('GET', '/api/config', async () => ({ status: 200, body: publicConfig() }));
route('GET', '/api/products', async (req) => { requireUser(req); return { status: 200, body: listProducts() }; });

// Ommaviy aloqa formasi: xabar to'g'ridan-to'g'ri Telegram botga yuboriladi.
route('POST', '/api/contact', async (req, res, m, ip) => {
  checkOrigin(req);
  if (!U.rateLimit('contact:' + ip, 6, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req, 16 * 1024);
  // Honeypot: botlar to'ldiradigan yashirin maydon. Haqiqiy foydalanuvchi uni ko'rmaydi.
  if (String(b.website || '').trim()) return { status: 200, body: { ok: true, delivered: false } };
  const firstName = str(b.firstName, 60, true);
  const lastName = str(b.lastName, 60, true);
  const nameRe = /^[\p{L}][\p{L}\s'’ʻ.-]{1,59}$/u;
  if (!nameRe.test(firstName) || !nameRe.test(lastName)) throw httpError(400, 'validation', { field: 'name' });
  const phone = U.normalizePhone(b.phone);
  if (!phone) throw httpError(400, 'validation', { field: 'phone' });
  const telegram = str(b.telegram, 80).replace(/^https?:\/\/t\.me\//i, '').replace(/^@+/, '');
  if (telegram && !/^[A-Za-z0-9_]{4,32}$/.test(telegram)) throw httpError(400, 'validation', { field: 'telegram' });
  const message = str(b.message, 1200);
  const time = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'medium', timeStyle: 'short' });
  const delivered = await notify(contactText({ firstName, lastName, phone, telegram, message, time }));
  if (!delivered && cfg.telegram.token && cfg.telegram.chatId) throw httpError(502, 'delivery_failed');
  return { status: 200, body: { ok: true, delivered } };
});

route('GET', '/api/pages/([a-z]+)', async (req, res, m) => {
  const pg = Pg.SLUGS.includes(m[1]) ? Pg.getPage(m[1]) : null;
  if (!pg) throw httpError(404, 'not_found');
  return { status: 200, body: { slug: pg.slug, title: pg.title, body: pg.body } };
});

/* ---------- alohida ma'lumot sahifalari (server render, haqiqiy HTML) ---------- */
function pageLang(req, url) {
  const q = String(url.searchParams.get('lang') || '').toLowerCase();
  if (q === 'uz' || q === 'ru') return q;
  const c = U.parseCookies(req).tq_lang;
  if (c === 'uz' || c === 'ru') return c;
  return String(req.headers['accept-language'] || '').trim().toLowerCase().startsWith('ru') ? 'ru' : 'uz';
}
route('GET', '/(delivery|payment|warranty|about|contacts)', async (req, res, m, ip, url) => {
  const lang = pageLang(req, url);
  const html = Site.renderInfoPage(m[1], lang, publicConfig());
  if (!html) throw httpError(404, 'not_found');
  const headers = { 'Cache-Control': 'no-cache' };
  if (url.searchParams.has('lang')) headers['Set-Cookie'] = `tq_lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
  return { status: 200, html, headers };
});

route('GET', '/robots.txt', async () => ({
  status: 200,
  html: `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /seller\nSitemap: ${cfg.baseUrl}/sitemap.xml\n`,
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
}));
route('GET', '/sitemap.xml', async () => {
  const urls = ['/', '/catalog', ...Pg.SLUGS.map((s) => '/' + s)];
  const products = db.prepare(`SELECT slug FROM products WHERE ${LIVE}`).all().map((p) => '/product/' + p.slug);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    [...urls, ...products].map((u) => `  <url><loc>${U.escHtml(cfg.baseUrl + u)}</loc></url>`).join('\n') + '\n</urlset>';
  return { status: 200, html: xml, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } };
});

route('POST', '/api/promo', async (req, res, m, ip) => {
  requireUser(req);
  if (!U.rateLimit('promo:' + ip, 20, 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req);
  const subtotal = int(b.subtotal, 0, 1_000_000_000, 0);
  const p = O.validatePromo(String(b.code || ''), subtotal);
  if (!p) throw httpError(404, 'promo_invalid');
  return { status: 200, body: { code: p.code, percent: p.percent } };
});

route('POST', '/api/orders', async (req, res, m, ip) => {
  const user = requireUser(req);
  if (!U.rateLimit('order:' + ip, 10, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const order = O.createOrder(await U.readJson(req), user.id);
  let payUrl = '', receiptUrl = '';
  if (order.payment_method === 'cod' || order.payment_method === 'installment') {
    // Kelganda to'lash / bo'lib to'lash: chek sahifasi
    receiptUrl = `${payOrigin(req)}/receipt?order=${encodeURIComponent(order.number)}&t=${encodeURIComponent(order.pay_token)}`;
  } else {
    try { payUrl = P.paymentUrl(order); }
    catch (e) { O.cancelOrder(order.id, '(to\'lov sozlanmagan)'); throw e; }
  }
  notify(orderText(order, O.getOrderItems(order.id), '🛒 Yangi buyurtma'));
  return { status: 201, body: { number: order.number, total: order.total, payUrl, receiptUrl, paymentMethod: order.payment_method } };
});

route('GET', '/api/my/orders', async (req) => {
  const user = requireUser(req);
  return { status: 200, body: O.listForUser(user.id) };
});

route('GET', '/api/orders/(TQ-\\d{6})', async (req, res, m, ip, url) => {
  if (!U.rateLimit('status:' + ip, 30, 60_000)) throw httpError(429, 'rate_limited');
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(m[1]);
  const phone = U.normalizePhone(url.searchParams.get('phone'));
  if (!o || !phone || o.phone !== phone) throw httpError(404, 'not_found');
  return { status: 200, body: O.publicStatus(o) };
});

route('POST', '/api/payments/payme', async (req) => {
  const raw = await U.readBody(req, 200 * 1024);
  return { status: 200, body: P.handlePayme(req, raw) };
});
route('POST', '/api/payments/click', async (req) => {
  const raw = (await U.readBody(req, 100 * 1024)).toString('utf8');
  let f;
  if ((req.headers['content-type'] || '').includes('json')) { try { f = JSON.parse(raw); } catch { f = {}; } }
  else f = Object.fromEntries(new URLSearchParams(raw));
  return { status: 200, body: P.handleClick(f) };
});

/* ---------- to'lov sahifasi: admin kartasi + QR + chek ---------- */
function payOrigin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return cfg.baseUrl;
  const proto = String(req.headers['x-forwarded-proto'] || (cfg.baseUrl.startsWith('https:') ? 'https' : 'http')).split(',')[0].trim();
  return `${proto}://${host}`;
}
const payMoney = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const cardDigits = (s) => String(s || '').replace(/\D/g, '');
const cardFmt = (s) => cardDigits(s).replace(/(\d{4})(?=\d)/g, '$1 ');
const activeCard = () => db.prepare('SELECT * FROM pay_cards WHERE active=1 ORDER BY id DESC LIMIT 1').get();
const PAY_APPS = [
  { key: 'payme', name: 'Payme', note: 'Payme ilovasi orqali' },
  { key: 'click', name: 'Click', note: 'Click ilovasi orqali' },
  { key: 'uzum', name: 'Uzum Bank', note: 'Uzum ilovasi orqali' },
  { key: 'humo', name: 'Humo', note: 'Humo ilovasi orqali' },
  { key: 'paynet', name: 'Paynet', note: 'Paynet ilovasi orqali' },
  { key: 'bank', name: 'Boshqa bank ilovasi', note: 'Istalgan bank ilovasi orqali' },
];

// Admin qo'shgan karta, skanerlanadigan QR va chek yuklash formasi.
function paymentPage(order, provider, origin) {
  const e = U.escHtml;
  const items = O.getOrderItems(order.id);
  const paid = order.payment_status === 'PAID';
  const cancelled = order.status === 'CANCELLED';
  const inst = order.inst_months > 0 ? { months: order.inst_months, monthly: order.inst_monthly, total: order.inst_total || order.total } : null;
  const card = activeCard();
  const qrUrl = `${origin}/pay?order=${encodeURIComponent(order.number)}&t=${encodeURIComponent(order.pay_token)}`;
  const qr = QR(0, 'M');
  qr.addData(qrUrl);
  qr.make();
  const qrSvg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  const title = paid ? "To'lov tasdiqlangan" : cancelled ? 'Buyurtma bekor qilindi' : inst ? "Bo'lib to'lash" : 'Buyurtmani to\'lash';
  const chosen = PAY_APPS.find((a) => a.key === provider);
  const summary = `<section class="pay-card">
      <p class="pay-eyebrow">Buyurtma</p>
      <h1 class="pay-number">${e(order.number)}</h1>
      <p class="pay-sum">${payMoney(order.total)}</p>
      ${inst ? `<p class="pay-hint" style="margin:6px 0 0"><b>Bo'lib to'lash:</b> ${inst.months} oy · oyiga ${payMoney(inst.monthly)} · jami ${payMoney(inst.total)}</p>` : ''}
      <ul class="pay-items">
        ${items.map((i) => `<li><span>${e(i.name)}${i.color ? ` <em>${e(i.color)}</em>` : ''} ×${i.qty}</span><b>${payMoney(i.price * i.qty)}</b></li>`).join('')}
      </ul>
      <p class="pay-addr"><span aria-hidden="true">📍</span>${e(order.region)}, ${e(order.address)}</p>
    </section>`;
  const cardBox = card
    ? `<div class="bankcard" aria-label="To'lov kartasi ${e(cardFmt(card.number))}">
        <span class="bankcard__grid" aria-hidden="true"></span>
        <span class="bankcard__scan" aria-hidden="true"></span>
        <div class="bankcard__top">
          <span class="bankcard__eye" aria-hidden="true"><i></i></span>
          <span class="bankcard__brand"><b>T-800</b><span>Endoskeleton</span></span>
          <span class="bankcard__bank">${e(card.bank || 'Bank kartasi')}</span>
        </div>
        <div class="bankcard__mid">
          <span class="bankcard__chip" aria-hidden="true"></span>
          <p class="bankcard__num">${e(cardFmt(card.number))}</p>
        </div>
        <div class="bankcard__bottom">
          <span class="bankcard__holder"><small>Karta egasi</small>${e(card.holder)}</span>
          <button class="bankcard__copy" type="button" data-act="copyCard" data-card="${e(cardDigits(card.number))}">Nusxalash</button>
        </div>
      </div>
      <div class="pay-qr">
        <div class="pay-qr__code">${qrSvg}</div>
        <p>Telefon kamerasi bilan skanerlang — shu sahifa ochiladi va karta ko'rinadi. O'tkazmani istalgan bank ilovasi orqali qiling.</p>
      </div>`
    : `<div class="pay-alert"><b>To'lov kartasi hali qo'shilmagan.</b> Admin panelda «Kartalar» bo'limidan karta qo'shilgach, sahifani yangilang yoki <a href="/contacts">biz bilan bog'laning</a>.</div>`;

  let body;
  if (paid) {
    body = `${summary}<section class="pay-done">
        <div class="pay-done__badge" aria-hidden="true">✓</div>
        <h1>${title}</h1>
        <p>Buyurtma <b>${e(order.number)}</b> qabul qilindi. Chek Telegram orqali adminga yuborilgan. Holatini «Buyurtmalarim» bo'limida kuzatib boring.</p>
        <div class="pay-done__actions">
          <a class="pay-btn" href="/orders">Buyurtmalarim</a>
          <a class="pay-btn pay-btn--ghost" href="/catalog">Katalogga qaytish</a>
        </div>
      </section>`;
  } else if (cancelled) {
    body = `${summary}<section class="pay-done">
        <div class="pay-done__badge pay-done__badge--bad" aria-hidden="true">×</div>
        <h1>${title}</h1>
        <p>Bu buyurtma bekor qilingan. Yangi buyurtma berish uchun katalogga qayting.</p>
        <div class="pay-done__actions"><a class="pay-btn" href="/catalog">Katalogga o'tish</a></div>
      </section>`;
  } else {
    const flow = card ? `<section class="pay-card pay-flow">
      <div class="pay-warn" role="note">
        <b>⚠️ Diqqat: Alif = 0.</b> Alif ilovasi orqali o'tkazma qabul qilinmaydi. Iltimos, Alifdan foydalanmang — boshqa istalgan ilova orqali to'lang.
      </div>
      <div class="pay-flow__head"><span class="pay-step">1</span><h2 class="pay-h2">Qaysi ilova orqali o'tkazdingiz?</h2></div>
      <div class="providers" role="group" aria-label="To'lov ilovasi">
        ${PAY_APPS.map((a) => `<button type="button" class="provider" data-provider="${a.key}" aria-pressed="${provider === a.key}"><b>${a.name}</b><span>${a.note}</span></button>`).join('')}
        <button type="button" class="provider provider--off" disabled aria-disabled="true" title="Alif orqali o'tkazma qabul qilinmaydi"><b>Alif <span class="provider__zero">0</span></b><span>O'tkazib bo'lmaydi</span></button>
      </div>
      <p class="pay-hint" id="providerHint">${chosen ? `${chosen.name} tanlandi.` : "O'tkazma qilgan ilovani tanlang (ixtiyoriy)."}</p>

      <div class="pay-flow__head"><span class="pay-step">2</span><h2 class="pay-h2">To'lov chekini yuklang</h2></div>
      <label class="upload" for="receiptInput">
        <input type="file" id="receiptInput" accept="image/png,image/jpeg,image/webp,application/pdf">
        <span class="upload__icon" aria-hidden="true">＋</span>
        <span class="upload__text"><b>Chekni tanlang</b><small>PNG, JPG, WEBP yoki PDF · 5 MB gacha</small></span>
      </label>
      <div class="receipt" id="receiptPreview" ${order.receipt_url ? '' : 'hidden'}>
        ${order.receipt_url ? `<b>Yuklangan chek:</b> <a href="${e(order.receipt_url)}" target="_blank" rel="noopener">ko'rish</a>` : ''}
      </div>
      <p class="pay-msg" id="payMsg" role="alert"></p>
      <button type="button" class="pay-btn" id="confirmBtn" ${order.receipt_url ? '' : 'disabled'}>Buyurtmani tasdiqlash</button>
      <p class="pay-fine">Tasdiqlaganingizdan so'ng chek, buyurtma mahsulotlari va yetkazish manzili Telegram orqali adminga yuboriladi.</p>
    </section>` : '';
    body = `<div class="pay-grid">
      ${summary}
      <section class="pay-card">
        <h2 class="pay-h2">To'lov kartasi</h2>
        <p class="pay-hint">Quyidagi kartaga <b>${payMoney(order.total)}</b> o'tkazing. O'tkazma uchun istalgan bank ilovasidan foydalanishingiz mumkin.</p>
        ${cardBox}
      </section>
    </div>
    ${flow}`;
  }

  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#04060c">
<title>${e(title)} · ${e(order.number)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700&family=Unbounded:wght@500;600;700&display=swap&subset=cyrillic,latin" rel="stylesheet">
<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/pay.css"></head>
<body class="paypage"><div class="bgfx" aria-hidden="true"></div>
<div class="pay-root" id="pay" data-order="${e(order.number)}" data-token="${e(order.pay_token)}" data-provider="${e(provider)}" data-receipt="${e(order.receipt_url || '')}" data-card="${e(card ? cardDigits(card.number) : '')}">
  <header class="pay-head"><div class="pay-wrap">
    <a class="logo" href="/" aria-label="Texnoqurilma"><i></i><span>Texno<b>qurilma</b></span></a>
    <span class="pay-tag">${inst ? "BO'LIB TO'LASH" : "KARTA ORQALI TO'LOV"}</span>
  </div></header>
  <main class="pay-wrap pay-main">${body}</main>
  <footer class="pay-foot"><div class="pay-wrap">Savollar bo'lsa: <a href="/contacts">bog'lanish</a> · Alif qabul qilinmaydi.</div></footer>
</div>
<script src="/pay.js" defer></script></body></html>`;
}

async function payPage(req, res, m, ip, url) {
  const number = String(url.searchParams.get('order') || '');
  const token = String(url.searchParams.get('t') || '');
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(number);
  if (!o || !o.pay_token || !token || !U.safeEqual(o.pay_token, token)) throw httpError(404, 'not_found');
  if (o.payment_method === 'cod') {
    return { status: 303, html: '', headers: { Location: `/receipt?order=${encodeURIComponent(o.number)}&t=${encodeURIComponent(o.pay_token)}` } };
  }
  const p = String(url.searchParams.get('provider') || '');
  const provider = P.CARD_PROVIDERS.includes(p) ? p : '';
  return { status: 200, html: paymentPage(o, provider, payOrigin(req)), headers: { 'Cache-Control': 'no-store' } };
}
route('GET', '/pay', payPage);
route('GET', '/pay/test', payPage);

/* ---------- kelganda to'lash cheki (chop etiladigan hujjat) ---------- */
function receiptPage(order, origin) {
  const e = U.escHtml;
  const items = O.getOrderItems(order.id);
  const paid = order.payment_status === 'PAID';
  const cancelled = order.status === 'CANCELLED';
  const cod = order.payment_method === 'cod';
  const inst = order.inst_months > 0 ? { months: order.inst_months, monthly: order.inst_monthly, total: order.inst_total || order.total } : null;
  const verifyUrl = `${origin}/receipt?order=${encodeURIComponent(order.number)}&t=${encodeURIComponent(order.pay_token)}`;
  const qr = QR(0, 'M');
  qr.addData(verifyUrl);
  qr.make();
  const qrSvg = qr.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
  let when = '';
  try {
    when = new Date(order.created_at).toLocaleString('uz-UZ', { dateStyle: 'medium', timeStyle: 'short' });
  } catch (_) { when = String(order.created_at || ''); }
  const title = cancelled ? 'BEKOR QILINGAN' : paid ? "TO'LOV QABUL QILINGAN" : cod ? "KELGANDA TO'LASH" : inst ? "BO'LIB TO'LASH" : "TO'LOV KUTILMOQDA";
  const tone = cancelled ? 'is-cancel' : paid ? 'is-paid' : cod ? 'is-cod' : 'is-wait';
  const note = cancelled
    ? "Bu buyurtma bekor qilingan. To'lov qabul qilinmaydi."
    : paid
      ? "To'lov qabul qilingan. Xaridingiz uchun rahmat!"
      : cod
        ? "Kuryer yetkazib berganda ushbu chekni ko'rsatadi va to'lovni qabul qiladi."
        : inst
          ? `Bo'lib to'lash: ${inst.months} oy, oyiga ${payMoney(inst.monthly)}. To'lov shartlarini admin/sotuvchi bilan kelishing.`
          : "To'lovni onlayn yakunlang: karta, QR kod va chek yuklash sahifasi.";
  const payLabel = paid ? "To'langan" : cod ? "Kuryerga to'lanadi" : inst ? `Bo'lib to'lash (${inst.months} oy)` : "To'lanadigan summa";

  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#04060c">
<title>Chek ${e(order.number)} · Texnoqurilma</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700&family=Unbounded:wght@500;600;700&display=swap&subset=cyrillic,latin" rel="stylesheet">
<link rel="stylesheet" href="/receipt.css"></head>
<body class="receiptpage">
<main class="receipt-wrap">
  <article class="receipt-paper" id="receipt">
    <header class="receipt-brand">
      <div>
        <span class="receipt-brand__name">TEXNO<b>QURILMA</b></span>
        <span class="receipt-brand__sub">rasmiy buyurtma cheki</span>
      </div>
      <div class="receipt-brand__order"><span>Buyurtma</span><b>${e(order.number)}</b></div>
    </header>

    <div class="receipt-rule" aria-hidden="true"></div>
    <div class="receipt-badge ${tone}">${e(title)}</div>

    <dl class="receipt-info">
      <div><dt>Mijoz</dt><dd>${e(order.customer_name)}</dd></div>
      <div><dt>Telefon</dt><dd>${e(order.phone)}</dd></div>
      ${order.jshshir ? `<div><dt>JSHSHIR</dt><dd>${e(order.jshshir)}</dd></div>` : ''}
      <div><dt>Sana</dt><dd>${e(when)}</dd></div>
      <div><dt>Manzil</dt><dd>${e(order.region)}, ${e(order.address)}</dd></div>
      ${order.comment ? `<div><dt>Izoh</dt><dd>${e(order.comment)}</dd></div>` : ''}
    </dl>

    <table class="receipt-table">
      <thead><tr><th>Mahsulot</th><th>Miqdor</th><th>Summa</th></tr></thead>
      <tbody>
        ${items.map((i) => `<tr><td>${e(i.name)}${i.color ? `<small>${e(i.color)}</small>` : ''}</td><td>×${i.qty}</td><td>${payMoney(i.price * i.qty)}</td></tr>`).join('')}
      </tbody>
    </table>

    <div class="receipt-totals">
      <div><span>Mahsulotlar</span><b>${payMoney(order.subtotal)}</b></div>
      ${order.discount ? `<div><span>Chegirma${order.promo_code ? ` (${e(order.promo_code)})` : ''}</span><b>-${payMoney(order.discount)}</b></div>` : ''}
      <div><span>Yetkazish</span><b>${order.delivery_fee ? payMoney(order.delivery_fee) : 'tekin'}</b></div>
      ${inst ? `<div><span>Bo'lib to'lash</span><b>${inst.months} oy ? ${payMoney(inst.monthly)}</b></div>` : ''}
      <div class="receipt-total"><span>Jami</span><b>${payMoney(order.total)}</b></div>
    </div>

    <div class="receipt-pay ${tone}">
      <span>${e(payLabel)}</span>
      <b>${payMoney(order.total)}</b>
      <small>${e(note)}</small>
    </div>

    <footer class="receipt-foot">
      <div class="receipt-qr">
        <div class="receipt-qr__code">${qrSvg}</div>
        <span>QR orqali tekshirish</span>
      </div>
      <p><b>Texnoqurilma</b> · buyurtma <b>${e(order.number)}</b><br>
      Chekni saqlab qo'ying. Kuryer yetkazganda ushbu hujjatni ko'rsating.<br>
      Savollar uchun: <b>/contacts</b></p>
    </footer>
  </article>

</main>
</body></html>`;
}

route('GET', '/receipt', async (req, res, m, ip, url) => {
  const number = String(url.searchParams.get('order') || '');
  const token = String(url.searchParams.get('t') || '');
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(number);
  if (!o || !o.pay_token || !token || !U.safeEqual(o.pay_token, token)) throw httpError(404, 'not_found');
  return { status: 200, html: receiptPage(o, payOrigin(req)), headers: { 'Cache-Control': 'no-store' } };
});

route('POST', '/pay/test', async (req) => {
  if (cfg.payment.mode !== 'test') throw httpError(404, 'not_found');
  const f = new URLSearchParams((await U.readBody(req)).toString('utf8'));
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(f.get('order') || '');
  if (!o || o.payment_status !== 'PENDING') throw httpError(404, 'not_found');
  P.testPay(o.number, f.get('action') === 'pay' ? 'pay' : 'cancel');
  return { status: 303, headers: { Location: `/success?num=${o.number}` }, html: '' };
});

/* ---------- chek yuklash va buyurtmani tasdiqlash ---------- */
function payOrder(number, token) {
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(String(number));
  if (!o || !o.pay_token || !token || !U.safeEqual(o.pay_token, String(token))) throw httpError(404, 'not_found');
  return o;
}
route('POST', '/api/pay/(TQ-\\d{6})/receipt', async (req, res, m, ip) => {
  if (!U.rateLimit('receipt:' + ip, 20, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req, 8 * 1024 * 1024);
  const o = payOrder(m[1], b.t);
  if (o.status === 'CANCELLED') throw httpError(409, 'order_cancelled');
  if (o.payment_status === 'PAID') return { status: 200, body: { ok: true, alreadyPaid: true, receiptUrl: o.receipt_url } };
  const buf = Buffer.from(String(b.data || ''), 'base64');
  if (!buf.length || buf.length > 5 * 1024 * 1024) throw httpError(400, 'bad_file');
  const ext = require('./lib/receipts').sniffExt(buf);
  if (!ext) throw httpError(400, 'bad_file_type');
  const name = `receipt-${o.number}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(cfg.uploadDir, name), buf);
  if (o.receipt_url) {
    try { fs.unlinkSync(path.join(cfg.uploadDir, path.basename(o.receipt_url))); } catch { /* eski fayl yo'q */ }
  }
  db.prepare('UPDATE orders SET receipt_url=?, receipt_at=? WHERE id=?').run(`/uploads/${name}`, Date.now(), o.id);
  const ai = await require('./lib/receipt-ai').checkReceipt(path.join(cfg.uploadDir, name), o);
  if (ai.status === 'reject') {
    // AI chek emas / summa kam dedi: fayl o'chiriladi, tasdiqlash ochilmaydi.
    try { fs.unlinkSync(path.join(cfg.uploadDir, name)); } catch { /* yo'q */ }
    db.prepare("UPDATE orders SET receipt_url='', receipt_at=0 WHERE id=?").run(o.id);
    return { status: 422, body: { error: 'receipt_rejected', message: ai.message, ai } };
  }
  return { status: 201, body: { ok: true, receiptUrl: `/uploads/${name}`, ai } };
});
route('POST', '/api/pay/(TQ-\\d{6})/confirm', async (req, res, m, ip) => {
  if (!U.rateLimit('pconfirm:' + ip, 20, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req, 64 * 1024);
  const { order, changed } = P.confirmReceipt(m[1], b.t, b.provider);
  if (changed) {
    const file = order.receipt_url ? path.join(cfg.uploadDir, path.basename(order.receipt_url)) : '';
    await notifyReceipt(order, O.getOrderItems(order.id), file && fs.existsSync(file) ? file : '', require('./lib/receipt-ai').noteFor(order.number));
  }
  return {
    status: 200,
    body: {
      ok: true, changed, number: order.number, status: order.status,
      paymentStatus: order.payment_status, stage: O.stageOf(order.status),
    },
  };
});

/* ---------- haridor / sotuvchi kirishi ---------- */
const userCookie = (t, max) => `tq_user=${t}; Max-Age=${max}; ${userCookieAttrs()}`;
route('POST', '/api/auth/register', async (req, res, m, ip) => {
  checkOrigin(req);
  if (!U.rateLimit('reg:' + ip, 10, 60 * 60_000)) throw httpError(429, 'rate_limited');
  const u = Us.registerBuyer(await U.readJson(req));
  if (u.status === 'pending') return { status: 202, body: { pending: true } };
  return { status: 201, body: { user: Us.view(u) }, headers: { 'Set-Cookie': userCookie(Us.newSession(u.id), 14 * 86400) } };
});
route('POST', '/api/auth/login', async (req, res, m, ip) => {
  checkOrigin(req);
  if (!U.rateLimit('ulogin:' + ip, 15, 15 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req);
  const u = Us.authenticate(b.phone, b.password, b.role === 'seller' ? 'seller' : 'buyer');
  return { status: 200, body: { user: Us.view(u) }, headers: { 'Set-Cookie': userCookie(Us.newSession(u.id), 14 * 86400) } };
});
route('POST', '/api/auth/logout', async (req) => {
  checkOrigin(req);
  const t = U.parseCookies(req).tq_user;
  if (t) db.prepare('DELETE FROM user_sessions WHERE token=?').run(t);
  return { status: 200, body: { ok: true }, headers: { 'Set-Cookie': userCookie('', 0) } };
});
route('GET', '/api/me', async (req) => ({ status: 200, body: { user: Us.view(requireUser(req)) } }));

// Savdogarning Telegram username'i va botga ulanganligi (botga /start bosganmi)
const telegramState = (u) => {
  const username = u.tg_username || '';
  const bot = getSetting('tg_bot_username') || '';
  return { username, linked: RS.isLinked(username), bot, botLink: bot ? `https://t.me/${bot}` : '', lowStock: RS.LOW_STOCK };
};
route('GET', '/api/seller/telegram', async (req) => ({ status: 200, body: telegramState(requireSeller(req)) }));
route('PUT', '/api/seller/telegram', async (req) => {
  const u = requireSeller(req);
  const b = await U.readJson(req, 4 * 1024);
  Us.setTelegram(u.id, b.telegram);
  return { status: 200, body: telegramState(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) };
});

/* ---------- sotuvchi paneli API ---------- */
const ownProduct = (req, id) => {
  const u = requireSeller(req);
  const cur = db.prepare('SELECT * FROM products WHERE id=? AND seller_id=?').get(id, u.id);
  if (!cur) throw httpError(404, 'not_found');
  return { u, cur };
};
function sellerBody(b) {
  const o = { ...b };
  const copy = (a, c) => { if (o[a] !== undefined && (o[c] === undefined || o[c] === '' || (Array.isArray(o[c]) && !o[c].length))) o[c] = o[a]; };
  copy('name_uz', 'name_ru'); copy('short_uz', 'short_ru'); copy('benefits_uz', 'benefits_ru'); copy('specs_uz', 'specs_ru');
  if (Array.isArray(o.colors)) o.colors = o.colors.map((c) => (typeof c === 'string' ? { uz: c, ru: c } : c));
  delete o.slug; delete o.seller_id; delete o.hidden;
  return o;
}
route('GET', '/api/seller/products', async (req) => {
  const u = requireSeller(req);
  return { status: 200, body: db.prepare('SELECT * FROM products WHERE seller_id=? ORDER BY id DESC').all(u.id).map(adminProduct) };
});
route('POST', '/api/seller/products', async (req) => {
  const u = requireSeller(req);
  const v = productInput(sellerBody(await U.readJson(req)), true, 'seller');
  v.seller_id = u.id; v.popularity = 10;
  const cols = Object.keys(v);
  const r = db.prepare(`INSERT INTO products(${cols.join(',')},created_at) VALUES(${cols.map(() => '?').join(',')},?)`).run(...Object.values(v), Date.now());
  return { status: 201, body: adminProduct(db.prepare('SELECT * FROM products WHERE id=?').get(Number(r.lastInsertRowid))) };
});
route('PUT', '/api/seller/products/(\\d+)', async (req, res, m) => {
  const { cur } = ownProduct(req, +m[1]);
  const keep = {
    ...cur, benefits_uz: parse(cur.benefits_uz, []), benefits_ru: parse(cur.benefits_ru, []),
    specs_uz: parse(cur.specs_uz, []), specs_ru: parse(cur.specs_ru, []), colors: parse(cur.colors, [])
  };
  const v = productInput({ ...keep, ...sellerBody(await U.readJson(req)) }, false, 'seller');
  const cols = Object.keys(v);
  db.prepare(`UPDATE products SET ${cols.map((c) => c + '=?').join(',')} WHERE id=?`).run(...Object.values(v), +m[1]);
  return { status: 200, body: adminProduct(db.prepare('SELECT * FROM products WHERE id=?').get(+m[1])) };
});
route('DELETE', '/api/seller/products/(\\d+)', async (req, res, m) => {
  ownProduct(req, +m[1]);
  if (db.prepare('SELECT 1 FROM order_items WHERE product_id=?').get(+m[1])) { db.prepare('UPDATE products SET active=0 WHERE id=?').run(+m[1]); return { status: 200, body: { archived: true } }; }
  db.prepare('DELETE FROM products WHERE id=?').run(+m[1]);
  return { status: 200, body: { deleted: true } };
});
route('GET', '/api/seller/orders', async (req) => {
  const u = requireSeller(req);
  const rows = db.prepare(`SELECT o.number, o.status, o.payment_status, o.payment_method, o.customer_name, o.phone, o.region, o.address, o.comment, o.created_at,
      o.inst_months, o.inst_monthly, o.inst_total,
      i.name, i.color, i.price, i.qty FROM order_items i JOIN orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id
      WHERE p.seller_id=? AND o.status<>'CANCELLED' ORDER BY o.id DESC, i.id`).all(u.id);
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.number)) by.set(r.number, {
      number: r.number, status: r.status, paymentStatus: r.payment_status, paymentMethod: r.payment_method, customer: r.customer_name, phone: r.phone,
      region: r.region, address: r.address, comment: r.comment, createdAt: r.created_at, total: 0, items: [],
      installment: r.inst_months > 0 ? { months: r.inst_months, monthly: r.inst_monthly, total: r.inst_total } : null,
    });
    const o = by.get(r.number); o.items.push({ name: r.name, color: r.color, price: r.price, qty: r.qty }); o.total += r.price * r.qty;
  }
  return { status: 200, body: [...by.values()] };
});

// AI yordamchi: suhbat orqali mahsulot qoralamasini tayyorlaydi. Bazaga YOZMAYDI: tasdiqlash POST /api/seller/products orqali.
route('POST', '/api/seller/ai-chat', async (req) => {
  const u = requireSeller(req);
  if (!cfg.gemini.apiKey) throw httpError(503, 'ai_off');
  if (!U.rateLimit('aichat:' + u.id, 40, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req, 6 * 1024 * 1024);
  const img = b.image && b.image.data ? storeImage(b.image.data) : null;
  let r;
  try {
    r = await productChat({ messages: b.messages, draft: b.draft, image: img && { mime: img.mime, data: img.data }, categories: publicConfig().categories });
  } catch (e) {
    if (e && e.code === 'validation') throw httpError(400, 'validation');
    console.warn('[seller-ai]', resolveModel(), e && e.message);
    throw httpError(502, 'ai_failed', { detail: String((e && e.message) || '').slice(0, 200) });
  }
  const body = { ...r, imageUrl: img ? img.url : '' };
  // Savdogar "rasmni AI qo'ysin" desa: Gemini + Google orqali rasm topiladi va qoralama yoniga qo'yiladi (savdogar ko'rib tasdiqlaydi).
  // AI image_mode ni qaytarmasa ham, savdogar matnida "rasm ... AI ... qo'y/top" bo'lsa qidiramiz.
  const lastText = String(((Array.isArray(b.messages) ? b.messages : []).slice(-1)[0] || {}).text || '');
  const asksAi = /(rasm|фото|картинк|surat).{0,40}(\bai\b|ай|google|gugl|internet|top|qo'?y|қўй)|(\bai\b|google|internet).{0,40}(rasm|surat|фото)/i.test(lastText) && !/(o'?zim|o'?zi|сам).{0,20}(yukla|qo'?y)/i.test(lastText);
  if ((r.imageMode === 'ai' || (asksAi && r.imageMode !== 'own')) && !img && r.draft && r.draft.name_uz) {
    if (!U.rateLimit('aiimg:' + u.id, 20, 10 * 60_000)) {
      body.imageNote = "Rasm qidirish limiti tugadi, birozdan keyin urinib ko'ring yoki rasmni o'zingiz yuklang";
    } else {
      let f = { found: null, trace: [] };
      try { f = await findProductImage({ name: r.draft.name_uz, brand: r.draft.brand }); } catch (e) { f.trace.push(String(e && e.message).slice(0, 80)); }
      console.warn('[seller-ai-image]', r.draft.name_uz, '->', f.found ? 'topildi: ' + f.found.source : f.trace.join(' | '));
      if (f.found) {
        const saved = storeImage(f.found.buf.toString('base64'));
        body.imageUrl = saved.url;
        body.imagePreview = saved.preview;
        body.imageSource = f.found.source || ''; body.imageMs = f.ms;
        body.reply = `${r.reply}\n\n🖼 Rasmni topdim${f.found.source ? ` (${f.found.source})` : ''}: o'ng tomonda ko'rasiz. Mos bo'lsa, «Tasdiqlash» ni bosing; mos kelmasa, rasmni o'zingiz yuklang yoki yana «AI rasm topsin» ni bosing.`;
      } else {
        body.imageNote = f.trace.join(' · ').slice(0, 300) || 'mos rasm topilmadi';
        body.reply = `${r.reply}\n\n🖼 Mos rasm topa olmadim (${body.imageNote}). Rasmni o'zingiz yuklang (o'ng tomondagi «Rasm yuklash»).`;
      }
    }
  }
  return { status: 200, body };
});
// AI rasm topsin: internetdan mahsulot rasmini topib, yuklangan rasm sifatida saqlaydi (savdogar ko'rib tasdiqlaydi)
route('POST', '/api/seller/ai-image', async (req) => {
  const u = requireSeller(req);
  if (!U.rateLimit('aiimg:' + u.id, 20, 10 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req, 16 * 1024);
  const name = str(b.name, 160, true), brand = str(b.brand, 60);
  let r = { found: null, trace: [] };
  try { r = await findProductImage({ name, brand }); } catch (e) { r.trace.push(String(e && e.message).slice(0, 80)); }
  console.warn('[seller-ai-image]', name, '->', r.found ? 'topildi: ' + r.found.source : r.trace.join(' | '));
  if (!r.found) throw httpError(404, 'image_not_found', { detail: r.trace.join(' · ').slice(0, 400) });
  const found = r.found;
  const saved = storeImage(found.buf.toString('base64'));
  return { status: 200, body: { imageUrl: saved.url, imagePreview: saved.preview, source: found.source, ms: r.ms } };
});
// Admin: Gemini ulanishini tekshirish (aniq xato sababini ko'rsatadi)
route('POST', '/api/admin/gemini-test', async (req) => {
  requireAdmin(req);
  const { askGemini } = require('./lib/gemini');
  const t0 = Date.now();
  try {
    const text = await askGemini({ system: 'Qisqa javob ber.', messages: [{ role: 'user', text: 'Salom deb javob ber' }], maxTokens: 64, timeoutMs: 15_000 });
    return { status: 200, body: { ok: true, model: resolveModel(), ms: Date.now() - t0, text: text.slice(0, 100) } };
  } catch (e) { return { status: 200, body: { ok: false, model: resolveModel(), error: String(e && e.message).slice(0, 300) } }; }
});
route('POST', '/api/seller/installment-calc', async (req) => {
  requireSeller(req);
  const b = await U.readJson(req, 16 * 1024);
  const name = str(b.name, 160, true);
  const price = int(b.price, 1, 1_000_000_000);
  const percent = int(b.percent, 0, 200, 0);
  const months = int(b.months, 1, 60);
  const total = Math.round(price * (100 + percent) / 100);
  const monthly = Math.ceil(total / months);
  let note = `${months} oyga: oyiga ${monthly.toLocaleString('uz-UZ')} so'm, jami ${total.toLocaleString('uz-UZ')} so'm (${percent}% ustama).`;
  try {
    const { askGemini } = require('./lib/gemini');
    if (require('./lib/config').gemini.apiKey) {
      const prompt = [
        `Mahsulot: ${name}`,
        `Asl narx: ${price} so'm`,
        `Ustama: ${percent}%`,
        `Muddat: ${months} oy`,
        `Jami bo'lib to'lash narxi: ${total} so'm`,
        `Oylik to'lov: ${monthly} so'm`,
        "Vazifa: sotuvchi uchun qisqa, aniq o'zbekcha xulosa yoz. 1-2 gap bo'lsin. Hisobni tasdiqla va mijozga qanday ko'rsatilishini ayt. Faqat matn qaytar."
      ].join('\n');
      const ai = await askGemini({ system: "Sen savdo va to'lov hisob-kitobi bo'yicha yordamchisan. Qisqa, aniq o'zbekcha javob ber.", messages: [{ role: 'user', text: prompt }], maxTokens: 160, timeoutMs: 10_000, fast: true });
      if (ai && ai.trim()) note = ai.trim().slice(0, 500);
    }
  } catch (e) { /* AI bo'lmasa, deterministik hisob qoladi */ }
  return { status: 200, body: { enabled: true, percent, months, monthly, total, note } };
});

/* ---------- admin API ---------- */
route('POST', '/api/admin/login', async (req, res, m, ip) => {
  if (!U.rateLimit('login:' + ip, 8, 15 * 60_000)) throw httpError(429, 'rate_limited');
  const b = await U.readJson(req);
  const a = db.prepare('SELECT * FROM admins WHERE email=?').get(String(b.email || '').trim().toLowerCase());
  const ok = a ? U.verifyPassword(String(b.password || ''), a.pass_hash) : (U.verifyPassword('x', 'scrypt$00$00'), false);
  if (!ok) throw httpError(401, 'bad_credentials');
  const t = U.token();
  // Xavfsizlik: bir vaqtda faqat bitta admin sessiyasi. Yangi kirish eskisini o'chiradi.
  db.prepare('DELETE FROM sessions').run();
  const ttl = 12 * 3600; // 12 soat
  db.prepare('INSERT INTO sessions(token,admin_id,expires) VALUES(?,?,?)').run(t, a.id, Date.now() + ttl * 1000);
  return { status: 200, body: { ok: true }, headers: { 'Set-Cookie': `tq_admin=${t}; Max-Age=${ttl}; Priority=High; ${cookieAttrs()}` } };
});
route('POST', '/api/admin/logout', async (req) => {
  const a = requireAdmin(req);
  db.prepare('DELETE FROM sessions WHERE token=?').run(a.token);
  return { status: 200, body: { ok: true }, headers: { 'Set-Cookie': `tq_admin=; Max-Age=0; ${cookieAttrs()}` } };
});
route('GET', '/api/admin/me', async (req) => { requireAdmin(req); return { status: 200, body: { ok: true } }; });

route('GET', '/api/admin/dashboard', async (req) => {
  requireAdmin(req);
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const today = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN payment_status='PAID' THEN total END),0) rev FROM orders WHERE created_at>=? AND status<>'CANCELLED'").get(day.getTime());
  const open = db.prepare("SELECT COUNT(*) n FROM orders WHERE status NOT IN ('DELIVERED','CANCELLED')").get().n;
  const low = db.prepare('SELECT slug, name_uz, stock FROM products WHERE active=1 AND stock<=3 ORDER BY stock').all();
  const cnt = (q) => Number(db.prepare(q).get().n);
  return {
    status: 200, body: {
      todayOrders: Number(today.n), todayRevenue: Number(today.rev), openOrders: Number(open), lowStock: low,
      sellers: cnt("SELECT COUNT(*) n FROM users WHERE role='seller'"), buyers: cnt("SELECT COUNT(*) n FROM users WHERE role='buyer'"),
      pendingUsers: cnt("SELECT COUNT(*) n FROM users WHERE status='pending'"), products: cnt('SELECT COUNT(*) n FROM products WHERE active=1')
    }
  };
});

route('GET', '/api/admin/products', async (req) => {
  requireAdmin(req);
  return { status: 200, body: db.prepare('SELECT * FROM products ORDER BY hidden ASC, active DESC, id DESC').all().map(adminProduct) };
});
route('POST', '/api/admin/products', async (req) => {
  requireAdmin(req);
  const v = productInput(await U.readJson(req), true);
  const cols = Object.keys(v);
  const r = db.prepare(`INSERT INTO products(${cols.join(',')},created_at) VALUES(${cols.map(() => '?').join(',')},?)`).run(...Object.values(v), Date.now());
  return { status: 201, body: adminProduct(db.prepare('SELECT * FROM products WHERE id=?').get(Number(r.lastInsertRowid))) };
});
route('PUT', '/api/admin/products/(\\d+)', async (req, res, m) => {
  requireAdmin(req);
  const cur = db.prepare('SELECT * FROM products WHERE id=?').get(+m[1]);
  if (!cur) throw httpError(404, 'not_found');
  // yuborilmagan maydonlar eski qiymatida qoladi (tasodifan o'chib ketmasin)
  const keep = {
    ...cur, benefits_uz: parse(cur.benefits_uz, []), benefits_ru: parse(cur.benefits_ru, []),
    specs_uz: parse(cur.specs_uz, []), specs_ru: parse(cur.specs_ru, []), colors: parse(cur.colors, []), old_price: cur.old_price
  };
  const v = productInput({ ...keep, ...(await U.readJson(req)) }, false);
  const cols = Object.keys(v);
  db.prepare(`UPDATE products SET ${cols.map((c) => c + '=?').join(',')} WHERE id=?`).run(...Object.values(v), +m[1]);
  return { status: 200, body: adminProduct(db.prepare('SELECT * FROM products WHERE id=?').get(+m[1])) };
});
route('DELETE', '/api/admin/products/(\\d+)', async (req, res, m) => {
  requireAdmin(req);
  const used = db.prepare('SELECT 1 FROM order_items WHERE product_id=?').get(+m[1]);
  if (used) { db.prepare('UPDATE products SET active=0 WHERE id=?').run(+m[1]); return { status: 200, body: { archived: true } }; }
  db.prepare('DELETE FROM products WHERE id=?').run(+m[1]);
  return { status: 200, body: { deleted: true } };
});

route('GET', '/api/admin/categories', async (req) => { requireAdmin(req); return { status: 200, body: publicConfig().categories }; });
route('POST', '/api/admin/categories', async (req) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  const slug = slugify(str(b.slug || b.name_uz, 40, true));
  if (db.prepare('SELECT 1 FROM categories WHERE slug=?').get(slug)) throw httpError(409, 'exists');
  db.prepare('INSERT INTO categories(slug,name_uz,name_ru,icon,tint,sort) VALUES(?,?,?,?,?,?)').run(slug, str(b.name_uz, 80, true), str(b.name_ru, 80, true),
    ICONS.includes(b.icon) ? b.icon : 'grid', /^#[0-9a-fA-F]{6}$/.test(b.tint || '') ? b.tint : '#E6EBFF', int(b.sort, 0, 1000, 99));
  return { status: 201, body: { slug } };
});
route('PUT', '/api/admin/categories/([\\w-]+)', async (req, res, m) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  if (!db.prepare('SELECT 1 FROM categories WHERE slug=?').get(m[1])) throw httpError(404, 'not_found');
  db.prepare('UPDATE categories SET name_uz=?,name_ru=?,icon=?,tint=?,sort=? WHERE slug=?').run(str(b.name_uz, 80, true), str(b.name_ru, 80, true),
    ICONS.includes(b.icon) ? b.icon : 'grid', /^#[0-9a-fA-F]{6}$/.test(b.tint || '') ? b.tint : '#E6EBFF', int(b.sort, 0, 1000, 99), m[1]);
  return { status: 200, body: { ok: true } };
});
route('DELETE', '/api/admin/categories/([\\w-]+)', async (req, res, m) => {
  requireAdmin(req);
  if (db.prepare('SELECT 1 FROM products WHERE category=?').get(m[1])) throw httpError(409, 'category_not_empty');
  db.prepare('DELETE FROM categories WHERE slug=?').run(m[1]);
  return { status: 200, body: { ok: true } };
});

route('GET', '/api/admin/orders', async (req, res, m, ip, url) => {
  requireAdmin(req);
  const status = url.searchParams.get('status') || '';
  const q = (url.searchParams.get('q') || '').trim();
  const where = [], args = [];
  if (status) { where.push('status=?'); args.push(status); }
  if (q) { where.push('(number LIKE ? OR phone LIKE ? OR customer_name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = db.prepare(`SELECT * FROM orders ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 200`).all(...args);
  return { status: 200, body: rows };
});
route('GET', '/api/admin/orders/(TQ-\\d{6})', async (req, res, m) => {
  requireAdmin(req);
  const o = db.prepare('SELECT * FROM orders WHERE number=?').get(m[1]);
  if (!o) throw httpError(404, 'not_found');
  const receiptPageUrl = o.payment_method === 'cod' && o.pay_token
    ? `/receipt?order=${encodeURIComponent(o.number)}&t=${encodeURIComponent(o.pay_token)}` : '';
  return {
    status: 200, body: {
      ...o, receiptPageUrl, items: O.getOrderItems(o.id),
      payments: db.prepare('SELECT provider, provider_tx_id, state, create_time, perform_time, cancel_time FROM payments WHERE order_id=?').all(o.id)
    }
  };
});
route('PATCH', '/api/admin/orders/(TQ-\\d{6})', async (req, res, m) => {
  requireAdmin(req);
  const o = db.prepare('SELECT id FROM orders WHERE number=?').get(m[1]);
  if (!o) throw httpError(404, 'not_found');
  const b = await U.readJson(req);
  return { status: 200, body: O.setStatus(o.id, String(b.status)) };
});
route('POST', '/api/admin/orders/(TQ-\\d{6})/paid', async (req, res, m) => {
  requireAdmin(req);
  const o = db.prepare('SELECT id FROM orders WHERE number=?').get(m[1]);
  if (!o) throw httpError(404, 'not_found');
  const updated = O.markPaid(o.id);
  return { status: 200, body: { ok: true, paymentStatus: updated.payment_status, status: updated.status } };
});

route('GET', '/api/admin/promos', async (req) => { requireAdmin(req); return { status: 200, body: db.prepare('SELECT * FROM promos ORDER BY code').all() }; });
route('PUT', '/api/admin/promos/([A-Z0-9_-]{2,30})', async (req, res, m) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  const d = { percent: int(b.percent, 1, 90), min_total: int(b.min_total, 0, 1_000_000_000, 0), active: b.active === false ? 0 : 1, expires_at: int(b.expires_at, 0, 4e12, 0), uses_limit: int(b.uses_limit, 0, 1e6, 0) };
  db.prepare(`INSERT INTO promos(code,percent,min_total,active,expires_at,uses_limit) VALUES(?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,min_total=excluded.min_total,active=excluded.active,expires_at=excluded.expires_at,uses_limit=excluded.uses_limit`)
    .run(m[1], d.percent, d.min_total, d.active, d.expires_at, d.uses_limit);
  return { status: 200, body: { ok: true } };
});
route('DELETE', '/api/admin/promos/([A-Z0-9_-]{2,30})', async (req, res, m) => {
  requireAdmin(req); db.prepare('DELETE FROM promos WHERE code=?').run(m[1]); return { status: 200, body: { ok: true } };
});

/* ---------- to'lov kartalari (QR skanerlaganda ko'rinadi) ---------- */
route('GET', '/api/admin/cards', async (req) => {
  requireAdmin(req);
  return { status: 200, body: db.prepare('SELECT * FROM pay_cards ORDER BY active DESC, id DESC').all() };
});
route('POST', '/api/admin/cards', async (req) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  const number = cardDigits(b.number);
  if (!/^\d{16,19}$/.test(number)) throw httpError(400, 'bad_card', { field: 'number' });
  const holder = str(b.holder, 80, true);
  if (!/^[\p{L}][\p{L}\s'’.-]{1,79}$/u.test(holder)) throw httpError(400, 'bad_card', { field: 'holder' });
  const bank = str(b.bank, 80);
  const active = b.active === false ? 0 : 1;
  let id;
  tx(() => {
    if (active) db.prepare('UPDATE pay_cards SET active=0').run();
    id = Number(db.prepare('INSERT INTO pay_cards(number,holder,bank,active,created_at) VALUES(?,?,?,?,?)')
      .run(number, holder, bank, active, Date.now()).lastInsertRowid);
  });
  return { status: 201, body: db.prepare('SELECT * FROM pay_cards WHERE id=?').get(id) };
});
route('PATCH', '/api/admin/cards/(\\d+)', async (req, res, m) => {
  requireAdmin(req);
  const c = db.prepare('SELECT * FROM pay_cards WHERE id=?').get(+m[1]);
  if (!c) throw httpError(404, 'not_found');
  const b = await U.readJson(req);
  if (b.active !== undefined) {
    tx(() => {
      if (b.active) db.prepare('UPDATE pay_cards SET active=0').run();
      db.prepare('UPDATE pay_cards SET active=? WHERE id=?').run(b.active ? 1 : 0, c.id);
    });
  }
  return { status: 200, body: db.prepare('SELECT * FROM pay_cards WHERE id=?').get(c.id) };
});
route('DELETE', '/api/admin/cards/(\\d+)', async (req, res, m) => {
  requireAdmin(req);
  db.prepare('DELETE FROM pay_cards WHERE id=?').run(+m[1]);
  return { status: 200, body: { ok: true } };
});

route('GET', '/api/admin/pages', async (req) => { requireAdmin(req); return { status: 200, body: Pg.listPages() }; });
route('PUT', '/api/admin/pages/([a-z]+)', async (req, res, m) => {
  requireAdmin(req);
  if (!Pg.SLUGS.includes(m[1])) throw httpError(404, 'not_found');
  const b = await U.readJson(req, 200 * 1024);
  db.prepare('UPDATE pages SET title_uz=?,body_uz=?,title_ru=?,body_ru=?,reviewed=1,updated_at=? WHERE slug=?')
    .run(str(b.title_uz, 120, true), str(b.body_uz, 20000, true), str(b.title_ru, 120, true), str(b.body_ru, 20000, true), Date.now(), m[1]);
  return { status: 200, body: Pg.getPage(m[1]) };
});

route('GET', '/api/admin/settings', async (req) => {
  requireAdmin(req);
  const contact = publicConfig().contact;
  return {
    status: 200, body: {
      free_from: settingInt('free_from'), delivery_fee: settingInt('delivery_fee'), order_ttl_min: settingInt('order_ttl_min'), signup_mode: getSetting('signup_mode') || 'open', contact,
      gemini_model: resolveModel(), gemini_models: GEMINI_MODELS, gemini_key: !!cfg.gemini.apiKey,
      paymentMode: cfg.payment.mode, telegram: !!(cfg.telegram.token && cfg.telegram.chatId),
      ai: !!(cfg.telegram.token && cfg.gemini.apiKey && cfg.telegram.aiChatIds.length)
    }
  };
});
route('PUT', '/api/admin/settings', async (req) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  tx(() => {
    setSetting('free_from', int(b.free_from, 0, 1_000_000_000));
    setSetting('delivery_fee', int(b.delivery_fee, 0, 10_000_000));
    setSetting('order_ttl_min', int(b.order_ttl_min, 5, 1440));
    if (b.signup_mode !== undefined) { if (!['open', 'approval'].includes(b.signup_mode)) throw httpError(400, 'validation', { field: 'signup_mode' }); setSetting('signup_mode', b.signup_mode); }
    if (b.gemini_model !== undefined) { if (!GEMINI_MODELS.includes(b.gemini_model)) throw httpError(400, 'validation', { field: 'gemini_model' }); setSetting('gemini_model', b.gemini_model); }
    if (b.contact && typeof b.contact === 'object') {
      const c = b.contact;
      const phone = str(c.phone, 30);
      if (phone && !/^[+\d\s()-]{7,30}$/.test(phone)) throw httpError(400, 'validation', { field: 'phone' });
      const tg = str(c.telegram, 80).replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
      if (tg && !/^[A-Za-z0-9_]{5,32}$/.test(tg)) throw httpError(400, 'validation', { field: 'telegram' });
      setSetting('contact_phone', phone); setSetting('contact_telegram', tg);
      setSetting('contact_address', str(c.address, 200)); setSetting('contact_hours', str(c.hours, 100));
    }
  });
  return { status: 200, body: { ok: true } };
});

route('GET', '/api/admin/users', async (req) => { requireAdmin(req); return { status: 200, body: Us.listUsers() }; });
route('POST', '/api/admin/users', async (req) => {
  requireAdmin(req);
  return { status: 201, body: Us.view(Us.createSeller(await U.readJson(req))) };
});
route('PATCH', '/api/admin/users/(\\d+)', async (req, res, m) => {
  requireAdmin(req);
  const b = await U.readJson(req);
  if (b.status !== undefined) Us.setStatus(+m[1], b.status);
  if (b.password !== undefined) Us.setPassword(+m[1], b.password);
  return { status: 200, body: { ok: true } };
});

route('POST', '/api/admin/upload', async (req) => { requireAdmin(req); return saveUpload(req); });
route('POST', '/api/seller/upload', async (req) => { requireSeller(req); return saveUpload(req); });
async function saveUpload(req) {
  const b = await U.readJson(req, 6 * 1024 * 1024);
  const saved = storeImage(b.data);
  return { status: 201, body: { url: saved.url, imagePreview: saved.preview } };
}
// base64 rasmni tekshirib saqlaydi: { url, mime, data }
function storeImage(b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64');
  if (!buf.length || buf.length > 4 * 1024 * 1024) throw httpError(400, 'bad_file');
  let ext = '', mime = '';
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) { ext = 'png'; mime = 'image/png'; }
  else if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) { ext = 'jpg'; mime = 'image/jpeg'; }
  else if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') { ext = 'webp'; mime = 'image/webp'; }
  else throw httpError(400, 'bad_file_type');
  // upload dir bo'lmasa yaratish
  try { fs.mkdirSync(cfg.uploadDir, { recursive: true }); } catch { /* */ }
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  const file = path.join(cfg.uploadDir, name);
  fs.writeFileSync(file, buf);
  // Fayl haqiqatan yozilganini tekshirish
  if (!fs.existsSync(file) || fs.statSync(file).size < 100) throw httpError(500, 'upload_failed');
  const data = buf.toString('base64');
  return { url: `/uploads/${name}`, mime, data, preview: `data:${mime};base64,${data}` };
}

/* ---------- statik fayllar ---------- */
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, 'Bad request'); }
  if (rel.includes('\0') || rel.split('/').includes('..')) return send(res, 400, 'Bad request');

  // Sotuvchi paneli va himoyalangan yo'llar: sessiya yo'q bo'lsa ro'yxatdan o'tishga
  const needsSeller = rel === '/seller' || rel === '/seller/' || rel === '/seller/index.html' || rel.startsWith('/seller/');
  if (needsSeller && !/\.(js|css|map|png|jpe?g|webp|svg|ico|woff2?)$/i.test(rel)) {
    const u = Us.userFrom(req);
    if (!u || u.role !== 'seller' || u.status !== 'active') {
      res.writeHead(302, { ...U.SECURITY_HEADERS, Location: '/?register=1&from=seller', 'Cache-Control': 'no-store' });
      return res.end();
    }
  }

  if (rel === '/seller' || rel === '/seller/') rel = '/seller/index.html';
  if (rel === '/' || /^\/(login|orders|catalog|cart|success)\/?$/.test(rel) || /^\/product\/[^/]+\/?$/.test(rel)) rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin/index.html';
  const isUpload = rel.startsWith('/uploads/');
  const base = isUpload ? cfg.uploadDir : cfg.publicDir;
  const file = path.join(base, isUpload ? rel.slice('/uploads/'.length) : rel);
  if (!file.startsWith(base + path.sep)) return send(res, 403, 'Forbidden');
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' }); }
  if (!st.isFile()) return send(res, 404, 'Not found');
  const ext = path.extname(file).toLowerCase();
  const type = U.MIME[ext];
  if (!type) return send(res, 404, 'Not found');
  const img = ['.png', '.jpg', '.jpeg', '.webp', '.mp3', '.woff2'].includes(ext);
  const headers = { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': img ? 'public, max-age=86400' : 'no-cache' };
  if (req.method === 'HEAD') { res.writeHead(200, { ...U.SECURITY_HEADERS, ...headers }); return res.end(); }
  res.writeHead(200, { ...U.SECURITY_HEADERS, ...headers });
  fs.createReadStream(file).pipe(res);
}

/* ---------- server ---------- */
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_EXEMPT = new Set(['/api/payments/payme', '/api/payments/click']);
function checkMutatingOrigin(req, pathname) {
  if (!MUTATING.has(req.method)) return;
  if (CSRF_EXEMPT.has(pathname)) return;
  const sfs = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (sfs && !['same-origin', 'same-site', 'none'].includes(sfs)) throw httpError(403, 'bad_origin');
  const origin = req.headers.origin;
  if (origin) {
    try {
      const o = new URL(origin);
      if (o.origin !== cfg.baseUrl && o.host !== String(req.headers.host || '')) throw httpError(403, 'bad_origin');
    } catch (e) { if (e.status) throw e; throw httpError(403, 'bad_origin'); }
  }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const pathname = url.pathname;
  const ip = clientIp(req);
  try {
    if (pathname.startsWith('/api/')) {
      if (!U.rateLimit('api:' + ip, 180, 60_000)) throw httpError(429, 'rate_limited');
      checkMutatingOrigin(req, pathname);
    }
    if (req.headers['content-length'] && Number(req.headers['content-length']) > 6 * 1024 * 1024) throw httpError(413, 'too_large');
    for (const [method, re, fn] of routes) {
      if (method !== req.method) continue;
      const m = pathname.match(re);
      if (!m) continue;
      const out = await fn(req, res, m, ip, url);
      if (out.html !== undefined) return send(res, out.status, out.html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...(out.headers || {}) });
      return json(res, out.status, out.body, out.headers || {});
    }
    if (pathname.startsWith('/api/')) throw httpError(404, 'not_found');
    if (!['GET', 'HEAD'].includes(req.method)) throw httpError(405, 'method_not_allowed');
    serveStatic(req, res, pathname);
  } catch (e) {
    if (e.status) {
      const h = e.status === 429 ? { 'Retry-After': '60' } : {};
      return json(res, e.status, { error: e.code, ...(e.extra || {}) }, h);
    }
    console.error('[xato]', req.method, pathname, e);
    json(res, 500, { error: 'server_error' });
  }
}

function start(port = cfg.port) {
  const server = http.createServer(handle);
  server.requestTimeout = 30_000;
  const sweep = setInterval(() => { try { O.sweepExpired(); } catch (e) { console.error('[sweep]', e); } }, 60_000);
  sweep.unref();
  server.on('close', () => clearInterval(sweep));
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

module.exports = { start, handle };
if (require.main === module) {
  const TelegramAi = require('./lib/telegram-ai');
  start().then((s) => {
    console.log(`Texnoqurilma ishga tushdi: ${cfg.baseUrl}  (to'lov rejimi: ${cfg.payment.mode})`);
    const stopBot = TelegramAi.start();
    const stop = () => {
      if (stopBot) stopBot();
      s.close(() => process.exit(0));
    };
    process.on('SIGTERM', stop); process.on('SIGINT', stop);
  });
}
