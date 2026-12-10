'use strict';
const crypto = require('crypto');
const cfg = require('./config');
const { db, tx } = require('./db');
const { safeEqual, httpError } = require('./util');
const { markPaid, cancelOrder } = require('./orders');

// Karta orqali to'lovda mijoz ishlatgan ilova (Alif qabul qilinmaydi). Bo'lib to'lash ham shu oqimda.
const CARD_PROVIDERS = ['payme', 'click', 'uzum', 'humo', 'paynet', 'bank', 'installment'];

// Mijozni karta + QR + chek sahifasiga yuboramiz. QR ham shu manzilga olib boradi.
function paymentUrl(order) {
  return `${cfg.baseUrl}/pay?order=${encodeURIComponent(order.number)}&t=${encodeURIComponent(order.pay_token)}`;
}

/* ---------------- Payme (JSON-RPC 2.0 Merchant API) ---------------- */
const PAYME_TIMEOUT = 12 * 3600 * 1000;
const E = {
  auth: [-32504, 'Insufficient privilege to perform this method'],
  method: [-32601, 'Method not found'],
  parse: [-32700, 'Parse error'],
  amount: [-31001, 'Wrong amount'],
  noTx: [-31003, 'Transaction not found'],
  noPerform: [-31008, 'Unable to perform this operation'],
  noCancel: [-31007, 'Order completed, unable to cancel transaction'],
  noOrder: [-31050, 'Order not found'],
  busy: [-31099, 'Order is busy with another transaction'],
};
class RpcError extends Error { constructor([code, msg], data) { super(msg); this.code = code; this.data = data; } }

function paymeAuthOk(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ') || !cfg.payment.payme.key) return false;
  const [user, ...rest] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  return user === 'Paycom' && safeEqual(rest.join(':'), cfg.payment.payme.key);
}

function paymeOrder(params) {
  const num = params.account && params.account.order_id;
  const order = num ? db.prepare('SELECT * FROM orders WHERE number=?').get(String(num)) : null;
  if (!order) throw new RpcError(E.noOrder, 'order_id');
  if (order.total * 100 !== params.amount) throw new RpcError(E.amount, 'amount');
  if (order.status === 'CANCELLED' || order.payment_status === 'PAID') throw new RpcError(E.noPerform, 'order_id');
  return order;
}
const txOut = (t) => ({ create_time: t.create_time, perform_time: t.perform_time, cancel_time: t.cancel_time, transaction: String(t.id), state: t.state, reason: t.reason });
const findTx = (id) => db.prepare("SELECT * FROM payments WHERE provider='payme' AND provider_tx_id=?").get(String(id));

