'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-reports-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'shop.db'),
  UPLOAD_DIR: path.join(tmp, 'up'),
  SEED_DEMO: '0',
  ADMIN_EMAIL: 'rep-admin@test.uz',
  ADMIN_PASSWORD: 'AdminPass123',
  TELEGRAM_BOT_TOKEN: '',
  TELEGRAM_CHAT_ID: '',
  OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', OPENAI_MODEL: process.env.OPENAI_MODEL_TEST || 'gpt-4o-mini',
  BASE_URL: 'http://localhost',
  PAYMENT_MODE: 'test',
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { handle } = require('../server');
const { db } = require('../lib/db');
const cfg = require('../lib/config');
const Us = require('../lib/users');
const O = require('../lib/orders');
const RS = require('../lib/restock');
const SR = require('../lib/seller-reports');
const { start: startBot } = require('../lib/telegram-ai');

let server;
let base;
let adminCk = '';
let seller1Ck = '';
let seller2Ck = '';
let buyerCk = '';
let seller1;
let seller2;

async function call(method, urlPath, body, cookie = '') {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + urlPath, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => ({})) };
}

test.before(async () => {
  db.prepare('INSERT OR IGNORE INTO categories(slug,name_uz,name_ru,icon,tint,sort) VALUES(?,?,?,?,?,?)')
    .run('phones', 'Telefonlar', 'Телефоны', 'phone', '#E6EBFF', 1);
  server = http.createServer(handle);
  await new Promise((res) => server.listen(0, res));
  base = `http://127.0.0.1:${server.address().port}`;

  const al = await call('POST', '/api/admin/login', { email: 'rep-admin@test.uz', password: 'AdminPass123' });
  adminCk = al.headers.get('set-cookie').split(';')[0];

  seller1 = (await call('POST', '/api/admin/users', { name: 'Alisher', shop: 'Alisher Tech', phone: '+998901110001', password: 'sell1234', telegram: '@alisher_tech' }, adminCk)).data;
  seller2 = (await call('POST', '/api/admin/users', { name: 'Bobur', shop: 'Bobur Tech', phone: '+998901110002', password: 'sell1234', telegram: '@bobur_tech' }, adminCk)).data;

  const s1l = await call('POST', '/api/auth/login', { phone: '+998901110001', password: 'sell1234', role: 'seller' });
  seller1Ck = s1l.headers.get('set-cookie').split(';')[0];
  const s2l = await call('POST', '/api/auth/login', { phone: '+998901110002', password: 'sell1234', role: 'seller' });
  seller2Ck = s2l.headers.get('set-cookie').split(';')[0];
  const br = await call('POST', '/api/auth/register', { name: 'Mijoz', phone: '+998901110099', password: 'buy1234' });
  buyerCk = br.headers.get('set-cookie').split(';')[0];
});

test.after(() => server && server.close());

