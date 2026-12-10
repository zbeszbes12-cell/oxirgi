'use strict';
// Savdogarlar uchun Telegram bot funksiyalari:
//  1) Ombor kamayganda (LOW_STOCK dan kam) mahsulot egasi savdogarga bot avtomatik xabar yuboradi.
//  2) Savdogar "Sotib olish" ni bosib, ta'minotchi savdogarga bot orqali so'rov yuboradi:
//     bot so'raydi: ta'minotchi username'i > nechta dona > o'zining username'i; keyin ta'minotchiga xabar jo'natadi.
// Muhim: Telegram bot odamga faqat u botga /start bosgandan keyin yoza oladi. Shuning uchun botga yozgan
// har kim tg_contacts jadvaliga (username > chat_id) yoziladi va xabar shu orqali topiladi.
const { db, getSetting } = require('./db');
const tg = require('./tg-api');
const U = require('./util');

const LOW_STOCK = 5;              // omborda shundan KAM qolsa xabar boradi
const MAX_QTY = 100_000;
const PENDING_TTL = 7 * 24 * 3600 * 1000;
const SESSION_TTL = 30 * 60 * 1000;
const esc = U.escHtml;

const lower = (u) => String(u || '').toLowerCase();
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
// "@ali_uz", "t.me/ali_uz", "https://t.me/ali_uz" > "ali_uz"; noto'g'ri bo'lsa ''.
function parseUsername(v) {
  const t = String(v || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^t\.me\//i, '').replace(/^@+/, '');
  return USERNAME.test(t) ? t : '';
}

const botLink = () => { const b = getSetting('tg_bot_username'); return b ? `https://t.me/${b}` : ''; };
const send = (chatId, text, extra = {}) => tg.call('sendMessage', {
  chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
}, AbortSignal.timeout(10_000));

/* ---------- kontaktlar (username > chat_id) ---------- */
function rememberContact(from, chatId) {
  const username = lower(from && from.username);
  if (!username || !chatId) return null;
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 80);
  db.prepare(`INSERT INTO tg_contacts(username,chat_id,name,at) VALUES(?,?,?,?)
    ON CONFLICT(username) DO UPDATE SET chat_id=excluded.chat_id, name=excluded.name, at=excluded.at`).run(username, String(chatId), name, Date.now());
  return username;
}
const chatIdFor = (username) => {
  const r = db.prepare('SELECT chat_id FROM tg_contacts WHERE username=?').get(lower(username));
  return r ? r.chat_id : '';
};
const isLinked = (username) => !!username && !!chatIdFor(username);

// Botga /start bosgan foydalanuvchi savdogar bo'lsa, qaysi do'konga ulangani aytiladi.
function sellerByUsername(username) {
  if (!username) return null;
  return db.prepare("SELECT id, name, shop, tg_username FROM users WHERE role='seller' AND status='active' AND lower(tg_username)=?").get(lower(username)) || null;
}

/* ---------- 1) Ombor kam qoldi: savdogarga avtomatik xabar ---------- */
// items: [{ id, name_uz, stock, seller_id }]. Xabar yuborilmasa ham buyurtma jarayoni to'xtamaydi.
async function notifyLowStock(items) {
  const sent = [];
  for (const p of items || []) {
    try {
      if (!p || !p.seller_id || p.stock >= LOW_STOCK) continue;
      const s = db.prepare("SELECT id, name, shop, tg_username FROM users WHERE id=? AND role='seller' AND status='active'").get(p.seller_id);
      if (!s || !s.tg_username) continue;
      const chat = chatIdFor(s.tg_username);
      if (!chat) { console.log(`[restock] @${s.tg_username} botga /start bosmagan: "${p.name_uz}" qoldig'i haqida xabar yuborilmadi`); continue; }
      const head = p.stock <= 0 ? '🚫 <b>Mahsulot omborda tugadi</b>' : '⚠️ <b>Omborda mahsulot kam qoldi</b>';
      const text = [
        head,
        `📦 ${esc(p.name_uz)}`,
        `Omborda: <b>${p.stock} ta</b> (${LOW_STOCK} tadan kam)`,
        '',
        "Mahsulotni boshqa savdogardan sotib olish uchun pastdagi tugmani bosing: men u savdogarga xabar jo'nataman.",
      ].join('\n');
      await send(chat, text, { reply_markup: { inline_keyboard: [[{ text: '🛒 Sotib olish', callback_data: `rs:p:${p.id}` }]] } });
      sent.push(p.id);
    } catch (e) { console.error('[restock] low-stock xabar:', e && e.message ? e.message : e); }
  }
  return sent;
}

