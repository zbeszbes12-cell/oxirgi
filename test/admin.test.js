'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-admin-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'shop.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '1',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', TELEGRAM_ADMIN_IDS: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', BASE_URL: 'http://localhost', PAYMENT_MODE: 'test',
});
const test = require('node:test');
const assert = require('node:assert/strict');
require('../lib/seed').init();
const { db } = require('../lib/db');
const cfg = require('../lib/config');
const O = require('../lib/orders');
const { createAdmin, ruleIntent, numbersIn } = require('../lib/telegram-admin');

const ADMIN = 1000;
cfg.telegram.adminIds = [String(ADMIN)];

function fakeApi() {
  const calls = [];
  return {
    calls, call: async (method, payload) => { calls.push({ method, payload }); return { message_id: 1 }; },
    texts: (chat) => calls.filter((c) => c.method === 'sendMessage' && (chat === undefined || String(c.payload.chat_id) === String(chat))).map((c) => c.payload.text),
    last: () => [...calls].reverse().find((c) => c.method === 'sendMessage'),
    clear: () => { calls.length = 0; },
  };
}
const adminFrom = { id: ADMIN, first_name: 'Boss', username: 'boss' };
const msg = (text, from = adminFrom, chatType = 'private') => ({ chat: { id: from.id, type: chatType }, from, text });
const cbq = (data, from = adminFrom) => ({ id: 'q', from, data, message: { chat: { id: from.id, type: 'private' }, message_id: 5 } });

// OpenAI javobini boshqaradi
async function withOpenai(intent, fn) {
  const oldFetch = global.fetch; const oldKey = cfg.openai.apiKey; cfg.openai.apiKey = 'k';
  global.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: typeof intent === 'string' ? intent : JSON.stringify(intent) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try { return await fn(); } finally { global.fetch = oldFetch; cfg.openai.apiKey = oldKey; }
}

let seq = 0;
function mkOrder({ payment = 'cod', customerChat = 0, slug = 'p7', qty = 1 } = {}) {
  seq++;
  return O.createOrder({
    name: 'Mijoz ' + seq, phone: '+99890123' + String(1000 + seq), region: 0, address: 'Chilonzor 9, uy ' + seq, payment, lang: 'uz',
    comment: customerChat ? `🤖 Telegram bot: @mijoz (ID ${customerChat})` : '',
    items: [{ id: slug, color: '', qty }],
  }, null);
}
const row = (n) => db.prepare('SELECT * FROM orders WHERE number=?').get(n);
const stockOf = (slug) => db.prepare('SELECT stock FROM products WHERE slug=?').get(slug).stock;

