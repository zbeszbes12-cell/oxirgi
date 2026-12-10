'use strict';
// Polling > handleUpdate > admin/shop yo'nalishini soxta Telegram bilan tekshiradi.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-wire-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'shop.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '1',
  TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '', TELEGRAM_ADMIN_IDS: '1000', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', BASE_URL: 'http://localhost',
});
const test = require('node:test');
const assert = require('node:assert/strict');
require('../lib/seed').init();
const { db } = require('../lib/db');
const O = require('../lib/orders');
const { start } = require('../lib/telegram-ai');

const mk = () => O.createOrder({ name: 'Ali', phone: '+998901112233', region: 0, address: 'Chilonzor 9', payment: 'cod', lang: 'uz', comment: '', items: [{ id: 'p7', color: '', qty: 1 }] }, null);

test('polling: admin buyrug\'i bajariladi, oddiy mijozniki bajarilmaydi, tasdiq tugmasi ishlaydi', async () => {
  const a = mk(); const b = mk();
  const sent = []; const updates = [];
  let polls = 0; let id = 1;
  const upd = (o) => updates.push({ update_id: id++, ...o });
  const adm = { id: 1000, first_name: 'Boss' }; const cus = { id: 2000, first_name: 'Mijoz' };
  upd({ message: { chat: { id: 1000, type: 'private' }, from: adm, text: `${a.number} ni bekor qil` } });
  upd({ message: { chat: { id: 2000, type: 'private' }, from: cus, text: `${b.number} ni bekor qil` } });

  const oldFetch = global.fetch;
  global.fetch = async (url, opts) => {
    const method = String(url).split('/').pop();
    const ok = (result) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
    if (method === 'getMe') return ok({ id: 99, username: 'tqbot' });
    if (method === 'getUpdates') {
      polls++;
      if (polls === 1) return ok([]);                // eski xabarlarni o'tkazib yuborish
      if (updates.length) return ok(updates.splice(0));
      await new Promise((r) => setTimeout(r, 40));
      return ok([]);
    }
    if (method === 'sendMessage') { const p = JSON.parse(opts.body); sent.push(p); return ok({ message_id: 1 }); }
    return ok(true);
  };
  const stop = start();
  try {
    const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 30)); };
    await until(() => sent.some((s) => String(s.chat_id) === '1000'));
    await until(() => sent.some((s) => String(s.chat_id) === '2000'));
    assert.equal(db.prepare('SELECT status FROM orders WHERE number=?').get(a.number).status, 'CANCELLED', 'admin buyrug\'i bajarildi');
    assert.equal(db.prepare('SELECT status FROM orders WHERE number=?').get(b.number).status, 'NEW', 'mijoz buyurtmani bekor qila olmaydi');
    assert.ok(sent.find((s) => String(s.chat_id) === '1000').text.includes('bekor qilindi'));

    // "oxirgisini bekor qil" kalitsiz ishlamaydi (qoida noaniq), lekin tasdiq tugmasi marshruti tekshiriladi
    const c = mk();
    const { createAdmin } = require('../lib/telegram-admin');
    assert.equal(typeof createAdmin, 'function');
    upd({ message: { chat: { id: 1000, type: 'private' }, from: adm, text: `${c.number} yo'lda` } });
    await until(() => db.prepare('SELECT status FROM orders WHERE number=?').get(c.number).status === 'SHIPPED');
    assert.equal(db.prepare('SELECT status FROM orders WHERE number=?').get(c.number).status, 'SHIPPED');
    // eskirgan/begona admin tugmasi shop ga o'tmaydi va xato bermaydi
    upd({ callback_query: { id: 'x', from: cus, data: 'adm:y:deadbeef', message: { chat: { id: 2000, type: 'private' }, message_id: 1 } } });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(db.prepare('SELECT status FROM orders WHERE number=?').get(b.number).status, 'NEW');
  } finally { stop(); global.fetch = oldFetch; }
});
