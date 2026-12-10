'use strict';
// To'lov cheki fayli: turini aniqlash, saqlash, o'chirish. Sayt ham, Telegram bot ham shuni ishlatadi.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { db } = require('./db');

// Fayl turi kengaytmaga emas, haqiqiy baytlarga qarab aniqlanadi.
function sniffExt(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  return '';
}

// Chekni saqlaydi va buyurtmaga bog'laydi. Eski chek bo'lsa o'chiriladi. Tur mos bo'lmasa null.
function saveReceipt(order, buf) {
  const ext = sniffExt(buf);
  if (!ext) return null;
  const name = `receipt-${order.number}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  const file = path.join(cfg.uploadDir, name);
  fs.writeFileSync(file, buf);
  if (order.receipt_url) {
    try { fs.unlinkSync(path.join(cfg.uploadDir, path.basename(order.receipt_url))); } catch { /* eski fayl yo'q */ }
  }
  db.prepare('UPDATE orders SET receipt_url=?, receipt_at=? WHERE id=?').run(`/uploads/${name}`, Date.now(), order.id);
  return { file, url: `/uploads/${name}` };
}

// Rad etilgan chekni diskdan va buyurtmadan olib tashlaydi.
function discardReceipt(order, file) {
  try { fs.unlinkSync(file); } catch { /* yo'q */ }
  db.prepare("UPDATE orders SET receipt_url='', receipt_at=0 WHERE id=?").run(order.id);
}

module.exports = { sniffExt, saveReceipt, discardReceipt };