test('admin bo\'lmaganlar va guruhdagi xabarlar admin buyrug\'i sifatida qaralmaydi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  const stranger = { id: 555, first_name: 'Begona' };
  assert.equal(admin.isAdmin(555), false);
  assert.equal(await admin.message(msg(`${o.number} ni bekor qil`, stranger)), false);
  assert.equal(await admin.message(msg(`${o.number} ni bekor qil`, adminFrom, 'group')), false);
  assert.equal(row(o.number).status, 'NEW');
  assert.equal(api.calls.length, 0);
  // begona odam tasdiq tugmasini bosolmaydi
  await admin.callback(cbq('adm:y:abcd1234', stranger));
  assert.equal(api.calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('"bekor qil": buyurtma bekor bo\'ladi, ombor qaytadi, bot mijozi xabar oladi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const before = stockOf('p7');
  const o = mkOrder({ customerChat: 4242, qty: 2 });
  assert.equal(stockOf('p7'), before - 2);
  assert.equal(await admin.message(msg(`${o.number} ni bekor qil`)), true);
  assert.equal(row(o.number).status, 'CANCELLED');
  assert.equal(stockOf('p7'), before);
  assert.ok(api.texts(ADMIN).at(-1).includes('bekor qilindi'));
  assert.ok(api.texts(4242).at(-1).includes('bekor qilindi'), 'mijoz botda xabar oladi');
  // qayta bekor: zarar yo'q
  await admin.message(msg(`TQ-${o.number.slice(3)} bekor`));
  assert.ok(api.texts(ADMIN).at(-1).includes('allaqachon'));
});

test('raqam turli yozuvda tushuniladi, inkor ("bekor qilma") esa bajarilmaydi', async () => {
  assert.deepEqual(numbersIn('tq 123456 va TQ-654321, tel +998901234567'), ['TQ-123456', 'TQ-654321']);
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  await admin.message(msg(`${o.number} ni bekor qilma`));
  assert.equal(row(o.number).status, 'NEW');
  await admin.message(msg(`${o.number.replace('TQ-', 'tq ')} bekor qil`));
  assert.equal(row(o.number).status, 'CANCELLED');
});

test('"to\'langan" va holat o\'zgartirish; orqaga qaytarib bo\'lmaydi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder({ payment: 'card', customerChat: 4243 });
  await admin.message(msg(`${o.number} to'landi`));
  assert.equal(row(o.number).payment_status, 'PAID');
  assert.ok(api.texts(4243).at(-1).includes("to'lov tasdiqlandi"));
  await admin.message(msg(`${o.number} yo'lda`));
  assert.equal(row(o.number).status, 'SHIPPED');
  await admin.message(msg(`${o.number} tasdiqlandi`)); // orqaga
  assert.equal(row(o.number).status, 'SHIPPED');
  assert.ok(api.texts(ADMIN).at(-1).includes("o'tkazib bo'lmaydi"));
  await admin.message(msg(`${o.number} yetkazildi`));
  assert.equal(row(o.number).status, 'DELIVERED');
  await admin.message(msg(`${o.number} bekor qil`));
  assert.equal(row(o.number).status, 'DELIVERED');
  assert.ok(api.texts(ADMIN).at(-1).includes('yetkazib berilgan'));
});

test('to\'langan buyurtmani bekor qilsa, pulni qaytarish haqida ogohlantiradi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder({ payment: 'card' });
  await admin.message(msg(`${o.number} to'landi`));
  await admin.message(msg(`${o.number} bekor qil`));
  assert.equal(row(o.number).payment_status, 'REFUND_DUE');
  assert.ok(api.texts(ADMIN).at(-1).includes('pulni mijozga qaytaring'));
});

test('buyurtma ma\'lumoti, ro\'yxat va hisobot', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  await admin.message(msg(o.number));
  assert.ok(api.last().payload.text.includes(o.number) && api.last().payload.text.includes('Chilonzor'));
  await admin.message(msg('/orders'));
  assert.ok(api.last().payload.text.includes('Ochiq buyurtmalar'));
  await admin.message(msg('/stats'));
  assert.ok(api.last().payload.text.includes('hisobot'));
  await admin.message(msg(`TQ-999999 bekor qil`));
  assert.ok(api.last().payload.text.includes('topilmadi'));
});

test('OpenAI: "oxirgi buyurtmani bekor qil" avval tasdiq so\'raydi; "Ha" bosilgach bajariladi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder({ customerChat: 4244 });
  await withOpenai({ action: 'cancel', number: 'last' }, async () => {
    assert.equal(await admin.message(msg('oxirgi buyurtmani bekor qil')), true);
  });
  const prompt = api.last();
  assert.equal(row(o.number).status, 'NEW', 'tasdiqsiz o\'zgarmaydi');
  const btns = prompt.payload.reply_markup.inline_keyboard.flat();
  assert.equal(btns.length, 2);
  assert.ok(prompt.payload.text.includes(o.number));
  // yangi buyurtma kelib qolsa ham, tasdiq aynan ko'rsatilgan buyurtmani bekor qiladi
  const newer = mkOrder();
  await admin.callback(cbq(btns[0].callback_data));
  assert.equal(row(o.number).status, 'CANCELLED');
  assert.equal(row(newer.number).status, 'NEW');
  // tugma bir marta ishlaydi
  api.clear();
  await admin.callback(cbq(btns[0].callback_data));
  assert.equal(api.calls.filter((c) => c.method === 'sendMessage').length, 0);
});

test('OpenAI: "Yo\'q" bosilsa hech narsa o\'zgarmaydi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  await withOpenai({ action: 'cancel', number: 'last' }, () => admin.message(msg('oxirgisini bekor qil')));
  const no = api.last().payload.reply_markup.inline_keyboard.flat()[1];
  await admin.callback(cbq(no.callback_data));
  assert.equal(row(o.number).status, 'NEW');
});

