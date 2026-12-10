'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { escHtml } = require('./util');
const { db } = require('./db');

async function sendTo(chatId, html) {
  const { token, chatId: defaultChat } = cfg.telegram;
  const target = chatId || defaultChat;
  if (!token || !target) { console.log('[telegram:o\'chirilgan]', String(html).replace(/<[^>]+>/g, '')); return false; }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: target, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) { console.error('[telegram] HTTP', r.status); return false; }
    return true;
  } catch (e) { console.error('[telegram]', e.message); return false; }
}

// Xabar yuborilmasa ham buyurtma jarayoni to'xtamaydi.
async function notify(html) {
  return sendTo(cfg.telegram.chatId, html);
}

// Barcha adminlarga (TELEGRAM_CHAT_ID va TELEGRAM_ADMIN_IDS) yuboradi.
async function notifyAdmins(html) {
  const targets = [...new Set([cfg.telegram.chatId, ...(cfg.telegram.adminIds || [])].map((x) => String(x || '').trim()).filter(Boolean))];
  if (!targets.length) return notify(html);
  const res = await Promise.all(targets.map((id) => sendTo(id, html)));
  return res.some(Boolean);
}

const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";

const METHOD_NAMES = {
  payme: 'Payme', click: 'Click', uzum: 'Uzum Bank', humo: 'Humo', paynet: 'Paynet',
  bank: 'Bank ilovasi', card: "Onlayn to'lov", cod: "Kelganda to'lash", installment: "Bo'lib to'lash",
};

// Buyurtmani qaysi akkaunt bergani (ro'yxatdan o'tgan foydalanuvchi).
function buyerLine(o) {
  const u = o.user_id ? db.prepare('SELECT id, role, name, phone FROM users WHERE id=?').get(o.user_id) : null;
  if (!u) return '🙋 Buyurtmachi akkaunti: mehmon (kirmagan)';
  return `🙋 Buyurtmachi akkaunti: <b>${escHtml(u.name)}</b> · ${escHtml(u.phone)} · ${u.role === 'seller' ? 'sotuvchi' : 'haridor'} #${u.id}`;
}

function orderText(o, items, title) {
  const lines = items.map((i) => `• ${escHtml(i.name)}${i.color ? ' (' + escHtml(i.color) + ')' : ''} x${i.qty} = ${money(i.price * i.qty)}`);
  const method = METHOD_NAMES[o.payment_method] || o.payment_method;
  return [
    `<b>${title} ${escHtml(o.number)}</b>`,
    buyerLine(o),
    `👤 ${escHtml(o.customer_name)}, ${escHtml(o.phone)}`,
    `📍 ${escHtml(o.region)}, ${escHtml(o.address)}`,
    o.comment ? `💬 ${escHtml(o.comment)}` : '',
    `💳 ${escHtml(method)} (${escHtml(o.payment_status)})`,
    o.inst_months > 0 ? `Bo'lib to'lash: ${o.inst_months} oy × ${money(o.inst_monthly)}` : '',
    ...lines,
    o.discount ? `Chegirma (${escHtml(o.promo_code)}): -${money(o.discount)}` : '',
    `Yetkazish: ${o.delivery_fee ? money(o.delivery_fee) : 'tekin'}`,
    `<b>Jami: ${money(o.total)}</b>`,
  ].filter(Boolean).join('\n');
}

const MEDIA_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };

// Chek faylini (rasm yoki PDF) izoh bilan yuboradi.
async function sendMedia(filePath, caption, chatId = '') {
  const { token, chatId: defaultChat } = cfg.telegram;
  const target = chatId || defaultChat;
  const ext = path.extname(filePath).toLowerCase();
  const image = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
  if (!token || !target) { console.log('[telegram:o\'chirilgan]', caption.replace(/<[^>]+>/g, '')); return false; }
  try {
    const buf = fs.readFileSync(filePath);
    const form = new FormData();
    form.append('chat_id', String(target));
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
    form.append(image ? 'photo' : 'document', new Blob([buf], { type: MEDIA_MIME[ext] || 'application/octet-stream' }), path.basename(filePath));
    const r = await fetch(`https://api.telegram.org/bot${token}/${image ? 'sendPhoto' : 'sendDocument'}`, {
      method: 'POST', body: form, signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) { console.error('[telegram:media] HTTP', r.status); return false; }
    return true;
  } catch (e) { console.error('[telegram:media]', e.message); return false; }
}

// To'lov cheki + mahsulotlar + manzilni bitta tasdiqlash xabarida yuboramiz.
// opts.review: chek hali tasdiqlanmagan, admin qo'lda tekshirishi kerak.
async function notifyReceipt(order, items, receiptPath, aiNote = '', opts = {}) {
  const review = !!opts.review;
  const target = opts.chatId || cfg.telegram.chatId;
  const goods = items.slice(0, 6).map((i) => `• ${escHtml(i.name)} ×${i.qty}`).join('\n');
  const brief = [
    review ? `<b>🕵️ Chekni qo'lda tekshiring: ${escHtml(order.number)}</b>` : `<b>✅ Buyurtma tasdiqlandi: ${escHtml(order.number)}</b>`,
    buyerLine(order),
    `👤 ${escHtml(order.customer_name)}, ${escHtml(order.phone)}`,
    `📍 ${escHtml(order.region)}, ${escHtml(order.address)}`,
    goods ? `🛍 ${goods}` : '',
    `<b>Jami: ${money(order.total)}</b>`,
    review ? "🧾 Chek ilova qilindi, lekin to'lov hali TASDIQLANMAGAN. Pul kartaga tushganini tekshirib, admin paneldan «To'lovni qabul qilish» ni bosing." : '🧾 To\'lov cheki ilova qilindi.',
    aiNote ? escHtml(aiNote) : '',
  ].filter(Boolean).join('\n').slice(0, 1000);
  let sent = false;
  if (receiptPath) sent = await sendMedia(receiptPath, brief, target);
  await sendTo(target, orderText(order, items, review ? '🕵️ Tekshiruvda:' : '✅ Buyurtma tasdiqlandi:'));
  return sent;
}

function contactText(c) {
  const lines = [
    '<b>✉️ Yangi aloqa xabari</b>',
    `👤 ${escHtml(c.firstName)} ${escHtml(c.lastName)}`,
    `📞 ${escHtml(c.phone)}`,
    `✈️ ${c.telegram ? '@' + escHtml(c.telegram) : '—'}`,
    c.message ? `💬 ${escHtml(c.message)}` : '💬 Xabar matni kiritilmagan',
    `🕒 ${escHtml(c.time)}`,
  ];
  return lines.join('\n');
}

module.exports = { notify, notifyAdmins, sendTo, orderText, money, contactText, notifyReceipt };
