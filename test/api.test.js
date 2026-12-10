'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'test.db'), UPLOAD_DIR: path.join(tmp, 'up'), ADMIN_EMAIL: 'a@test.uz', ADMIN_PASSWORD: 'AdminPass123',
  PAYMENT_MODE: 'test', PAYME_KEY: 'payme-secret', CLICK_SERVICE_ID: '111', CLICK_SECRET_KEY: 'click-secret',
  BASE_URL: 'http://localhost', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', TRUST_PROXY: '1', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', OPENAI_MODEL: process.env.OPENAI_MODEL_TEST || 'gpt-4o-mini',
  TAVILY_API_KEY: '', GOOGLE_CSE_KEY: '', GOOGLE_CSE_ID: '',
});
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { start } = require('../server');
const { db } = require('../lib/db');
const { sweepExpired } = require('../lib/orders');

let base, server, cookie = '', buyerCk = '';
test.before(async () => {
  server = await start(0); base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.9.9' },
    body: JSON.stringify({ name: 'Test Haridor', phone: '+998900000000', password: 'buyer123' }) });
  buyerCk = r.headers.get('set-cookie').split(';')[0];
});
test.after(() => server.close());

let ipCounter = 0; // har so'rov o'z IP'sidan keladi (rate limit testlarni buzmasin)
const call = async (method, url, body, opts = {}) => {
  const n = ++ipCounter;
  const headers = { 'X-Forwarded-For': opts.ip || `10.1.${n >> 8}.${n & 255}`, ...(opts.headers || {}) };
  if (body !== undefined && !opts.raw) headers['Content-Type'] = 'application/json';
  const ck = typeof opts.cookie === 'string' ? opts.cookie : opts.cookie === false ? '' : cookie;
  const all = [ck, opts.anon ? '' : buyerCk].filter(Boolean).join('; ');
  if (all) headers.Cookie = all;
  const r = await fetch(base + url, { method, headers, body: opts.raw ? body : body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  let data; const text = await r.text(); try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
};
const stock = (slug) => db.prepare('SELECT stock FROM products WHERE slug=?').get(slug).stock;
const order = (items, extra = {}) => call('POST', '/api/orders', {
  name: 'Ali Valiyev', phone: '+998901234567', region: 0, address: 'Toshkent, Chilonzor 7, 12-uy', payment: 'payme', items, ...extra,
}, { cookie: false });
const PHONE = '+998901234567';

test('katalog va sozlamalar', async () => {
  const p = await call('GET', '/api/products');
  assert.equal(p.status, 200); assert.equal(p.data.length, 8);
  assert.ok(p.data[0].name.uz && p.data[0].name.ru);
  const c = await call('GET', '/api/config');
  assert.equal(c.data.freeFrom, 100000); assert.equal(c.data.categories.length, 7);
});

test('xavfsizlik sarlavhalari va noma\'lum yo\'l', async () => {
  const r = await call('GET', '/');
  assert.ok(r.headers.get('content-security-policy').includes("script-src 'self'"));
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal(r.headers.get('x-permitted-cross-domain-policies'), 'none');
  assert.equal((await call('GET', '/api/yoq')).status, 404);
});

test('buyurtma tekshiruvi: noto\'g\'ri ma\'lumot rad etiladi', async () => {
  const r = await order([{ id: 'p7', qty: 1 }], { phone: '123' });
  assert.equal(r.status, 400); assert.equal(r.data.error, 'validation'); assert.ok(r.data.fields.phone);
  assert.equal((await order([], {})).status, 400);
  assert.equal((await order([{ id: 'p7', qty: 0 }])).status, 400);
  assert.equal((await order([{ id: 'p7', qty: 99 }])).status, 400);
  assert.equal((await order([{ id: 'yoq', qty: 1 }])).status, 409);
  assert.equal((await order([{ id: 'p7', qty: 1 }], { payment: 'bitcoin' })).status, 400);
});

test('server narxni o\'zi hisoblaydi; mijoz yuborgan narx e\'tiborga olinmaydi', async () => {
  const before = stock('p7');
  const r = await order([{ id: 'p7', qty: 1, price: 1 }], { total: 1, subtotal: 1 });
  assert.equal(r.status, 201);
  assert.equal(r.data.total, 89000 + 30000); // 100000 dan kam: yetkazish pullik
  assert.match(r.data.number, /^TQ-\d{6}$/);
  assert.equal(stock('p7'), before - 1);
});

test('bepul yetkazish chegarasi: summa 100 000 dan KO\'P bo\'lsa tekin', async () => {
  const admin = await login();
  // chegara = aynan 178000 (p7 x2): teng bo'lsa tekin EMAS
  await call('PUT', '/api/admin/settings', { free_from: 178000, delivery_fee: 30000, order_ttl_min: 30 }, { cookie: admin });
  const eq = await order([{ id: 'p7', qty: 2 }]);
  assert.equal(eq.data.total, 178000 + 30000);
  const more = await order([{ id: 'p7', qty: 3 }]);
  assert.equal(more.data.total, 267000);
  await call('PUT', '/api/admin/settings', { free_from: 100000, delivery_fee: 30000, order_ttl_min: 30 }, { cookie: admin });
  const free = await order([{ id: 'p3', qty: 1 }]);
  assert.equal(free.data.total, 349000);
});

test('promokod', async () => {
  assert.equal((await call('POST', '/api/promo', { code: 'tez10', subtotal: 349000 }, { cookie: false })).data.percent, 10);
  assert.equal((await call('POST', '/api/promo', { code: 'YOQ', subtotal: 1 }, { cookie: false })).status, 404);
  const r = await order([{ id: 'p3', qty: 1 }], { promo: 'tez10' });
  assert.equal(r.data.total, 349000 - 34900);
  assert.equal((await order([{ id: 'p3', qty: 1 }], { promo: 'YOQ' })).data.error, 'promo_invalid');
});

test('qoldiq: ortiqcha sotib bo\'lmaydi, parallel buyurtmalar ham', async () => {
  assert.equal(stock('p5'), 3);
  assert.equal((await order([{ id: 'p5', qty: 4 }])).data.error, 'stock');
  assert.equal((await order([{ id: 'p6', qty: 1 }])).data.error, 'stock'); // p6: 0 ta
  const [a, b] = await Promise.all([order([{ id: 'p5', qty: 2 }]), order([{ id: 'p5', qty: 2 }])]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  assert.equal(stock('p5'), 1);
});

test('test-rejim to\'lovi: to\'lash, takror to\'lov, holat tekshiruvi', async () => {
  const o = (await order([{ id: 'p3', qty: 1 }])).data;
  assert.match(o.payUrl, /\/pay\?order=TQ-/);
  const page = await call('GET', new URL(o.payUrl).pathname + new URL(o.payUrl).search, undefined, { cookie: false });
  assert.equal(page.status, 200); assert.ok(page.data.includes(o.number));
  let st = await call('GET', `/api/orders/${o.number}?phone=${encodeURIComponent(PHONE)}`);
  assert.equal(st.data.paymentStatus, 'PENDING');
  assert.equal((await call('GET', `/api/orders/${o.number}?phone=%2B998900000000`)).status, 404); // begona telefon
  const pay = await call('POST', '/pay/test', `order=${o.number}&action=pay`, { raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(pay.status, 303); assert.ok(pay.headers.get('location').includes(o.number));
  st = await call('GET', `/api/orders/${o.number}?phone=${encodeURIComponent(PHONE)}`);
  assert.equal(st.data.paymentStatus, 'PAID');
  const again = await call('POST', '/pay/test', `order=${o.number}&action=pay`, { raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(again.status, 404); // ikkinchi marta to'lab bo'lmaydi
});

test("kelganda to'lash: chek, QR, admin tasdiqlashi va avtomatik bekor qilinmasligi", async () => {
  const ack = await login();
  const before = stock('p4');
  const o = (await order([{ id: 'p4', qty: 1 }], { payment: 'cod' })).data;
  assert.equal(o.paymentMethod, 'cod');
  assert.equal(o.payUrl, '');
  assert.match(o.receiptUrl, /\/receipt\?order=TQ-\d{6}&t=[a-f0-9]{32}$/);
  assert.equal(stock('p4'), before - 1);

  const u = new URL(o.receiptUrl);
  const page = await call('GET', u.pathname + u.search, undefined, { cookie: false });
  assert.equal(page.status, 200);
  assert.ok(page.data.includes(o.number));
  assert.ok(/KELGANDA TO(?:&#39;|')LASH/.test(page.data));
  assert.ok(page.data.includes('<svg'));
  assert.ok(page.data.includes('/receipt.css'));
  assert.ok(page.data.includes('/receipt.js')); // chop etish faqat foydalanuvchi tugmani bosganda
  assert.ok(page.data.includes('data-print'));
  assert.equal((await call('GET', '/receipt.css', undefined, { cookie: false })).status, 200);
  assert.equal((await call('GET', '/receipt.js', undefined, { cookie: false })).status, 200);

  const redirect = await call('GET', `/pay?order=${o.number}&t=${u.searchParams.get('t')}`, undefined, { cookie: false });
  assert.equal(redirect.status, 303);
  assert.ok(redirect.headers.get('location').startsWith('/receipt?order=' + o.number));

  const det = await call('GET', `/api/admin/orders/${o.number}`, undefined, { cookie: ack });
  assert.equal(det.status, 200);
  assert.match(det.data.receiptPageUrl, /\/receipt\?order=/);
  assert.equal(det.data.payment_status, 'PENDING');

  const paid = await call('POST', `/api/admin/orders/${o.number}/paid`, {}, { cookie: ack });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.paymentStatus, 'PAID');
  assert.equal((await call('POST', `/api/admin/orders/${o.number}/paid`, {}, { cookie: ack })).data.paymentStatus, 'PAID');
  const paidPage = await call('GET', u.pathname + u.search, undefined, { cookie: false });
  assert.ok(/TO(?:&#39;|')LOV QABUL QILINGAN/.test(paidPage.data));

  const held = (await order([{ id: 'p4', qty: 1 }], { payment: 'cod' })).data;
  const heldBefore = stock('p4');
  db.prepare('UPDATE orders SET created_at=? WHERE number=?').run(Date.now() - 3600_000, held.number);
  sweepExpired();
  const heldRow = db.prepare('SELECT status, payment_status FROM orders WHERE number=?').get(held.number);
  assert.deepEqual({ ...heldRow }, { status: 'NEW', payment_status: 'PENDING' });
  assert.equal(stock('p4'), heldBefore);
});

test("bo'lib to'lash: 10%/15% ustama, faqat 3/6/12 oy", async () => {
  const { instPercent, instUnitPrice } = require('../lib/orders');
  assert.equal(instPercent(500000), 10);
  assert.equal(instPercent(1000000), 10);
  assert.equal(instPercent(499999), 15);
  assert.equal(instPercent(1000001), 15);
  assert.equal(instUnitPrice(549000), 603900);      // 549 000 + 10%
  assert.equal(instUnitPrice(3290000), 3783500);    // 3 290 000 + 15%
  assert.equal(instUnitPrice(349000), 401350);      // 349 000 + 15%

  // JSHSHIR va muddat tekshiruvi (to'liq to'lov — 1 oy endi mavjud emas)
  assert.equal((await order([{ id: 'p4', qty: 1 }], { payment: 'installment', inst_months: 3 })).status, 400);
  assert.equal((await order([{ id: 'p4', qty: 1 }], { payment: 'installment', inst_months: 3, jshshir: '123' })).status, 400);
  assert.equal((await order([{ id: 'p4', qty: 1 }], { payment: 'installment', inst_months: 5, jshshir: '30101990123456' })).status, 400);
  assert.equal((await order([{ id: 'p4', qty: 1 }], { payment: 'installment', inst_months: 1, jshshir: '30101990123456' })).status, 400);

  // 10% ustama: 549 000 -> 603 900, 3 oy
  const r = await order([{ id: 'p4', qty: 1 }], { payment: 'installment', inst_months: 3, jshshir: '30101990123456' });
  assert.equal(r.status, 201);
  assert.equal(r.data.total, 603900);
  assert.match(r.data.receiptUrl, /\/receipt\?order=/);
  const row = db.prepare('SELECT payment_method,subtotal,inst_months,inst_monthly,inst_total,jshshir,total,delivery_fee FROM orders WHERE number=?').get(r.data.number);
  assert.equal(row.payment_method, 'installment');
  assert.equal(row.subtotal, 549000);
  assert.equal(row.inst_months, 3);
  assert.equal(row.inst_total, 603900);
  assert.equal(row.inst_monthly, 201300);
  assert.equal(row.jshshir, '30101990123456');
  assert.equal(row.total, 603900);
  const u = new URL(r.data.receiptUrl);
  const page = await call('GET', u.pathname + u.search, undefined, { cookie: false });
  assert.ok(/BO(?:&#39;|')LIB TO(?:&#39;|')LASH/.test(page.data));
  assert.ok(page.data.includes('JSHSHIR'));

  // 15% ustama: 3 290 000 -> 3 783 500, 6 oy
  const r2 = await order([{ id: 'p1', qty: 1 }], { payment: 'installment', inst_months: 6, jshshir: '30101990123456' });
  assert.equal(r2.status, 201);
  assert.equal(r2.data.total, 3783500);
  assert.equal(db.prepare('SELECT inst_monthly FROM orders WHERE number=?').get(r2.data.number).inst_monthly, 630584);
});


test('chek bilan tasdiqlash: admin kartasi, QR sahifa, chek yuklash va buyurtmalarim', async () => {
  const ack = (await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'AdminPass123' }, { cookie: false })).headers.get('set-cookie').split(';')[0];
  const card = await call('POST', '/api/admin/cards', { number: '8600 1111 2222 3333', holder: 'ALI VALIYEV', bank: 'Uzcard', active: true }, { cookie: ack });
  assert.equal(card.status, 201);
  assert.equal(card.data.active, 1);
  assert.equal((await call('POST', '/api/admin/cards', { number: '123', holder: 'X' }, { cookie: ack })).data.error, 'bad_card');

  const o = (await order([{ id: 'p3', qty: 1 }])).data;
  const u = new URL(o.payUrl);
  const token = u.searchParams.get('t');
  assert.ok(token);
  const page = await call('GET', u.pathname + u.search, undefined, { cookie: false });
  assert.equal(page.status, 200);
  assert.ok(page.data.includes('<svg'));
  assert.ok(page.data.includes('8600 1111 2222 3333'));
  assert.ok(page.data.includes('ALI VALIYEV'));
  assert.ok(!page.data.includes('8600 1234 5678 9012')); // eski test kartasi yo'q
  for (const p of ['payme', 'click', 'uzum', 'humo', 'paynet', 'bank']) assert.ok(page.data.includes(`data-provider="${p}"`));
  assert.ok(page.data.includes('provider--off')); // Alif = 0, o'chirilgan
  assert.ok(page.data.includes('Alif = 0'));
  assert.equal((await call('GET', `/pay?order=${o.number}&t=xato`, undefined, { cookie: false })).status, 404);
  assert.equal((await call('POST', `/api/pay/${o.number}/confirm`, { t: token, provider: 'alif' }, { cookie: false })).data.error, 'alif_blocked');

  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lr8VAAAAAElFTkSuQmCC';
  const up = await call('POST', `/api/pay/${o.number}/receipt`, { t: token, data: png }, { cookie: false });
  assert.equal(up.status, 201);
  assert.match(up.data.receiptUrl, /^\/uploads\/receipt-TQ-\d{6}-.+\.png$/);
  assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, path.basename(up.data.receiptUrl))));
  assert.equal((await call('POST', `/api/pay/${o.number}/receipt`, { t: 'xato', data: png }, { cookie: false })).status, 404);

  // AI chek emas / summa kam desa: chek saqlanmaydi va tasdiqlash ochilmaydi
  {
    const gcfg = require('../lib/config'); const oldKey = gcfg.openai.apiKey; const realFetch = global.fetch;
    gcfg.openai.apiKey = 'k';
    const o2 = (await order([{ id: 'p3', qty: 1 }])).data; const t2 = new URL(o2.payUrl).searchParams.get('t');
    const fake = (j) => { global.fetch = async (url, init) => (String(url).includes('api.openai.com') ? { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(j) } }] }) } : realFetch(url, init)); };
    try {
      for (const j of [{ is_receipt: false, amount: null, success: null, note: '' }, { is_receipt: true, amount: 1000, success: true, note: '' }]) {
        fake(j);
        const bad = await call('POST', `/api/pay/${o2.number}/receipt`, { t: t2, data: png }, { cookie: false });
        assert.equal(bad.status, 422); assert.equal(bad.data.error, 'receipt_rejected');
        assert.equal((await call('POST', `/api/pay/${o2.number}/confirm`, { t: t2, provider: 'click' }, { cookie: false })).data.error, 'receipt_required');
        assert.equal(db.prepare('SELECT receipt_url FROM orders WHERE number=?').get(o2.number).receipt_url, '');
      }
      fake({ is_receipt: true, amount: o2.total, success: true, to_card_last4: '3333', note: '' });
      const ok2 = await call('POST', `/api/pay/${o2.number}/receipt`, { t: t2, data: png }, { cookie: false });
      assert.equal(ok2.status, 201);
      assert.equal(ok2.data.approved, true);
      // AI aniq tasdiqlagan chek darhol PAID bo'ladi
      const conf2 = await call('POST', `/api/pay/${o2.number}/confirm`, { t: t2, provider: 'click' }, { cookie: false });
      assert.equal(conf2.status, 200);
      assert.equal(conf2.data.paymentStatus, 'PAID');
      assert.equal(conf2.data.stage, 1);
    } finally { gcfg.openai.apiKey = oldKey; global.fetch = realFetch; }
  }

  // AI o'chiq bo'lganda chek yuklansa: avtomatik PAID bo'lmaydi, admin qo'lda tekshiradi
  const conf = await call('POST', `/api/pay/${o.number}/confirm`, { t: token, provider: 'click' }, { cookie: false });
  assert.equal(conf.status, 200);
  assert.equal(conf.data.paymentStatus, 'PENDING');
  assert.equal(conf.data.pendingReview, true);
  assert.equal(conf.data.status, 'NEW');
  assert.equal(conf.data.stage, 1);
  const row = db.prepare('SELECT payment_status, payment_method, status, receipt_url, receipt_approved FROM orders WHERE number=?').get(o.number);
  assert.deepEqual({ ...row }, { payment_status: 'PENDING', payment_method: 'click', status: 'NEW', receipt_url: up.data.receiptUrl, receipt_approved: 0 });
  // Admin tasdiqlagach PAID bo'ladi
  const admPaid = await call('POST', `/api/admin/orders/${o.number}/paid`, undefined, { cookie: ack });
  assert.equal(admPaid.status, 200);
  assert.equal(admPaid.data.paymentStatus, 'PAID');

  const mine = await call('GET', '/api/my/orders');
  assert.equal(mine.status, 200);
  const found = mine.data.find((x) => x.number === o.number);
  assert.ok(found);
  assert.equal(found.stage, 1);
  assert.equal(found.payUrl, '');
});

test('to\'lovni bekor qilish qoldiqni qaytaradi', async () => {
  const before = stock('p8');
  const o = (await order([{ id: 'p8', qty: 2 }])).data;
  assert.equal(stock('p8'), before - 2);
  await call('POST', '/pay/test', `order=${o.number}&action=cancel`, { raw: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(stock('p8'), before);
  assert.equal(db.prepare('SELECT status, payment_status FROM orders WHERE number=?').get(o.number).status, 'CANCELLED');
});

test('muddati o\'tgan to\'lanmagan buyurtma qoldiqni bo\'shatadi', async () => {
  const before = stock('p8');
  const o = (await order([{ id: 'p8', qty: 1 }])).data;
  db.prepare('UPDATE orders SET created_at=? WHERE number=?').run(Date.now() - 3600_000, o.number);
  assert.ok(sweepExpired() >= 1);
  assert.equal(stock('p8'), before);
});

/* ---------- Payme ---------- */
const paymeAuth = { Authorization: 'Basic ' + Buffer.from('Paycom:payme-secret').toString('base64') };
const rpc = (method, params, auth = paymeAuth) => call('POST', '/api/payments/payme', { jsonrpc: '2.0', id: 1, method, params }, { cookie: false, headers: auth }).then((r) => r.data);

test('Payme: to\'liq hayot sikli', async () => {
  const o = (await order([{ id: 'p3', qty: 1 }], { payment: 'payme' })).data;
  const acc = { order_id: o.number }, amount = o.total * 100;
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: acc }, {})).error.code, -32504); // avtorizatsiyasiz
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: acc }, { Authorization: 'Basic ' + Buffer.from('Paycom:xato').toString('base64') })).error.code, -32504);
  assert.equal((await rpc('CheckPerformTransaction', { amount: amount + 100, account: acc })).error.code, -31001);
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: { order_id: 'TQ-000000' } })).error.code, -31050);
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: acc })).result.allow, true);
  const c1 = await rpc('CreateTransaction', { id: 'tx-1', time: Date.now(), amount, account: acc });
  assert.equal(c1.result.state, 1);
  const c2 = await rpc('CreateTransaction', { id: 'tx-1', time: Date.now(), amount, account: acc });
  assert.equal(c2.result.transaction, c1.result.transaction); // idempotent
  assert.equal((await rpc('CreateTransaction', { id: 'tx-2', time: Date.now(), amount, account: acc })).error.code, -31099); // boshqa tx band
  assert.equal((await rpc('PerformTransaction', { id: 'yoq' })).error.code, -31003);
  const p1 = await rpc('PerformTransaction', { id: 'tx-1' });
  assert.equal(p1.result.state, 2);
  const p2 = await rpc('PerformTransaction', { id: 'tx-1' });
  assert.equal(p2.result.perform_time, p1.result.perform_time); // idempotent
  assert.equal(db.prepare('SELECT payment_status FROM orders WHERE number=?').get(o.number).payment_status, 'PAID');
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: acc })).error.code, -31008); // to'langan
  assert.equal((await rpc('CheckTransaction', { id: 'tx-1' })).result.state, 2);
  const before = stock('p3');
  const cn = await rpc('CancelTransaction', { id: 'tx-1', reason: 5 });
  assert.equal(cn.result.state, -2);
  const row = db.prepare('SELECT status, payment_status FROM orders WHERE number=?').get(o.number);
  assert.deepEqual({ ...row }, { status: 'CANCELLED', payment_status: 'REFUNDED' });
  assert.equal(stock('p3'), before + 1);
  assert.equal((await rpc('NoMethod', {})).error.code, -32601);
  assert.ok((await rpc('GetStatement', { from: 0, to: Date.now() + 1000 })).result.transactions.length >= 1);
});