/* ---------- 2) Ta'minotchi savdogarga so'rov ---------- */
const buyerLabel = (username) => {
  const s = sellerByUsername(username);
  return s ? `<b>${esc(s.shop || s.name)}</b> (${esc(s.name)})` : `@${esc(username)}`;
};
function requestText({ buyer, qty, product }) {
  return [
    "📩 <b>Yangi xarid so'rovi</b>",
    `Savdogar ${buyerLabel(buyer)} sizdan <b>${qty} ta</b> «${esc(product)}» sotib olmoqchi.`,
    '',
    `💬 Gaplashish uchun uning Telegram username'i: @${esc(buyer)}`,
    "Pastdagi tugma orqali unga yozing.",
  ].join('\n');
}
const requestMarkup = (buyer) => ({ inline_keyboard: [[{ text: `💬 @${buyer} ga yozish`, url: `https://t.me/${buyer}` }]] });

// Ta'minotchi botga hali /start bosmagan bo'lsa, so'rov saqlanadi va u /start bosganda yetkaziladi.
async function sendRequest({ supplier, buyer, qty, product }) {
  const text = requestText({ buyer, qty, product });
  const chat = chatIdFor(supplier);
  if (chat) {
    try { await send(chat, text, { reply_markup: requestMarkup(buyer) }); return { delivered: true }; }
    catch (e) { console.error('[restock] ta\'minotchiga yuborilmadi:', e && e.message ? e.message : e); }
  }
  db.prepare('INSERT INTO restock_requests(supplier,buyer,text,created_at) VALUES(?,?,?,?)').run(lower(supplier), lower(buyer), text, Date.now());
  return { delivered: false };
}
async function deliverPending(username, chatId) {
  const rows = db.prepare('SELECT id, buyer, text FROM restock_requests WHERE supplier=? AND delivered=0 AND created_at>? ORDER BY id').all(lower(username), Date.now() - PENDING_TTL);
  for (const r of rows) {
    try {
      await send(chatId, r.text, { reply_markup: requestMarkup(r.buyer) });
      db.prepare('UPDATE restock_requests SET delivered=1 WHERE id=?').run(r.id);
    } catch (e) { console.error('[restock] kutilgan so\'rov:', e && e.message ? e.message : e); }
  }
  return rows.length;
}

