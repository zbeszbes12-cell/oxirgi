'use strict';
const cfg = require('./config');

async function unwrap(r) {
  let data = null;
  try { data = await r.json(); } catch { /* javob JSON emas */ }
  if (!r.ok || !data || data.ok !== true) {
    const err = new Error((data && data.description) || `telegram_http_${r.status}`);
    err.status = r.status;
    err.retryAfter = data && data.parameters && data.parameters.retry_after;
    throw err;
  }
  return data.result;
}

// JSON so'rov (sendMessage, getUpdates, answerCallbackQuery ...)
async function call(method, payload, signal) {
  const { token } = cfg.telegram;
  if (!token) throw new Error('telegram_not_configured');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return unwrap(r);
}

// Fayl yuklash (sendPhoto) uchun multipart so'rov
async function form(method, formData, signal) {
  const { token } = cfg.telegram;
  if (!token) throw new Error('telegram_not_configured');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: formData, signal });
  return unwrap(r);
}

// Foydalanuvchi yuborgan faylni (chek rasmi/PDF) yuklab oladi. Katta fayl rad etiladi.
async function download(fileId, maxBytes = 5 * 1024 * 1024, signal) {
  const { token } = cfg.telegram;
  if (!token) throw new Error('telegram_not_configured');
  const info = await call('getFile', { file_id: fileId }, signal);
  const tooBig = () => Object.assign(new Error('file_too_big'), { code: 'too_big' });
  if (!info || !info.file_path) throw new Error('telegram_no_file');
  if (info.file_size && info.file_size > maxBytes) throw tooBig();
  const r = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`, { signal });
  if (!r.ok) throw new Error(`telegram_file_http_${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maxBytes) throw tooBig();
  return buf;
}

module.exports = { call, form, download };