function paymeCall(method, p) {
  switch (method) {
    case 'CheckPerformTransaction': paymeOrder(p); return { allow: true };
    case 'CreateTransaction': {
      const existing = findTx(p.id); // tranzaksiyadan tashqarida: bekor qilish yozuvi xatoda orqaga qaytmasin
      if (existing) {
        if (existing.state !== 1) throw new RpcError(E.noPerform);
        if (Date.now() - existing.create_time > PAYME_TIMEOUT) { cancelTx(existing, 4); throw new RpcError(E.noPerform); }
        return { create_time: existing.create_time, transaction: String(existing.id), state: 1 };
      }
      return tx(() => {
        let t;
        const order = paymeOrder(p);
        if (db.prepare("SELECT 1 FROM payments WHERE order_id=? AND provider='payme' AND state=1").get(order.id)) throw new RpcError(E.busy, 'order_id');
        const r = db.prepare("INSERT INTO payments(order_id,provider,provider_tx_id,amount,state,create_time) VALUES(?,?,?,?,1,?)")
          .run(order.id, 'payme', String(p.id), p.amount, Date.now());
        t = db.prepare('SELECT * FROM payments WHERE id=?').get(Number(r.lastInsertRowid));
        return { create_time: t.create_time, transaction: String(t.id), state: 1 };
      });
    }
    case 'PerformTransaction': {
      const t = findTx(p.id);
      if (!t) throw new RpcError(E.noTx);
      if (t.state === 2) return { transaction: String(t.id), perform_time: t.perform_time, state: 2 };
      if (t.state !== 1) throw new RpcError(E.noPerform);
      if (Date.now() - t.create_time > PAYME_TIMEOUT) { cancelTx(t, 4); throw new RpcError(E.noPerform); }
      const now = Date.now();
      db.prepare('UPDATE payments SET state=2, perform_time=? WHERE id=?').run(now, t.id);
      markPaid(t.order_id);
      return { transaction: String(t.id), perform_time: now, state: 2 };
    }
    case 'CancelTransaction': {
      const t = findTx(p.id);
      if (!t) throw new RpcError(E.noTx);
      if (t.state === 1) { cancelTx(t, p.reason); }
      else if (t.state === 2) {
        const order = db.prepare('SELECT * FROM orders WHERE id=?').get(t.order_id);
        if (['SHIPPED', 'READY', 'DELIVERED'].includes(order.status)) throw new RpcError(E.noCancel);
        const now = Date.now();
        db.prepare('UPDATE payments SET state=-2, cancel_time=?, reason=? WHERE id=?').run(now, p.reason ?? null, t.id);
        cancelOrder(t.order_id, '(Payme qaytarish)');
        db.prepare("UPDATE orders SET payment_status='REFUNDED' WHERE id=?").run(t.order_id);
      }
      const f = db.prepare('SELECT * FROM payments WHERE id=?').get(t.id);
      return { transaction: String(f.id), cancel_time: f.cancel_time, state: f.state };
    }
    case 'CheckTransaction': {
      const t = findTx(p.id);
      if (!t) throw new RpcError(E.noTx);
      return txOut(t);
    }
    case 'GetStatement': {
      const rows = db.prepare("SELECT p.*, o.number FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.provider='payme' AND p.create_time BETWEEN ? AND ? ORDER BY p.create_time").all(+p.from, +p.to);
      return { transactions: rows.map((t) => ({ id: t.provider_tx_id, time: t.create_time, amount: t.amount, account: { order_id: t.number }, ...txOut(t) })) };
    }
    default: throw new RpcError(E.method);
  }
}
function cancelTx(t, reason) {
  db.prepare('UPDATE payments SET state=-1, cancel_time=?, reason=? WHERE id=?').run(Date.now(), reason ?? null, t.id);
  cancelOrder(t.order_id, '(Payme)');
}

function handlePayme(req, rawBody) {
  let msg;
  try { msg = JSON.parse(rawBody.toString('utf8')); } catch { return { error: { code: E.parse[0], message: E.parse[1] }, id: null }; }
  const id = msg.id ?? null;
  if (!paymeAuthOk(req)) return { error: { code: E.auth[0], message: { ru: E.auth[1], uz: E.auth[1], en: E.auth[1] } }, id };
  try { return { result: paymeCall(msg.method, msg.params || {}), id }; }
  catch (e) {
    if (e instanceof RpcError) return { error: { code: e.code, message: { ru: e.message, uz: e.message, en: e.message }, data: e.data }, id };
    console.error('[payme]', e); return { error: { code: -32400, message: 'Internal error' }, id };
  }
}

/* ---------------- Click (prepare / complete) ---------------- */
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');

function handleClick(f) {
  const c = cfg.payment.click;
  const base = { click_trans_id: f.click_trans_id, merchant_trans_id: f.merchant_trans_id, error: 0, error_note: 'Success' };
  const fail = (error, error_note) => ({ ...base, error, error_note, merchant_prepare_id: f.merchant_prepare_id ?? null });
  if (!c.secretKey || !f.click_trans_id || !f.merchant_trans_id) return fail(-8, 'Error in request from click');
  const action = String(f.action);
  const signSrc = `${f.click_trans_id}${f.service_id}${c.secretKey}${f.merchant_trans_id}${action === '1' ? f.merchant_prepare_id : ''}${f.amount}${action}${f.sign_time}`;
  if (!safeEqual(md5(signSrc), String(f.sign_string || ''))) return fail(-1, 'SIGN CHECK FAILED!');
  if (action !== '0' && action !== '1') return fail(-3, 'Action not found');
  const order = db.prepare('SELECT * FROM orders WHERE number=?').get(String(f.merchant_trans_id));
  if (!order) return fail(-5, 'User does not exist');
  if (Math.abs(parseFloat(f.amount) - order.total) > 0.001) return fail(-2, 'Incorrect parameter amount');

  if (action === '0') { // prepare
    if (order.payment_status === 'PAID') return fail(-4, 'Already paid');
    if (order.status === 'CANCELLED') return fail(-9, 'Transaction cancelled');
    let p = db.prepare("SELECT * FROM payments WHERE provider='click' AND provider_tx_id=?").get(String(f.click_trans_id));
    if (!p) {
      const r = db.prepare("INSERT INTO payments(order_id,provider,provider_tx_id,amount,state,create_time) VALUES(?,?,?,?,1,?)")
        .run(order.id, 'click', String(f.click_trans_id), order.total * 100, Date.now());
      p = { id: Number(r.lastInsertRowid) };
    }
    return { ...base, merchant_prepare_id: p.id };
  }
  // complete
  const p = db.prepare("SELECT * FROM payments WHERE provider='click' AND id=? AND order_id=?").get(+f.merchant_prepare_id || 0, order.id);
  if (!p) return fail(-6, 'Transaction does not exist');
  if (+f.error < 0) { // click tomonidan bekor qilindi
    db.prepare('UPDATE payments SET state=-1, cancel_time=?, reason=? WHERE id=?').run(Date.now(), +f.error, p.id);
    cancelOrder(order.id, '(Click)');
    return fail(-9, 'Transaction cancelled');
  }
  if (p.state === 2 || order.payment_status === 'PAID') return fail(-4, 'Already paid');
  if (p.state === -1 || order.status === 'CANCELLED') return fail(-9, 'Transaction cancelled');
  db.prepare('UPDATE payments SET state=2, perform_time=? WHERE id=?').run(Date.now(), p.id);
  markPaid(order.id);
  return { ...base, merchant_prepare_id: p.id };
}

