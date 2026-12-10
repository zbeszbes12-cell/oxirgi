'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-shop-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'shop.db'), UPLOAD_DIR: path.join(tmp, 'up'), SEED_DEMO: '1',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini', BASE_URL: 'http://localhost', PAYMENT_MODE: 'test',
});
const test = require('node:test');
const assert = require('node:assert/strict');
require('../lib/seed').init();
const { db } = require('../lib/db');
const cfg = require('../lib/config');
const { createShop, MAX_RESULTS } = require('../lib/telegram-shop');

function fakeApi() {
  const calls = [];
  return {
    calls,
    call: async (method, payload) => { calls.push({ method, payload }); return method === 'sendPhoto' ? { message_id: 1, photo: [{ file_id: 'F' }] } : { message_id: 1 }; },
    form: async (method, form) => {
      calls.push({ method, form, payload: { caption: form.get('caption'), chat_id: form.get('chat_id') } });
      return { message_id: 1, photo: [{ file_id: 'small' }, { file_id: 'BIG' }] };
    },
    last: (m) => [...calls].reverse().find((c) => c.method === m),
    all: (m) => calls.filter((c) => c.method === m),
    clear: () => { calls.length = 0; },
  };
}
let CHAT = 5;
let from = { id: CHAT, first_name: 'Ali', username: 'ali_test' };
const msg = (text, extra = {}) => ({ chat: { id: CHAT, type: 'private' }, from, text, ...extra });
const cb = (data, message = {}) => ({ id: 'cq' + Math.random(), from, data, message: { chat: { id: CHAT, type: 'private' }, message_id: 7, ...message } });
const idOf = (slug) => db.prepare('SELECT id FROM products WHERE slug=?').get(slug).id;
const buttons = (call) => call.payload.reply_markup.inline_keyboard.flat();

// Ism, telefon, viloyat va manzilni kiritib, to'lov qadamigacha olib boradi.
async function fillDetails(shop) {
  await shop.callback(cb('co'));
  await shop.message(msg('Ali Valiyev'));
  await shop.message(msg('+998 90 123 45 67'));
  await shop.callback(cb('reg:0'));
  await shop.message(msg('Chilonzor 9, 12-uy'));
}

test('tur aytilsa, o\'sha turdagi mahsulotlar raqamli tugmalar bilan chiqadi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  assert.equal(await shop.message(msg('telefon kerak')), true);
  const list = api.last('sendMessage');
  assert.ok(list.payload.text.includes('Samsung Galaxy A25'));
  assert.ok(buttons(list).some((b) => b.callback_data === `p:${idOf('p1')}`));
  // "naushniklar" (ko'plik) ham audio kategoriyasini topadi
  api.clear();
  await shop.message(msg('Naushniklar'));
  assert.ok(api.last('sendMessage').payload.text.includes('Redmi Buds'));
  // brend bo'yicha
  api.clear();
  await shop.message(msg('Logitech'));
  const t = api.last('sendMessage').payload.text;
  assert.ok(t.includes('M185') || t.includes('Logitech'));
});

test('savol (mahsulot emas) AI ga o\'tadi, do\'kon aralashmaydi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  assert.equal(await shop.message(msg('Yetkazib berish qancha turadi?')), false);
  assert.equal(await shop.message(msg('Salom')), false);
  assert.equal(await shop.message(msg('/ai salom')), false);
  assert.equal(api.calls.length, 0);
});

test('ro\'yxat 50 tadan oshmaydi va 50 ta raqamli tugma chiqadi', async () => {
  const ins = db.prepare(`INSERT INTO products(slug,category,brand,sku,name_uz,name_ru,price,stock,popularity,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`);
  for (let i = 1; i <= 70; i++) ins.run(`kabel-${i}`, 'accessories', 'Ugreen', `K${i}`, `Ugreen USB-C kabel ${i}`, `Кабель ${i}`, 20000 + i, 10, i, Date.now());
  const api = fakeApi(); const shop = createShop(api);
  await shop.message(msg('aksessuar'));
  const list = api.last('sendMessage');
  const nums = buttons(list).filter((b) => b.callback_data.startsWith('p:'));
  assert.equal(MAX_RESULTS, 50);
  assert.equal(nums.length, 50);
  assert.ok(list.payload.text.length < 4096);
  assert.match(list.payload.text, /\n50\. /);
  assert.ok(!/\n51\. /.test(list.payload.text));
  assert.match(list.payload.text, /Jami (7\d) ta/); // "aksessuar" boshqa aksessuar kategoriyalariga ham mos
  // Telegram limiti: 1 xabarda 100 tagacha tugma
  assert.ok(buttons(list).length <= 100);
});