test('Payme: bekor qilingan tranzaksiya (to\'lovgacha)', async () => {
  const o = (await order([{ id: 'p3', qty: 1 }])).data;
  const before = stock('p3');
  await rpc('CreateTransaction', { id: 'tx-9', time: Date.now(), amount: o.total * 100, account: { order_id: o.number } });
  const c = await rpc('CancelTransaction', { id: 'tx-9', reason: 3 });
  assert.equal(c.result.state, -1);
  assert.equal(stock('p3'), before + 1);
  assert.equal((await rpc('PerformTransaction', { id: 'tx-9' })).error.code, -31008);
});

/* ---------- Click ---------- */
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const clickReq = (o, action, extra = {}) => {
  const f = { click_trans_id: '555', service_id: '111', merchant_trans_id: o.number, amount: o.total.toFixed(2), action: String(action), sign_time: '2026-11-29 13:00:00', error: '0', ...extra };
  if (action === 1) f.merchant_prepare_id = extra.merchant_prepare_id;
  const src = `${f.click_trans_id}${f.service_id}click-secret${f.merchant_trans_id}${action === 1 ? f.merchant_prepare_id : ''}${f.amount}${f.action}${f.sign_time}`;
  f.sign_string = extra.badSign ? 'x' : md5(src);
  return call('POST', '/api/payments/click', new URLSearchParams(f).toString(), { raw: true, cookie: false, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then((r) => r.data);
};
test('Click: prepare va complete', async () => {
  const o = (await order([{ id: 'p3', qty: 1 }], { payment: 'click' })).data;
  assert.equal((await clickReq(o, 0, { badSign: true })).error, -1);
  assert.equal((await clickReq({ number: 'TQ-000000', total: o.total }, 0)).error, -5);
  assert.equal((await clickReq({ number: o.number, total: o.total + 1 }, 0)).error, -2);
  const pr = await clickReq(o, 0);
  assert.equal(pr.error, 0); assert.ok(pr.merchant_prepare_id);
  const cp = await clickReq(o, 1, { merchant_prepare_id: pr.merchant_prepare_id });
  assert.equal(cp.error, 0);
  assert.equal(db.prepare('SELECT payment_status FROM orders WHERE number=?').get(o.number).payment_status, 'PAID');
  assert.equal((await clickReq(o, 1, { merchant_prepare_id: pr.merchant_prepare_id })).error, -4); // takror
  assert.equal((await clickReq(o, 0)).error, -4);
});

/* ---------- Admin ---------- */
async function login() {
  const r = await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'AdminPass123' }, { cookie: false });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.ok(/HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc));
  return sc.split(';')[0];
}
test('admin: kirish himoyasi', async () => {
  assert.equal((await call('GET', '/api/admin/products', undefined, { cookie: false })).status, 401);
  assert.equal((await call('GET', '/api/admin/orders', undefined, { cookie: false })).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'xato' }, { cookie: false })).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { email: 'yoq@test.uz', password: 'xato' }, { cookie: false })).status, 401);
});

