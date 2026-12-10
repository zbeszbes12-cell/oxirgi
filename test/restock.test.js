'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-restock-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'r.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '0',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', BASE_URL: 'http://localhost', PAYMENT_MODE: 'test',
});
const test = require('node:test');
const assert = require('node:assert/strict');
require('../lib/seed').init();
const { db, setSetting } = require('../lib/db');
const cfg = require('../lib/config');
const Us = require('../lib/users');
const O = require('../lib/orders');
const RS = require('../lib/restock');

// Telegram API'ga ketgan so'rovlarni yig'adi
const sent = [];
const realFetch = global.fetch;
function fakeTelegram() {
  cfg.telegram.token = 'T';
  global.fetch = async (url, opts) => {
    const m = String(url).match(/api\.telegram\.org\/botT\/(\w+)/);
    if (!m) return realFetch(url, opts);
    sent.push({ method: m[1], ...JSON.parse(opts.body) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}
const restoreTelegram = () => { cfg.telegram.token = ''; global.fetch = realFetch; };
const msgsTo = (chat) => sent.filter((s) => s.method === 'sendMessage' && String(s.chat_id) === String(chat));

const catSlug = () => db.prepare('SELECT slug FROM categories LIMIT 1').get().slug;
function product(sellerId, slug, stock) {
  db.prepare(`INSERT INTO products(slug,category,name_uz,name_ru,price,stock,seller_id,created_at) VALUES(?,?,?,?,?,?,?,?)`)
    .run(slug, catSlug(), 'Kabel ' + slug, 'Kabel ' + slug, 50000, stock, sellerId, Date.now());
  return db.prepare('SELECT id FROM products WHERE slug=?').get(slug).id;
}
const order = (slug, qty) => O.createOrder({ name: 'Ali', phone: '+998901112233', region: 0, address: 'Chilonzor 9', payment: 'cod', lang: 'uz', comment: '', items: [{ id: slug, color: '', qty }] }, null);
const user = (from, chat) => ({ id: chat, username: from, first_name: from });

test('Telegram username to\'g\'ri tozalanadi va tekshiriladi', () => {
  assert.equal(Us.cleanTelegram('@Ali_Uz'), 'Ali_Uz');
  assert.equal(Us.cleanTelegram('https://t.me/ali_uz'), 'ali_uz');
  assert.equal(Us.cleanTelegram(''), '');
  assert.throws(() => Us.cleanTelegram('a b'), (e) => e.status === 400);
  assert.throws(() => Us.cleanTelegram('abc'), (e) => e.status === 400); // 5 belgidan kam
  assert.throws(() => Us.cleanTelegram('', { required: true }), (e) => e.status === 400);
  assert.equal(RS.parseUsername('@savdogar_1'), 'savdogar_1');
  assert.equal(RS.parseUsername('12345'), ''); // harf bilan boshlanishi kerak
});

test('sotuvchi qo\'shilganda Telegram username saqlanadi, keyin o\'zgartirilishi mumkin', () => {
  const s = Us.createSeller({ name: 'Aziz', shop: 'Aziz Shop', phone: '+998900000011', password: 'sell1234', telegram: '@aziz_shop' });
  assert.equal(Us.view(s).telegram, 'aziz_shop');
  assert.throws(() => Us.createSeller({ name: 'Bad', shop: 'Bad', phone: '+998900000012', password: 'sell1234', telegram: 'x y' }), (e) => e.status === 400);
  const noTg = Us.createSeller({ name: 'Noto', shop: 'No Tg', phone: '+998900000013', password: 'sell1234' });
  assert.equal(Us.view(noTg).telegram, '');
  assert.equal(Us.setTelegram(noTg.id, '@yangi_user'), 'yangi_user');
  assert.equal(db.prepare('SELECT tg_username FROM users WHERE id=?').get(noTg.id).tg_username, 'yangi_user');
});

test('omborda 5 tadan kam qolsa, savdogarga bot avtomatik xabar yuboradi (5 va undan ko\'p bo\'lsa yubormaydi)', async () => {
  const s = Us.createSeller({ name: 'Sardor', shop: 'Sardor Shop', phone: '+998900000021', password: 'sell1234', telegram: 'sardor_shop' });
  const pid = product(s.id, 'low-1', 7);
  fakeTelegram();
  try {
    RS.rememberContact(user('Sardor_Shop', 555), 555); // katta-kichik harf farq qilmaydi
    order('low-1', 2); // 5 ta qoldi: xabar yo'q
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(msgsTo(555).length, 0);
    order('low-1', 1); // 4 ta qoldi: xabar bor
    await new Promise((r) => setTimeout(r, 30));
    const m = msgsTo(555);
    assert.equal(m.length, 1);
    assert.ok(m[0].text.includes('Kabel low-1') && m[0].text.includes('4 ta'));
    assert.equal(m[0].reply_markup.inline_keyboard[0][0].callback_data, `rs:p:${pid}`);
    order('low-1', 4); // tugadi
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(msgsTo(555).at(-1).text.includes('tugadi'));
  } finally { restoreTelegram(); }
});

test('savdogar botga /start bosmagan yoki username yo\'q bo\'lsa ham buyurtma buzilmaydi; do\'kon (seller_id yo\'q) mahsulotiga xabar ketmaydi', async () => {
  const a = Us.createSeller({ name: 'Anvar', shop: 'Anvar', phone: '+998900000031', password: 'sell1234', telegram: 'anvar_never_started' });
  const b = Us.createSeller({ name: 'Bobur', shop: 'Bobur', phone: '+998900000032', password: 'sell1234' });
  product(a.id, 'low-2', 3); product(b.id, 'low-3', 3);
  db.prepare("INSERT INTO products(slug,category,name_uz,name_ru,price,stock,created_at) VALUES('own-1',?,?,?,1000,3,?)").run(catSlug(), 'Do\'kon mahsuloti', 'x', Date.now());
  fakeTelegram();
  try {
    const before = sent.length;
    assert.ok(order('low-2', 1).number); assert.ok(order('low-3', 1).number); assert.ok(order('own-1', 1).number);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(sent.length, before);
  } finally { restoreTelegram(); }
});

test('xarid so\'rovi: bot ta\'minotchi username, soni va o\'zining username\'ini so\'raydi, so\'ng ta\'minotchiga xabar jo\'natadi', async () => {
  const buyer = Us.createSeller({ name: 'Kamol', shop: 'Kamol Texno', phone: '+998900000041', password: 'sell1234', telegram: 'kamol_texno' });
  const pid = product(buyer.id, 'rs-1', 2);
  const supplier = Us.createSeller({ name: 'Ta\'minot', shop: 'Optom Baza', phone: '+998900000042', password: 'sell1234', telegram: 'optom_baza' });
  fakeTelegram();
  try {
    const flow = RS.createRestock();
    const CHAT = 700, SUP = 800;
    const me = user('Kamol_Texno', CHAT);
    const cq = (data, from = me, chat = CHAT) => ({ id: 'q', from, data, message: { chat: { id: chat }, message_id: 1 } });
    const text = (t) => ({ chat: { id: CHAT, type: 'private' }, from: me, text: t });

    // boshqa odam (mahsulot egasi emas) boshlay olmaydi
    sent.length = 0;
    await flow.callback(cq(`rs:p:${pid}`, user('begona_odam', 999), 999));
    assert.equal(flow.busy(999), false);
    assert.ok(sent.some((s) => s.method === 'answerCallbackQuery' && /sizniki emas/.test(s.text)));

    sent.length = 0;
    await flow.callback(cq(`rs:p:${pid}`));
    assert.equal(flow.busy(CHAT), true);
    assert.match(msgsTo(CHAT).at(-1).text, /username.*yozing/s);
    assert.match(msgsTo(CHAT).at(-1).text, /xabar jo'nataman/);

    // noto'g'ri username, o'zining username'i
    await flow.message(text('ab'));
    assert.match(msgsTo(CHAT).at(-1).text, /noto'g'ri/);
    await flow.message(text('@kamol_texno'));
    assert.match(msgsTo(CHAT).at(-1).text, /o'zingizning/);
    await flow.message(text('@optom_baza'));
    assert.match(msgsTo(CHAT).at(-1).text, /Nechta dona/);
    await flow.message(text('nechta'));
    assert.match(msgsTo(CHAT).at(-1).text, /raqam/);
    await flow.message(text('20'));
    const ask = msgsTo(CHAT).at(-1);
    assert.match(ask.text, /username/);
    assert.ok(JSON.stringify(ask.reply_markup).includes('rs:me')); // o'z username'i tugma bilan taklif qilinadi

    // ta'minotchi botga hali /start bosmagan: so'rov saqlanadi
    await flow.callback(cq('rs:me'));
    assert.equal(flow.busy(CHAT), false);
    assert.match(msgsTo(CHAT).at(-1).text, /hali botni ishga tushirmagan/);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM restock_requests WHERE supplier='optom_baza' AND delivered=0").get().n, 1);
    assert.equal(msgsTo(SUP).length, 0);

    // ta'minotchi /start bosganda so'rov unga yetadi
    RS.rememberContact(user('Optom_Baza', SUP), SUP);
    assert.equal(await RS.deliverPending('optom_baza', SUP), 1);
    const got = msgsTo(SUP).at(-1);
    assert.ok(got.text.includes('20 ta') && got.text.includes('Kabel rs-1') && got.text.includes('@Kamol_Texno') && got.text.includes('Kamol Texno'));
    assert.match(got.text, /Gaplashish uchun/);
    assert.equal(got.reply_markup.inline_keyboard[0][0].url, 'https://t.me/kamol_texno');
    assert.equal(db.prepare("SELECT COUNT(*) n FROM restock_requests WHERE delivered=0").get().n, 0);

    // ta'minotchi allaqachon botda bo'lsa: darhol boradi; o'z username'ini qo'lda yozish ham mumkin
    await flow.callback(cq(`rs:p:${pid}`));
    await flow.message(text('optom_baza'));
    await flow.message(text('5'));
    sent.length = 0;
    await flow.message(text('@kamol_alt'));
    const direct = msgsTo(SUP).at(-1);
    assert.ok(direct.text.includes('5 ta') && direct.text.includes('@kamol_alt'));
    assert.match(msgsTo(CHAT).at(-1).text, /yuborildi/);

    // bekor qilish
    await flow.callback(cq(`rs:p:${pid}`));
    await flow.message(text('/cancel'));
    assert.equal(flow.busy(CHAT), false);
    assert.equal(supplier.role, 'seller');
  } finally { restoreTelegram(); }
});

test('botga /start bosgan savdogar username bo\'yicha topiladi (katta-kichik harf farqsiz)', async () => {
  const s = Us.createSeller({ name: 'Zoir', shop: 'Zoir', phone: '+998900000051', password: 'sell1234', telegram: '@zoir_shop' });
  setSetting('tg_bot_username', 'texno_bot');
  assert.equal(RS.isLinked('zoir_shop'), false);
  RS.rememberContact(user('ZOIR_shop', 61), 61);
  assert.equal(RS.isLinked('zoir_shop'), true);
  assert.equal(RS.sellerByUsername('Zoir_Shop').id, s.id);
});