test('mahsulot tanlansa rasm va ma\'lumot chiqadi; rasm ikkinchi marta keshdan yuboriladi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  await shop.callback(cb(`p:${idOf('p1')}`));
  const first = api.last('sendPhoto');
  assert.equal(first.method, 'sendPhoto');
  assert.ok(first.form, 'birinchi marta fayl yuklanadi');
  const cap = first.payload.caption;
  assert.ok(cap.includes('Samsung Galaxy A25'));
  assert.ok(cap.includes('3 290 000'));
  assert.ok(cap.includes('Omborda'));
  assert.ok(cap.includes('Rang'));
  assert.ok(cap.length <= 1024);
  api.clear();
  await shop.callback(cb(`p:${idOf('p1')}`));
  const again = api.last('sendPhoto');
  assert.equal(again.payload.photo, 'BIG', 'file_id keshdan olinadi, qayta yuklanmaydi');
  assert.equal(again.form, undefined);
  // rasmsiz mahsulot: oddiy matn
  db.prepare("UPDATE products SET image='' WHERE slug='p2'").run();
  api.clear();
  await shop.callback(cb(`p:${idOf('p2')}`));
  assert.equal(api.last('sendPhoto'), undefined);
  assert.ok(api.last('sendMessage').payload.text.includes('Anker'));
});

test('rang tanlash kartani tahrirlaydi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  await shop.callback(cb(`col:${idOf('p1')}:1`, { photo: [{}] }));
  const e = api.last('editMessageCaption');
  assert.ok(e.payload.caption.includes('Och ko&#39;k'));
});

test('to\'liq buyurtma: savat > ism > telefon > viloyat > manzil > to\'lov > tasdiq', async () => {
  const api = fakeApi(); const shop = createShop(api);
  const before = db.prepare("SELECT stock FROM products WHERE slug='p1'").get().stock;
  await shop.callback(cb(`add:${idOf('p1')}`));
  await shop.callback(cb(`add:${idOf('p1')}`));
  await shop.callback(cb('co'));
  assert.ok(api.last('sendMessage').payload.text.includes('Ismingizni'));
  await shop.message(msg('Ali Valiyev'));
  assert.ok(api.last('sendMessage').payload.text.includes('Telefon'));
  // boshqa odamning kontakti qabul qilinmaydi
  await shop.message({ chat: { id: CHAT, type: 'private' }, from, contact: { phone_number: '998901112233', user_id: 999 } });
  assert.ok(api.last('sendMessage').payload.text.includes("o'zingizning"));
  await shop.message({ chat: { id: CHAT, type: 'private' }, from, contact: { phone_number: '998901234567', user_id: CHAT } });
  assert.ok(api.last('sendMessage').payload.text.includes('Viloyatingizni'));
  await shop.callback(cb('reg:0'));
  await shop.message(msg('Chilonzor 9, 12-uy'));
  assert.ok(api.last('sendMessage').payload.text.includes("To'lov usuli"));
  await shop.callback(cb('pay:cod'));
  const summary = api.last('sendMessage').payload.text;
  assert.ok(summary.includes('Buyurtmani tekshiring') && summary.includes('Samsung Galaxy A25'));
  await shop.callback(cb('ok'));
  const done = api.all('sendMessage').map((c) => c.payload.text).join('\n');
  assert.ok(done.includes('Buyurtmangiz qabul qilindi'));
  const o = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
  assert.equal(o.customer_name, 'Ali Valiyev');
  assert.equal(o.phone, '+998901234567');
  assert.equal(o.region, 'Toshkent shahri');
  assert.equal(o.payment_method, 'cod');
  assert.equal(o.status, 'NEW');
  assert.ok(o.comment.includes('Telegram bot') && o.comment.includes('@ali_test'));
  assert.equal(db.prepare('SELECT qty FROM order_items WHERE order_id=?').get(o.id).qty, 2);
  assert.equal(db.prepare("SELECT stock FROM products WHERE slug='p1'").get().stock, before - 2);
  // takroriy "Tasdiqlash" yangi buyurtma yaratmaydi
  const n = db.prepare('SELECT COUNT(*) c FROM orders').get().c;
  await shop.callback(cb('ok'));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM orders').get().c, n);
  // ikkinchi xaridda eski ma'lumotlar taklif qilinadi
  await shop.callback(cb(`add:${idOf('p7')}`));
  await shop.callback(cb('co'));
  assert.ok(api.last('sendMessage').payload.text.includes("Oldingi ma'lumotlaringiz"));
  await shop.callback(cb('use'));
  assert.ok(api.last('sendMessage').payload.text.includes("To'lov usuli"));
});