test('admin: bir vaqtda faqat bitta sessiya va email oshkor qilinmaydi', async () => {
  const first = await login();
  const me1 = await call('GET', '/api/admin/me', undefined, { cookie: first });
  assert.equal(me1.status, 200);
  assert.equal(me1.data.ok, true);
  assert.equal(me1.data.totpEnabled, false);

  const r2 = await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'AdminPass123' }, { cookie: false });
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.data, { ok: true });
  assert.ok(!('email' in r2.data));
  const sc = r2.headers.get('set-cookie');
  assert.match(sc, /Max-Age=43200/);
  const second = sc.split(';')[0];

  assert.equal((await call('GET', '/api/admin/me', undefined, { cookie: first })).status, 401);
  assert.equal((await call('GET', '/api/admin/me', undefined, { cookie: second })).status, 200);
  assert.equal((await call('GET', '/api/admin/me', undefined, { cookie: false })).status, 401);
});

test('admin: mahsulot qo\'shish, tahrirlash, rasm yuklash, o\'chirish', async () => {
  const ck = await login();
  const h = (extra = {}) => ({ cookie: ck, ...extra });
  const bad = await call('POST', '/api/admin/products', { name_uz: 'X', name_ru: 'X', category: 'yoq', price: 10, stock: 1 }, h());
  assert.equal(bad.status, 400);
  const neg = await call('POST', '/api/admin/products', { name_uz: 'X', name_ru: 'X', category: 'audio', price: -5, stock: 1 }, h());
  assert.equal(neg.status, 400);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
  const up = await call('POST', '/api/admin/upload', { data: png.toString('base64') }, h());
  assert.equal(up.status, 201); assert.match(up.data.url, /^\/uploads\/[\w.-]+\.png$/);
  assert.equal((await call('GET', up.data.url, undefined, { cookie: false })).status, 200);
  assert.equal((await call('POST', '/api/admin/upload', { data: Buffer.from('<script>alert(1)</script>').toString('base64') }, h())).status, 400);
  const created = await call('POST', '/api/admin/products', {
    name_uz: 'Yangi Naushnik', name_ru: 'Новые наушники', category: 'audio', brand: 'Pixa', price: 150000, old_price: 200000, stock: 7,
    benefits_uz: ['Birinchi', 'Ikkinchi'], benefits_ru: ['Первое'], specs_uz: [['Vazn', '50 g']], specs_ru: [['Вес', '50 г']],
    colors: [{ uz: 'Oq', ru: 'Белый' }], image: up.data.url,
  }, h());
  assert.equal(created.status, 201); assert.equal(created.data.id, 'yangi-naushnik'); assert.equal(created.data.old, 200000);
  const pub = (await call('GET', '/api/products')).data.find((p) => p.id === 'yangi-naushnik');
  assert.equal(pub.image, up.data.url); assert.equal(pub.colors[0].ru, 'Белый');
  const badImg = await call('PUT', `/api/admin/products/${created.data.dbId}`, { ...created.data, name_uz: 'Y', name_ru: 'Y', category: 'audio', image: 'javascript:alert(1)' }, h());
  assert.equal(badImg.status, 400);
  const upd = await call('PUT', `/api/admin/products/${created.data.dbId}`, { name_uz: 'Yangi nom', name_ru: 'Новое', category: 'audio', price: 120000, old_price: 0, stock: 5, active: true }, h());
  assert.equal(upd.data.price, 120000);
  assert.equal(upd.data.colors[0].uz, 'Oq'); // yuborilmagan maydon saqlanib qoladi
  assert.equal(upd.data.benefits.uz.length, 2);
  assert.equal(upd.data.image, up.data.url);
  // rangli mahsulot buyurtmasi rangni saqlaydi
  const o = (await order([{ id: 'yangi-naushnik', color: 'Oq', qty: 1 }])).data;
  const det = await call('GET', `/api/admin/orders/${o.number}`, undefined, h());
  assert.equal(det.data.items[0].color, 'Oq');
  assert.equal((await call('DELETE', `/api/admin/products/${created.data.dbId}`, undefined, h())).data.archived, true); // buyurtma bor: arxivlanadi
  assert.ok(!(await call('GET', '/api/products')).data.find((p) => p.id === 'yangi-naushnik'));
  const tmpP = await call('POST', '/api/admin/products', { name_uz: 'Vaqtincha', name_ru: 'Врем', category: 'pc', price: 1000, stock: 1 }, h());
  assert.equal((await call('DELETE', `/api/admin/products/${tmpP.data.dbId}`, undefined, h())).data.deleted, true);
});

