'use strict';
const crypto = require('crypto');
const { db, tx, settingInt, LIVE } = require('./db');
const { httpError, normalizePhone } = require('./util');
const { notify, orderText } = require('./telegram');
const { notifyLowStock, LOW_STOCK } = require('./restock');
const { parse } = require('./catalog');

const STATUSES = ['NEW', 'CONFIRMED', 'PACKED', 'SHIPPED', 'READY', 'DELIVERED'];
// Mijozga ko'rinadigan bosqichlar: yig'ilmoqda > tayyor > yo'lda > olib ketish mumkin
const STAGES = [
  { key: 'collecting', statuses: ['NEW', 'CONFIRMED'] },
  { key: 'ready', statuses: ['PACKED'] },
  { key: 'shipping', statuses: ['SHIPPED'] },
  { key: 'pickup', statuses: ['READY', 'DELIVERED'] },
];
const stageOf = (status) => {
  if (status === 'CANCELLED') return -1;
  const i = STAGES.findIndex((s) => s.statuses.includes(status));
  return i < 0 ? 0 : i + 1;
};
const REGIONS = 14; // viloyat indekslari 0..13 (frontend ro'yxati bilan bir xil)
const REGION_NAMES = {
  uz: ['Toshkent shahri', 'Toshkent viloyati', 'Andijon viloyati', 'Buxoro viloyati', "Farg'ona viloyati", 'Jizzax viloyati', 'Xorazm viloyati', 'Namangan viloyati', 'Navoiy viloyati', 'Qashqadaryo viloyati', "Qoraqalpog'iston Respublikasi", 'Samarqand viloyati', 'Sirdaryo viloyati', 'Surxondaryo viloyati'],
};

function validatePromo(code, subtotal) {
  if (!code) return null;
  const p = db.prepare('SELECT * FROM promos WHERE code=? AND active=1').get(String(code).trim().toUpperCase());
  if (!p) return null;
  if (p.expires_at && p.expires_at < Date.now()) return null;
  if (p.uses_limit && p.used >= p.uses_limit) return null;
  if (subtotal < p.min_total) return null;
  return p;
}

function calcTotals(subtotal, promo) {
  const discount = promo ? Math.round(subtotal * promo.percent / 100) : 0;
  const after = subtotal - discount;
  const free = after > settingInt('free_from');
  const fee = subtotal > 0 && !free ? settingInt('delivery_fee') : 0;
  return { discount, delivery_fee: fee, total: after + fee };
}

// Bo'lib to'lash: 500 000 - 1 000 000 so'm oralig'idagi mahsulotga 10%,
// qolganlariga 15% ustama. Faqat 3, 6 va 12 oylik rejalar mavjud.
const INST_MONTHS = [3, 6, 12];
function instPercent(price) {
  const n = Number(price) || 0;
  return n >= 500000 && n <= 1000000 ? 10 : 15;
}
function instUnitPrice(price) {
  const n = Number(price) || 0;
  return Math.round(n * (100 + instPercent(n)) / 100);
}

function newNumber() {
  for (let i = 0; i < 10; i++) {
    const n = 'TQ-' + String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    if (!db.prepare('SELECT 1 FROM orders WHERE number=?').get(n)) return n;
  }
  throw httpError(500, 'number_failed');
}