test('onlayn to\'lov: buyurtma PENDING bo\'ladi va to\'lov havolasi beriladi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  await shop.callback(cb(`add:${idOf('p7')}`));
  await fillDetails(shop);
  await shop.callback(cb('pay:card'));
  await shop.callback(cb('ok'));
  const o = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
  assert.equal(o.payment_method, 'card');
  assert.equal(o.payment_status, 'PENDING');
  const text = api.all('sendMessage').map((c) => c.payload.text).join('\n');
  assert.ok(text.includes('/pay?order=' + o.number), 'http (localhost) bo\'lsa havola matnda beriladi');
});

test('qoldiq tugasa buyurtma yaratilmaydi, savat yangilanadi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  await shop.callback(cb(`add:${idOf('p7')}`));
  await fillDetails(shop);
  await shop.callback(cb('pay:cod'));
  db.prepare("UPDATE products SET stock=0 WHERE slug='p7'").run();
  const n = db.prepare('SELECT COUNT(*) c FROM orders').get().c;
  await shop.callback(cb('ok'));
  assert.equal(db.prepare('SELECT COUNT(*) c FROM orders').get().c, n);
  assert.ok(api.last('sendMessage').payload.text.includes("Savat bo'sh"));
});

test('savatda miqdor tugmalari va tozalash ishlaydi', async () => {
  const api = fakeApi(); const shop = createShop(api);
  const id = idOf('p4');
  await shop.callback(cb(`add:${id}`));
  await shop.callback(cb(`q+:${id}:0`));
  assert.ok(api.last('editMessageText').payload.text.includes('2 × 549 000'));
  await shop.callback(cb(`q-:${id}:0`));
  assert.ok(api.last('editMessageText').payload.text.includes('1 × 549 000'));
  await shop.callback(cb('clr'));
  assert.ok(api.last('editMessageText').payload.text.includes("Savat bo'sh"));
});

test('guruhda do\'kon ishlamaydi (faqat shaxsiy chat)', async () => {
  const api = fakeApi(); const shop = createShop(api);
  assert.equal(await shop.message({ chat: { id: -100, type: 'group' }, from, text: 'telefon' }), false);
  await shop.callback({ id: 'x', from, data: `p:${idOf('p1')}`, message: { chat: { id: -100, type: 'group' }, message_id: 1 } });
  assert.equal(api.all('sendPhoto').length + api.all('sendMessage').length, 0);
});

test('sekin AI so\'rovi boshqa foydalanuvchining do\'kon javobini kutdirmaydi', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { start } = require('../lib/telegram-ai');
  const oldFetch = global.fetch;
  cfg.telegram.token = 'T'; cfg.openai.apiKey = 'k';
  const sent = []; let polls = 0;
  const ok = (result) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
  global.fetch = async (url, opts = {}) => {
    url = String(url);
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : {};
    if (url.includes('/getMe')) return ok({ id: 1, username: 'tqbot' });
    if (url.includes('/getUpdates')) {
      if (body.offset === -1) return ok([]);
      if (++polls === 1) {
        assert.deepEqual(body.allowed_updates, ['message', 'callback_query']);
        return ok([
          { update_id: 1, message: { chat: { id: 100, type: 'private' }, from: { id: 100 }, text: 'Yetkazib berish qancha turadi?' } },
          { update_id: 2, message: { chat: { id: 200, type: 'private' }, from: { id: 200 }, text: '/catalog' } },
        ]);
      }
      return new Promise((_, rej) => opts.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    }
    if (url.includes('api.openai.com')) {
      await sleep(500);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'AI javobi' } }] }), { status: 200 });
    }
    if (url.includes('/sendMessage')) { sent.push({ chat: body.chat_id, text: body.text }); return ok({ message_id: 1 }); }
    return ok(true);
  };
  const stop = start();
  try {
    for (let i = 0; i < 40 && !sent.some((s) => s.text === 'AI javobi'); i++) await sleep(50);
    const order = sent.map((s) => s.chat);
    assert.ok(sent.some((s) => s.chat === 200 && s.text.includes('Kategoriyani') || s.chat === 200 && s.text.includes('Qaysi turdagi')), 'do\'kon javobi chiqdi');
    assert.ok(order.indexOf(200) < order.indexOf(100), 'do\'kon javobi AI javobidan oldin keldi');
    assert.equal(sent.find((s) => s.chat === 100).text, 'AI javobi');
  } finally {
    stop(); global.fetch = oldFetch; cfg.telegram.token = ''; cfg.openai.apiKey = '';
  }
});