/* ---------------- Test rejimi simulyatori (haqiqiy pul yo'q) ---------------- */
function testPay(orderNumber, action) {
  const order = db.prepare('SELECT * FROM orders WHERE number=?').get(orderNumber);
  if (!order) throw httpError(404, 'not_found');
  if (action === 'pay') {
    db.prepare("INSERT OR IGNORE INTO payments(order_id,provider,provider_tx_id,amount,state,create_time,perform_time) VALUES(?,?,?,?,2,?,?)")
      .run(order.id, 'test', 'test-' + order.number, order.total * 100, Date.now(), Date.now());
    markPaid(order.id);
  } else cancelOrder(order.id, '(test: mijoz bekor qildi)');
  return order;
}

// Chek yuklangan buyurtmani tasdiqlash (token bilan himoyalangan).
// Faqat AI chekni aniq tasdiqlagan (yoki forceApprove=true) holatda darhol PAID bo'ladi;
// aks holda admin qo'lda tekshirishi uchun PENDING holatda qoladi.
function confirmReceipt(orderNumber, token, provider, { forceApprove = false } = {}) {
  const order = db.prepare('SELECT * FROM orders WHERE number=?').get(String(orderNumber));
  if (!order || !order.pay_token || !token || !safeEqual(order.pay_token, String(token))) throw httpError(404, 'not_found');
  if (order.status === 'CANCELLED') throw httpError(409, 'order_cancelled');
  if (order.payment_status === 'PAID') return { order, changed: false, pendingReview: false };
  if (provider === 'alif') throw httpError(400, 'alif_blocked');
  if (!order.receipt_url) throw httpError(400, 'receipt_required');
  const method = CARD_PROVIDERS.includes(provider) ? provider
    : CARD_PROVIDERS.includes(order.payment_method) ? order.payment_method : 'bank';
  db.prepare('UPDATE orders SET payment_method=? WHERE id=?').run(method, order.id);

  if (forceApprove || order.receipt_approved === 1) {
    db.prepare("INSERT OR IGNORE INTO payments(order_id,provider,provider_tx_id,amount,state,create_time,perform_time) VALUES(?,?,?,?,2,?,?)")
      .run(order.id, 'test', 'receipt-' + order.number, order.total * 100, Date.now(), Date.now());
    markPaid(order.id, true);
    db.prepare('UPDATE orders SET receipt_confirmed=1 WHERE id=?').run(order.id);
    return { order: db.prepare('SELECT * FROM orders WHERE id=?').get(order.id), changed: true, pendingReview: false };
  }

  const firstConfirm = order.receipt_confirmed !== 1;
  if (firstConfirm) db.prepare('UPDATE orders SET receipt_confirmed=1 WHERE id=?').run(order.id);
  return { order: db.prepare('SELECT * FROM orders WHERE id=?').get(order.id), changed: false, pendingReview: true, notifyReview: firstConfirm };
}

module.exports = { paymentUrl, handlePayme, handleClick, testPay, confirmReceipt, md5, CARD_PROVIDERS };