test('admin: buyurtma holatlari va CSRF', async () => {
  const ck = await login();
  const o = (await order([{ id: 'p7', qty: 1 }])).data;
  const patch = (s, headers) => call('PATCH', `/api/admin/orders/${o.number}`, { status: s }, { cookie: ck, headers });
  assert.equal((await patch('PACKED')).data.status, 'PACKED');
  assert.equal((await patch('NEW')).status, 409); // orqaga qaytib bo'lmaydi
  assert.equal((await patch('NOMA\'LUM')).status, 409);
  assert.equal((await patch('SHIPPED', { Origin: 'https://yomon-sayt.example' })).status, 403); // CSRF
  assert.equal((await patch('SHIPPED')).data.status, 'SHIPPED');
  assert.equal((await patch('CANCELLED')).data.status, 'CANCELLED');
  assert.equal((await patch('CONFIRMED')).status, 409); // bekor qilinganni qayta ochib bo'lmaydi
  const dash = await call('GET', '/api/admin/dashboard', undefined, { cookie: ck });
  assert.ok(dash.data.todayOrders > 0 && Array.isArray(dash.data.lowStock));
  const list = await call('GET', '/api/admin/orders?status=CANCELLED', undefined, { cookie: ck });
  assert.ok(list.data.every((x) => x.status === 'CANCELLED'));
});

test('admin: promokod va sozlamalar tekshiruvi', async () => {
  const ck = await login();
  assert.equal((await call('PUT', '/api/admin/promos/YANGI20', { percent: 20 }, { cookie: ck })).status, 200);
  assert.equal((await call('POST', '/api/promo', { code: 'yangi20', subtotal: 1000 }, { cookie: false })).data.percent, 20);
  assert.equal((await call('PUT', '/api/admin/promos/BAD', { percent: 500 }, { cookie: ck })).status, 400);
  assert.equal((await call('PUT', '/api/admin/settings', { free_from: -1, delivery_fee: 1, order_ttl_min: 30 }, { cookie: ck })).status, 400);
});

test('rate limit: buyurtma va kirish urinishlari cheklanadi', async () => {
  const ip = '203.0.113.9';
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/api/orders', { items: [] }, { cookie: false, ip });
  assert.equal(last.status, 429);
  let l2;
  for (let i = 0; i < 9; i++) l2 = await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'xato' }, { cookie: false, ip: '203.0.113.10' });
  assert.equal(l2.status, 429); // 8 urinishdan keyin to'xtaydi (to'g'ri parol bilan ham)
  assert.equal((await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'AdminPass123' }, { cookie: false, ip: '203.0.113.10' })).status, 429);
});

/* ---------- statik fayl xavfsizligi ---------- */
const rawGet = (p) => new Promise((resolve) => {
  const u = new URL(base);
  http.get({ host: u.hostname, port: u.port, path: p }, (r) => { r.resume(); resolve(r.statusCode); });
});
test('statik fayllar: katalogdan chiqib ketib bo\'lmaydi', async () => {
  for (const p of ['/..%2flib/config.js', '/%2e%2e/lib/db.js', '/../server.js', '/..%2f..%2fetc/passwd', '/data/shop.db', '/lib/config.js', '/.env', '/uploads/..%2f..%2ftest.db']) {
    const s = await rawGet(p);
    assert.ok([400, 403, 404].includes(s), `${p} -> ${s}`);
  }
});

/* ---------- SEO: mahsulot meta va rasm sitemap ---------- */
test('SEO: mahsulot sahifasida OG rasm, JSON-LD va sitemap\'da rasm havolalari', async () => {
  const page = await call('GET', '/product/p1', undefined, { cookie: false });
  assert.equal(page.status, 200);
  const html = String(page.data);
  assert.match(html, /<title>Samsung[^<]*\| Texnoqurilma<\/title>/);
  const og = html.match(/<meta property="og:image" content="([^"]+)">/);
  assert.ok(og, 'og:image tegi bor');
  assert.equal(og[1], 'http://localhost/images/p1.jpg'); // absolute URL
  assert.equal((html.match(/property="og:image"/g) || []).length, 1); // takror yo'q
  assert.match(html, /"@type":"Product"/);
  assert.ok(html.includes('rel="canonical" href="http://localhost/product/p1"'));
  assert.equal((await call('GET', '/product/yoq', undefined, { cookie: false })).status, 404);

  const sm = await call('GET', '/sitemap.xml', undefined, { cookie: false });
  assert.equal(sm.status, 200);
  assert.ok(String(sm.data).includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  assert.equal((String(sm.data).match(/<image:loc>/g) || []).length, 8);
  assert.ok(String(sm.data).includes('<image:loc>http://localhost/images/p1.jpg</image:loc>'));
});

/* ---------- sahifalar va aloqa ---------- */
test('sahifalar: ommaviy o\'qish, admin tahrirlash, noma\'lum slug 404', async () => {
  for (const s of ['delivery', 'payment', 'warranty', 'about', 'contacts']) {
    const r = await call('GET', `/api/pages/${s}`, undefined, { cookie: false });
    assert.equal(r.status, 200); assert.ok(r.data.title.uz && r.data.body.ru);
  }
  assert.equal((await call('GET', '/api/pages/nope', undefined, { cookie: false })).status, 404);
  assert.equal((await call('GET', '/api/admin/pages', undefined, { cookie: false })).status, 401);
  assert.equal((await call('PUT', '/api/admin/pages/about', { title_uz: 'A', body_uz: 'B', title_ru: 'C', body_ru: 'D' }, { cookie: false })).status, 401);
  const ck = await login();
  const list = await call('GET', '/api/admin/pages', undefined, { cookie: ck });
  assert.equal(list.data.length, 5); assert.equal(list.data[0].reviewed, false);
  const u = await call('PUT', '/api/admin/pages/about', { title_uz: 'Biz', body_uz: 'Matn', title_ru: 'Мы', body_ru: 'Текст' }, { cookie: ck });
  assert.equal(u.status, 200); assert.equal(u.data.reviewed, true);
  assert.equal((await call('GET', '/api/pages/about', undefined, { cookie: false })).data.title.uz, 'Biz');
  assert.equal((await call('PUT', '/api/admin/pages/about', { title_uz: '', body_uz: 'B', title_ru: 'C', body_ru: 'D' }, { cookie: ck })).status, 400);
});

test('aloqa sozlamalari: tekshiruv va config\'da chiqishi', async () => {
  const ck = await login();
  const put = (contact) => call('PUT', '/api/admin/settings', { free_from: 100000, delivery_fee: 30000, order_ttl_min: 30, contact }, { cookie: ck });
  assert.equal((await put({ phone: 'abc', telegram: '', address: '', hours: '' })).status, 400);
  assert.equal((await put({ phone: '', telegram: 'a b', address: '', hours: '' })).status, 400);
  assert.equal((await put({ phone: '+998 90 123 45 67', telegram: 'https://t.me/@texnoqurilma'.replace('@', ''), address: 'Toshkent', hours: '09-18' })).status, 200);
  const cfgR = await call('GET', '/api/config', undefined, { cookie: false });
  assert.equal(cfgR.data.contact.telegram, 'texnoqurilma');
  assert.equal(cfgR.data.contact.phone, '+998 90 123 45 67');
  assert.equal(cfgR.data.orderTtlMin, 30);
});

test('aloqa formasi: validatsiya, honeypot va Telegramga yuborish', async () => {
  const good = { firstName: 'Ali', lastName: 'Valiyev', phone: '+998 90 123-45-67', telegram: '@ali_uz', message: 'Salom, buyurtma haqida savol.' };
  const ok = await call('POST', '/api/contact', good, { cookie: false });
  assert.equal(ok.status, 200); assert.equal(ok.data.ok, true); assert.equal(ok.data.delivered, false);
  assert.equal((await call('POST', '/api/contact', { firstName: 'A', lastName: '', phone: '123' }, { cookie: false })).status, 400);
  assert.equal((await call('POST', '/api/contact', { ...good, telegram: 'a b' }, { cookie: false })).status, 400);
  assert.equal((await call('POST', '/api/contact', { ...good, phone: '123' }, { cookie: false })).status, 400);
  assert.equal((await call('POST', '/api/contact', good, { cookie: false, headers: { Origin: 'https://yomon-sayt.example' } })).status, 403);
  const bot = await call('POST', '/api/contact', { ...good, website: 'spam' }, { cookie: false });
  assert.equal(bot.status, 200); assert.equal(bot.data.delivered, false);
});

test('aloqa sahifasi: forma bor, TOC yo\'q, UZ/RU ishlaydi', async () => {
  const uz = await call('GET', '/contacts', undefined, { cookie: false });
  assert.equal(uz.status, 200);
  assert.ok(uz.data.includes('id="contactForm"'));
  assert.ok(uz.data.includes('Telegram username'));
  assert.ok(!uz.data.includes('ipage__toc'));
  const ru = await call('GET', '/contacts?lang=ru', undefined, { cookie: false });
  assert.equal(ru.status, 200);
  assert.ok(ru.data.includes('Отправьте сообщение'));
});


const adminLogin = async () => (await call('POST', '/api/admin/login', { email: 'a@test.uz', password: 'AdminPass123' }, { cookie: false })).headers.get('set-cookie').split(';')[0];
const reg = (b, ip) => call('POST', '/api/auth/register', b, { anon: true, cookie: false, ip });
const uLogin = (phone, password, role, ip) => call('POST', '/api/auth/login', { phone, password, role }, { anon: true, cookie: false, ip });

test('kirish darvozasi: tizimga kirmasdan katalog, buyurtma va promo yopiq', async () => {
  assert.equal((await call('GET', '/api/products', undefined, { anon: true, cookie: false })).status, 401);
  assert.equal((await call('POST', '/api/orders', {}, { anon: true, cookie: false })).status, 401);
  assert.equal((await call('POST', '/api/promo', { code: 'X' }, { anon: true, cookie: false })).status, 401);
  assert.equal((await call('GET', '/api/me', undefined, { anon: true, cookie: false })).status, 401);
  const me = await call('GET', '/api/me', undefined, { cookie: false });
  assert.equal(me.status, 200); assert.equal(me.data.user.role, 'buyer');
  assert.equal((await call('GET', '/api/products', undefined, { cookie: false })).status, 200);
});

test('haridor ro\'yxatdan o\'tishi va kirishi; sotuvchi tabidan kira olmaydi', async () => {
  assert.equal((await reg({ name: 'A', phone: '123', password: 'abcdef' })).status, 400);
  assert.equal((await reg({ name: 'Vali', phone: '+998911111111', password: '123' })).status, 400);
  const ok = await reg({ name: 'Vali Karimov', phone: '+998911111111', password: 'secret12' });
  assert.equal(ok.status, 201);
  assert.equal((await reg({ name: 'Vali Karimov', phone: '91 111 11 11', password: 'secret12' })).status, 409);
  assert.equal((await uLogin('+998911111111', 'wrongpass', 'buyer')).status, 401);
  assert.equal((await uLogin('+998911111111', 'secret12', 'buyer')).status, 200);
  assert.equal((await uLogin('+998911111111', 'secret12', 'seller')).status, 403);
});