function validateOrderInput(b) {
  const name = String(b.name || '').trim();
  const phone = normalizePhone(b.phone);
  const region = Number.isInteger(+b.region) && b.region !== '' ? +b.region : -1;
  const address = String(b.address || '').trim();
  const comment = String(b.comment || '').trim().slice(0, 500);
  const payment = b.payment;
  const jshshir = String(b.jshshir || '').replace(/\D/g, '');
  const rawMonths = b.inst_months;
  const instMonths = rawMonths === undefined || rawMonths === null || rawMonths === '' ? 12 : Number(rawMonths);
  const errors = {};
  if (name.length < 2 || name.length > 100) errors.name = 1;
  if (!phone) errors.phone = 1;
  if (region < 0 || region >= REGIONS) errors.region = 1;
  if (address.length < 5 || address.length > 300) errors.address = 1;
  if (!['payme', 'click', 'uzum', 'humo', 'paynet', 'bank', 'card', 'cod', 'installment'].includes(payment)) errors.payment = 1;
  if (payment === 'installment') {
    if (!INST_MONTHS.includes(instMonths)) errors.inst_months = 1;
    if (!/^\d{14}$/.test(jshshir)) errors.jshshir = 1;
  }
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) errors.items = 1;
  if (Object.keys(errors).length) throw httpError(400, 'validation', { fields: errors });
  return {
    name, phone, region, address, comment, payment,
    jshshir: payment === 'installment' ? jshshir : '',
    instMonths: payment === 'installment' ? instMonths : 0,
    lang: b.lang === 'ru' ? 'ru' : 'uz',
  };
}