test('OpenAI o\'ylab topgan buyurtma raqami bajarilmaydi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  await withOpenai({ action: 'cancel', number: o.number }, async () => {
    await admin.message(msg('shu buyurtmani bekor qil')); // matnda raqam yo'q
  });
  assert.equal(row(o.number).status, 'NEW');
  assert.ok(api.last().payload.text.includes('aniq yozing'));
});

test('OpenAI: mijoz ismi bo\'yicha topadi (tasdiq bilan), ko\'p bo\'lsa ro\'yxat beradi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const o = mkOrder();
  db.prepare("UPDATE orders SET customer_name='Zafarbek Noyob' WHERE id=?").run(o.id);
  await withOpenai({ action: 'cancel', customer: 'Zafarbek' }, () => admin.message(msg('Zafarbekning buyurtmasini bekor qil')));
  assert.ok(api.last().payload.reply_markup, 'tasdiq so\'raladi');
  assert.equal(row(o.number).status, 'NEW');
  await withOpenai({ action: 'order', customer: 'Mijoz' }, () => admin.message(msg('Mijozning buyurtmasi')));
  assert.ok(api.last().payload.text.includes('raqamini yozing'));
});

test('narx: oddiy o\'zgarish darhol, katta o\'zgarish tasdiq bilan; eski narx tozalanadi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  const p = db.prepare("SELECT * FROM products WHERE slug='p7'").get();
  const small = Math.round(p.price * 1.1);
  await withOpenai({ action: 'price', query: 'p7', price: small }, () => admin.message(msg(`p7 narxini ${small} qil`)));
  assert.equal(db.prepare("SELECT price FROM products WHERE slug='p7'").get().price, small);
  assert.ok(api.last().payload.text.includes('narx'));
  // 10 barobar: tasdiq
  await withOpenai({ action: 'price', query: 'p7', price: small * 10 }, () => admin.message(msg('p7 narxini 10 barobar qil')));
  assert.equal(db.prepare("SELECT price FROM products WHERE slug='p7'").get().price, small);
  const yes = api.last().payload.reply_markup.inline_keyboard.flat()[0];
  await admin.callback(cbq(yes.callback_data));
  assert.equal(db.prepare("SELECT price FROM products WHERE slug='p7'").get().price, small * 10);
  // noto'g'ri narx
  await withOpenai({ action: 'price', query: 'p7', price: -5 }, () => admin.message(msg('p7 narxi -5')));
  assert.equal(db.prepare("SELECT price FROM products WHERE slug='p7'").get().price, small * 10);
  // eski narx yangi narxdan kichik/teng bo'lib qolsa 0 bo'ladi
  db.prepare("UPDATE products SET old_price=? WHERE slug='p7'").run(small * 11);
  await withOpenai({ action: 'price', query: 'p7', price: small * 12 }, () => admin.message(msg('p7 narxini oshir')));
  assert.equal(db.prepare("SELECT old_price FROM products WHERE slug='p7'").get().old_price, 0);
});

test('ombor (aniq son va qo\'shish/ayirish) va yashirish/ko\'rsatish', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  await withOpenai({ action: 'stock', query: 'p7', stock: 20 }, () => admin.message(msg('p7 omborda 20 ta')));
  assert.equal(stockOf('p7'), 20);
  await withOpenai({ action: 'stock', query: 'p7', delta: 5 }, () => admin.message(msg('p7 ga 5 ta qo\'sh')));
  assert.equal(stockOf('p7'), 25);
  await withOpenai({ action: 'stock', query: 'p7', delta: -100 }, () => admin.message(msg('p7 dan 100 ta ayir')));
  assert.equal(stockOf('p7'), 25);
  assert.ok(api.last().payload.text.includes('Omborda faqat'));
  await withOpenai({ action: 'visibility', query: 'p7', visible: false }, () => admin.message(msg('p7 ni yashir')));
  assert.equal(db.prepare("SELECT hidden FROM products WHERE slug='p7'").get().hidden, 1);
  await withOpenai({ action: 'visibility', query: 'p7', visible: true }, () => admin.message(msg('p7 ni ko\'rsat')));
  assert.equal(db.prepare("SELECT hidden FROM products WHERE slug='p7'").get().hidden, 0);
});

