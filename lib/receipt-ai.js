'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { askOpenai } = require('./openai');

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const notes = new Map(); // buyurtma raqami -> AI xulosasi (adminga yuboriladigan Telegram xabari uchun)

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";

// Yuklangan chekni OpenAI bilan o'qiydi. Hech qachon to'lovni to'xtatmaydi: faqat maslahat beradi.
async function checkReceipt(file, order) {
  if (!cfg.openai.apiKey) return { status: 'off', message: '' };
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) return { status: 'off', message: '' };
  try {
    const data = fs.readFileSync(file).toString('base64');
    const raw = await askOpenai({
      system: "Sen o'zbek bank/to'lov cheklarini o'qiydigan yordamchisan. Faqat JSON qaytar.",
      messages: [{
        role: 'user',
        text: `Bu rasm to'lov cheki (o'tkazma tasdig'i) ekanini tekshir. Kutilgan summa: ${order.total} so'm. `
          + 'JSON: {"is_receipt":boolean,"amount":number|null (chekdagi summa, so\'mda),"success":boolean|null (o\'tkazma muvaffaqiyatli deb ko\'rinadimi),"to_card_last4":string|null (qabul qiluvchi karta raqamining oxirgi 4 raqami, faqat aniq ko\'rinsa),"note":"1 qisqa gap, o\'zbekcha"}',
      }],
      images: [{ mime, data }],
      json: true,
      maxTokens: 256,
      timeoutMs: 15_000,
      fast: true,
    });
    const r = JSON.parse(raw);
    let status = 'ok';
    let message = "AI chekni o'qidi: to'lov cheki ko'rinadi.";
    if (!r.is_receipt) { status = 'reject'; message = "Bu rasm to'lov cheki emas. To'lov chekining aniq rasmini yuklang."; }
    else if (r.amount && Number(r.amount) < order.total - 1) {
      status = 'reject'; message = `Chekdagi summa (${fmt(Number(r.amount))}) buyurtma summasidan (${fmt(order.total)}) kam. To'liq summani o'tkazing va chekni qayta yuklang.`;
    } else if (r.success === false) { status = 'warn'; message = "AI chekda o'tkazma muvaffaqiyatsiz bo'lib ko'rindi."; }
    else if (r.amount) message = `AI chekni o'qidi: ${fmt(Number(r.amount))}, buyurtma summasiga mos.`;
    notes.set(order.number, `${status === 'ok' ? '🤖✅' : '🤖⚠️'} ${message}${r.note ? ' ' + String(r.note).slice(0, 160) : ''}`);
    const last4 = String(r.to_card_last4 || '').replace(/\D/g, '').slice(-4);
    return {
      status, message,
      amount: r.amount ? Number(r.amount) : null,
      success: typeof r.success === 'boolean' ? r.success : null,
      cardLast4: last4.length === 4 ? last4 : '',
    };
  } catch (e) {
    console.error('[receipt-ai]', e && e.message ? e.message : e);
    return { status: 'error', message: '' };
  }
}

const noteFor = (number) => notes.get(number) || '';
module.exports = { checkReceipt, noteFor };