/* ---------- onlayn to'lov botda: karta, chek, OpenAI, admin xabari ---------- */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const O = require('../lib/orders');

// Telegram (admin) va OpenAI so'rovlarini ushlaydi.
async function withNet(gemini, fn) {
  const oldFetch = global.fetch; const oldTg = { ...cfg.telegram }; const oldKey = cfg.openai.apiKey;
  const sent = [];
  cfg.telegram.token = 'T'; cfg.telegram.chatId = '99';
  cfg.openai.apiKey = gemini ? 'k' : '';
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(gemini) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('api.telegram.org')) {
      const body = opts && opts.body;
      sent.push({ url: u, caption: body && body.get ? String(body.get('caption') || '') : '', text: typeof body === 'string' ? JSON.parse(body).text : '' });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }
    throw new Error('kutilmagan so\'rov: ' + u);
  };
  try { return await fn(sent); } finally { global.fetch = oldFetch; Object.assign(cfg.telegram, oldTg); cfg.openai.apiKey = oldKey; }
}
const adminTexts = (sent) => sent.map((x) => x.caption + ' ' + x.text).join('\n');

async function onlineOrder(api) {
  const shop = createShop(api);
  api.download = async () => PNG;
  await shop.callback(cb(`add:${idOf('p7')}`));
  await fillDetails(shop);
  await shop.callback(cb('pay:card'));
  await shop.callback(cb('ok'));
  return { shop, order: db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get() };
}
const photoMsg = () => msg(undefined, { photo: [{ file_id: 'small' }, { file_id: 'BIG' }] });
const reset = () => {
  CHAT += 1; from = { id: CHAT, first_name: 'Ali', username: 'ali_test' }; // har bir test uchun yangi chat (rate limit alohida)
  db.prepare("UPDATE products SET stock=50 WHERE slug='p7'").run();
  db.prepare("UPDATE orders SET status='CANCELLED' WHERE payment_status='PENDING'").run();
  db.prepare('DELETE FROM pay_cards').run();
  db.prepare('INSERT INTO pay_cards(number,holder,bank,active,created_at) VALUES(?,?,?,?,?)').run('8600123412341234', 'ALI VALIYEV', 'Uzum Bank', 1, Date.now());
};

test('onlayn to\'lov: bot admin kartasini, summani va chek yuborish yo\'riqnomasini beradi', async () => {
  reset();
  const api = fakeApi();
  const { order } = await onlineOrder(api);
  const text = api.all('sendMessage').map((c) => c.payload.text).join('\n');
  assert.ok(text.includes('8600 1234 1234 1234'), 'karta raqami');
  assert.ok(text.includes('ALI VALIYEV') && text.includes('Uzum Bank'));
  assert.ok(text.includes(order.number), 'buyurtma raqami');
  assert.ok(text.includes('chekini'), 'chek yuborish ko\'rsatmasi');
});

test('chek to\'g\'ri: OpenAI tasdiqlaydi, buyurtma to\'langan bo\'ladi, adminga chek bilan xabar boradi', async () => {
  reset();
  const api = fakeApi();
  const { shop, order } = await onlineOrder(api);
  await withNet({ is_receipt: true, amount: order.total, success: true, to_card_last4: '1234', note: 'Uzum o\'tkazma' }, async (sent) => {
    assert.equal(await shop.message(photoMsg()), true);
    const o = db.prepare('SELECT * FROM orders WHERE id=?').get(order.id);
    assert.equal(o.payment_status, 'PAID');
    assert.ok(o.receipt_url.startsWith('/uploads/receipt-'));
    assert.ok(fs.existsSync(path.join(cfg.uploadDir, path.basename(o.receipt_url))));
    assert.ok(sent.some((x) => x.url.endsWith('/sendPhoto') && x.caption.includes(order.number) && x.caption.includes('tasdiqlandi')), 'admin chek rasmi bilan xabar oldi');
    assert.ok(adminTexts(sent).includes('🤖'), 'AI xulosasi adminga yetdi');
  });
  assert.ok(api.last('sendMessage').payload.text.includes("To'lov tasdiqlandi"));
  // ikkinchi marta yuborilsa: to'langan, kutayotgan buyurtma yo'q
  await shop.message(photoMsg());
  assert.ok(api.last('sendMessage').payload.text.includes("to'lov kutayotgan"));
});