test('admin sotuvchi qo\'shadi; sotuvchi faqat o\'z mahsulotini boshqaradi; haridorlar ko\'radi', async () => {
  const ack = await adminLogin();
  assert.equal((await call('POST', '/api/admin/users', { name: 'Sotuvchi', phone: '+998933333333', password: 'sell1234', shop: 'Gadjet Do\'kon' }, { anon: true, cookie: false })).status, 401);
  const mk = await call('POST', '/api/admin/users', { name: 'Anvar', phone: '+998933333333', password: 'sell1234', shop: 'Gadjet Do\'kon' }, { anon: true, cookie: ack });
  assert.equal(mk.status, 201); assert.equal(mk.data.role, 'seller');
  assert.equal((await call('POST', '/api/admin/users', { name: 'Anvar', phone: '+998933333333', password: 'sell1234', shop: 'X1' }, { anon: true, cookie: ack })).status, 409);
  const lg = await uLogin('+998933333333', 'sell1234', 'seller');
  assert.equal(lg.status, 200);
  const sck = lg.headers.get('set-cookie').split(';')[0];
  // haridor sotuvchi API'sidan foydalana olmaydi
  assert.equal((await call('GET', '/api/seller/products', undefined, { cookie: false })).status, 403);
  const add = await call('POST', '/api/seller/products', { name_uz: 'Test quloqchin', category: 'audio', price: 150000, stock: 5, short_uz: 'Yaxshi', colors: ['Qora'] }, { anon: true, cookie: sck });
  assert.equal(add.status, 201);
  assert.equal(add.data.name.ru, 'Test quloqchin'); assert.equal(add.data.seller, "Gadjet Do'kon");
  const id = add.data.dbId, slug = add.data.id;
  // haridor katalogda ko'radi
  assert.ok((await call('GET', '/api/products', undefined, { cookie: false })).data.some((p) => p.id === slug));
  // boshqa sotuvchi tegolmaydi
  await call('POST', '/api/admin/users', { name: 'Boshqa', phone: '+998944444444', password: 'sell1234', shop: 'Boshqa do\'kon' }, { anon: true, cookie: ack });
  const sck2 = (await uLogin('+998944444444', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  assert.equal((await call('PUT', `/api/seller/products/${id}`, { price: 1 }, { anon: true, cookie: sck2 })).status, 404);
  assert.equal((await call('DELETE', `/api/seller/products/${id}`, undefined, { anon: true, cookie: sck2 })).status, 404);
  const upd = await call('PUT', `/api/seller/products/${id}`, { price: 140000 }, { anon: true, cookie: sck });
  assert.equal(upd.status, 200); assert.equal(upd.data.price, 140000); assert.equal(upd.data.name.uz, 'Test quloqchin');
  // admin hamma mahsulotni ko'radi va yashira oladi
  const all = await call('GET', '/api/admin/products', undefined, { anon: true, cookie: ack });
  assert.ok(all.data.some((p) => p.id === slug && p.seller === "Gadjet Do'kon"));
  assert.equal((await call('PUT', `/api/admin/products/${id}`, { hidden: 1 }, { anon: true, cookie: ack })).status, 200);
  assert.ok(!(await call('GET', '/api/products', undefined, { cookie: false })).data.some((p) => p.id === slug));
  assert.equal((await order([{ id: slug, qty: 1 }])).status, 409);
  await call('PUT', `/api/admin/products/${id}`, { hidden: 0 }, { anon: true, cookie: ack });
  // buyurtma sotuvchiga ko'rinadi
  const o = await order([{ id: slug, qty: 2, color: 'Qora' }]);
  assert.equal(o.status, 201);
  const so = await call('GET', '/api/seller/orders', undefined, { anon: true, cookie: sck });
  assert.equal(so.data.length, 1); assert.equal(so.data[0].items[0].qty, 2); assert.equal(so.data[0].total, 280000);
  assert.equal((await call('GET', '/api/seller/orders', undefined, { anon: true, cookie: sck2 })).data.length, 0);
  // sotuvchi o'z mahsuloti sotilgan buyurtma holatini yangilaydi; admin panelda ham ko'rinadi
  const num = o.data.number;
  const up = await call('PATCH', `/api/seller/orders/${num}`, { status: 'CONFIRMED' }, { anon: true, cookie: sck });
  assert.equal(up.status, 200); assert.equal(up.data.status, 'CONFIRMED');
  assert.equal(up.data.status_updated_role, 'seller'); assert.ok(up.data.status_updated_by);
  const so2 = await call('GET', '/api/seller/orders', undefined, { anon: true, cookie: sck });
  assert.equal(so2.data.find((x) => x.number === num).status, 'CONFIRMED');
  const ad = await call('GET', `/api/admin/orders/${num}`, undefined, { anon: true, cookie: ack });
  assert.equal(ad.data.status, 'CONFIRMED'); assert.equal(ad.data.status_updated_role, 'seller');
  // boshqa sotuvchi, haridor va bekor qilishga ruxsat yo'q
  assert.equal((await call('PATCH', `/api/seller/orders/${num}`, { status: 'PACKED' }, { anon: true, cookie: sck2 })).status, 404);
  assert.equal((await call('PATCH', `/api/seller/orders/${num}`, { status: 'PACKED' }, { cookie: false })).status, 403);
  assert.equal((await call('PATCH', `/api/seller/orders/${num}`, { status: 'CANCELLED' }, { anon: true, cookie: sck })).status, 403);
  assert.equal((await call('PATCH', `/api/seller/orders/${num}`, { status: 'NEW' }, { anon: true, cookie: sck })).status, 409);
});

test('admin foydalanuvchini bloklaydi: kira olmaydi, sessiyasi tugaydi, mahsulotlari yashirinadi', async () => {
  const ack = await adminLogin();
  const users = (await call('GET', '/api/admin/users', undefined, { anon: true, cookie: ack })).data;
  const seller = users.find((u) => u.phone === '+998933333333');
  const sck = (await uLogin('+998933333333', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/me', undefined, { anon: true, cookie: sck })).status, 200);
  const hasLive = async () => (await call('GET', '/api/products', undefined, { cookie: false })).data.some((p) => p.name.uz === 'Test quloqchin');
  assert.ok(await hasLive());
  assert.equal((await call('PATCH', `/api/admin/users/${seller.id}`, { status: 'blocked' }, { anon: true, cookie: ack })).status, 200);
  assert.equal((await call('GET', '/api/me', undefined, { anon: true, cookie: sck })).status, 401);
  assert.equal((await uLogin('+998933333333', 'sell1234', 'seller')).status, 403);
  assert.ok(!(await hasLive()));
  await call('PATCH', `/api/admin/users/${seller.id}`, { status: 'active', password: 'newpass99' }, { anon: true, cookie: ack });
  assert.equal((await uLogin('+998933333333', 'sell1234', 'seller')).status, 401);
  assert.equal((await uLogin('+998933333333', 'newpass99', 'seller')).status, 200);
  assert.ok(await hasLive());
  assert.equal((await call('PATCH', `/api/admin/users/${seller.id}`, { status: 'zzz' }, { anon: true, cookie: ack })).status, 400);
});

test('tasdiqlash rejimi: yangi haridor admin ruxsatini kutadi', async () => {
  const ack = await adminLogin();
  const put = (mode) => call('PUT', '/api/admin/settings', { free_from: 100000, delivery_fee: 30000, order_ttl_min: 30, signup_mode: mode }, { anon: true, cookie: ack });
  assert.equal((await put('approval')).status, 200);
  const r = await reg({ name: 'Kutuvchi', phone: '+998955555555', password: 'wait1234' });
  assert.equal(r.status, 202);
  assert.equal((await uLogin('+998955555555', 'wait1234', 'buyer')).status, 403);
  const u = (await call('GET', '/api/admin/users', undefined, { anon: true, cookie: ack })).data.find((x) => x.phone === '+998955555555');
  assert.equal(u.status, 'pending');
  await call('PATCH', `/api/admin/users/${u.id}`, { status: 'active' }, { anon: true, cookie: ack });
  assert.equal((await uLogin('+998955555555', 'wait1234', 'buyer')).status, 200);
  assert.equal((await put('bad')).status, 400);
  await put('open');
});

test('OpenAI modellar ro\'yxati: admin almashtiradi, so\'rov tanlangan modelga ketadi', async () => {
  const ack = await adminLogin();
  const gcfg = require('../lib/config'); const { askOpenai, OPENAI_MODELS } = require('../lib/openai');
  assert.deepEqual(OPENAI_MODELS, ['gpt-4o-mini', 'gpt-4o']);
  const s0 = (await call('GET', '/api/admin/settings', undefined, { anon: true, cookie: ack })).data;
  assert.deepEqual(s0.openai_models, OPENAI_MODELS);
  assert.equal((await call('PUT', '/api/admin/settings', { ...s0, openai_model: 'gpt-2' }, { anon: true, cookie: ack })).status, 400);
  const oldKey = gcfg.openai.apiKey, realFetch = global.fetch; gcfg.openai.apiKey = 'k';
  let model = '';
  global.fetch = async (u, i) => (String(u).includes('api.openai.com') ? (model = JSON.parse(i.body).model, { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) }) : realFetch(u, i));
  try {
    const put = await call('PUT', '/api/admin/settings', { ...s0, openai_model: 'gpt-4o-mini' }, { anon: true, cookie: ack });
    assert.equal(put.status, 200);
    await askOpenai({ system: 's', messages: [{ role: 'user', text: 'x' }] });
    assert.equal(model, 'gpt-4o-mini');
    await call('PUT', '/api/admin/settings', { ...s0, openai_model: 'gpt-4o' }, { anon: true, cookie: ack });
    await askOpenai({ system: 's', messages: [{ role: 'user', text: 'x' }] });
    assert.equal(model, 'gpt-4o');
  } finally { gcfg.openai.apiKey = oldKey; global.fetch = realFetch; }
});

test('savdogar AI chat: qoralama tayyorlaydi, bazaga yozmaydi; tasdiqlangach sotuvga chiqadi', async () => {
  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Zafar', phone: '+998966666666', password: 'sell1234', shop: 'AI Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998966666666', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const chat = (b, ck = sck) => call('POST', '/api/seller/ai-chat', b, { anon: true, cookie: ck });
  const msgs = [{ role: 'user', text: 'Samsung A25 telefon 3200000 so\'m, omborda 10 ta, qora' }];
  // kalit yo'q
  assert.equal((await chat({ messages: msgs })).data.error, 'ai_off');
  const gcfg = require('../lib/config'); const oldKey = gcfg.openai.apiKey, realFetch = global.fetch; gcfg.openai.apiKey = 'k';
  let sentBody = null;
  const fake = (obj) => { global.fetch = async (u, i) => (String(u).includes('api.openai.com') ? (sentBody = JSON.parse(i.body), { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] }) }) : realFetch(u, i)); };
  try {
    assert.equal((await chat({ messages: msgs }, buyerCk)).status, 403); // haridor kira olmaydi
    assert.equal((await chat({ messages: [] })).status, 400);
    const before = db.prepare('SELECT COUNT(*) n FROM products').get().n;
    fake({ reply: 'Tayyor!', image_mode: 'own', draft: { name_uz: 'Samsung Galaxy A25', name_ru: 'Samsung Galaxy A25', category: 'phones', brand: 'Samsung', price: 3200000, stock: 10, short_uz: 'Qora telefon', benefits_uz: ['Katta ekran'], specs_uz: [['Rang', 'Qora']], colors: [{ uz: 'Qora', ru: 'Чёрный' }] } });
    const r = await chat({ messages: msgs });
    assert.equal(r.status, 200); assert.equal(r.data.reply, 'Tayyor!');
    assert.equal(r.data.draft.price, 3200000); assert.deepEqual(r.data.missing, []);
    assert.equal(r.data.draft.benefits_ru[0], 'Katta ekran'); // ruscha bo'sh bo'lsa uzbekchadan to'ldiriladi
    assert.ok(sentBody.messages[0].content.includes('phones'));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM products').get().n, before); // hali sotuvda emas
    // yaroqsiz kategoriya va savdogar aytmagan narx: tasdiqlab bo'lmaydi
    fake({ reply: 'Narxi?', draft: { name_uz: 'Kabel', category: 'yoq-kategoriya', price: 99999, stock: 5 } });
    const r2 = await chat({ messages: [{ role: 'user', text: 'Kabel sotmoqchiman' }] });
    assert.deepEqual(r2.data.missing.sort(), ['category', 'price', 'stock']);
    // rasm bilan: saqlanadi va AI ga yuboriladi
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lr8VAAAAAElFTkSuQmCC';
    const r3 = await chat({ messages: msgs, image: { data: png } });
    assert.match(r3.data.imageUrl, /^\/uploads\/.+\.png$/);
    assert.ok(sentBody.messages.at(-1).content.some((p) => p.type === 'image_url' && p.image_url.url.startsWith('data:image/png;base64,')));
    assert.equal((await chat({ messages: msgs, image: { data: 'AAAA' } })).status, 400);
    // AI xato bersa
    global.fetch = async (u, i) => (String(u).includes('api.openai.com') ? { ok: false, status: 500, json: async () => ({}) } : realFetch(u, i));
    assert.equal((await chat({ messages: msgs })).data.error, 'ai_failed');
    // tasdiqlash: mavjud API bilan sotuvga chiqadi
    const ok = await call('POST', '/api/seller/products', { ...r.data.draft, image: r3.data.imageUrl, active: true }, { anon: true, cookie: sck });
    assert.equal(ok.status, 201); assert.equal(ok.data.name.ru, 'Samsung Galaxy A25'); assert.equal(ok.data.colors[0].ru, 'Чёрный');
    assert.ok((await call('GET', '/api/products', undefined, { cookie: false })).data.some((p) => p.id === ok.data.id));
  } finally { gcfg.openai.apiKey = oldKey; global.fetch = realFetch; }
});

