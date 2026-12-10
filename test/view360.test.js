'use strict';
// 360° ko'rish: AI/Tavily o'chirilgan muhitda ham mahsulotning o'z rasmi
// birinchi kadr bo'lib xizmat qilishi va API/kadr endpointlari ishlashi tekshiriladi.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-v360-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'v360.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '1',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '',
  OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini',
  TAVILY_API_KEY: '', GOOGLE_CSE_KEY: '', GOOGLE_CSE_ID: '',
  BASE_URL: 'http://localhost', PAYMENT_MODE: 'test',
});
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('../server');
const V360 = require('../lib/view360');

let base, server, ipCounter = 0;
test.before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

// Har bir so'rov alohida IP'dan: 360° endpointining rate-limitiga urilmaymiz.
const call = async (url) => {
  const n = ++ipCounter;
  const r = await fetch(base + url, { headers: { 'X-Forwarded-For': `10.7.${n >> 8}.${n & 255}` } });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, buf, text: buf.toString('utf8') };
};

test('360°: AI so\'rovlari mahsulot nomidan front/back/side kadrlarni qidiradi', () => {
  const qs = V360._test.baseQueries('Samsung Galaxy A25 5G', 'Samsung');
  assert.ok(qs.length >= 4);
  assert.ok(qs.some((q) => /front/i.test(q)));
  assert.ok(qs.some((q) => /back/i.test(q)));
  assert.ok(qs.some((q) => /side/i.test(q)));
  assert.ok(qs.every((q) => q.length <= 120));
});

test('360°: rasm tekshiruvi noto\'g\'ri fayllarni rad etadi, haqiqiy rasmni qabul qiladi', () => {
  assert.equal(V360._test.validate(Buffer.alloc(500, 1), 'image/jpeg'), null);
  assert.equal(V360._test.validate(Buffer.from('bu rasm emas, matn fayl'), 'image/png'), null);
  const real = fs.readFileSync(path.join(__dirname, '..', 'public', 'images', 'p1.jpg'));
  const ok = V360._test.validate(real, 'image/jpeg');
  assert.ok(ok, 'haqiqiy JPEG qabul qilinishi kerak');
  assert.equal(ok.mime, 'image/jpeg');
  assert.ok(ok.w > 0 && ok.h > 0);
  assert.equal(V360._test.imageMime(Buffer.from('salom'), 'image/jpeg'), 'image/jpeg');
  assert.equal(V360._test.imageMime(Buffer.from('salom'), 'text/plain'), '');
});

test('360°: API mahsulot rasmini birinchi kadr sifatida qaytaradi va kadr endpointi ishlaydi', async () => {
  const r = await call('/api/products/p1/360');
  assert.equal(r.status, 200);
  const d = JSON.parse(r.text);
  assert.equal(d.slug, 'p1');
  assert.ok(d.name && d.name.uz && d.name.ru);
  assert.ok(d.count >= 1, 'kamida mahsulotning o\'z rasmi bo\'lishi kerak');
  assert.ok(Array.isArray(d.frames) && d.frames.length === d.count);
  const first = d.frames[0];
  assert.equal(first.source, 'shop');
  assert.match(first.url, /^\/api\/products\/p1\/360\/frame\/0\?v=[0-9a-f]+$/);

  const img = await call(first.url);
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type') || '', /^image\//);
  assert.ok(img.buf.length > 12_000);
  assert.match(img.headers.get('cache-control') || '', /immutable/);
});

test('360°: noma\'lum mahsulot va mavjud bo\'lmagan kadr 404 qaytaradi', async () => {
  assert.equal((await call('/api/products/yoq-bunday/360')).status, 404);
  assert.equal((await call('/api/products/p1/360/frame/999')).status, 404);
});

test('360°: alohida sahifa bosh sahifa tugmasi bilan ochiladi', async () => {
  const r = await call('/product/p1/360');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /text\/html/);
  assert.match(r.text, /id="homeBtn"/);
  assert.match(r.text, /Bosh sahifa/);
  assert.match(r.text, /id="stage"/);
  assert.match(r.text, /src="\/view360\.js"/);
  assert.match(r.headers.get('content-security-policy') || '', /script-src 'self'/);
});
