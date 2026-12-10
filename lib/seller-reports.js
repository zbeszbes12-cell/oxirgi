'use strict';
// Savdogar hisobotlari (1 kunlik, 1 haftalik, 1 oylik):
// - Kirim-chiqim (pul), nechta qurilma olingani/sotilgani/bekor qilingani, ombor qoldig'i
// - Telegram bot orqali ko'rish va avtomatik hisobot yuborish
const { db, tx } = require('./db');
const tg = require('./tg-api');
const U = require('./util');
const RS = require('./restock');

const { escHtml: esc, httpError } = U;
const TZ_OFFSET_MS = 5 * 3600 * 1000; // Asia/Tashkent (UTC+5)
const DAY_MS = 86400 * 1000;
const PERIODS = ['day', 'week', 'month'];
const PERIOD_META = {
  day: { label: '1 kunlik (bugun)', short: '1 kunlik', days: 1 },
  week: { label: '1 haftalik (7 kun)', short: '1 haftalik', days: 7 },
  month: { label: '1 oylik (30 kun)', short: '1 oylik', days: 30 },
};

const money = (n) => {
  const num = Math.round(Number(n) || 0);
  const abs = String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${num < 0 ? '-' : ''}${abs} so'm`;
};

function tashkentParts(nowMs = Date.now()) {
  const d = new Date(nowMs + TZ_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const weekday = d.getUTCDay(); // 0 = Yakshanba
  const dayStartUtc = Date.UTC(year, month - 1, day) - TZ_OFFSET_MS;
  const tomorrow = new Date(nowMs + TZ_OFFSET_MS + DAY_MS);
  const isMonthEnd = tomorrow.getUTCDate() === 1;

  // ISO hafta raqami (YYYY-Www)
  const isoDate = new Date(Date.UTC(year, month - 1, day));
  const isoDay = isoDate.getUTCDay() || 7;
  isoDate.setUTCDate(isoDate.getUTCDate() + 4 - isoDay);
  const yearStart = new Date(Date.UTC(isoDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((isoDate - yearStart) / DAY_MS) + 1) / 7);

  return {
    year,
    month,
    day,
    hour,
    weekday,
    isMonthEnd,
    dayStartUtc,
    dayKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    weekKey: `${isoDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    monthKey: `${year}-${String(month).padStart(2, '0')}`,
  };
}

function periodBounds(period = 'day', nowMs = Date.now()) {
  const p = PERIODS.includes(period) ? period : 'day';
  const meta = PERIOD_META[p];
  const tz = tashkentParts(nowMs);
  const since = tz.dayStartUtc - (meta.days - 1) * DAY_MS;
  const key = p === 'day' ? tz.dayKey : p === 'week' ? tz.weekKey : tz.monthKey;
  return { period: p, label: meta.label, short: meta.short, days: meta.days, since, until: nowMs, key };
}

function recordMovement({ sellerId, productId = null, productName = '', kind, qty = 0, unitPrice = 0, amount = 0, note = '', createdAt = Date.now() }) {
  if (!sellerId) return null;
  const r = db.prepare(`INSERT INTO stock_movements(seller_id,product_id,product_name,kind,qty,unit_price,amount,note,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`)
    .run(sellerId, productId || null, String(productName || '').slice(0, 160), kind, Math.round(Number(qty) || 0),
      Math.round(Number(unitPrice) || 0), Math.round(Number(amount) || 0), String(note || '').slice(0, 200), createdAt);
  return Number(r.lastInsertRowid);
}

function addManualMovement(sellerId, b = {}) {
  const kind = String(b.kind || '');
  if (!['in', 'adjust', 'expense'].includes(kind)) throw httpError(400, 'validation', { field: 'kind' });
  const note = String(b.note || '').trim().slice(0, 200);
  const productId = b.productId ? Number(b.productId) : 0;

  if (kind === 'expense') {
    const amount = Math.round(Number(b.amount));
    if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000_000) throw httpError(400, 'validation', { field: 'amount' });
    if (note.length < 2) throw httpError(400, 'validation', { field: 'note' });
    let prod = null;
    if (productId) {
      prod = db.prepare('SELECT id, name_uz FROM products WHERE id=? AND seller_id=?').get(productId, sellerId);
      if (!prod) throw httpError(404, 'not_found');
    }
    const id = recordMovement({
      sellerId, productId: prod ? prod.id : null, productName: prod ? prod.name_uz : '',
      kind: 'expense', qty: 0, unitPrice: 0, amount, note,
    });
    return db.prepare('SELECT * FROM stock_movements WHERE id=?').get(id);
  }

  const prod = db.prepare('SELECT id, name_uz, stock FROM products WHERE id=? AND seller_id=?').get(productId, sellerId);
  if (!prod) throw httpError(404, 'not_found');
  const qty = Number(b.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) throw httpError(400, 'validation', { field: 'qty' });

  if (kind === 'in') {
    const unitPrice = b.unitPrice === undefined || b.unitPrice === '' ? 0 : Number(b.unitPrice);
    if (!Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > 1_000_000_000) throw httpError(400, 'validation', { field: 'unitPrice' });
    const amount = unitPrice * qty;
    let id;
    tx(() => {
      db.prepare('UPDATE products SET stock=stock+? WHERE id=? AND seller_id=?').run(qty, prod.id, sellerId);
      id = recordMovement({
        sellerId, productId: prod.id, productName: prod.name_uz,
        kind: 'in', qty, unitPrice, amount, note: note || 'Omborga kirim',
      });
    });
    return db.prepare('SELECT * FROM stock_movements WHERE id=?').get(id);
  }

  // kind === 'adjust' (ombor chiqimi / hisobdan chiqarish)
  if (qty > prod.stock) throw httpError(409, 'stock', { available: prod.stock });
  let id;
  tx(() => {
    const r = db.prepare('UPDATE products SET stock=stock-? WHERE id=? AND seller_id=? AND stock>=?').run(qty, prod.id, sellerId, qty);
    if (!r.changes) throw httpError(409, 'stock');
    id = recordMovement({
      sellerId, productId: prod.id, productName: prod.name_uz,
      kind: 'adjust', qty, unitPrice: 0, amount: 0, note: note || 'Ombordan chiqarildi',
    });
  });
  return db.prepare('SELECT * FROM stock_movements WHERE id=?').get(id);
}

function buildReport(sellerId, period = 'day', nowMs = Date.now()) {
  const b = periodBounds(period, nowMs);
  const rows = db.prepare(`SELECT o.id AS order_id, o.number, o.status, o.payment_status, o.payment_method, o.created_at,
      i.product_id, i.name, i.price, i.qty
    FROM order_items i
    JOIN orders o ON o.id=i.order_id
    JOIN products p ON p.id=i.product_id
    WHERE p.seller_id=? AND o.created_at>=? AND o.created_at<=?
    ORDER BY o.id DESC, i.id`).all(sellerId, b.since, b.until);

  const ordersAll = new Set();
  const ordersPaidSet = new Set();
  const ordersPendingSet = new Set();
  const ordersCancelledSet = new Set();
  const byProd = new Map();
  const byMethod = { cod: { orders: new Set(), amount: 0, qty: 0 }, online: { orders: new Set(), amount: 0, qty: 0 }, installment: { orders: new Set(), amount: 0, qty: 0 } };

  let devicesSold = 0;
  let devicesCancelled = 0;
  let incomePaid = 0;
  let incomePending = 0;
  let cancelledAmount = 0;
  let refundAmount = 0;

  for (const r of rows) {
    const lineTotal = Number(r.price) * Number(r.qty);
    ordersAll.add(r.order_id);
    if (r.status === 'CANCELLED') {
      ordersCancelledSet.add(r.order_id);
      devicesCancelled += Number(r.qty);
      cancelledAmount += lineTotal;
      if (r.payment_status === 'REFUNDED' || r.payment_status === 'REFUND_DUE') refundAmount += lineTotal;
      continue;
    }
    devicesSold += Number(r.qty);
    if (r.payment_status === 'PAID') {
      ordersPaidSet.add(r.order_id);
      incomePaid += lineTotal;
    } else {
      ordersPendingSet.add(r.order_id);
      incomePending += lineTotal;
    }
    const mk = r.payment_method === 'cod' ? 'cod' : r.payment_method === 'installment' ? 'installment' : 'online';
    byMethod[mk].orders.add(r.order_id);
    byMethod[mk].amount += lineTotal;
    byMethod[mk].qty += Number(r.qty);

    const cur = byProd.get(r.product_id) || { productId: r.product_id, name: r.name, qty: 0, amount: 0 };
    cur.qty += Number(r.qty);
    cur.amount += lineTotal;
    byProd.set(r.product_id, cur);
  }

  const movRows = db.prepare(`SELECT * FROM stock_movements
    WHERE seller_id=? AND created_at>=? AND created_at<=?
    ORDER BY created_at DESC, id DESC LIMIT 50`).all(sellerId, b.since, b.until);
  const movAgg = db.prepare(`SELECT kind, COALESCE(SUM(qty),0) AS q, COALESCE(SUM(amount),0) AS a
    FROM stock_movements WHERE seller_id=? AND created_at>=? AND created_at<=? GROUP BY kind`).all(sellerId, b.since, b.until);

  let devicesIn = 0;
  let devicesAdjusted = 0;
  let purchaseCost = 0;
  let expenseCost = 0;
  for (const m of movAgg) {
    if (m.kind === 'in') { devicesIn = Number(m.q); purchaseCost = Number(m.a); }
    else if (m.kind === 'adjust') devicesAdjusted = Number(m.q);
    else if (m.kind === 'expense') expenseCost = Number(m.a);
  }

  const invRow = db.prepare(`SELECT COUNT(*) AS totalProducts,
      COALESCE(SUM(CASE WHEN active=1 AND hidden=0 THEN 1 ELSE 0 END), 0) AS activeProducts,
      COALESCE(SUM(CASE WHEN active=1 THEN stock ELSE 0 END), 0) AS totalStock,
      COALESCE(SUM(CASE WHEN active=1 THEN stock * price ELSE 0 END), 0) AS stockValue
    FROM products WHERE seller_id=?`).get(sellerId);
  const lowStock = db.prepare(`SELECT id, slug, name_uz, stock, price
    FROM products WHERE seller_id=? AND active=1 AND stock<5 ORDER BY stock ASC, id DESC LIMIT 10`).all(sellerId);

  const incomeTotal = incomePaid + incomePending;
  const outflowTotal = purchaseCost + expenseCost + refundAmount;
  const netIncome = incomePaid - outflowTotal;

  return {
    period: b.period,
    label: b.label,
    short: b.short,
    days: b.days,
    since: b.since,
    until: b.until,
    key: b.key,
    incomePaid,
    incomePending,
    incomeTotal,
    purchaseCost,
    expenseCost,
    refundAmount,
    cancelledAmount,
    outflowTotal,
    netIncome,
    devicesIn,
    devicesSold,
    devicesCancelled,
    devicesAdjusted,
    ordersTotal: ordersAll.size,
    ordersPaid: ordersPaidSet.size,
    ordersPending: ordersPendingSet.size,
    ordersCancelled: ordersCancelledSet.size,
    byMethod: {
      cod: { orders: byMethod.cod.orders.size, amount: byMethod.cod.amount, qty: byMethod.cod.qty },
      online: { orders: byMethod.online.orders.size, amount: byMethod.online.amount, qty: byMethod.online.qty },
      installment: { orders: byMethod.installment.orders.size, amount: byMethod.installment.amount, qty: byMethod.installment.qty },
    },
    inventory: {
      totalProducts: Number(invRow.totalProducts || 0),
      activeProducts: Number(invRow.activeProducts || 0),
      totalStock: Number(invRow.totalStock || 0),
      stockValue: Number(invRow.stockValue || 0),
    },
    lowStock: lowStock.map((p) => ({ id: p.id, slug: p.slug, name: p.name_uz, stock: Number(p.stock), price: Number(p.price) })),
    topProducts: [...byProd.values()].sort((a, c) => c.qty - a.qty || c.amount - a.amount).slice(0, 8),
    movements: movRows.map((m) => ({
      id: m.id, productId: m.product_id, productName: m.product_name, kind: m.kind,
      qty: Number(m.qty), unitPrice: Number(m.unit_price), amount: Number(m.amount), note: m.note, createdAt: Number(m.created_at),
    })),
  };
}

function buildAllReports(sellerId, nowMs = Date.now()) {
  return {
    day: buildReport(sellerId, 'day', nowMs),
    week: buildReport(sellerId, 'week', nowMs),
    month: buildReport(sellerId, 'month', nowMs),
  };
}

function formatTelegramReport(seller, r) {
  const shop = seller.shop || seller.name || 'Do\'kon';
  const topLines = (r.topProducts || []).slice(0, 5).map((p, i) => `${i + 1}. ${esc(p.name)} — ${p.qty} dona (${money(p.amount)})`);
  const lowLines = (r.lowStock || []).slice(0, 5).map((p) => `• ${esc(p.name)} — <b>${p.stock} ta</b>`);

  const lines = [
    `📊 <b>Savdogar hisoboti: ${esc(r.label)}</b>`,
    `🏪 ${esc(shop)}`,
    '',
    '<b>💵 Kirim va chiqim:</b>',
    `• Kirim (to'langan): <b>${money(r.incomePaid)}</b>`,
    `• Kutilayotgan to'lov: ${money(r.incomePending)}`,
    `• Jami savdo summasi: ${money(r.incomeTotal)}`,
    `• Chiqim (xarid + xarajat + qaytarish): <b>${money(r.outflowTotal)}</b>`,
    `• Sof natija (kirim − chiqim): <b>${money(r.netIncome)}</b>`,
    '',
    '<b>📦 Qurilmalar harakati:</b>',
    `• Olingan (omborga kirim): <b>${r.devicesIn} dona</b>${r.purchaseCost ? ` (${money(r.purchaseCost)})` : ''}`,
    `• Sotilgan (chiqim): <b>${r.devicesSold} dona</b>`,
    `• Bekor qilingan: ${r.devicesCancelled} dona`,
    ...(r.devicesAdjusted ? [`• Hisobdan chiqarilgan: ${r.devicesAdjusted} dona`] : []),
    `• Hozir omborda: <b>${r.inventory.totalStock} dona</b> (${money(r.inventory.stockValue)})`,
    '',
    `🧾 <b>Buyurtmalar:</b> ${r.ordersTotal} ta (✅ ${r.ordersPaid} to'langan · ⏳ ${r.ordersPending} kutilmoqda · ❌ ${r.ordersCancelled} bekor)`,
  ];
  if (topLines.length) {
    lines.push('', '<b>🏆 Eng ko\'p sotilganlar:</b>', ...topLines);
  }
  if (lowLines.length) {
    lines.push('', '<b>⚠️ Kam qolgan mahsulotlar:</b>', ...lowLines);
  }
  return lines.join('\n').slice(0, 3900);
}

function reportMarkup(period = 'day', seller = null) {
  const btn = (p, label) => ({ text: `${period === p ? '✅ ' : ''}${label}`, callback_data: `sr:${p[0]}` });
  const autoOn = !seller || seller.tg_reports !== 0;
  return {
    inline_keyboard: [
      [btn('day', '1 kunlik'), btn('week', '1 haftalik'), btn('month', '1 oylik')],
      [
        { text: '🔄 Yangilash', callback_data: `sr:r:${period}` },
        { text: autoOn ? '🔔 Avto-hisobot: Yoqilgan' : "🔕 Avto-hisobot: O'chiq", callback_data: 'sr:auto' },
      ],
    ],
  };
}

const sendMsg = (chatId, text, extra = {}) => tg.call('sendMessage', {
  chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
}, AbortSignal.timeout(10_000));

async function sendSellerReport(sellerOrId, period = 'day', { nowMs = Date.now(), markSent = false } = {}) {
  const seller = typeof sellerOrId === 'object' && sellerOrId
    ? sellerOrId
    : db.prepare("SELECT * FROM users WHERE id=? AND role='seller' AND status='active'").get(Number(sellerOrId));
  if (!seller) return { sent: false, reason: 'not_found' };
  const p = PERIODS.includes(period) ? period : 'day';
  const report = buildReport(seller.id, p, nowMs);
  if (!seller.tg_username) return { sent: false, reason: 'no_username', report };
  const chatId = RS.chatIdFor(seller.tg_username);
  if (!chatId) return { sent: false, reason: 'not_linked', report };
  try {
    await sendMsg(chatId, formatTelegramReport(seller, report), { reply_markup: reportMarkup(p, seller) });
    if (markSent) {
      const col = p === 'day' ? 'tg_rep_daily' : p === 'week' ? 'tg_rep_weekly' : 'tg_rep_monthly';
      db.prepare(`UPDATE users SET ${col}=? WHERE id=?`).run(report.key, seller.id);
    }
    return { sent: true, report };
  } catch (e) {
    console.error('[seller-reports] telegram:', e && e.message ? e.message : e);
    return { sent: false, reason: 'send_failed', report };
  }
}

function setAutoReports(sellerId, enabled) {
  const v = enabled ? 1 : 0;
  db.prepare("UPDATE users SET tg_reports=? WHERE id=? AND role='seller'").run(v, sellerId);
  return v === 1;
}

// Rejali avtomatik hisobotlar: kunlik (20:00+), haftalik (Yakshanba 20:00+), oylik (oy oxiri 20:00+)
async function dispatchScheduledReports(nowMs = Date.now()) {
  const tz = tashkentParts(nowMs);
  if (tz.hour < 20) return 0;
  const sellers = db.prepare("SELECT * FROM users WHERE role='seller' AND status='active' AND tg_username<>'' AND tg_reports=1").all();
  let sentCount = 0;
  for (const s of sellers) {
    if (!RS.chatIdFor(s.tg_username)) continue;
    if (s.tg_rep_daily !== tz.dayKey) {
      const r = await sendSellerReport(s, 'day', { nowMs, markSent: true });
      if (r.sent) sentCount++;
    }
    if (tz.weekday === 0 && s.tg_rep_weekly !== tz.weekKey) {
      const r = await sendSellerReport(s, 'week', { nowMs, markSent: true });
      if (r.sent) sentCount++;
    }
    if (tz.isMonthEnd && s.tg_rep_monthly !== tz.monthKey) {
      const r = await sendSellerReport(s, 'month', { nowMs, markSent: true });
      if (r.sent) sentCount++;
    }
  }
  return sentCount;
}

function createBotReports(api) {
  const callSend = (chatId, text, extra = {}) => api.call('sendMessage', {
    chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
  });
  const ack = (cq, text) => api.call('answerCallbackQuery', {
    callback_query_id: cq.id, ...(text ? { text, show_alert: false } : {}),
  }).catch(() => {});

  function sellerForMsg(from) {
    if (!from || !from.username) return null;
    return RS.sellerByUsername(from.username);
  }

  function detectPeriod(text) {
    const t = String(text || '').toLowerCase();
    if (/oy(lik)?|30\s*kun|месяц|month/.test(t)) return 'month';
    if (/hafta(lik)?|7\s*kun|недел|week/.test(t)) return 'week';
    return 'day';
  }

  async function message(msg) {
    if (!msg || !msg.chat || msg.chat.type !== 'private' || !msg.text) return false;
    const seller = sellerForMsg(msg.from);
    if (!seller) return false;
    const text = String(msg.text).trim();
    const cmd = text.split(/\s+/)[0].replace(/@.*$/, '').toLowerCase();
    const isCmd = ['/hisobot', '/reports', '/report'].includes(cmd);
    const isTextReq = /^(?:(?:1\s*kun(?:lik)?|bugun(?:gi)?|1\s*hafta(?:lik)?|hafta(?:lik)?|1\s*oy(?:lik)?|oy(?:lik)?)\s+)?(?:hisobot(?:lar)?|отч[её]т|report)$/i.test(text);
    if (!isCmd && !isTextReq) return false;

    const period = detectPeriod(text);
    const rep = buildReport(seller.id, period);
    await callSend(msg.chat.id, formatTelegramReport(seller, rep), { reply_markup: reportMarkup(period, seller) });
    return true;
  }

  async function callback(cq) {
    const data = String((cq && cq.data) || '');
    const msg = cq && cq.message;
    const chatId = msg && msg.chat && msg.chat.id;
    if (!chatId || !data.startsWith('sr:')) return ack(cq);
    const from = cq.from || {};
    if (from.username) RS.rememberContact(from, chatId);
    const seller = sellerForMsg(from);
    if (!seller) return ack(cq, "Savdogar hisobi topilmadi");

    const [, a, b] = data.split(':');
    let period = 'day';
    if (a === 'auto') {
      const kb = (msg.reply_markup && msg.reply_markup.inline_keyboard) || [];
      const ref = kb.flat().find((x) => typeof x.callback_data === 'string' && x.callback_data.startsWith('sr:r:'));
      const curPeriod = ref && PERIODS.includes(ref.callback_data.slice(5)) ? ref.callback_data.slice(5) : 'day';
      const next = setAutoReports(seller.id, seller.tg_reports === 0);
      seller.tg_reports = next ? 1 : 0;
      await ack(cq, next ? 'Avto-hisobot yoqildi' : "Avto-hisobot o'chirildi");
      await api.call('editMessageReplyMarkup', {
        chat_id: chatId, message_id: msg.message_id, reply_markup: reportMarkup(curPeriod, seller),
      }).catch(() => {});
      return;
    }
    if (a === 'd') period = 'day';
    else if (a === 'w') period = 'week';
    else if (a === 'm') period = 'month';
    else if (a === 'r') period = PERIODS.includes(b) ? b : 'day';
    else if (a === 'menu') period = 'day';

    const rep = buildReport(seller.id, period);
    const html = formatTelegramReport(seller, rep);
    const markup = reportMarkup(period, seller);
    await ack(cq, a === 'r' ? 'Yangilandi' : undefined);
    try {
      if (a === 'menu') {
        await callSend(chatId, html, { reply_markup: markup });
      } else {
        await api.call('editMessageText', {
          chat_id: chatId, message_id: msg.message_id, text: html, parse_mode: 'HTML',
          disable_web_page_preview: true, reply_markup: markup,
        });
      }
    } catch (e) {
      if (!/not modified/i.test(e && e.message ? e.message : '')) {
        await callSend(chatId, html, { reply_markup: markup }).catch(() => {});
      }
    }
  }

  return { message, callback };
}

module.exports = {
  PERIODS,
  tashkentParts,
  periodBounds,
  recordMovement,
  addManualMovement,
  buildReport,
  buildAllReports,
  formatTelegramReport,
  reportMarkup,
  sendSellerReport,
  setAutoReports,
  dispatchScheduledReports,
  createBotReports,
};
