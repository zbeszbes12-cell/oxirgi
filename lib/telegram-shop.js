'use strict';
// Telegram bot orqali xarid qilish: tur aytiladi > 50 tagacha mahsulot > tanlangan mahsulot rasmi va ma'lumoti > savat > buyurtma.
// Bu qism OpenAI'ga murojaat qilmaydi (hammasi bazadan), shuning uchun tez ishlaydi.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const U = require('./util');
const { db, LIVE, settingInt } = require('./db');
const { parse } = require('./catalog');
const O = require('./orders');
const P = require('./payments');
const { notify, orderText, money, notifyReceipt } = require('./telegram');
const R = require('./receipts');
const { checkReceipt, noteFor } = require('./receipt-ai');

const MAX_RESULTS = 50;      // bitta ro'yxatda ko'rsatiladigan mahsulotlar soni
const NUM_PER_ROW = 5;       // raqamli tugmalar bir qatorda
const MAX_QTY = 20;
const SESSION_TTL = 24 * 3600 * 1000;
const NAME_LEN = 40;
const esc = U.escHtml;

const MAIN_KB = {
  keyboard: [[{ text: '🛍 Katalog' }, { text: '🛒 Savat' }], [{ text: 'ℹ️ Yordam' }]],
  resize_keyboard: true, is_persistent: true,
};
const BTN_CATALOG = '🛍 Katalog';
const BTN_CART = '🛒 Savat';

// Standart kategoriyalar uchun sinonimlar (uz/ru/en). Admin qo'shgan kategoriyalar nomi bo'yicha topiladi.
const SYNONYMS = {
  phones: 'telefon telefonlar smartfon smartfonlar planshet planshetlar mobil iphone android smartphone tablet смартфон телефон планшет',
  accessories: 'aksessuar aksessuarlar zaryadlovchi zaryadka zaryad kabel powerbank adapter charger аксессуар зарядка кабель',
  audio: 'audio naushnik naushniklar quloqchin quloqlik kolonka karnay headphones airpods earbuds наушники колонка',
  watches: 'soat soatlar braslet smartwatch watch часы браслет',
  smarthome: 'smarthome uy kamera kuzatuv wifi камера дом',
  pc: 'kompyuter sichqoncha mishka klaviatura pc mouse keyboard мышь клавиатура компьютер',
  gaming: 'gaming geympad joystick oyin game gamepad игровой геймпад джойстик',
};

const norm = (s) => String(s || '').toLowerCase().replace(/[ʻʼ'’`‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const STOP = new Set(norm([
  "menga kerak zakaz buyurtma buyurtmaga qilmoqchiman bermoqchiman olmoqchiman xohlayman istayman bor bormi mi narxi narx qancha",
  "ko'rsat ko'rsating korsat ber bering iltimos salom hozir uchun va yoki bilan qanaqa qanday haqida mahsulot mahsulotlar tovar",
  "olaman olish kerakedi kerakmi bo'lsa boladi mumkin",
  'нужен нужна нужно хочу заказать заказ купить покажи покажите есть цена сколько пожалуйста привет для',
].join(' ')).split(' '));

const SUFFIXES = ['larni', 'lardan', 'larga', 'larning', 'lar', 'lari', 'ning', 'dan', 'ni', 'ga', 'si'];
function variants(t) {
  const out = [t];
  for (const s of SUFFIXES) if (t.length - s.length >= 4 && t.endsWith(s)) { out.push(t.slice(0, -s.length)); break; }
  return out;
}

const trunc = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const isHttps = () => cfg.baseUrl.startsWith('https://');