test('AI rasm topsin: parallel qidiruv, o\'lcham filtri, OpenAI ishlamasa ham topadi, vaqt chegarasi, ichki manzillar yopiq', async () => {
  const W = require('../lib/web-image'); const gcfg = require('../lib/config');
  assert.ok(W.isPrivateIp('127.0.0.1') && W.isPrivateIp('10.0.0.5') && W.isPrivateIp('192.168.1.1') && W.isPrivateIp('169.254.169.254') && W.isPrivateIp('::1') && W.isPrivateIp('::ffff:10.0.0.1'));
  assert.ok(!W.isPrivateIp('8.8.8.8'));
  assert.deepEqual(W.ogImages('<meta property="og:image" content="/a.png"><meta content="https://x.uz/b.jpg" name="twitter:image"><script type="application/ld+json">{"@type":"Product","image":["/c.jpg",{"url":"https://x.uz/d.jpg"}]}</script>', 'https://s.uz/p'),
    ['https://s.uz/a.png', 'https://x.uz/b.jpg', 'https://s.uz/c.jpg', 'https://x.uz/d.jpg']);
  assert.deepEqual(W.bingImages('m="{&quot;murl&quot;:&quot;https://i.uz/a.jpg&quot;,&quot;t&quot;:1}" {"murl":"https://i.uz/b.png"}'), ['https://i.uz/a.jpg', 'https://i.uz/b.png']);
  const mkPng = (w, h, pad) => { const b = Buffer.alloc(33 + pad); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  assert.deepEqual(W.imageSize(mkPng(640, 480, 10)), { w: 640, h: 480 });

  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Rasmchi', phone: '+998977777777', password: 'sell1234', shop: 'Rasm Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998977777777', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const find = (b, ck = sck) => call('POST', '/api/seller/ai-image', b, { anon: true, cookie: ck });
  assert.equal((await find({ name: 'Samsung A25' }, buyerCk)).status, 403);
  assert.equal((await find({})).status, 400);

  const big = mkPng(900, 900, 12500), tiny = mkPng(60, 60, 12500);
  const oldKey = gcfg.openai.apiKey, oldLookup = W.deps.lookup, realFetch = global.fetch; gcfg.openai.apiKey = 'k';
  const hit = []; let bingHtml = '', openaiMode = 'ok';
  W.deps.lookup = async (h) => [{ address: h.startsWith('internal') ? '10.0.0.7' : '93.184.216.34' }];
  global.fetch = async (u, init) => {
    const url = String(u); hit.push(url);
    const html = (t) => new Response(t, { status: 200, headers: { 'content-type': 'text/html' } });
    const png = (b) => new Response(b, { status: 200, headers: { 'content-type': 'image/png' } });
    if (url.includes('api.openai.com')) {
      if (openaiMode === 'down') return { ok: false, status: 500, json: async () => ({}) };
      const b = JSON.parse(init.body); const gem = (t) => ({ ok: true, json: async () => ({ choices: [{ message: { content: t } }] }) });
      return /exact product photos/.test(init.body) ? gem(openaiMode === 'none' ? 'topilmadi' : 'https://internal.evil/page\nhttps://shop.example/samsung-a25') : gem('{"match":true}');
    }
    if (url.startsWith('https://www.google.com/search')) return html('<html></html>');
    if (url.startsWith('https://www.bing.com/images/search')) return html(bingHtml);
    if (url === 'https://img.example/logo.svg') return new Response('<svg/>', { status: 200 });
    if (url === 'https://img.example/small.png') return png(tiny);
    if (url === 'https://img.example/blocked.png') return new Response('no', { status: 403 });
    if (url === 'https://img.example/big.png') return png(big);
    if (url === 'https://shop.example/samsung-a25') return html('<html><meta property="og:image" content="/img/a25.png"></html>');
    if (url === 'https://shop.example/img/a25.png') return png(big);
    return realFetch(u, init);
  };
  try {
    openaiMode = 'none';
    // 1) Qidiruv: svg o'tkazib yuboriladi, kichik va yopiq rasm rad etiladi, katta tanlanadi
    bingHtml = ['logo.svg', 'small.png', 'blocked.png', 'big.png'].map((f) => `m="{&quot;murl&quot;:&quot;https://img.example/${f}&quot;}"`).join(' ');
    const r = await find({ name: 'Galaxy A25', brand: 'Samsung' });
    assert.equal(r.status, 200); assert.match(r.data.imageUrl, /^\/uploads\/.+\.png$/); assert.equal(r.data.source, 'img.example');
    assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, path.basename(r.data.imageUrl))));
    assert.equal(W.config.budgetMs, 10000); assert.ok(r.data.ms <= 10000, 'rasm qidirish belgilangan vaqtdan oshmasligi kerak');
    assert.ok(!hit.includes('https://img.example/logo.svg'));
    // 2) OpenAI ishlamasa ham rasm topiladi (tekshiruvsiz)
    openaiMode = 'down';
    assert.equal((await find({ name: 'Galaxy A25', brand: 'Samsung' })).status, 200);
    // 3) Qidiruv bo'sh: OpenAI topgan sahifadan og:image; ichki manzilga so'rov ketmaydi
    openaiMode = 'ok'; bingHtml = 'm="{&quot;murl&quot;:&quot;https://internal.evil/page&quot;}" m="{&quot;murl&quot;:&quot;https://shop.example/samsung-a25&quot;}"'; hit.length = 0;
    const r3 = await find({ name: 'Galaxy A25', brand: 'Samsung' });
    assert.equal(r3.status, 200); assert.equal(r3.data.source, 'shop.example');
    assert.ok(!hit.some((x) => x.includes('internal.evil')));
    // 4) hech narsa topilmasa: sababi qaytariladi
    bingHtml = '<html></html>';
    global.fetch = async (u, init) => (String(u).includes('api.openai.com') ? { ok: true, json: async () => ({ choices: [{ message: { content: 'topilmadi' } }] }) } : String(u).includes('bing.com') || String(u).includes('google.com') ? new Response('<html></html>', { status: 200 }) : realFetch(u, init));
    const nf = await find({ name: 'Noma\'lum narsa' });
    assert.equal(nf.status, 404); assert.equal(nf.data.error, 'image_not_found'); assert.match(nf.data.detail, /natija yo'q/);
    // 4b) hamma manba osilib qolsa: belgilangan vaqtda to'xtaydi
    W.config.budgetMs = 400;
    global.fetch = (u, init) => (String(u).includes('localhost') || String(u).includes('127.0.0.1') ? realFetch(u, init) : new Promise(() => {}));
    const t0 = Date.now(); const hang = await find({ name: 'Osilgan', brand: 'X' });
    assert.equal(hang.status, 404); assert.ok(Date.now() - t0 < 3000); assert.match(hang.data.detail, /soniyada/);
    W.config.budgetMs = 10000;
    // 5) topilgan rasm bilan mahsulot sotuvga chiqadi va rasm hammaga ochiq havola bo'lib turadi
    const ok = await call('POST', '/api/seller/products', { name_uz: 'Galaxy A25', category: 'phones', price: 3200000, stock: 3, image: r.data.imageUrl }, { anon: true, cookie: sck });
    assert.equal(ok.status, 201); assert.equal(ok.data.image, r.data.imageUrl);
    const pub = (await call('GET', '/api/products', undefined, { cookie: false })).data.find((p) => p.id === ok.data.id);
    assert.equal(pub.image, r.data.imageUrl);
    const imgRes = await fetch(base + ok.data.image);
    assert.equal(imgRes.status, 200);
    assert.match(imgRes.headers.get('content-type') || '', /^image\/png/);
    assert.ok((await imgRes.arrayBuffer()).byteLength > 0);
  } finally { gcfg.openai.apiKey = oldKey; W.deps.lookup = oldLookup; global.fetch = realFetch; }
});