function createOrder(body, userId = null) {
  const v = validateOrderInput(body);
  // bir xil mahsulot+rang qatorlarini birlashtirish
  const merged = new Map();
  for (const it of body.items) {
    const qty = Math.floor(+it.qty);
    if (!it || typeof it.id !== 'string' || !(qty >= 1 && qty <= 20)) throw httpError(400, 'validation', { fields: { items: 1 } });
    const key = it.id + '|' + String(it.color || '');
    const cur = merged.get(key);
    if (cur) cur.qty += qty; else merged.set(key, { id: it.id, color: String(it.color || ''), qty });
  }
  let order;
  const lowStock = [];
  const sellerAlerts = [];
  tx(() => {
    const lines = []; let subtotal = 0;
    const need = new Map(); // mahsulot bo'yicha jami miqdor
    for (const l of merged.values()) {
      const p = db.prepare(`SELECT * FROM products WHERE slug=? AND ${LIVE}`).get(l.id);
      if (!p) throw httpError(409, 'unavailable', { id: l.id });
      const colors = parse(p.colors, []);
      let color = '';
      if (colors.length) {
        const found = colors.find((c) => c.uz === l.color);
        color = (found || colors[0])[v.lang === 'ru' ? 'ru' : 'uz'];
      }
      need.set(p.id, (need.get(p.id) || 0) + l.qty);
      if (need.get(p.id) > p.stock) throw httpError(409, 'stock', { id: l.id, available: p.stock });
      lines.push({ p, color, qty: l.qty });
      subtotal += p.price * l.qty;
    }
    const isInst = v.payment === 'installment';
    const instMonths = isInst ? v.instMonths : 0;
    const promo = (!isInst && validatePromo(body.promo, subtotal)) || null;
    if (body.promo && !isInst && !promo) throw httpError(400, 'promo_invalid');
    const t = calcTotals(subtotal, promo);
    let instMonthly = 0, instTotal = 0;
    if (isInst) {
      // Har bir mahsulotga o'z narxiga qarab ustama qo'llanadi (server - yakuniy manba).
      const instBase = lines.reduce((s, l) => s + instUnitPrice(l.p.price) * l.qty, 0);
      const free = instBase > settingInt('free_from');
      const fee = instBase > 0 && !free ? settingInt('delivery_fee') : 0;
      t.discount = 0;
      t.delivery_fee = fee;
      instTotal = instBase + fee;
      t.total = instTotal;
      instMonthly = Math.ceil(instTotal / instMonths);
    }
    const number = newNumber();
    const payToken = crypto.randomBytes(16).toString('hex');
    const info = db.prepare(`INSERT INTO orders(number,status,payment_status,payment_method,customer_name,phone,region,address,comment,
      subtotal,discount,delivery_fee,total,promo_code,lang,created_at,user_id,pay_token,inst_months,inst_monthly,inst_total,jshshir) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(number, 'NEW', 'PENDING', v.payment, v.name, v.phone, REGION_NAMES.uz[v.region], v.address, v.comment,
        subtotal, t.discount, t.delivery_fee, t.total, promo ? promo.code : '', v.lang, Date.now(), userId, payToken, instMonths, instMonthly, instTotal, v.jshshir || '');
    const orderId = Number(info.lastInsertRowid);
    for (const l of lines) {
      db.prepare('INSERT INTO order_items(order_id,product_id,name,color,price,qty) VALUES(?,?,?,?,?,?)')
        .run(orderId, l.p.id, l.p.name_uz, l.color, l.p.price, l.qty);
    }
    for (const [pid, qty] of need) {
      db.prepare('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?').run(qty, pid, qty);
      const left = db.prepare('SELECT id, name_uz, stock, seller_id FROM products WHERE id=?').get(pid);
      if (left.stock <= 3) lowStock.push(left);
      if (left.stock < LOW_STOCK && left.seller_id) sellerAlerts.push(left);
    }
    if (promo) db.prepare('UPDATE promos SET used=used+1 WHERE code=?').run(promo.code);
    order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  });
  for (const p of lowStock) notify(`⚠️ Qoldiq kam: <b>${p.name_uz}</b>, omborda ${p.stock} ta`);
  // Omborda 5 tadan kam qolsa, mahsulot egasi savdogarga bot avtomatik xabar yuboradi (xato bo'lsa ham buyurtma buzilmaydi).
  if (sellerAlerts.length) notifyLowStock(sellerAlerts).catch(() => {});
  return order;
}

const getOrderItems = (orderId) => db.prepare('SELECT * FROM order_items WHERE order_id=?').all(orderId);

function getOrderSellerGroups(orderId) {
  const rows = db.prepare(`
    SELECT oi.*, p.seller_id, u.name AS seller_name, u.tg_username
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    LEFT JOIN users u ON u.id = p.seller_id
    WHERE oi.order_id=?
    ORDER BY oi.id ASC
  `).all(orderId);
  const map = new Map();
  for (const r of rows) {
    const key = r.seller_id ? 's:' + r.seller_id : 'p:0';
    if (!map.has(key)) map.set(key, { sellerId: r.seller_id || null, sellerName: r.seller_name || '', tgUsername: (r.tg_username || '').trim().toLowerCase(), items: [] });
    map.get(key).items.push({ name: r.name, color: r.color, price: r.price, qty: r.qty, product_id: r.product_id });
  }
  return Array.from(map.values());
}

function releaseStock(order) {
  if (!order.stock_reserved) return;
  for (const it of getOrderItems(order.id)) db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(it.qty, it.product_id);
  db.prepare('UPDATE orders SET stock_reserved=0 WHERE id=?').run(order.id);
}

// To'lov muvaffaqiyatli: buyurtmani tasdiqlaydi. Takror chaqirilsa zarar qilmaydi (idempotent).
function markPaid(orderId, silent = false) {
  let changed = false; let order;
  tx(() => {
    order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if (!order || order.payment_status === 'PAID') return;
    if (order.status === 'CANCELLED') throw httpError(409, 'order_cancelled');
    // Holat "yig'ilmoqda" (NEW) bo'lib qoladi: admin keyingi bosqichlarni belgilaydi.
    db.prepare("UPDATE orders SET payment_status='PAID' WHERE id=?").run(orderId);
    changed = true;
  });
  order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (changed && !silent) notify(orderText(order, getOrderItems(orderId), '✅ To\'lov qabul qilindi:'));
  return order;
}

// Bekor qilish: qoldiqni qaytaradi. paid bo'lsa, pul qaytarish kerakligini belgilaydi.
function cancelOrder(orderId, why = '', actor = null) {
  let order;
  tx(() => {
    order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if (!order || order.status === 'CANCELLED') return;
    releaseStock(order);
    const pay = order.payment_status === 'PAID' ? 'REFUND_DUE' : order.payment_status === 'PENDING' ? 'FAILED' : order.payment_status;
    db.prepare(`UPDATE orders SET status='CANCELLED', payment_status=?, status_updated_at=?, status_updated_by=?, status_updated_role=? WHERE id=?`)
      .run(pay, Date.now(), (actor && actor.by) || '', (actor && actor.role) || '', orderId);
  });
  order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (order && order.payment_status === 'REFUND_DUE') notify(`↩️ Pulni qaytarish kerak: <b>${order.number}</b> ${why}`);
  return order;
}

// To'lanmagan eski buyurtmalar qoldiqni bo'shatadi
function sweepExpired() {
  const cutoff = Date.now() - settingInt('order_ttl_min') * 60_000;
  const rows = db.prepare(`SELECT o.id FROM orders o WHERE o.payment_status='PENDING' AND o.status='NEW' AND o.payment_method NOT IN ('cod','installment') AND o.created_at<?
    AND (o.receipt_at=0 OR o.receipt_at<?)
    AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.state=1)`).all(cutoff, cutoff);
  for (const r of rows) cancelOrder(r.id, 'muddati tugadi');
  return rows.length;
}

function setStatus(orderId, status, actor = null) {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (!order) throw httpError(404, 'not_found');
  if (status === 'CANCELLED') {
    if (order.status === 'DELIVERED') throw httpError(409, 'bad_transition');
    return cancelOrder(orderId, '(admin)', actor);
  }
  const from = STATUSES.indexOf(order.status), to = STATUSES.indexOf(status);
  if (to < 0 || order.status === 'CANCELLED' || to <= from) throw httpError(409, 'bad_transition');
  db.prepare('UPDATE orders SET status=?, status_updated_at=?, status_updated_by=?, status_updated_role=? WHERE id=?')
    .run(status, Date.now(), (actor && actor.by) || '', (actor && actor.role) || '', orderId);
  return db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
}

const publicStatus = (o) => ({ number: o.number, status: o.status, paymentStatus: o.payment_status, total: o.total });

// Haridorning "Buyurtmalarim" bo'limi uchun.
function listForUser(userId) {
  const rows = db.prepare(`SELECT id, number, status, payment_status, payment_method, region, address, comment,
      subtotal, discount, delivery_fee, total, promo_code, created_at, receipt_url, receipt_at, pay_token,
      inst_months, inst_monthly, inst_total
    FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 100`).all(userId);
  return rows.map((o) => ({
    number: o.number, status: o.status, stage: stageOf(o.status),
    paymentStatus: o.payment_status, paymentMethod: o.payment_method,
    region: o.region, address: o.address, comment: o.comment,
    subtotal: o.subtotal, discount: o.discount, deliveryFee: o.delivery_fee, total: o.total,
    promoCode: o.promo_code, createdAt: o.created_at,
    uploadedReceiptUrl: o.receipt_url || '', receiptAt: o.receipt_at || 0,
    installment: o.inst_months > 0 ? { months: o.inst_months, monthly: o.inst_monthly, total: o.inst_total } : null,
    payUrl: !['cod', 'installment'].includes(o.payment_method) && o.payment_status !== 'PAID' && o.status !== 'CANCELLED' && o.pay_token
      ? `/pay?order=${encodeURIComponent(o.number)}&t=${encodeURIComponent(o.pay_token)}` : '',
    receiptUrl: ['cod', 'installment'].includes(o.payment_method)
      ? (o.status !== 'CANCELLED' && o.pay_token
        ? `/receipt?order=${encodeURIComponent(o.number)}&t=${encodeURIComponent(o.pay_token)}` : '')
      : (o.receipt_url || ''),
    items: db.prepare('SELECT name, color, price, qty FROM order_items WHERE order_id=?').all(o.id),
  }));
}

module.exports = {
  createOrder, markPaid, cancelOrder, sweepExpired, setStatus, validatePromo, calcTotals,
  getOrderItems, getOrderSellerGroups, publicStatus, listForUser, stageOf, STATUSES, STAGES, REGION_NAMES,
  INST_MONTHS, instPercent, instUnitPrice,
};