test('savdogar hisobotlari: 1 kunlik / 1 haftalik / 1 oylik, kirim-chiqim, qurilma soni va izolyatsiya', async () => {
  // 1. Mahsulot yaratilganda omborga kirim avtomatik yoziladi
  const p1 = (await call('POST', '/api/seller/products', {
    name_uz: 'Galaxy S24', category: 'phones', price: 8_000_000, stock: 10, active: true,
  }, seller1Ck)).data;
  const p2 = (await call('POST', '/api/seller/products', {
    name_uz: 'Redmi Note 13', category: 'phones', price: 2_500_000, stock: 4, active: true,
  }, seller1Ck)).data;
  // Boshqa sotuvchi mahsuloti aralashmasligi kerak
  const pOther = (await call('POST', '/api/seller/products', {
    name_uz: 'iPhone 15', category: 'phones', price: 12_000_000, stock: 5, active: true,
  }, seller2Ck)).data;

  // Mahsulot tahririda qoldiq oshirilsa (+3) va kamaytirilsa (-1)
  await call('PUT', `/api/seller/products/${p1.dbId}`, { stock: 13 }, seller1Ck);
  await call('PUT', `/api/seller/products/${p1.dbId}`, { stock: 12 }, seller1Ck);

  // Qo'lda kirim (xarid narxi bilan) va xarajat kiritish
  const movIn = await call('POST', '/api/seller/reports/movement', {
    kind: 'in', productId: p2.dbId, qty: 2, unitPrice: 1_800_000, note: 'Ulgurji xarid',
  }, seller1Ck);
  assert.equal(movIn.status, 201);
  assert.equal(movIn.data.amount, 3_600_000);

  const movExp = await call('POST', '/api/seller/reports/movement', {
    kind: 'expense', amount: 150_000, note: 'Reklama xarajati',
  }, seller1Ck);
  assert.equal(movExp.status, 201);

  // Boshqa sotuvchining mahsulotiga harakat yozib bo'lmaydi
  assert.equal((await call('POST', '/api/seller/reports/movement', { kind: 'in', productId: pOther.dbId, qty: 1 }, seller1Ck)).status, 404);
  // Haridor kira olmaydi
  assert.equal((await call('GET', '/api/seller/reports', undefined, buyerCk)).status, 403);

  // Buyurtmalar: 1 ta to'langan (2 dona p1), 1 ta kutilayotgan (1 dona p2), 1 ta bekor qilingan (1 dona p1) + seller2 buyurtmasi
  const oPaid = O.createOrder({ name: 'Ali', phone: '+998901234501', region: 0, address: 'Chilonzor 1', payment: 'cod', lang: 'uz', items: [{ id: p1.id, qty: 2 }] }, null);
  O.markPaid(oPaid.id, true);
  O.createOrder({ name: 'Vali', phone: '+998901234502', region: 0, address: 'Chilonzor 2', payment: 'cod', lang: 'uz', items: [{ id: p2.id, qty: 1 }] }, null);
  const oCan = O.createOrder({ name: 'Gani', phone: '+998901234503', region: 0, address: 'Chilonzor 3', payment: 'cod', lang: 'uz', items: [{ id: p1.id, qty: 1 }] }, null);
  O.cancelOrder(oCan.id, 'test');
  const oOther = O.createOrder({ name: 'Soli', phone: '+998901234504', region: 0, address: 'Chilonzor 4', payment: 'cod', lang: 'uz', items: [{ id: pOther.id, qty: 1 }] }, null);
  O.markPaid(oOther.id, true);

  // 1 kunlik hisobotni tekshirish
  const repRes = await call('GET', '/api/seller/reports?period=day', undefined, seller1Ck);
  assert.equal(repRes.status, 200);
  const r = repRes.data.report;
  assert.equal(r.devicesIn, 10 + 4 + 3 + 2); // 19 dona olingan
  assert.equal(r.devicesAdjusted, 1);
  assert.equal(r.devicesSold, 3); // 2 + 1 (bekor qilingan hisobga kirmaydi)
  assert.equal(r.devicesCancelled, 1);
  assert.equal(r.incomePaid, 16_000_000);
  assert.equal(r.incomePending, 2_500_000);
  assert.equal(r.incomeTotal, 18_500_000);
  assert.equal(r.purchaseCost, 3_600_000);
  assert.equal(r.expenseCost, 150_000);
  assert.equal(r.outflowTotal, 3_750_000);
  assert.equal(r.netIncome, 16_000_000 - 3_750_000);
  assert.equal(r.ordersTotal, 3);
  assert.equal(r.ordersPaid, 1);
  assert.equal(r.ordersPending, 1);
  assert.equal(r.ordersCancelled, 1);
  assert.equal(r.inventory.totalStock, 10 + 5); // p1: 12 - 2 = 10, p2: 6 - 1 = 5
  assert.equal(r.topProducts[0].name, 'Galaxy S24');

  // Eski sanadagi buyurtma (5 kun oldin va 20 kun oldin): hafta va oy farqini tekshirish
  const now = Date.now();
  const fiveDaysAgo = now - 5 * 86400_000;
  const twentyDaysAgo = now - 20 * 86400_000;
  const insOrd = db.prepare(`INSERT INTO orders(number,status,payment_status,payment_method,customer_name,phone,region,address,subtotal,discount,delivery_fee,total,created_at,pay_token)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const old5 = Number(insOrd.run('TQ-900005', 'DELIVERED', 'PAID', 'cod', 'Eski5', '+998901230005', 'Toshkent', 'Uy 5', 2_500_000, 0, 0, 2_500_000, fiveDaysAgo, 't5').lastInsertRowid);
  db.prepare('INSERT INTO order_items(order_id,product_id,name,color,price,qty) VALUES(?,?,?,?,?,?)').run(old5, p2.dbId, 'Redmi Note 13', '', 2_500_000, 1);
  const old20 = Number(insOrd.run('TQ-900020', 'DELIVERED', 'PAID', 'cod', 'Eski20', '+998901230020', 'Toshkent', 'Uy 20', 2_500_000, 0, 0, 2_500_000, twentyDaysAgo, 't20').lastInsertRowid);
  db.prepare('INSERT INTO order_items(order_id,product_id,name,color,price,qty) VALUES(?,?,?,?,?,?)').run(old20, p2.dbId, 'Redmi Note 13', '', 2_500_000, 2);

  const all = SR.buildAllReports(seller1.id, now);
  assert.equal(all.day.devicesSold, 3);
  assert.equal(all.week.devicesSold, 4);   // +1 dona (5 kun oldingi)
  assert.equal(all.month.devicesSold, 6);  // +2 dona (20 kun oldingi)
  assert.equal(all.week.incomePaid, 18_500_000);
  assert.equal(all.month.incomePaid, 23_500_000);
});

test('Telegram bot hisobotlari: /hisobot, tugmalar, akkaunt ulanganda va reja bo\'yicha yuborish', async () => {
  const sent = [];
  const oldToken = cfg.telegram.token;
  const oldFetch = global.fetch;
  cfg.telegram.token = 'T_REP';
  const updates = [];
  let uid = 1;
  let polls = 0;

  global.fetch = async (url, opts) => {
    const method = String(url).split('/').pop();
    const ok = (result) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
    if (String(url).startsWith(base)) return oldFetch(url, opts);
    if (method === 'getMe') return ok({ id: 77, username: 'tq_rep_bot' });
    if (method === 'getUpdates') {
      polls++;
      if (polls === 1) return ok([]);
      if (updates.length) return ok(updates.splice(0));
      await new Promise((r) => setTimeout(r, 30));
      return ok([]);
    }
    if (method === 'sendMessage' || method === 'editMessageText' || method === 'editMessageReplyMarkup' || method === 'answerCallbackQuery') {
      const body = JSON.parse(opts.body);
      sent.push({ method, ...body });
      return ok({ message_id: sent.length });
    }
    return ok(true);
  };

  const stop = startBot();
  try {
    const until = async (fn) => {
      for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 30));
    };

    // 1) Savdogar botga /start bosadi -> ulangan xabari va hisobot tugmalari keladi
    updates.push({ update_id: uid++, message: { chat: { id: 5001, type: 'private' }, from: { id: 5001, username: 'Alisher_Tech', first_name: 'Alisher' }, text: '/start' } });
    await until(() => sent.some((m) => m.method === 'sendMessage' && String(m.chat_id) === '5001' && m.text.includes('Alisher Tech')));
    const startMsg = sent.find((m) => m.method === 'sendMessage' && String(m.chat_id) === '5001' && m.text.includes('Alisher Tech'));
    assert.ok(JSON.stringify(startMsg.reply_markup).includes('sr:d'));

    // 2) Savdogar /hisobot yozadi -> 1 kunlik hisobot + tugmalar keladi
    sent.length = 0;
    updates.push({ update_id: uid++, message: { chat: { id: 5001, type: 'private' }, from: { id: 5001, username: 'Alisher_Tech', first_name: 'Alisher' }, text: '/hisobot' } });
    await until(() => sent.some((m) => m.method === 'sendMessage' && m.text.includes('Savdogar hisoboti')));
    const repMsg = sent.find((m) => m.method === 'sendMessage' && m.text.includes('Savdogar hisoboti'));
    assert.ok(repMsg.text.includes('16 000 000'));
    assert.ok(repMsg.text.includes('19 dona'));

    // 3) "1 oylik" tugmasini bosadi -> xabar 1 oylik hisobotga yangilanadi
    sent.length = 0;
    updates.push({ update_id: uid++, callback_query: { id: 'cb1', from: { id: 5001, username: 'Alisher_Tech', first_name: 'Alisher' }, data: 'sr:m', message: { chat: { id: 5001, type: 'private' }, message_id: repMsg.message_id || 1 } } });
    await until(() => sent.some((m) => m.method === 'editMessageText'));
    const edited = sent.find((m) => m.method === 'editMessageText');
    assert.ok(edited.text.includes('1 oylik'));
    assert.ok(edited.text.includes('23 500 000'));

    // 4) Paneldan "Telegramga yuborish" tugmasi ishlaydi
    sent.length = 0;
    const push = await call('POST', '/api/seller/reports/telegram', { period: 'week' }, seller1Ck);
    assert.equal(push.status, 200);
    assert.ok(sent.some((m) => m.method === 'sendMessage' && String(m.chat_id) === '5001' && m.text.includes('1 haftalik')));

    // 5) Savdogar Telegram username'ini yangilaganda (allaqachon ulangan chatga) avtomatik hisobot yuboriladi
    RS.rememberContact({ id: 5002, username: 'alisher_new', first_name: 'Alisher' }, 5002);
    sent.length = 0;
    const updTg = await call('PUT', '/api/seller/telegram', { telegram: '@alisher_new', reportsAuto: true }, seller1Ck);
    assert.equal(updTg.status, 200);
    await until(() => sent.some((m) => m.method === 'sendMessage' && String(m.chat_id) === '5002'));
    assert.ok(sent.some((m) => String(m.chat_id) === '5002' && m.text.includes('Savdogar hisoboti')));

    // 6) Rejali avtomatik hisobotlar (Toshkent soati 21:00, Yakshanba, oy oxiri -> kunlik, haftalik va oylik 1 martadan boradi)
    // 2026-11-29 Yakshanba (oy oxiri emas), 2026-11-30 Dushanba (oy oxiri): Yakshanba 21:00 Tashkent = 16:00 UTC
    const sun21 = Date.UTC(2026, 10, 29, 16, 0, 0);
    sent.length = 0;
    const c1 = await SR.dispatchScheduledReports(sun21);
    assert.equal(c1, 2); // kunlik + haftalik (seller1 uchun, chunki seller2 hali /start bosmagan)
    const c2 = await SR.dispatchScheduledReports(sun21 + 60_000);
    assert.equal(c2, 0); // takror yuborilmaydi
  } finally {
    if (stop) stop();
    cfg.telegram.token = oldToken;
    global.fetch = oldFetch;
  }
});