test('savdogar Telegram username: admin qo\'shganda va savdogar o\'zi kiritganda saqlanadi; botga ulanganlik ko\'rsatiladi', async () => {
  const ack = await adminLogin();
  const mk = (b) => call('POST', '/api/admin/users', { name: 'Tg Savdogar', shop: 'Tg Do\'kon', password: 'sell1234', ...b }, { anon: true, cookie: ack });
  assert.equal((await mk({ phone: '+998911000001', telegram: 'a b' })).status, 400);
  assert.equal((await mk({ phone: '+998911000001', telegram: '@tg_savdogar' })).status, 201);
  const row = (await call('GET', '/api/admin/users', undefined, { anon: true, cookie: ack })).data.find((u) => u.phone === '+998911000001');
  assert.equal(row.telegram, 'tg_savdogar');
  const sck = (await uLogin('+998911000001', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const get = () => call('GET', '/api/seller/telegram', undefined, { anon: true, cookie: sck });
  const put = (telegram, ck = sck) => call('PUT', '/api/seller/telegram', { telegram }, { anon: true, cookie: ck });
  let st = (await get()).data;
  assert.equal(st.username, 'tg_savdogar'); assert.equal(st.linked, false); assert.equal(st.lowStock, 5);
  assert.equal((await put('x y')).status, 400);
  assert.equal((await put('@Yangi_Nom')).data.username, 'Yangi_Nom');
  require('../lib/restock').rememberContact({ username: 'yangi_nom', first_name: 'T' }, 4242); // botga /start bosdi
  assert.equal((await get()).data.linked, true);
  assert.equal((await put('')).data.username, '');
  assert.equal((await put('@abcde', buyerCk)).status, 403); // haridor o'zgartira olmaydi
});

test('AI chat: savdogar "rasmni AI qo\'ysin" desa, OpenAI + qidiruv rasm topadi va savdogarga ko\'rsatiladi (tasdiqlamaguncha sotuvga chiqmaydi)', async () => {
  const W = require('../lib/web-image'); const gcfg = require('../lib/config');
  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Rasm AI', phone: '+998911000002', password: 'sell1234', shop: 'Rasm AI Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998911000002', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const chat = (b) => call('POST', '/api/seller/ai-chat', b, { anon: true, cookie: sck });
  const mkPng = (w, h, pad) => { const b = Buffer.alloc(33 + pad); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const big = mkPng(900, 900, 12500);
  const oldKey = gcfg.openai.apiKey, oldLookup = W.deps.lookup, realFetch = global.fetch; gcfg.openai.apiKey = 'k';
  W.deps.lookup = async () => [{ address: '93.184.216.34' }];
  let mode = 'ai'; let found = true;
  const draft = { name_uz: 'Samsung Galaxy A25', category: 'phones', brand: 'Samsung', price: 3200000, stock: 10 };
  global.fetch = async (u, init) => {
    const url = String(u);
    if (url.includes('api.openai.com')) {
      const b = JSON.parse(init.body);
      if (/exact product photos/.test(init.body)) return { ok: true, json: async () => ({ choices: [{ message: { content: 'topilmadi' } }] }) };
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ reply: 'Rasmni qidiraman.', image_mode: mode, draft }) } }] }) };
    }
    if (url.startsWith('https://www.google.com/search')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.startsWith('https://www.bing.com/images/search')) return new Response(found ? 'm="{&quot;murl&quot;:&quot;https://img.example/a25.png&quot;}"' : '<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url === 'https://img.example/a25.png') return new Response(big, { status: 200, headers: { 'content-type': 'image/png' } });
    return realFetch(u, init);
  };
  try {
    const before = db.prepare('SELECT COUNT(*) n FROM products').get().n;
    const msgs = [{ role: 'user', text: 'Samsung A25, 3200000 so\'m, 10 ta. Rasmni AI qo\'ysin' }];
    const r = await chat({ messages: msgs });
    assert.equal(r.status, 200);
    assert.match(r.data.imageUrl, /^\/uploads\/.+\.png$/);
    assert.equal(r.data.imageSource, 'img.example');
    assert.match(r.data.reply, /Rasmni topdim/);
    assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, path.basename(r.data.imageUrl))));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM products').get().n, before); // savdogar tasdiqlamaguncha sotuvda emas
    // rasm topilmasa: sabab va o'zi yuklash tavsiyasi
    found = false;
    const nf = await chat({ messages: msgs });
    assert.equal(nf.status, 200); assert.equal(nf.data.imageUrl, ''); assert.ok(nf.data.imageNote); assert.match(nf.data.reply, /o'zingiz yuklang/);
    // savdogar rasmni o'zi yuklaydigan bo'lsa: qidiruv yo'q
    mode = 'own'; found = true;
    const own = await chat({ messages: msgs });
    assert.equal(own.data.imageUrl, '');
  } finally { gcfg.openai.apiKey = oldKey; W.deps.lookup = oldLookup; global.fetch = realFetch; }
});

test('AI rasm: Tavily kaliti bilan rasm topiladi (GOOGLE_CSE_ID ga tvly- kalit qo\'yilgan bo\'lsa ham)', async () => {
  const W = require('../lib/web-image'); const gcfg = require('../lib/config');
  
  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Tavily', phone: '+998911000003', password: 'sell1234', shop: 'Tavily Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998911000003', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const mkPng = (w, h, pad) => { const b = Buffer.alloc(33 + pad); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const big = mkPng(800, 800, 12500);
  const oldTav = gcfg.tavily.key, oldLookup = W.deps.lookup, realFetch = global.fetch; gcfg.tavily.key = 'tvly-test';
  W.deps.lookup = async () => [{ address: '93.184.216.34' }];
  let auth = '';
  global.fetch = async (u, init) => {
    const url = String(u);
    if (url === 'https://api.tavily.com/search') { auth = init.headers.Authorization; return new Response(JSON.stringify({ images: ['https://cdn.example/x.png'], results: [] }), { status: 200 }); }
    if (url.startsWith('https://www.google.com/search')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.startsWith('https://www.bing.com')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url === 'https://cdn.example/x.png') return new Response(big, { status: 200, headers: { 'content-type': 'image/png' } });
    return realFetch(u, init);
  };
  try {
    const r = await call('POST', '/api/seller/ai-image', { name: 'Galaxy A25', brand: 'Samsung' }, { anon: true, cookie: sck });
    assert.equal(r.status, 200); assert.equal(r.data.source, 'cdn.example'); assert.equal(auth, 'Bearer tvly-test');
  } finally { gcfg.tavily.key = oldTav; W.deps.lookup = oldLookup; global.fetch = realFetch; }
});

test('AI chat: model image_mode qaytarmasa ham, "rasmni AI qo\'ysin" matnidan rasm qidiriladi; "o\'zim yuklayman" desa qidirilmaydi', async () => {
  const W = require('../lib/web-image'); const gcfg = require('../lib/config');
  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Fallback', phone: '+998911000004', password: 'sell1234', shop: 'FB Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998911000004', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const chat = (text) => call('POST', '/api/seller/ai-chat', { messages: [{ role: 'user', text }] }, { anon: true, cookie: sck });
  const mkPng = (w, h, pad) => { const b = Buffer.alloc(33 + pad); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const big = mkPng(800, 800, 12500);
  const oldKey = gcfg.openai.apiKey, oldLookup = W.deps.lookup, realFetch = global.fetch; gcfg.openai.apiKey = 'k';
  W.deps.lookup = async () => [{ address: '93.184.216.34' }];
  global.fetch = async (u, init) => {
    const url = String(u);
    if (url.includes('api.openai.com')) {
      if (/exact product photos/.test(init.body)) return { ok: true, json: async () => ({ choices: [{ message: { content: 'yoq' } }] }) };
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ reply: 'Xo\'p.', draft: { name_uz: 'Kabel Type-C', category: 'accessories', price: 50000, stock: 9 } }) } }] }) };
    }
    if (url.startsWith('https://www.google.com/search')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.startsWith('https://www.bing.com')) return new Response('m="{&quot;murl&quot;:&quot;https://img.example/k.png&quot;}"', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url === 'https://img.example/k.png') return new Response(big, { status: 200, headers: { 'content-type': 'image/png' } });
    return realFetch(u, init);
  };
  try {
    assert.match((await chat('Kabel Type-C 50000, 9 ta. Rasmni AI qo\'ysin')).data.imageUrl, /^\/uploads\//);
    assert.match((await chat('rasmni ai topib qo\'y')).data.imageUrl, /^\/uploads\//);
    assert.equal((await chat('Kabel Type-C 50000, 9 ta. Rasmni o\'zim yuklayman')).data.imageUrl, '');
    assert.equal((await call('POST', '/api/seller/ai-chat', { messages: [{ role: 'user', text: 'Narxi 50000, 9 ta' }], draft: { name_uz: 'Kabel Type-C', category: 'accessories' } }, { anon: true, cookie: sck })).data.imageUrl, '');
  } finally { gcfg.openai.apiKey = oldKey; W.deps.lookup = oldLookup; global.fetch = realFetch; }
});