test('chek emas yoki summa kam: rad etiladi, buyurtma to\'lanmaydi, admin bezovta qilinmaydi', async () => {
  reset();
  const api = fakeApi();
  const { shop, order } = await onlineOrder(api);
  await withNet({ is_receipt: false, amount: null, success: null, note: 'manzara' }, async (sent) => {
    await shop.message(photoMsg());
    assert.ok(api.last('sendMessage').payload.text.includes('cheki emas'));
    assert.equal(sent.length, 0);
  });
  await withNet({ is_receipt: true, amount: order.total - 5000, success: true, note: '' }, async (sent) => {
    await shop.message(photoMsg());
    assert.ok(api.last('sendMessage').payload.text.includes('kam'));
    assert.equal(sent.length, 0);
  });
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(order.id);
  assert.equal(o.payment_status, 'PENDING');
  assert.equal(o.receipt_url, '');
});

test('OpenAI o\'chiq yoki ishonchsiz: avtomatik tasdiqlanmaydi, admin chekni qo\'lda tekshiradi va buyurtma bekor bo\'lmaydi', async () => {
  reset();
  const api = fakeApi();
  const { shop, order } = await onlineOrder(api);
  await withNet(null, async (sent) => {
    await shop.message(photoMsg());
    assert.ok(sent.some((x) => x.url.endsWith('/sendPhoto') && x.caption.includes("qo'lda tekshiring")));
    assert.ok(api.last('sendMessage').payload.text.includes('Chek qabul qilindi'));
  });
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(order.id);
  assert.equal(o.payment_status, 'PENDING');
  assert.ok(o.receipt_url);
  // muddati o'tgan, lekin chek yangi yuborilgan: bekor qilinmaydi
  db.prepare('UPDATE orders SET created_at=? WHERE id=?').run(Date.now() - 3 * 3600_000, order.id);
  O.sweepExpired();
  assert.equal(db.prepare('SELECT status FROM orders WHERE id=?').get(order.id).status, 'NEW');
  // admin "to'lovni qabul qilish" bosadi
  assert.equal(O.markPaid(order.id).payment_status, 'PAID');
});

test('chekdagi karta do\'kon kartasiga mos kelmasa, avtomatik tasdiqlanmaydi', async () => {
  reset();
  const api = fakeApi();
  const { shop, order } = await onlineOrder(api);
  await withNet({ is_receipt: true, amount: order.total, success: true, to_card_last4: '9999', note: '' }, async (sent) => {
    await shop.message(photoMsg());
    assert.ok(adminTexts(sent).includes("qo'lda tekshiring"));
    assert.ok(adminTexts(sent).includes('mos kelmadi'));
  });
  assert.equal(db.prepare('SELECT payment_status FROM orders WHERE id=?').get(order.id).payment_status, 'PENDING');
});

test('kelganda to\'lash buyurtmasi yoki buyurtmasiz chek: bot tushuntiradi, hech narsa o\'zgarmaydi', async () => {
  reset();
  db.prepare("UPDATE orders SET status='CANCELLED'").run();
  const api = fakeApi(); const shop = createShop(api);
  api.download = async () => PNG;
  await shop.message(photoMsg());
  assert.ok(api.last('sendMessage').payload.text.includes("to'lov kutayotgan"));
  // faqat naqd buyurtma bor
  await shop.callback(cb(`add:${idOf('p7')}`));
  await fillDetails(shop);
  await shop.callback(cb('pay:cod'));
  await shop.callback(cb('ok'));
  await shop.message(photoMsg());
  assert.ok(api.last('sendMessage').payload.text.includes("to'lov kutayotgan"));
  // noto'g'ri fayl turi
  api.clear();
  await shop.message(msg(undefined, { document: { file_id: 'D', mime_type: 'application/zip' } }));
  assert.ok(api.last('sendMessage').payload.text.includes('rasm'));
});

test('yaroqsiz fayl (rasm emas) va katta fayl rad etiladi', async () => {
  reset();
  const api = fakeApi();
  const { shop, order } = await onlineOrder(api);
  api.download = async () => Buffer.from('bu rasm emas, oddiy matn fayli');
  await shop.message(photoMsg());
  assert.ok(api.last('sendMessage').payload.text.includes('Fayl turi mos emas'));
  api.download = async () => { throw Object.assign(new Error('x'), { code: 'too_big' }); };
  await shop.message(photoMsg());
  assert.ok(api.last('sendMessage').payload.text.includes('juda katta'));
  assert.equal(db.prepare('SELECT receipt_url FROM orders WHERE id=?').get(order.id).receipt_url, '');
});