test('mahsulot nomi bo\'yicha topish: nomlar orasida ko\'p bo\'lsa kodni so\'raydi, topilmasa aytadi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  await withOpenai({ action: 'product', query: 'Samsung' }, () => admin.message(msg('Samsung omborda nechta')));
  assert.ok(api.last().payload.text.includes('Samsung'));
  await withOpenai({ action: 'product', query: 'mavjudmas-xyz' }, () => admin.message(msg('xyz narxi')));
  assert.ok(api.last().payload.text.includes('topilmadi'));
  const ins = db.prepare('INSERT INTO products(slug,category,brand,sku,name_uz,name_ru,price,stock,popularity,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  ins.run('kab-1', 'accessories', 'Ugreen', 'K1', 'Ugreen kabel 1', 'Кабель 1', 20000, 5, 1, Date.now());
  ins.run('kab-2', 'accessories', 'Ugreen', 'K2', 'Ugreen kabel 2', 'Кабель 2', 21000, 5, 1, Date.now());
  await withOpenai({ action: 'price', query: 'Ugreen kabel', price: 25000 }, () => admin.message(msg('Ugreen kabel narxi 25000')));
  assert.ok(api.last().payload.text.includes('kodini yozing'));
  assert.equal(db.prepare("SELECT price FROM products WHERE slug='kab-1'").get().price, 20000);
});

test('OpenAI xato bersa yoki buyruq emas desa: oddiy botga o\'tadi; OpenAI yo\'q bo\'lsa qoida ishlaydi', async () => {
  const api = fakeApi(); const admin = createAdmin(api);
  await withOpenai({ action: 'none' }, async () => { assert.equal(await admin.message(msg('Salom')), false); });
  await withOpenai('bu json emas', async () => { assert.equal(await admin.message(msg('Salom')), false); });
  await withOpenai({ action: 'ask', reply: 'Qaysi mahsulot narxini?' }, async () => {
    assert.equal(await admin.message(msg('narxni o\'zgartir')), true);
    assert.ok(api.last().payload.text.includes('Qaysi mahsulot'));
  });
  // kalitsiz: qoida
  assert.equal(ruleIntent('telefon').action, 'none');
  assert.equal(await admin.message(msg('telefon')), false);
  // do'kon tugmalari va boshqa buyruqlar admin rejimiga kirmaydi
  assert.equal(await admin.message(msg('🛍 Katalog')), false);
  assert.equal(await admin.message(msg('/catalog')), false);
  assert.equal(await admin.message(msg('/admin')), true);
  assert.ok(api.last().payload.text.includes('Admin rejimi'));
});

test('har bir buyruq admin_log ga yoziladi', async () => {
  const n = db.prepare('SELECT COUNT(*) c FROM admin_log').get().c;
  assert.ok(n > 5);
  const r = db.prepare("SELECT * FROM admin_log WHERE action LIKE 'cancel%' ORDER BY id DESC LIMIT 1").get();
  assert.equal(r.tg_id, String(ADMIN));
  assert.ok(r.text.length > 0 && r.at > 0);
});

test('adminIds: TELEGRAM_CHAT_ID shaxsiy chat bo\'lsa admin sifatida olinadi', () => {
  const { execFileSync } = require('child_process');
  const run = (env) => execFileSync(process.execPath, ['-e', "console.log(JSON.stringify(require('./lib/config').telegram.adminIds))"],
    { cwd: path.join(__dirname, '..'), env: { PATH: process.env.PATH, ...env } }).toString().trim();
  assert.equal(run({ TELEGRAM_CHAT_ID: '777', TELEGRAM_ADMIN_IDS: '' }), '["777"]');
  assert.equal(run({ TELEGRAM_CHAT_ID: '-100123', TELEGRAM_ADMIN_IDS: '' }), '[]');
  assert.equal(run({ TELEGRAM_CHAT_ID: '-100123', TELEGRAM_ADMIN_IDS: '11, 22, x' }), '["11","22"]');
});