function createRestock() {
  const sessions = new Map(); // chatId > { step, productId, productName, supplier, qty, from, at }
  const get = (chatId) => {
    const s = sessions.get(String(chatId));
    if (s && Date.now() - s.at > SESSION_TTL) { sessions.delete(String(chatId)); return null; }
    return s || null;
  };
  const busy = (chatId) => !!get(chatId);
  const CANCEL = { inline_keyboard: [[{ text: '✖ Bekor qilish', callback_data: 'rs:x' }]] };

  async function ack(cq, text) { await tg.call('answerCallbackQuery', { callback_query_id: cq.id, ...(text ? { text, show_alert: false } : {}) }, AbortSignal.timeout(8_000)).catch(() => {}); }

  async function finish(chatId, s, ownUsername) {
    sessions.delete(String(chatId));
    const r = await sendRequest({ supplier: s.supplier, buyer: ownUsername, qty: s.qty, product: s.productName });
    if (r.delivered) {
      return send(chatId, `✅ Xabar @${esc(s.supplier)} ga yuborildi: siz ${s.qty} ta «${esc(s.productName)}» olmoqchi ekaningizni va @${esc(ownUsername)} orqali gaplashishini aytdim.`);
    }
    const link = botLink();
    return send(chatId, [
      `📨 @${esc(s.supplier)} hali botni ishga tushirmagan, shuning uchun xabarni hozir yubora olmadim.`,
      `U botga /start bosishi bilan so'rovingiz unga avtomatik boradi${link ? ` (${link})` : ''}.`,
      `Tezroq bo'lishi uchun unga o'zingiz ham yozing: https://t.me/${esc(s.supplier)}`,
    ].join('\n'));
  }

  // Inline tugmalar: rs:p:<mahsulot id>, rs:me, rs:x
  async function callback(cq) {
    const data = String(cq.data || '');
    const chatId = cq.message && cq.message.chat && cq.message.chat.id;
    if (!chatId) return ack(cq);
    const from = cq.from || {};
    rememberContact(from, chatId);

    if (data === 'rs:x') { sessions.delete(String(chatId)); await ack(cq, 'Bekor qilindi'); return send(chatId, "Bekor qilindi. Kerak bo'lsa, ombor xabaridagi «Sotib olish» tugmasini qayta bosing."); }

    if (data.startsWith('rs:p:')) {
      const product = db.prepare('SELECT id, name_uz, seller_id FROM products WHERE id=?').get(+data.slice(5));
      const seller = product && db.prepare("SELECT id, tg_username FROM users WHERE id=? AND role='seller' AND status='active'").get(product.seller_id);
      // Faqat shu mahsulotning egasi (username mos kelsa) so'rov boshlay oladi.
      if (!product || !seller || !from.username || lower(seller.tg_username) !== lower(from.username)) return ack(cq, "Bu mahsulot sizniki emas");
      sessions.set(String(chatId), { step: 'supplier', productId: product.id, productName: product.name_uz, from: from.username, at: Date.now() });
      await ack(cq);
      return send(chatId, [
        `🛒 <b>${esc(product.name_uz)}</b> ni qaysi savdogardan olmoqchisiz?`,
        '',
        "U savdogarning Telegram username'ini yozing (masalan: @savdogar). Men unga xabar jo'nataman.",
      ].join('\n'), { reply_markup: CANCEL });
    }

    if (data === 'rs:me') {
      const s = get(chatId);
      if (!s || s.step !== 'me') return ack(cq, "So'rov eskirgan. Qaytadan boshlang");
      await ack(cq);
      return finish(chatId, s, from.username || s.from);
    }
    return ack(cq);
  }

  // Matnli javoblar. Qaytarish: true = shu modul javob berdi.
  async function message(msg) {
    const chatId = msg.chat.id;
    const s = get(chatId);
    if (!s) return false;
    const text = String(msg.text || '').trim();
    if (!text) return false;
    rememberContact(msg.from, chatId);
    s.at = Date.now();

    if (/^\/(cancel|start|catalog|cart|help)\b/i.test(text)) {
      sessions.delete(String(chatId));
      if (/^\/cancel\b/i.test(text)) { await send(chatId, 'Bekor qilindi.'); return true; }
      return false; // boshqa buyruqlar odatdagidek ishlaydi
    }

    if (s.step === 'supplier') {
      const u = parseUsername(text);
      if (!u) { await send(chatId, "Username noto'g'ri. U 5-32 ta harf, raqam yoki _ dan iborat bo'lishi kerak. Masalan: @savdogar", { reply_markup: CANCEL }); return true; }
      if (lower(u) === lower(s.from)) { await send(chatId, "Bu o'zingizning username'ingiz. Mahsulotni olmoqchi bo'lgan ta'minotchi savdogarning username'ini yozing.", { reply_markup: CANCEL }); return true; }
      s.supplier = u; s.step = 'qty';
      await send(chatId, `Yaxshi, @${esc(u)} ga yozaman.\n\nNechta dona «${esc(s.productName)}» olmoqchisiz? Faqat raqam yozing.`, { reply_markup: CANCEL });
      return true;
    }
    if (s.step === 'qty') {
      const n = Number(text.replace(/[\s,]/g, ''));
      if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) { await send(chatId, `Sonni raqam bilan yozing (1 dan ${MAX_QTY} gacha). Masalan: 20`, { reply_markup: CANCEL }); return true; }
      s.qty = n; s.step = 'me';
      const mine = msg.from && msg.from.username;
      await send(chatId, [
        `${n} ta. Endi sizning Telegram username'ingizni yozing: @${esc(s.supplier)} siz bilan shu orqali gaplashadi.`,
        mine ? `Yoki pastdagi tugmani bosing: @${esc(mine)}` : '',
      ].filter(Boolean).join('\n'), { reply_markup: { inline_keyboard: [...(mine ? [[{ text: `✅ @${mine} shu`, callback_data: 'rs:me' }]] : []), [{ text: '✖ Bekor qilish', callback_data: 'rs:x' }]] } });
      return true;
    }
    if (s.step === 'me') {
      const u = parseUsername(text);
      if (!u) { await send(chatId, "Username noto'g'ri. Masalan: @sizning_username", { reply_markup: CANCEL }); return true; }
      if (lower(u) === lower(s.supplier)) { await send(chatId, "Bu ta'minotchining username'i. O'zingizniki kerak.", { reply_markup: CANCEL }); return true; }
      await finish(chatId, s, u);
      return true;
    }
    return false;
  }

  return { callback, message, busy, sessions };
}

module.exports = { LOW_STOCK, parseUsername, rememberContact, chatIdFor, isLinked, sellerByUsername, notifyLowStock, sendRequest, deliverPending, createRestock, requestText };