test('AI rasm: aynan o\'sha model tanlanadi (boshqa model/versiya rad etiladi) va tasdiqlangan mahsulot rasmi do\'kon katalogida chiqadi', async () => {
  const W = require('../lib/web-image'); const gcfg = require('../lib/config');
  const mkPng = (w, h, pad) => { const b = Buffer.alloc(33 + pad); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const right = mkPng(800, 800, 13000), wrongModel = mkPng(1200, 1200, 13000);
  const ack = await adminLogin();
  await call('POST', '/api/admin/users', { name: 'Aniq', phone: '+998955555500', password: 'sell1234', shop: 'Aniq Do\'kon' }, { anon: true, cookie: ack });
  const sck = (await uLogin('+998955555500', 'sell1234', 'seller')).headers.get('set-cookie').split(';')[0];
  const oldLookup = W.deps.lookup, realFetch = global.fetch;
  W.deps.lookup = async () => [{ address: '93.184.216.34' }];
  const bing = [
    { u: 'https://a.example/galaxy-a35.png', t: 'Samsung Galaxy A35 5G black' },   // boshqa model: kattaroq, lekin rad etiladi
    { u: 'https://b.example/galaxy-a25-pro.png', t: 'Samsung Galaxy A25 Pro' },     // boshqa versiya: rad
    { u: 'https://c.example/a25.png', t: 'Samsung Galaxy A25 128GB black smartphone' },
  ];
  global.fetch = async (u, init) => {
    const url = String(u);
    if (url.startsWith('https://www.bing.com/images/search')) return new Response(bing.map((b) => `m="{&quot;murl&quot;:&quot;${b.u}&quot;,&quot;t&quot;:&quot;${b.t}&quot;}"`).join(' '), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.startsWith('https://www.google.com/search')) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (url === 'https://c.example/a25.png') return new Response(right, { status: 200, headers: { 'content-type': 'image/png' } });
    if (url.startsWith('https://a.example/') || url.startsWith('https://b.example/')) return new Response(wrongModel, { status: 200, headers: { 'content-type': 'image/png' } });
    return realFetch(u, init);
  };
  try {
    const r = await call('POST', '/api/seller/ai-image', { name: 'Galaxy A25 128GB qora', brand: 'Samsung' }, { anon: true, cookie: sck });
    assert.equal(r.status, 200); assert.equal(r.data.source, 'c.example');
    const saved = fs.readFileSync(path.join(process.env.UPLOAD_DIR, path.basename(r.data.imageUrl)));
    assert.ok(saved.equals(right), 'aynan A25 rasmi saqlanishi kerak');
    // tasdiqlash: do'kon katalogida rasm bor va fayl haqiqatan beriladi
    const ok = await call('POST', '/api/seller/products', { name_uz: 'Samsung Galaxy A25 128GB', category: 'phones', price: 3200000, stock: 4, image: r.data.imageUrl }, { anon: true, cookie: sck });
    assert.equal(ok.status, 201);
    const shop = (await call('GET', '/api/products', undefined, { cookie: false })).data.find((p) => p.id === ok.data.id);
    assert.equal(shop.image, r.data.imageUrl);
    global.fetch = realFetch;
    const img = await fetch(base + shop.image);
    assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
  } finally { W.deps.lookup = oldLookup; global.fetch = realFetch; }
});

test('logout CSRF bilan ishlaydi va sessiyani o\'chiradi', async () => {
  const reg = await call('POST', '/api/auth/register', { name: 'Chiqish Test', phone: '+998901112233', password: 'buyer123' }, { anon: true });
  assert.equal(reg.status, 201);
  const uCk = reg.headers.get('set-cookie').split(';')[0];
  const csrfRes = await call('GET', '/api/csrf', undefined, { anon: true, cookie: uCk });
  const csrfSet = csrfRes.headers.get('set-cookie') || '';
  const csrfTok = (csrfSet.match(/tq_csrf=([^;]+)/) || [])[1];
  assert.ok(csrfTok);

  const me1 = await call('GET', '/api/me', undefined, { anon: true, cookie: `${uCk}; tq_csrf=${csrfTok}` });
  assert.equal(me1.status, 200);

  // CSRF sarlavhasiz chiqish 403 qaytaradi (avval _fetch shunday yiqilardi)
  const badOut = await call('POST', '/api/auth/logout', undefined, { anon: true, cookie: `${uCk}; tq_csrf=${csrfTok}` });
  assert.equal(badOut.status, 403);

  // CSRF sarlavhasi bilan chiqish sessiyani o'chiradi
  const okOut = await call('POST', '/api/auth/logout', undefined, {
    anon: true,
    cookie: `${uCk}; tq_csrf=${csrfTok}`,
    headers: { 'X-CSRF-Token': csrfTok },
  });
  assert.equal(okOut.status, 200);
  assert.match(okOut.headers.get('set-cookie') || '', /tq_user=;\s*Max-Age=0/);

  const me2 = await call('GET', '/api/me', undefined, { anon: true, cookie: uCk });
  assert.equal(me2.status, 401);
});

test('AI maslahat (/advice va /api/ai-advice): katalogdan tavsiya beradi, yo\'q bo\'lsa Telegram adminga xabar yuboradi', async () => {
  const gcfg = require('../lib/config');
  // /advice SPA sahifasi va i18n fayllar tekshiruvi
  const page = await call('GET', '/advice', undefined, { anon: true });
  assert.equal(page.status, 200);
  assert.match(page.data, /<div id="app"><\/div>/);
  const uz = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n', 'uz.json'), 'utf8'));
  const ru = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n', 'ru.json'), 'utf8'));
  assert.ok(uz.nav.advice && uz.advice && Array.isArray(uz.advice.examples));
  assert.ok(ru.nav.advice && ru.advice && Array.isArray(ru.advice.examples));
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(appJs, /function viewAdvice\(\)/);
  assert.match(appJs, /function bindAdvice\(\)/);
  assert.doesNotMatch(appJs, /_fetch\('\/api\/auth\/logout'/);

  // Avtorizatsiyasiz rad etiladi
  const unauth = await call('POST', '/api/ai-advice', { message: 'telefon' }, { anon: true });
  assert.equal(unauth.status, 401);

  const oldKey = gcfg.openai.apiKey;
  const oldTgTok = gcfg.telegram.token;
  const oldTgChat = gcfg.telegram.chatId;
  const oldTgAdmins = gcfg.telegram.adminIds;
  const realFetch = global.fetch;

  gcfg.openai.apiKey = 'test-openai-key';
  gcfg.telegram.token = 'test-tg-token';
  gcfg.telegram.chatId = '111222';
  gcfg.telegram.adminIds = ['111222', '333444'];

  const tgSent = [];
  let lastAiBody = null;
  let aiReply = {};

  global.fetch = async (u, init) => {
    const url = String(u);
    if (url.includes('api.openai.com')) {
      lastAiBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(aiReply) } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.startsWith('https://api.telegram.org/bot')) {
      tgSent.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    return realFetch(u, init);
  };

  try {
    // 1. Saytda bor mahsulot so'ralganda: katalog promptga uzatiladi va mahsulot qaytariladi
    aiReply = {
      status: 'found',
      reply: 'Sizga Samsung Galaxy A25 5G smartfonini tavsiya qilaman.',
      picks: [{ slug: 'p1', reason: '120 Hz AMOLED ekran va 5000 mAh batareya' }],
      missing: '',
    };
    const rFound = await call('POST', '/api/ai-advice', { message: 'Yaxshi smartfon kerak', lang: 'uz' });
    assert.equal(rFound.status, 200);
    assert.equal(rFound.data.found, true);
    assert.equal(rFound.data.missing, false);
    assert.equal(rFound.data.products.length, 1);
    assert.equal(rFound.data.products[0].slug, 'p1');
    assert.equal(rFound.data.products[0].url, '/product/p1');
    assert.match(lastAiBody.messages[0].content, /SAYT KATALOGI/);
    assert.match(lastAiBody.messages[0].content, /Samsung Galaxy A25/);
    assert.equal(tgSent.length, 0);

    // 2. Saytda yo'q mahsulot so'ralganda: yo'q deb javob beradi va Telegram botdan adminga xabar yuboradi
    aiReply = {
      status: 'missing',
      reply: "Hozircha saytimizda unaqa mahsulot yo'q.",
      picks: [],
      missing: 'PlayStation 5',
    };
    const rMissing = await call('POST', '/api/ai-advice', { message: 'PlayStation 5 bormi?', lang: 'uz' });
    assert.equal(rMissing.status, 200);
    assert.equal(rMissing.data.found, false);
    assert.equal(rMissing.data.missing, true);
    assert.deepEqual(rMissing.data.products, []);
    assert.match(rMissing.data.reply, /yo'q/i);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(tgSent.length, 2);
    assert.deepEqual(tgSent.map((x) => x.chat_id).sort(), ['111222', '333444']);
    assert.match(tgSent[0].text, /PlayStation 5/);
    assert.match(tgSent[0].text, /saytda yo'q/i);
    assert.match(tgSent[0].text, /Test Haridor/);

    // 3. Omborda yo'q (stock=0) mahsulotni AI adashib tanlasa ham, qabul qilinmaydi va adminga xabar ketadi
    tgSent.length = 0;
    aiReply = {
      status: 'found',
      reply: 'Tapo C210 tavsiya qilaman',
      picks: [{ slug: 'p6', reason: 'Kamera' }],
      missing: 'Wi-Fi kamera',
    };
    const rOos = await call('POST', '/api/ai-advice', { message: 'Wi-Fi kamera bormi?', lang: 'uz' });
    assert.equal(rOos.status, 200);
    assert.equal(rOos.data.found, false);
    assert.equal(rOos.data.missing, true);
    assert.deepEqual(rOos.data.products, []);
    assert.match(rOos.data.reply, /yo'q/i);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(tgSent.length, 2);
  } finally {
    gcfg.openai.apiKey = oldKey;
    gcfg.telegram.token = oldTgTok;
    gcfg.telegram.chatId = oldTgChat;
    gcfg.telegram.adminIds = oldTgAdmins;
    global.fetch = realFetch;
  }
});