function createShop(api) {
  const sessions = new Map();
  const fileIds = new Map(); // rasm fayli > Telegram file_id (qayta yuklamaslik uchun)

  // ---------- sessiya ----------
  function session(chatId) {
    const now = Date.now();
    if (sessions.size > 5000) for (const [k, v] of sessions) if (now - v.at > SESSION_TTL) sessions.delete(k);
    let s = sessions.get(chatId);
    if (!s) { s = { cart: [], sel: {}, step: null, draft: {}, last: null, profile: null, ordering: false, at: now }; sessions.set(chatId, s); }
    s.at = now;
    return s;
  }

  // ---------- Telegram yordamchilari ----------
  const send = (chatId, text, extra = {}) => api.call('sendMessage', {
    chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
  });
  async function edit(msg, text, markup) {
    try {
      if (msg.photo) {
        await api.call('editMessageCaption', { chat_id: msg.chat.id, message_id: msg.message_id, caption: text, parse_mode: 'HTML', reply_markup: markup });
      } else {
        await api.call('editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup });
      }
    } catch (e) { if (!/not modified/i.test(e.message || '')) throw e; }
  }

  // ---------- ma'lumotlar (tezlik: qisqa TTL kesh) ----------
  let catalogCache = { at: 0, cats: null, rows: null, byId: null };
  function catalog() {
    const now = Date.now();
    if (catalogCache.rows && now - catalogCache.at < 20_000) return catalogCache;
    const cats = new Map(db.prepare('SELECT slug, name_uz, name_ru FROM categories').all().map((c) => [c.slug, c]));
    const rows = db.prepare(`SELECT * FROM products WHERE ${LIVE} ORDER BY popularity DESC, id`).all();
    const byId = new Map(rows.map((p) => [p.id, p]));
    catalogCache = { at: now, cats, rows, byId };
    return catalogCache;
  }
  const invalidateCatalog = () => { catalogCache.at = 0; };
  const categoryNames = () => catalog().cats;
  const liveProducts = (cat) => { const rows = catalog().rows; return cat ? rows.filter((p) => p.category === cat) : rows; };
  const getProduct = (id) => db.prepare(`SELECT * FROM products WHERE id=? AND ${LIVE}`).get(Number(id)) || null;

  function searchProducts(text) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 8) return null;
    const toks = norm(text).split(' ').filter((t) => t.length >= 2 && !STOP.has(t));
    if (!toks.length) return null;
    const cats = categoryNames();
    const found = liveProducts().filter((p) => {
      const c = cats.get(p.category);
      const hay = norm([p.name_uz, p.name_ru, p.brand, p.sku, c && c.name_uz, c && c.name_ru, SYNONYMS[p.category] || ''].join(' '));
      return toks.every((t) => variants(t).some((v) => hay.includes(v)));
    });
    return found.length ? found : null;
  }

  // ---------- ro'yxat (50 tagacha, raqamli tugmalar) ----------
  async function showList(chatId, title, rows) {
    const s = session(chatId);
    const shown = rows.slice(0, MAX_RESULTS);
    const head = `<b>${esc(title)}</b>\n${rows.length > MAX_RESULTS ? `Jami ${rows.length} ta, eng ommaboplari ${shown.length} ta ko'rsatildi.` : `Topildi: ${rows.length} ta.`}\nKerakli mahsulot raqamini bosing 👇\n\n`;
    let body = ''; let n = 0;
    for (const p of shown) {
      const line = `${n + 1}. ${esc(trunc(p.name_uz, NAME_LEN))} — ${money(p.price)}${p.stock > 0 ? '' : ' ❌'}\n`;
      if (head.length + body.length + line.length > 3900) break;
      body += line; n++;
    }
    const kb = [];
    for (let i = 0; i < n; i += NUM_PER_ROW) {
      kb.push(shown.slice(i, i + NUM_PER_ROW).slice(0, n - i).map((p, j) => ({ text: String(i + j + 1), callback_data: `p:${p.id}` })));
    }
    kb.push([{ text: '🗂 Kategoriyalar', callback_data: 'cats' }, { text: cartLabel(s), callback_data: 'cart' }]);
    const hint = rows.length > MAX_RESULTS ? "\n🔎 Aniqroq topish uchun mahsulot nomini yozing." : '';
    await send(chatId, head + body + hint, { reply_markup: { inline_keyboard: kb } });
  }

  const cartCount = (s) => s.cart.reduce((a, l) => a + l.qty, 0);
  const cartLabel = (s) => `🛒 Savat${cartCount(s) ? ` (${cartCount(s)})` : ''}`;

  async function showCategories(chatId, intro) {
    const { cats, rows: all } = catalog();
    const counts = new Map();
    for (const p of all) counts.set(p.category, (counts.get(p.category) || 0) + 1);
    const rows = [...cats.values()].filter((c) => (counts.get(c.slug) || 0) > 0 && c.slug.length <= 55)
      .map((c) => ({ ...c, n: counts.get(c.slug) || 0 }));
    const s = session(chatId);
    if (!rows.length) return send(chatId, "Hozircha mahsulot yo'q. Keyinroq qaytib keling.");
    const kb = [];
    for (let i = 0; i < rows.length; i += 2) kb.push(rows.slice(i, i + 2).map((c) => ({ text: `${trunc(c.name_uz, 28)} (${c.n})`, callback_data: `c:${c.slug}` })));
    kb.push([{ text: cartLabel(s), callback_data: 'cart' }]);
    return send(chatId, intro || "Qaysi turdagi mahsulot kerak? Kategoriyani tanlang yoki nomini yozing (masalan: <i>telefon</i>, <i>naushnik</i>, <i>Samsung</i>).", { reply_markup: { inline_keyboard: kb } });
  }

  async function showCategory(chatId, slug) {
    const c = db.prepare('SELECT name_uz FROM categories WHERE slug=?').get(slug);
    if (!c) return showCategories(chatId);
    const rows = liveProducts(slug);
    session(chatId).last = { kind: 'cat', slug };
    if (!rows.length) return send(chatId, "Bu kategoriyada hozircha mahsulot yo'q.");
    return showList(chatId, c.name_uz, rows);
  }

  async function runSearch(chatId, text) {
    const rows = searchProducts(text);
    if (!rows) return false;
    session(chatId).last = { kind: 'q', q: text };
    await showList(chatId, `«${trunc(text, 40)}» bo'yicha`, rows);
    return true;
  }

  // ---------- mahsulot kartasi (rasm + ma'lumot) ----------
  const colorsOf = (p) => parse(p.colors, []);
  const selColor = (s, p) => { const n = colorsOf(p).length; const i = s.sel[p.id]; return n ? (Number.isInteger(i) && i >= 0 && i < n ? i : 0) : -1; };

  function cardCaption(p, ci) {
    const colors = colorsOf(p);
    const benefits = parse(p.benefits_uz, []);
    const specs = parse(p.specs_uz, []);
    const stock = p.stock <= 0 ? '❌ Hozircha tugagan' : p.stock <= 3 ? `⚠️ Oz qolgan: ${p.stock} ta` : `📦 Omborda: ${p.stock} ta`;
    const off = p.old_price > p.price ? ` <s>${money(p.old_price)}</s> (-${Math.round((1 - p.price / p.old_price) * 100)}%)` : '';
    const instLine = p.inst_enabled && p.inst_months > 0 && p.inst_monthly > 0
      ? `💳 Bo'lib to'lash: ${p.inst_months} oy · oyiga <b>${money(p.inst_monthly)}</b>${p.inst_percent ? ` (+${p.inst_percent}%)` : ''}`
      : '';
    const blocks = [
      `<b>${esc(p.name_uz)}</b>`,
      [
        [p.brand ? `🏷 ${esc(p.brand)}` : '', p.sku ? `Kod: ${esc(p.sku)}` : ''].filter(Boolean).join(' · '),
        `💰 <b>${money(p.price)}</b>${off}`,
        instLine,
        stock,
        colors.length ? `🎨 Rang: <b>${esc(colors[ci].uz)}</b>` : '',
      ].filter(Boolean).join('\n'),
      p.short_uz ? esc(p.short_uz) : '',
      benefits.length ? benefits.slice(0, 4).map((b) => `✅ ${esc(b)}`).join('\n') : '',
      specs.length ? "📋 <b>Xususiyatlari</b>\n" + specs.slice(0, 6).map((x) => `• ${esc(x[0])}: ${esc(x[1])}`).join('\n') : '',
    ].filter(Boolean);
    let out = '';
    for (const b of blocks) { if ((out + '\n\n' + b).length > 1000) break; out += (out ? '\n\n' : '') + b; }
    return out || esc(p.name_uz);
  }

  function cardKeyboard(s, p, ci) {
    const kb = [];
    const colors = colorsOf(p);
    for (let i = 0; i < colors.length; i += 3) {
      kb.push(colors.slice(i, i + 3).map((c, j) => ({ text: `${i + j === ci ? '✅ ' : ''}${trunc(c.uz, 14)}`, callback_data: `col:${p.id}:${i + j}` })));
    }
    if (p.stock > 0) kb.push([{ text: '🛒 Savatga', callback_data: `add:${p.id}` }, { text: '⚡ Hozir buyurtma', callback_data: `buy:${p.id}` }]);
    kb.push([{ text: '◀ Orqaga', callback_data: 'bk' }, { text: cartLabel(s), callback_data: 'cart' }]);
    return { inline_keyboard: kb };
  }

  function imagePath(p) {
    const img = p.image || '';
    if (!/^\/(uploads|images)\/[\w.-]+$/.test(img)) return null;
    return img.startsWith('/uploads/') ? path.join(cfg.uploadDir, img.slice('/uploads/'.length)) : path.join(cfg.publicDir, img);
  }
  const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

  async function showProduct(chatId, p) {
    const s = session(chatId);
    const ci = selColor(s, p);
    const caption = cardCaption(p, ci);
    const reply_markup = cardKeyboard(s, p, ci);
    const file = imagePath(p);
    if (file) {
      try {
        const st = await fs.promises.stat(file);
        const key = `${file}:${st.size}:${st.mtimeMs}`;
        const cached = fileIds.get(key);
        if (cached) {
          try { return await api.call('sendPhoto', { chat_id: chatId, photo: cached, caption, parse_mode: 'HTML', reply_markup }); }
          catch { fileIds.delete(key); }
        }
        const buf = await fs.promises.readFile(file);
        const form = new FormData();
        form.append('chat_id', String(chatId));
        form.append('caption', caption);
        form.append('parse_mode', 'HTML');
        form.append('reply_markup', JSON.stringify(reply_markup));
        form.append('photo', new Blob([buf], { type: MIME[path.extname(file).toLowerCase()] || 'image/jpeg' }), path.basename(file));
        const res = await api.form('sendPhoto', form);
        const sizes = res && res.photo;
        if (Array.isArray(sizes) && sizes.length) {
          if (fileIds.size > 1000) fileIds.clear();
          fileIds.set(key, sizes[sizes.length - 1].file_id);
        }
        return res;
      } catch (e) { console.error('[telegram-shop] rasm yuborilmadi:', e && e.message ? e.message : e); }
    }
    return send(chatId, caption, { reply_markup });
  }

  // ---------- savat ----------
  // Savatni joriy bazaga moslaydi: o'chgan mahsulot olib tashlanadi, miqdor qoldiqdan oshmaydi.
  function resolveCart(s) {
    const lines = [];
    s.cart = s.cart.filter((l) => {
      const p = getProduct(l.id);
      if (!p || p.stock <= 0) return false;
      l.qty = Math.min(l.qty, p.stock, MAX_QTY);
      const colors = colorsOf(p);
      const color = l.ci >= 0 && colors[l.ci] ? colors[l.ci].uz : '';
      lines.push({ l, p, color });
      return true;
    });
    return lines;
  }
  const lineName = (x) => `${trunc(x.p.name_uz, 34)}${x.color ? ` (${x.color})` : ''}`;
  function totals(lines) {
    const subtotal = lines.reduce((a, x) => a + x.p.price * x.l.qty, 0);
    return { subtotal, ...O.calcTotals(subtotal, null) };
  }
  const delivery = (t) => (t.delivery_fee ? money(t.delivery_fee) : 'tekin');

  function cartView(s) {
    const lines = resolveCart(s);
    if (!lines.length) return { text: "🛒 Savat bo'sh.\nMahsulot qo'shish uchun katalogga o'ting.", markup: { inline_keyboard: [[{ text: '🛍 Katalog', callback_data: 'cats' }]] } };
    const t = totals(lines);
    const text = [
      '<b>🛒 Savatingiz</b>', '',
      ...lines.map((x, i) => `${i + 1}. ${esc(lineName(x))}\n    ${x.l.qty} × ${money(x.p.price)} = <b>${money(x.p.price * x.l.qty)}</b>`),
      '', `Mahsulotlar: ${money(t.subtotal)}`, `Yetkazish: ${delivery(t)}`,
      ...(t.delivery_fee ? [`<i>${money(settingInt('free_from'))} dan yuqori xaridda yetkazish bepul</i>`] : []),
      `<b>Jami: ${money(t.total)}</b>`,
    ].join('\n');
    const kb = [];
    for (const x of lines) {
      kb.push([
        { text: '➖', callback_data: `q-:${x.p.id}:${x.l.ci}` },
        { text: `${trunc(x.p.name_uz, 18)} ×${x.l.qty}`, callback_data: `p:${x.p.id}` },
        { text: '➕', callback_data: `q+:${x.p.id}:${x.l.ci}` },
        { text: '❌', callback_data: `qx:${x.p.id}:${x.l.ci}` },
      ]);
    }
    kb.push([{ text: '✅ Buyurtma berish', callback_data: 'co' }]);
    kb.push([{ text: '🛍 Davom etish', callback_data: 'cats' }, { text: '🗑 Tozalash', callback_data: 'clr' }]);
    return { text, markup: { inline_keyboard: kb } };
  }
  async function showCart(chatId, editMsg) {
    const v = cartView(session(chatId));
    if (editMsg) return edit(editMsg, v.text, v.markup);
    return send(chatId, v.text, { reply_markup: v.markup });
  }

  function addToCart(s, p, ci) {
    const l = s.cart.find((x) => x.id === p.id && x.ci === ci);
    const cur = l ? l.qty : 0;
    if (cur >= Math.min(p.stock, MAX_QTY)) return { ok: false, qty: cur };
    if (l) l.qty++; else s.cart.push({ id: p.id, ci, qty: 1 });
    return { ok: true, qty: cur + 1 };
  }

  // ---------- buyurtma berish (qadamlar) ----------
  const REGIONS = O.REGION_NAMES.uz;
  const regionKb = () => {
    const kb = [];
    for (let i = 0; i < REGIONS.length; i += 2) kb.push(REGIONS.slice(i, i + 2).map((r, j) => ({ text: r.replace(' viloyati', '').replace(' Respublikasi', ''), callback_data: `reg:${i + j}` })));
    kb.push([{ text: '✖ Bekor qilish', callback_data: 'cancel' }]);
    return { inline_keyboard: kb };
  };
  const profileText = (d) => `👤 ${esc(d.name)}, ${esc(d.phone)}\n📍 ${esc(REGIONS[d.region])}, ${esc(d.address)}`;

  async function startCheckout(chatId, from) {
    const s = session(chatId);
    const lines = resolveCart(s);
    if (!lines.length) return showCart(chatId);
    const p = s.profile;
    if (p && p.name && p.phone && p.address && Number.isInteger(p.region)) {
      s.draft = { ...p }; s.step = 'profile';
      return send(chatId, `Oldingi ma'lumotlaringiz:\n${profileText(p)}\n\nShu ma'lumotlar bilan davom etamizmi?`, {
        reply_markup: { inline_keyboard: [[{ text: '✅ Ha, davom etish', callback_data: 'use' }, { text: "✏️ O'zgartirish", callback_data: 'edit' }], [{ text: '✖ Bekor qilish', callback_data: 'cancel' }]] },
      });
    }
    return askName(chatId, from);
  }
  async function askName(chatId, from) {
    const s = session(chatId); s.step = 'name'; s.draft = {};
    const kb = from && from.first_name ? { keyboard: [[{ text: trunc(from.first_name, 40) }]], resize_keyboard: true, one_time_keyboard: true } : { remove_keyboard: true };
    return send(chatId, '👤 Ismingizni yozing (yetkazib beruvchi shu ism bilan murojaat qiladi):', { reply_markup: kb });
  }
  async function askPhone(chatId) {
    session(chatId).step = 'phone';
    return send(chatId, "📱 Telefon raqamingizni yuboring. Pastdagi tugmani bosing yoki raqamni yozing (masalan: +998 90 123 45 67):", {
      reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }
  async function askRegion(chatId, lead) {
    session(chatId).step = 'region';
    await send(chatId, lead, { reply_markup: MAIN_KB });
    return send(chatId, '📍 Viloyatingizni tanlang:', { reply_markup: regionKb() });
  }
  async function askAddress(chatId) {
    session(chatId).step = 'address';
    return send(chatId, "🏠 Aniq manzilni yozing (tuman, ko'cha, uy raqami, mo'ljal):");
  }
  async function askPayment(chatId) {
    session(chatId).step = 'pay';
    return send(chatId, "💳 To'lov usulini tanlang:", {
      reply_markup: { inline_keyboard: [
        [{ text: "💵 Kelganda to'lash", callback_data: 'pay:cod' }],
        [{ text: "💳 Onlayn to'lash", callback_data: 'pay:card' }],
        [{ text: '✖ Bekor qilish', callback_data: 'cancel' }],
      ] },
    });
  }
  async function askConfirm(chatId) {
    const s = session(chatId);
    const lines = resolveCart(s);
    if (!lines.length) { s.step = null; return showCart(chatId); }
    s.step = 'confirm';
    const t = totals(lines);
    const text = ['<b>📝 Buyurtmani tekshiring</b>', '',
      ...lines.map((x) => `• ${esc(lineName(x))} — ${x.l.qty} × ${money(x.p.price)}`),
      '', `Mahsulotlar: ${money(t.subtotal)}`, `Yetkazish: ${delivery(t)}`, `<b>Jami: ${money(t.total)}</b>`, '',
      profileText(s.draft), `💳 ${s.draft.payment === 'cod' ? "Kelganda to'lash" : "Onlayn to'lash"}`].join('\n');
    return send(chatId, text, { reply_markup: { inline_keyboard: [[{ text: '✅ Tasdiqlash', callback_data: 'ok' }], [{ text: '✖ Bekor qilish', callback_data: 'cancel' }]] } });
  }

  // ---------- onlayn to'lov: admin kartasi va chek ----------
  const activeCard = () => db.prepare('SELECT * FROM pay_cards WHERE active=1 ORDER BY id DESC LIMIT 1').get();
  const cardDigits = (n) => String(n || '').replace(/\D/g, '');
  const cardFmt = (n) => cardDigits(n).replace(/(\d{4})(?=\d)/g, '$1 ');

  function cardText(order, card) {
    return [
      "💳 <b>To'lov uchun karta</b>",
      card.bank ? `🏦 ${esc(card.bank)}` : null,
      `<code>${esc(cardFmt(card.number))}</code>`,
      card.holder ? `👤 ${esc(card.holder)}` : null,
      '',
      `💰 O'tkazing: <b>${money(order.total)}</b> (buyurtma <b>${esc(order.number)}</b>)`,
      '',
      "1️⃣ Karta raqamini bosib nusxalang va ilovangizdan aynan shu summani o'tkazing.",
      "2️⃣ To'lov chekini (skrinshot yoki PDF) <b>shu chatga yuboring</b>.",
      "3️⃣ AI chekni tekshiradi, to'g'ri bo'lsa buyurtma darhol tasdiqlanadi.",
      '',
      `⏱ ${settingInt('order_ttl_min')} daqiqa ichida to'lang, aks holda buyurtma bekor qilinadi.`,
    ].filter((x) => x !== null).join('\n');
  }

  // Shu chatdan berilgan, hali to'lanmagan eng so'nggi onlayn buyurtma (server qayta ishga tushsa ham topiladi).
  const pendingOnline = (chatId) => db.prepare(`SELECT * FROM orders WHERE comment LIKE ? AND payment_method<>'cod'
    AND payment_status='PENDING' AND status='NEW' ORDER BY id DESC LIMIT 1`).get(`%(ID ${Number(chatId)})`);

  const RECEIPT_MAX = 5 * 1024 * 1024;
  const RECEIPT_DOC = /^(image\/(png|jpe?g|webp)|application\/pdf)$/i;

  async function receipt(msg) {
    const chatId = msg.chat.id;
    const s = session(chatId);
    const doc = msg.document;
    let fileId = '';
    if (msg.photo && msg.photo.length) fileId = msg.photo[msg.photo.length - 1].file_id;
    else if (doc && RECEIPT_DOC.test(doc.mime_type || '')) fileId = doc.file_id;
    if (!fileId) { await send(chatId, "Chek sifatida faqat rasm (PNG, JPG, WEBP) yoki PDF yuboring."); return true; }

    const order = pendingOnline(chatId);
    if (!order) {
      await send(chatId, "Hozir to'lov kutayotgan onlayn buyurtmangiz yo'q. Buyurtma berish uchun /catalog ni bosing.");
      return true;
    }
    if (!U.rateLimit('tg-receipt:' + chatId, 6, 10 * 60_000)) { await send(chatId, "Juda ko'p urinish. Bir necha daqiqadan keyin qayta yuboring."); return true; }
    if (s.receiptBusy) { await send(chatId, '⏳ Oldingi chek hali tekshirilmoqda, biroz kuting.'); return true; }
    s.receiptBusy = true;
    try {
      await send(chatId, `⏳ Chek tekshirilmoqda (buyurtma ${esc(order.number)})...`);
      let buf;
      try { buf = await api.download(fileId, RECEIPT_MAX); } catch (e) {
        await send(chatId, e && e.code === 'too_big' ? 'Fayl juda katta (5 MB gacha). Kichikroq rasm yuboring.' : "Faylni yuklab bo'lmadi. Qayta yuboring.");
        return true;
      }
      const saved = R.saveReceipt(order, buf);
      if (!saved) { await send(chatId, "Fayl turi mos emas. PNG, JPG, WEBP yoki PDF yuboring."); return true; }

      const ai = await checkReceipt(saved.file, order);
      if (ai.status === 'reject') {
        R.discardReceipt(order, saved.file);
        await send(chatId, `❌ ${esc(ai.message)}`);
        return true;
      }
      // Avtomatik tasdiqlash faqat AI summa, muvaffaqiyat va (ko'ringan bo'lsa) karta mosligini aniq ko'rsa.
      const card = activeCard();
      const wrongCard = !!(ai.cardLast4 && card && !cardDigits(card.number).endsWith(ai.cardLast4));
      const approved = ai.status === 'ok' && ai.success !== false && ai.amount != null && ai.amount >= order.total - 1 && !wrongCard;
      const items = O.getOrderItems(order.id);
      const note = noteFor(order.number);

      if (approved) {
        let paid;
        try { paid = P.confirmReceipt(order.number, order.pay_token, 'bank', { forceApprove: true }); } catch (e) {
          await send(chatId, "⚠️ Buyurtma bekor qilingan yoki muddati tugagan. Iltimos, yangi buyurtma bering: /catalog");
          return true;
        }
        if (paid.changed) await notifyReceipt(paid.order, items, saved.file, note);
        await send(chatId, [`✅ <b>To'lov tasdiqlandi!</b>`, `Buyurtma: <b>${esc(order.number)}</b>`, `Summa: <b>${money(order.total)}</b>`,
          "\nTez orada siz bilan bog'lanamiz. Rahmat! 🙏"].join('\n'), { reply_markup: MAIN_KB });
        return true;
      }

      const why = wrongCard ? "Chekdagi karta raqami do'kon kartasiga mos kelmadi."
        : ai.status === 'warn' || ai.success === false ? ai.message
          : ai.status === 'ok' ? "AI summani aniq o'qiy olmadi."
            : "AI hozir chekni tekshira olmadi.";
      await notifyReceipt(order, items, saved.file, `${note ? note + ' ' : ''}${why}`, { review: true });
      await send(chatId, [`🧾 <b>Chek qabul qilindi.</b>`, esc(why),
        `Admin to'lovni qo'lda tekshiradi va buyurtma <b>${esc(order.number)}</b> tasdiqlanadi. Buyurtmangiz bu vaqt ichida bekor qilinmaydi.`].join('\n'), { reply_markup: MAIN_KB });
      return true;
    } catch (e) {
      console.error('[telegram-shop] chek xatosi:', e && e.message ? e.message : e);
      await send(chatId, "Kechirasiz, chekni qabul qilib bo'lmadi. Birozdan keyin qayta yuboring.").catch(() => {});
      return true;
    } finally { s.receiptBusy = false; }
  }

  async function placeOrder(chatId, from) {
    const s = session(chatId);
    if (s.ordering) return;
    if (!U.rateLimit('tg-order:' + chatId, 5, 10 * 60_000)) return send(chatId, "Juda ko'p buyurtma. Birozdan keyin urinib ko'ring.");
    const lines = resolveCart(s);
    if (!lines.length) { s.step = null; return showCart(chatId); }
    s.ordering = true;
    const who = from && from.username ? '@' + from.username : (from && from.first_name) || 'mijoz';
    try {
      const d = s.draft;
      const order = O.createOrder({
        name: d.name, phone: d.phone, region: d.region, address: d.address, payment: d.payment, lang: 'uz',
        comment: `🤖 Telegram bot: ${who} (ID ${from ? from.id : chatId})`,
        items: lines.map((x) => ({ id: x.p.slug, color: x.color, qty: x.l.qty })),
      }, null);
      s.cart = []; s.step = null; s.profile = { name: d.name, phone: d.phone, region: d.region, address: d.address };
      invalidateCatalog();
      const items = O.getOrderItems(order.id);
      notify(orderText(order, items, '🛒 Yangi buyurtma (Telegram bot)'));
      const online = order.payment_method !== 'cod';
      const card = online ? activeCard() : null;
      if (card) {
        // Onlayn to'lov: admin kiritgan karta shu chatda, chek ham shu yerga yuboriladi.
        await send(chatId, [`✅ <b>Buyurtmangiz qabul qilindi!</b>`, `Raqam: <b>${esc(order.number)}</b>`, `Jami: <b>${money(order.total)}</b>`].join('\n'), { reply_markup: MAIN_KB });
        const web = isHttps() ? { reply_markup: { inline_keyboard: [[{ text: "🌐 Saytda to'lash", url: P.paymentUrl(order) }]] } } : {};
        await send(chatId, cardText(order, card), web);
      } else {
        const payUrl = online ? P.paymentUrl(order) : '';
        const text = [`✅ <b>Buyurtmangiz qabul qilindi!</b>`, `Raqam: <b>${esc(order.number)}</b>`, `Jami: <b>${money(order.total)}</b>`,
          online ? `\n💳 ${settingInt('order_ttl_min')} daqiqa ichida to'lang, aks holda buyurtma bekor qilinadi.${isHttps() ? '' : '\n' + esc(payUrl)}` : "\n💵 To'lov kuryer yetkazganda amalga oshiriladi.",
          "\nTez orada siz bilan bog'lanamiz. Rahmat! 🙏"].join('\n');
        const markup = online && isHttps() ? { inline_keyboard: [[{ text: "💳 To'lash", url: payUrl }]] } : undefined;
        await send(chatId, text, markup ? { reply_markup: markup } : {});
      }
      if (!card) await send(chatId, 'Yana xarid qilamizmi?', { reply_markup: MAIN_KB });
    } catch (e) {
      if (e && e.code === 'stock') {
        const bad = lines.find((x) => x.p.slug === (e.extra && e.extra.id));
        s.step = null;
        await send(chatId, `⚠️ «${esc(bad ? bad.p.name_uz : 'Mahsulot')}» omborda faqat ${e.extra && e.extra.available != null ? e.extra.available : 0} ta qoldi. Savatni yangilang.`);
        await showCart(chatId);
      } else if (e && e.code === 'unavailable') {
        s.step = null;
        await send(chatId, "⚠️ Savatdagi mahsulotlardan biri sotuvdan olingan. Savatni yangilang.");
        await showCart(chatId);
      } else if (e && e.code === 'validation') {
        await send(chatId, "⚠️ Ma'lumotlarda xato bor. Iltimos, qaytadan kiriting.");
        await askName(chatId, from);
      } else {
        console.error('[telegram-shop] buyurtma xatosi:', e && e.message ? e.message : e);
        await send(chatId, "Kechirasiz, buyurtmani rasmiylashtirib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
      }
    } finally { s.ordering = false; }
  }

  function cancelFlow(s) { s.step = null; s.draft = {}; }

  // ---------- kiruvchi xabarlar ----------
  const COMMANDS = new Set(['/start', '/catalog', '/shop', '/order', '/cart', '/cancel']);

  // true qaytarsa, xabar do'kon tomonidan qayta ishlangan (AI ga o'tkazilmaydi).
  async function message(msg, ctx = {}) {
    if (!msg || !msg.chat || msg.chat.type !== 'private') return false;
    if (msg.photo || msg.document) return receipt(msg);
    const chatId = msg.chat.id;
    const s = session(chatId);
    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    const command = text.startsWith('/') ? text.split(/\s+/)[0].replace(/@.*$/, '').toLowerCase() : '';

    if (COMMANDS.has(command) || text === BTN_CATALOG || text === BTN_CART) {
      cancelFlow(s);
      if (command === '/start') {
        await send(chatId, "👋 <b>Texnoqurilma</b> do'koniga xush kelibsiz!\nBu yerda mahsulotni tanlab, to'g'ridan-to'g'ri buyurtma berishingiz mumkin. Savolingiz bo'lsa, shunchaki yozing, AI yordamchi javob beradi.", { reply_markup: MAIN_KB });
        await showCategories(chatId);
      } else if (command === '/cart' || text === BTN_CART) await showCart(chatId);
      else if (command === '/cancel') await send(chatId, 'Bekor qilindi.', { reply_markup: MAIN_KB });
      else await showCategories(chatId);
      return true;
    }
    if (command) return false; // /ai, /reset, /help, /id ... AI modulida

    // buyurtma qadamlari
    if (msg.contact && s.step === 'phone') {
      if (msg.contact.user_id && msg.from && msg.contact.user_id !== msg.from.id) { await send(chatId, "Iltimos, faqat o'zingizning raqamingizni yuboring."); return true; }
      const phone = U.normalizePhone(msg.contact.phone_number);
      if (!phone) { await send(chatId, "Raqam noto'g'ri. Qaytadan yuboring."); return true; }
      s.draft.phone = phone;
      await askRegion(chatId, `✅ Raqam: ${esc(phone)}`);
      return true;
    }
    if (s.step === 'name' && text) {
      if (text.length < 2 || text.length > 100) { await send(chatId, 'Ism 2 dan 100 gacha belgi bo\'lsin. Qaytadan yozing.'); return true; }
      s.draft.name = text; await askPhone(chatId); return true;
    }
    if (s.step === 'phone' && text) {
      const phone = U.normalizePhone(text);
      if (!phone) { await send(chatId, "Raqam noto'g'ri. Masalan: +998 90 123 45 67"); return true; }
      s.draft.phone = phone; await askRegion(chatId, `✅ Raqam: ${esc(phone)}`); return true;
    }
    if (s.step === 'address' && text) {
      if (text.length < 5 || text.length > 300) { await send(chatId, "Manzil 5 dan 300 gacha belgi bo'lsin. Aniqroq yozing."); return true; }
      s.draft.address = text; await askPayment(chatId); return true;
    }
    if (['region', 'pay', 'confirm', 'profile'].includes(s.step) && text) {
      await send(chatId, 'Iltimos, yuqoridagi tugmalardan birini tanlang yoki /cancel bosing.');
      return true;
    }

    // oddiy matn: mahsulot qidirish
    if (text && !msg.contact) return runSearch(chatId, text);
    return false;
  }

  // ---------- tugmalar ----------
  async function callback(cq) {
    const msg = cq && cq.message;
    let acked = false;
    const ack = (text) => {
      if (acked) return; acked = true;
      api.call('answerCallbackQuery', { callback_query_id: cq.id, ...(text ? { text } : {}) }).catch(() => {});
    };
    if (!msg || !msg.chat || msg.chat.type !== 'private' || typeof cq.data !== 'string') return ack();
    const chatId = msg.chat.id;
    if (!U.rateLimit('tg-cb:' + chatId, 120, 60_000)) return ack('Sekinroq bosing 🙂');
    const s = session(chatId);
    const [cmd, a, b] = cq.data.split(':');
    const id = parseInt(a, 10);
    try {
      switch (cmd) {
        case 'cats': ack(); return await showCategories(chatId);
        case 'c': ack(); return await showCategory(chatId, a);
        case 'bk': {
          ack();
          if (s.last && s.last.kind === 'cat') return await showCategory(chatId, s.last.slug);
          if (s.last && s.last.kind === 'q' && await runSearch(chatId, s.last.q)) return;
          return await showCategories(chatId);
        }
        case 'p': {
          ack();
          const p = getProduct(id);
          if (!p) return await send(chatId, "Bu mahsulot endi sotuvda yo'q.");
          return await showProduct(chatId, p);
        }
        case 'col': {
          ack();
          const p = getProduct(id);
          if (!p) return;
          s.sel[p.id] = parseInt(b, 10);
          const ci = selColor(s, p);
          return await edit(msg, cardCaption(p, ci), cardKeyboard(s, p, ci));
        }
        case 'add': case 'buy': {
          const p = getProduct(id);
          if (!p || p.stock <= 0) return ack('Mahsulot hozircha mavjud emas');
          const r = addToCart(s, p, selColor(s, p));
          if (cmd === 'add') {
            ack(r.ok ? `Savatga qo'shildi (${r.qty} ta) ✅` : `Omborda faqat ${p.stock} ta bor`);
            try { await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: msg.message_id, reply_markup: cardKeyboard(s, p, selColor(s, p)) }); } catch { /* o'zgarmagan */ }
            return;
          }
          ack();
          return await startCheckout(chatId, cq.from);
        }
        case 'cart': ack(); return await showCart(chatId);
        case 'q+': case 'q-': case 'qx': {
          const ci = parseInt(b, 10);
          const l = s.cart.find((x) => x.id === id && x.ci === ci);
          if (!l) { ack(); return await showCart(chatId, msg); }
          if (cmd === 'qx') s.cart = s.cart.filter((x) => x !== l);
          else if (cmd === 'q-') { l.qty--; if (l.qty < 1) s.cart = s.cart.filter((x) => x !== l); }
          else {
            const p = getProduct(id);
            if (!p || l.qty >= Math.min(p.stock, MAX_QTY)) { ack(p ? `Omborda faqat ${p.stock} ta bor` : undefined); return await showCart(chatId, msg); }
            l.qty++;
          }
          ack();
          return await showCart(chatId, msg);
        }
        case 'clr': s.cart = []; ack('Savat tozalandi'); return await showCart(chatId, msg);
        case 'co': ack(); return await startCheckout(chatId, cq.from);
        case 'use': {
          if (s.step !== 'profile') return ack('Tugma eskirgan');
          ack(); return await askPayment(chatId);
        }
        case 'edit': ack(); return await askName(chatId, cq.from);
        case 'reg': {
          if (s.step !== 'region' || !(id >= 0 && id < REGIONS.length)) return ack('Tugma eskirgan');
          s.draft.region = id; ack(); return await askAddress(chatId);
        }
        case 'pay': {
          if (s.step !== 'pay' || !['cod', 'card'].includes(a)) return ack('Tugma eskirgan');
          s.draft.payment = a; ack(); return await askConfirm(chatId);
        }
        case 'ok': {
          if (s.step !== 'confirm') return ack('Tugma eskirgan');
          ack('Buyurtma yuborilmoqda...'); return await placeOrder(chatId, cq.from);
        }
        case 'cancel': cancelFlow(s); ack('Bekor qilindi'); return await send(chatId, 'Buyurtma bekor qilindi. Savat saqlanib qoldi.', { reply_markup: MAIN_KB });
        default: return ack();
      }
    } catch (e) {
      console.error('[telegram-shop]', e && e.message ? e.message : e);
      ack();
    }
  }

  // Hech narsa topilmaganda (AI o'chiq bo'lsa ham) foydalanuvchi boshi berk ko'chada qolmaydi.
  const notFound = (chatId, text) => showCategories(chatId, `😕 «${esc(trunc(text || '', 40))}» bo'yicha mahsulot topilmadi.\nKategoriyani tanlang yoki boshqacha yozib ko'ring:`);

  // Mijoz buyurtma qadamlarini to'ldirayotgan bo'lsa (ism, telefon, manzil...), matn do'konga tegishli.
  const busy = (chatId) => { const s = sessions.get(chatId); return !!(s && s.step); };

  return { message, callback, showCategories, notFound, searchProducts, sessions, MAIN_KB, busy };
}

module.exports = { createShop, MAX_RESULTS };
