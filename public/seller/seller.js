'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const when = (t) => (t ? new Date(t).toLocaleString('uz-UZ', { dateStyle: 'short', timeStyle: 'short' }) : '');
const ERR = { validation: "Maydonlarni tekshiring: nom, kategoriya, narx va qoldiq to'g'ri bo'lishi kerak", bad_file_type: 'Faqat PNG, JPG yoki WEBP rasm', bad_file: "Fayl bo'sh yoki 4 MB dan katta", rate_limited: "Juda ko'p urinish, birozdan keyin qayta urining", ai_off: "AI hozircha ulanmagan. Oddiy forma orqali qo'shing yoki administratorga murojaat qiling", ai_failed: "AI javob bermadi. Qayta urinib ko'ring", timeout: "AI javobi uzoq davom etdi. Internetni tekshirib, qayta urinib ko'ring", network: "Tarmoq xatosi. Internetni tekshirib, qayta urinib ko'ring", image_not_found: "AI nomiga aniq mos rasm topa olmadi. Rasmni o'zingiz yuklang", telegram_required: "Avval Telegram username'ingizni kiriting", telegram_not_linked: "Avval Telegram botga kirib /start bosing", delivery_failed: "Telegramga yuborib bo'lmadi. Birozdan keyin urinib ko'ring", stock: "Omborda yetarli mahsulot yo'q" };
const ST = { NEW: 'Yangi', CONFIRMED: 'Tasdiqlangan', PACKED: "Yig'ilgan", SHIPPED: "Yo'lda", READY: 'Olib ketish mumkin', DELIVERED: 'Yetkazildi', CANCELLED: 'Bekor qilingan' };
const NEXT = ['NEW', 'CONFIRMED', 'PACKED', 'SHIPPED', 'READY', 'DELIVERED'];
const PAY = { PENDING: "To'lov kutilmoqda", PAID: "To'langan", FAILED: 'Muvaffaqiyatsiz', REFUNDED: 'Qaytarilgan', REFUND_DUE: 'Qaytarish kerak' };
let me = null, cats = [], list = [], tab = 'products', toastT;
let tgState = null;
let repPeriod = 'day', repData = null;
const chat = { msgs: [], draft: null, image: '', imagePreview: '', imageSource: '', imgNote: '', imgBusy: false, pending: null, busy: false, missing: [] };

function toast(msg, bad) {
  const el = $('#toast'); el.textContent = msg; el.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => (el.className = 'toast'), 2800);
}
function csrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)tq_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
async function api(method, url, body, timeoutMs) {
  let r;
  const headers = body ? { 'Content-Type': 'application/json' } : {};
  if (method !== 'GET' && method !== 'HEAD') {
    const t = csrfToken();
    if (t) headers['X-CSRF-Token'] = t;
  }
  try { r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin', ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) }); }
  catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    const isImg = /\/ai-image/.test(url);
    throw Object.assign(new Error('timeout'), {
      code: timeout ? (isImg ? 'image_not_found' : 'timeout') : 'network',
      detail: timeout ? (isImg ? "belgilangan vaqtda mos rasm topilmadi" : "AI uzoq o'yladi, qayta urinib ko'ring") : '',
    });
  }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/?register=1&from=seller'; throw Object.assign(new Error('unauthorized'), { handled: true }); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'xato'), { code: d.error, detail: d.detail });
  return d;
}
const fail = (e) => { if (!e.handled) toast((ERR[e.code] || "Xatolik yuz berdi, qayta urinib ko'ring") + ((e.code === 'ai_failed' || e.code === 'image_not_found') && e.detail ? ` (${e.detail.slice(0, 90)})` : ''), true); };

function accountInitials() {
  const s = String((me && (me.shop || me.name)) || 'S').trim();
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}
function shell() {
  const label = esc(me.shop || me.name || 'Savdogar');
  const initials = esc(accountInitials());
  $('#root').innerHTML = `<div class="bar"><b>Texnoqurilma</b><nav aria-label="Bo'limlar">
    <button data-tab="products" ${tab === 'products' ? 'aria-current="page"' : ''}>Mahsulotlarim</button>
    <button data-tab="ai" ${tab === 'ai' ? 'aria-current="page"' : ''}>AI bilan qo'shish</button>
    <button data-tab="orders" ${tab === 'orders' ? 'aria-current="page"' : ''}>Buyurtmalar</button>
    <button data-tab="reports" ${tab === 'reports' ? 'aria-current="page"' : ''}>Hisobotlar</button></nav>
    <div class="acc">
      <button type="button" class="acc-btn" data-act="acc-toggle" aria-haspopup="menu" aria-expanded="false" title="${label}">
        <span class="acc-avatar" aria-hidden="true">${initials}</span>
        <span class="acc-pulse" aria-hidden="true"></span>
      </button>
      <div class="acc-menu" role="menu" hidden>
        <div class="acc-head">
          <span class="acc-head__icon" aria-hidden="true">${initials}</span>
          <span class="acc-head__text">
            <span class="acc-head__name">${label}</span>
            <span class="acc-head__role">seller · online</span>
          </span>
        </div>
        <a class="acc-item" role="menuitem" href="/">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          Do'konga o'tish
        </a>
        <button type="button" class="acc-item acc-out" role="menuitem" data-act="logout">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Chiqish
        </button>
      </div>
    </div>
  </div><main id="main"></main>`;
}
async function go(t) {
  tab = t; shell(); const m = $('#main'); m.innerHTML = '<p class="boot">Yuklanmoqda</p>';
  try { await (t === 'orders' ? orders : t === 'ai' ? aiTab : t === 'reports' ? reports : products)(m); } catch (e) { fail(e); }
}

async function products(m) {
  list = await api('GET', '/api/seller/products');
  m.innerHTML = `<div class="row"><h1 class="sp">Mahsulotlarim</h1><button class="btn" data-act="new">Yangi mahsulot</button></div>
    <p class="muted" style="margin:6px 0 12px">Mahsulotni qo'shsangiz, u darhol saytda haridorlarga ko'rinadi. Haqiqiy rasm yuklang: rasm bo'lsa, mahsulot ko'proq sotiladi.</p>
    <div id="formBox"></div>
    <div id="tgBox"></div>
    <div class="panel scroll"><table class="tbl"><thead><tr><th></th><th>Nomi</th><th>Narx</th><th>Qoldiq</th><th>Holat</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td>${p.image ? `<a href="${esc(p.image)}" target="_blank" rel="noopener" title="Rasmni to'liq ko'rish"><img class="thumb" src="${esc(p.image)}" alt=""></a>` : '<span class="thumb"></span>'}</td>
      <td><b>${esc(p.name.uz)}</b></td><td>${money(p.price)}${p.old ? `<br><s class="muted">${money(p.old)}</s>` : ''}</td>
      <td><span class="pill ${p.stock === 0 ? 'bad' : p.stock <= 3 ? 'warn' : 'ok'}">${p.stock}</span></td>
      <td>${p.hidden ? '<span class="pill bad">Admin yashirgan</span>' : p.active ? '<span class="pill ok">Sotuvda</span>' : '<span class="pill">Arxiv</span>'}</td>
      <td class="row"><button class="btn ghost sm" data-act="edit" data-id="${p.dbId}">Tahrirlash</button><button class="btn danger sm" data-act="del" data-id="${p.dbId}">O'chirish</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Hali mahsulot yo\'q. "Yangi mahsulot" tugmasini bosing.</td></tr>'}</tbody></table></div>`;
  tgPanel();
}

/* ---------- Telegram: ombor kam qolganda bot xabar beradi ---------- */
async function tgPanel() {
  const box = $('#tgBox'); if (!box) return;
  try { tgState = await api('GET', '/api/seller/telegram'); } catch (e) { return; }
  const t = tgState;
  const status = !t.username ? '<span class="pill warn">Username kiritilmagan</span>'
    : t.linked ? '<span class="pill ok">Bot ulangan</span>' : '<span class="pill warn">Botga /start bosing</span>';
  box.innerHTML = `<form class="panel" id="tgForm" style="margin-bottom:12px"><div class="row"><h3 class="sp" style="margin:0">Telegram ogohlantirishlari</h3>${status}</div>
    <p class="muted" style="margin:6px 0 10px">Omborda mahsulot ${t.lowStock} tadan kam qolsa, bot sizga Telegramda avtomatik xabar yuboradi va ta'minotchi savdogardan sotib olishga yordam beradi.
    ${t.username && !t.linked ? (t.botLink ? `Xabar olish uchun <a href="${esc(t.botLink)}" target="_blank" rel="noopener">@${esc(t.bot)}</a> botiga kirib <b>/start</b> bosing (shu @${esc(t.username)} akkauntidan).` : "Xabar olish uchun do'kon botiga kirib /start bosing.") : ''}</p>
    <div class="row" style="gap:8px"><input name="telegram" value="${esc(t.username ? '@' + t.username : '')}" placeholder="@telegram_username" maxlength="40" style="max-width:260px" aria-label="Telegram username">
    <button class="btn sm" type="submit">Saqlash</button><span class="err sp" id="tgErr" role="alert"></span></div></form>`;
}

const lines = (a) => (a || []).join('\n');
const specsText = (a) => (a || []).map((x) => x.join(': ')).join('\n');
const splitLines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
function form(p) {
  const n = !p;
  p = p || { name: {}, short: {}, benefits: {}, specs: {}, colors: [], cat: cats[0] && cats[0].slug, active: 1, price: '', old: 0, stock: '', image: '', installment: {} };
  $('#formBox').innerHTML = `<form class="panel" id="pf" data-id="${p.dbId || ''}" data-ru="${esc(p.ruStash ? JSON.stringify(p.ruStash) : '')}"><h2>${n ? 'Yangi mahsulot' : 'Tahrirlash'}</h2><div class="form">
    <label>Nomi<input name="name" value="${esc(p.name.uz)}" required maxlength="160" placeholder="Masalan: Pixa Air naushnigi"></label>
    <label>Kategoriya<select name="category">${cats.map((c) => `<option value="${esc(c.slug)}" ${c.slug === p.cat ? 'selected' : ''}>${esc(c.name.uz)}</option>`).join('')}</select></label>
    <label>Brend<input name="brand" value="${esc(p.brand)}" maxlength="60"></label>
    <label>Artikul (ixtiyoriy)<input name="sku" value="${esc(p.sku)}" maxlength="60"></label>
    <label>Narx, so'm<input name="price" type="number" min="0" step="1000" value="${p.price}" required></label>
    <label>Eski narx (chegirma ko'rsatish uchun), so'm<input name="old_price" type="number" min="0" step="1000" value="${p.old || 0}"></label>
    <label>Omborda, dona<input name="stock" type="number" min="0" value="${p.stock}" required></label>
    <label class="chk"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}>Sotuvda ko'rinsin</label>
    <label class="wide">Qisqa tavsif<input name="short" value="${esc(p.short.uz)}" maxlength="300"></label>
    <label>Afzalliklari, har qatorda bittadan<textarea name="benefits">${esc(lines(p.benefits.uz))}</textarea></label>
    <label>Xususiyatlari, "Nomi: qiymati" ko'rinishida<textarea name="specs">${esc(specsText(p.specs.uz))}</textarea></label>
    <label class="wide">Ranglar, vergul bilan (masalan: Qora, Oq). Rang yo'q bo'lsa bo'sh qoldiring<input name="colors" value="${esc((p.colors || []).map((c) => c.uz).join(', '))}"></label>
    <div class="wide panel" style="margin:0"><h3 style="margin:0 0 8px">Bo'lib to'lash — avtomatik</h3>
      <p class="muted" style="margin:0;font-size:.82rem">Bo'lib to'lash barcha mahsulotlarga avtomatik qo'llanadi: 500 000–1 000 000 so'm narxga 10%, boshqa narxlarga 15% ustama. Xaridor 3, 6 yoki 12 oyni tanlaydi. Alohida sozlash shart emas.</p>
      <input type="hidden" name="inst_enabled" value="0">
      <input type="hidden" name="inst_percent" value="0">
      <input type="hidden" name="inst_months" value="0">
      <input type="hidden" name="inst_note" value="">
    </div>
    <div class="wide"><label>Rasm (PNG, JPG, WEBP, 4 MB gacha)<input type="file" id="imgFile" accept="image/png,image/jpeg,image/webp"></label>
      <input type="hidden" name="image" value="${esc(p.image)}"><div id="imgPrev" style="margin-top:8px">${p.image ? `<img class="preview" src="${esc(p.image)}" alt="" data-act="img-view" data-src="${esc(p.image)}" style="cursor:zoom-in" title="Kattalashtirish"> <button class="btn sm" type="button" data-act="img-view" data-src="${esc(p.image)}">🔍 Rasmni ko'rish</button>` : '<span class="muted">Rasm yuklanmagan</span>'}</div></div>
  </div><div class="row end" style="margin-top:12px"><span class="err sp" id="pfErr" role="alert"></span><button class="btn ghost" type="button" data-act="cancel">Bekor qilish</button><button class="btn" type="submit">Saqlash</button></div></form>`;
  $('#pf').scrollIntoView({ behavior: 'smooth', block: 'start' });
  // 3D/360° media faqat saqlangan mahsulotga qo'shiladi.
  if (window.MediaAdmin) {
    window.MediaAdmin.mount({ root: $('#formBox'), productId: p.dbId, api, toast, role: 'seller' });
  }
}
function readForm(f) {
  const specs = splitLines(f.specs.value).map((l) => { const i = l.indexOf(':'); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : null; }).filter(Boolean);
  const name = f.name.value, short = f.short.value, ben = splitLines(f.benefits.value);
  // AI yozgan ruscha matnlar: o'zbekcha matn o'zgarmagan bo'lsa saqlab qolinadi
  let ru = {}; try { ru = JSON.parse(f.dataset.ru || '{}'); } catch { ru = {}; }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const colorsUz = f.colors.value.split(',').map((x) => x.trim()).filter(Boolean);
  const colors = colorsUz.map((c) => { const hit = (ru.colors || []).find((x) => x.uz === c); return hit ? { uz: c, ru: hit.ru } : c; });
  return {
    name_uz: name, name_ru: ru.name_uz === name && ru.name_ru ? ru.name_ru : name,
    short_uz: short, short_ru: ru.short_uz === short && ru.short_ru ? ru.short_ru : short,
    benefits_uz: ben, benefits_ru: same(ru.benefits_uz, ben) && ru.benefits_ru ? ru.benefits_ru : ben,
    specs_uz: specs, specs_ru: same(ru.specs_uz, specs) && ru.specs_ru ? ru.specs_ru : specs,
    category: f.category.value, brand: f.brand.value, sku: f.sku.value, price: +f.price.value, old_price: +f.old_price.value || 0, stock: +f.stock.value,
    active: f.active.checked, colors, image: f.image.value,
    inst_enabled: f.inst_enabled.type === 'checkbox' ? f.inst_enabled.checked : String(f.inst_enabled.value) === '1',
    inst_percent: +f.inst_percent.value || 0, inst_months: +f.inst_months.value || 0, inst_note: f.inst_note.value,
  };
}
async function uploadImage(file) {
  if (file.size > 4 * 1024 * 1024) { toast('Rasm 4 MB dan katta', true); return null; }
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
  const d = await api('POST', '/api/seller/upload', { data });
  return { url: d.url, preview: d.imagePreview || ('data:' + (file.type || 'image/jpeg') + ';base64,' + data) };
}

/* ---------- Rasmni to'liq o'lchamda ko'rish (lightbox) ---------- */
function imgSrc() { return chat.imagePreview || chat.image || ''; }
function closeViewer() { const v = $('#imgViewer'); if (v) v.remove(); document.removeEventListener('keydown', viewerKey); document.body.style.overflow = ''; }
function viewerKey(e) { if (e.key === 'Escape') closeViewer(); }
function openViewer(url, caption) {
  if (!url) return; closeViewer();
  const v = document.createElement('div'); v.id = 'imgViewer'; v.className = 'imgviewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Rasm');
  v.innerHTML = `<div class="iv-box">
    <button class="iv-close" data-act="img-close" aria-label="Yopish">&times;</button>
    <img src="${esc(url)}" alt="${esc(caption || 'Mahsulot rasmi')}" data-viewer-img>
    <p class="iv-cap">${esc(caption || 'Mahsulot rasmi')}</p>
    <div class="iv-actions">
      <a class="btn ghost sm iv-open" href="${esc(url)}" target="_blank" rel="noopener">Yangi oynada ochish</a>
      <button class="btn sm" type="button" data-act="img-close">Yopish</button>
    </div>
  </div>`;
  document.body.appendChild(v);
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', viewerKey);
}
document.addEventListener('error', (e) => {
  const im = e.target; if (!im || im.tagName !== 'IMG') return;
  if (im.hasAttribute('data-viewer-img')) {
    im.style.display = 'none';
    const cap = im.nextElementSibling;
    if (cap) cap.textContent = 'Rasm yuklanmadi';
    return;
  }
  if (!im.closest('.pcard-img')) return;
  im.replaceWith(Object.assign(document.createElement('span'), { className: 'pcard-ph', textContent: 'Rasm yuklanmadi' }));
}, true);

document.addEventListener('load', (e) => { const im = e.target; if (im && im.tagName === 'IMG' && im.closest('#chatLog')) { const l = $('#chatLog'); if (l) l.scrollTop = l.scrollHeight; } }, true);

/* ---------- AI bilan mahsulot qo'shish (chat) ---------- */
const CHAT_HELLO = "Salom! Men mahsulot kartasini tayyorlashda yordam beraman. Mahsulot haqida yozing: nomi, brendi, narxi, omborda nechta borligi, ranglari, asosiy xususiyatlari. Rasm ham yuborishingiz mumkin. Qolganini o'zim tartibga solaman, siz ko'rib tasdiqlaysiz.";
const fmtMsg = (t) => esc(t).replace(/\n/g, '<br>');
function draftCard() {
  const d = chat.draft;
  if (!d) return '<p class="muted">Suhbatdan keyin mahsulot qoralamasi shu yerda paydo bo\'ladi. Siz tasdiqlamaguncha u sotuvga chiqmaydi.</p>';
  const catName = (cats.find((c) => c.slug === d.category) || { name: {} }).name.uz;
  const need = { name: 'nomi', category: 'kategoriya', price: 'narx', stock: 'ombordagi soni' };
  const row = (k, v) => `<tr><td class="muted">${k}</td><td>${v}</td></tr>`;
  const canFind = !!d.name_uz && !chat.imgBusy && !chat.busy;
  const src = imgSrc();
  const img = src
    ? `<img src="${esc(src)}" alt="${esc(d.name_uz)}" data-act="img-view" data-src="${esc(src)}" title="Kattalashtirib ko'rish">`
    : '<span class="pcard-ph">Rasm yo\'q — yuklang yoki AI topsin</span>';
  return `<article class="pcard"><div class="pcard-img">${img}${chat.imgBusy ? '<div class="pcard-busy">AI rasm qidirmoqda... <b id="imgSec">0</b> s</div>' : ''}${src && !chat.imgBusy ? '<button type="button" class="pcard-zoom" data-act="img-view" data-src="' + esc(src) + '" title="To\'liq ko\'rish">🔍</button>' : ''}</div>
      <div class="pcard-body"><h3 style="margin:0 0 2px">${esc(d.name_uz) || '<span class="muted">Nomi yo\'q</span>'}</h3>
      <p class="muted" style="margin:0 0 6px">${esc(d.brand)}${d.brand && catName ? ' · ' : ''}${esc(catName)}</p>
      <p class="pcard-price">${d.price ? money(d.price) + (d.old_price ? ` <s class="muted">${money(d.old_price)}</s>` : '') : '<span class="pill warn">narx kerak</span>'}</p></div>
      <div class="pcard-act"><div class="row"><label class="btn ghost sm" style="cursor:pointer">Rasm yuklash<input type="file" id="draftImg" accept="image/png,image/jpeg,image/webp" hidden></label>
        <button class="btn ghost sm" data-act="ai-image" ${canFind ? '' : 'disabled'}>${chat.imgBusy ? 'AI qidirmoqda...' : 'AI rasm topsin'}</button>
        ${imgSrc() ? `<button class="btn sm" data-act="img-view" data-src="${esc(imgSrc())}">Rasmni ko'rish</button><button class="btn danger sm" data-act="img-clear">Olib tashlash</button>` : ''}</div>
      <p class="muted" style="margin:6px 0 0;font-size:.82rem">${chat.imageSource ? `Rasm manbasi: <b>${esc(chat.imageSource)}</b>. ` : ''}${chat.image ? 'Bu rasm mahsulot kartasida turadi va tasdiqlagach sotuvga chiqadi. ' : 'Rasm yuklang yoki AI 12 soniyada internetdan topsin. '}AI topgan rasm huquqi sizga tegishli ekanini tekshiring.</p>
      ${chat.imgNote ? `<p class="err" style="margin:6px 0 0;font-size:.82rem">Topilmadi: ${esc(chat.imgNote)}</p>` : ''}</div></article>
    <h4 style="margin:12px 0 2px">Qisqa tavsif</h4>
    <p class="muted" style="margin:0 0 8px">${esc(d.short_uz) || '—'}</p>
    <table class="tbl"><tbody>
      ${row('Kategoriya', esc(catName) || '<span class="pill warn">tanlanmagan</span>')}
      ${row('Brend', esc(d.brand) || '—')}
      ${row('Narx', d.price ? money(d.price) + (d.old_price ? ` <s class="muted">${money(d.old_price)}</s>` : '') : '<span class="pill warn">kerak</span>')}
      ${row('Omborda', d.stock === null || d.stock === undefined ? '<span class="pill warn">kerak</span>' : d.stock + ' dona')}
      ${d.colors.length ? row('Ranglar', esc(d.colors.map((c) => c.uz).join(', '))) : ''}
    </tbody></table>
    ${d.benefits_uz.length ? `<p style="margin:10px 0 2px"><b>Afzalliklari</b></p><ul style="margin:0;padding-left:18px">${d.benefits_uz.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${d.specs_uz.length ? `<p style="margin:10px 0 2px"><b>Xususiyatlari</b></p><table class="tbl"><tbody>${d.specs_uz.map((x) => row(esc(x[0]), esc(x[1]))).join('')}</tbody></table>` : ''}
    ${chat.missing.length ? `<p class="muted" style="margin-top:10px">Tasdiqlash uchun yetishmaydi: <b>${chat.missing.map((k) => need[k]).join(', ')}</b></p>` : ''}
    <div class="row" style="margin-top:12px"><button class="btn" data-act="ai-confirm" ${chat.missing.length || chat.busy ? 'disabled' : ''}>Tasdiqlash va sotuvga chiqarish</button>
      <button class="btn ghost" data-act="ai-edit">Formada tahrirlash</button></div>`;
}
function renderChat() {
  const log = $('#chatLog'); if (!log) return;
  const all = [{ role: 'assistant', text: CHAT_HELLO }, ...chat.msgs];
  log.innerHTML = all.map((m) => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">${fmtMsg(m.text)}${m.preview ? `<br><img class="preview" src="${esc(m.preview)}" alt="Rasm" data-act="img-view" data-src="${esc(m.preview)}" title="Kattalashtirib ko'rish" style="max-width:180px;max-height:180px;margin-top:6px;cursor:zoom-in">` : m.img ? '<br><span class="pill">Rasm yuborildi</span>' : ''}</div>`).join('')
    + (chat.busy ? '<div class="msg ai muted">AI yozmoqda...</div>' : '');
  log.scrollTop = log.scrollHeight;
  $('#draftBox').innerHTML = draftCard();
  const send = $('#chatSend'); if (send) send.disabled = chat.busy;
  $('#chatImgName').innerHTML = chat.pending ? `<img src="${esc(chat.pending.preview)}" alt="" style="height:36px;vertical-align:middle;border-radius:4px;margin-right:6px">${esc(chat.pending.name)}` : '';
}
async function aiTab(m) {
  m.innerHTML = `<div class="row"><h1 class="sp">AI bilan mahsulot qo'shish</h1><button class="btn ghost sm" data-act="ai-reset">Boshidan boshlash</button></div>
    <p class="muted" style="margin:6px 0 12px">AI yordamchi bilan chatda gaplashing: u mahsulot kartasini tayyorlab, sizga ko'rsatadi. Siz tasdiqlasangizgina mahsulot sotuvga chiqadi.</p>
    <div class="aiwrap"><div class="panel"><div id="chatLog" class="chatlog" aria-live="polite"></div>
      <form id="chatForm" class="chatform"><textarea id="chatText" rows="2" maxlength="2000" placeholder="Masalan: Samsung A25 telefon, 3 200 000 so'm, omborda 10 ta, qora va ko'k rangda"></textarea>
        <div class="row"><label class="btn ghost sm" style="cursor:pointer">Rasm biriktirish<input type="file" id="chatImg" accept="image/png,image/jpeg,image/webp" hidden></label><span class="muted sp" id="chatImgName"></span>
        <button class="btn" type="submit" id="chatSend">Yuborish</button></div></form></div>
      <div class="panel"><h2 style="margin-top:0">Mahsulot qoralamasi</h2><div id="draftBox"></div></div></div>`;
  renderChat();
}
async function chatSend() {
  const ta = $('#chatText'); let text = ta.value.trim();
  if (chat.busy || (!text && !chat.pending)) return;
  if (!text) text = "Mana mahsulot rasmi.";
  const img = chat.pending; chat.pending = null; ta.value = '';
  chat.msgs.push({ role: 'user', text, img: !!img, preview: img ? img.preview : '' }); chat.busy = true;
  if (img && !chat.image) { chat.imagePreview = img.preview; chat.image = img.preview; } // darhol ko'rinadi; server URL keyin keladi
  renderChat();
  try {
    const d = await api('POST', '/api/seller/ai-chat', { messages: chat.msgs.map((x) => ({ role: x.role, text: x.text })), draft: chat.draft, image: img ? { data: img.data } : undefined }, 60000);
    const show = d.imagePreview || d.imageUrl || '';
    chat.msgs.push({ role: 'assistant', text: d.reply, preview: show });
    if (d.draft) chat.draft = d.draft;
    chat.missing = d.missing || [];
    if (d.imageUrl || d.imagePreview) {
      chat.image = d.imageUrl || chat.image;
      chat.imagePreview = d.imagePreview || (d.imageUrl ? '' : chat.imagePreview);
      chat.imageSource = d.imageSource || '';
      chat.imgNote = '';
      setTimeout(() => openViewer(show || chat.image, (chat.draft && chat.draft.name_uz) || 'Mahsulot rasmi'), 0);
    } else if (d.imageNote) chat.imgNote = d.imageNote;
  } catch (e) { chat.msgs.pop(); ta.value = text; chat.pending = img; if (img && chat.image === img.preview) chat.image = ''; fail(e); }
  chat.busy = false; renderChat();
}
function draftToProduct() {
  const d = chat.draft;
  return { name: { uz: d.name_uz, ru: d.name_ru }, short: { uz: d.short_uz, ru: d.short_ru }, benefits: { uz: d.benefits_uz }, specs: { uz: d.specs_uz },
    colors: d.colors, cat: d.category || (cats[0] && cats[0].slug), brand: d.brand, sku: d.sku, price: d.price || '', old: d.old_price || 0, stock: d.stock ?? '',
    image: chat.image, active: 1, installment: {}, ruStash: { name_uz: d.name_uz, name_ru: d.name_ru, short_uz: d.short_uz, short_ru: d.short_ru, benefits_uz: d.benefits_uz, benefits_ru: d.benefits_ru, specs_uz: d.specs_uz, specs_ru: d.specs_ru, colors: d.colors } };
}
function resetChat() { Object.assign(chat, { msgs: [], draft: null, image: '', imagePreview: '', imageSource: '', imgNote: '', imgBusy: false, pending: null, busy: false, missing: [] }); }

async function orders(m) {
  const rows = await api('GET', '/api/seller/orders');
  m.innerHTML = `<h1>Buyurtmalar</h1><p class="muted" style="margin:6px 0 12px">Faqat sizning mahsulotlaringiz kiritilgan buyurtmalar. Mahsulotingiz sotilgan buyurtma holatini shu yerdan yangilashingiz mumkin — o'zgarish admin panelda ham darhol ko'rinadi.</p>
    ${rows.map((o) => {
      const i = NEXT.indexOf(o.status);
      const nexts = o.status === 'CANCELLED' ? [] : NEXT.slice(i + 1);
      return `<div class="panel"><div class="row"><b class="sp">${esc(o.number)}</b><span class="pill ${o.status === 'CANCELLED' ? 'bad' : ['READY', 'DELIVERED'].includes(o.status) ? 'ok' : ''}">${ST[o.status] || o.status}</span><span class="pill ${o.paymentStatus === 'PAID' ? 'ok' : 'warn'}">${PAY[o.paymentStatus] || o.paymentStatus}</span>${o.paymentMethod === 'installment' ? '<span class="pill">Bo\'lib to\'lash</span>' : ''}</div>
      <p class="muted">${when(o.createdAt)}</p>
      <table class="tbl"><tbody>${o.items.map((i) => `<tr><td>${esc(i.name)}${i.color ? ` (${esc(i.color)})` : ''}</td><td>${i.qty} x ${money(i.price)}</td></tr>`).join('')}</tbody></table>
      <p><b>Jami (sizning mahsulotlaringiz): ${money(o.total)}</b></p>
      ${o.installment ? `<p class="muted">Bo'lib to'lash: ${o.installment.months} oy × ${money(o.installment.monthly)} (jami buyurtma: ${money(o.installment.total)})</p>` : ''}
      <p>${esc(o.customer)}, <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br>${esc(o.region)}, ${esc(o.address)}${o.comment ? `<br><span class="muted">Izoh: ${esc(o.comment)}</span>` : ''}</p>
      ${nexts.length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><span class="muted">Holatni yangilash:</span>${nexts.map((s) => `<button class="btn ghost sm" data-act="order-status" data-n="${esc(o.number)}" data-s="${s}">${ST[s]}</button>`).join('')}</div>` : ''}
      ${o.statusUpdatedBy ? `<p class="muted" style="margin:6px 0 0;font-size:.82rem">Holat oxirgi marta ${when(o.statusUpdatedAt)} da <b>${esc(o.statusUpdatedBy)}</b> (${o.statusUpdatedRole === 'seller' ? 'savdogar' : 'admin'}) tomonidan yangilangan.</p>` : ''}</div>`;
    }).join('') || '<div class="panel"><p class="muted">Hozircha buyurtma yo\'q.</p></div>'}`;
}

/* ---------- hisobotlar: 1 kunlik / 1 haftalik / 1 oylik + kirim-chiqim + Telegram ---------- */
const MOV_BADGE = {
  in: ['ok', '📥 Kirim (olindi)'],
  adjust: ['warn', '📉 Chiqim (ombor)'],
  expense: ['bad', '💸 Xarajat'],
  sale: ['ok', '📤 Sotildi'],
  cancel: ['bad', '↩️ Bekor'],
};
async function reports(m) {
  repData = await api('GET', '/api/seller/reports?period=' + encodeURIComponent(repPeriod));
  const r = repData.report;
  const s = repData.summaries;
  const t = repData.telegram || {};
  tgState = t;
  const prods = repData.products || [];
  const pCard = (key, title) => {
    const x = s[key];
    return `<button type="button" class="rep-pcard ${repPeriod === key ? 'is-on' : ''}" data-act="rep-period" data-p="${key}" aria-pressed="${repPeriod === key}">
      <div class="rep-pcard__top"><span>${title}</span><span>${x.ordersTotal} buyurtma</span></div>
      <div class="rep-pcard__nums">
        <div><span>Kirim (to'langan)</span><b>${money(x.incomePaid)}</b></div>
        <div><span>Chiqim</span><b>${money(x.outflowTotal)}</b></div>
        <div><span>Olingan qurilma</span><b>+${x.devicesIn} dona</b></div>
        <div><span>Sotilgan qurilma</span><b>-${x.devicesSold} dona</b></div>
      </div>
    </button>`;
  };
  const tgBadge = !t.username ? '<span class="pill warn">Username kiritilmagan</span>'
    : t.linked ? '<span class="pill ok">Bot ulangan</span>' : '<span class="pill warn">Botga /start bosing</span>';

  m.innerHTML = `<div class="row" style="margin-bottom:10px">
      <h1 class="sp">Hisobotlar</h1>
      <button type="button" class="btn ${repPeriod === 'day' ? '' : 'ghost'} sm" data-act="rep-period" data-p="day">1 kunlik</button>
      <button type="button" class="btn ${repPeriod === 'week' ? '' : 'ghost'} sm" data-act="rep-period" data-p="week">1 haftalik</button>
      <button type="button" class="btn ${repPeriod === 'month' ? '' : 'ghost'} sm" data-act="rep-period" data-p="month">1 oylik</button>
      <button type="button" class="btn ghost sm" data-act="rep-tg" ${t.linked ? '' : 'title="Avval Telegram botga /start bosing"'}>📲 Telegramga yuborish</button>
    </div>

    <div class="rep-periods">
      ${pCard('day', '1 kunlik (bugun)')}
      ${pCard('week', '1 haftalik (7 kun)')}
      ${pCard('month', '1 oylik (30 kun)')}
    </div>

    <div class="grid4" style="margin-bottom:16px">
      <div class="stat ok"><span class="muted">Kirim (to'langan)</span><b>${money(r.incomePaid)}</b><small>Kutilayotgan: ${money(r.incomePending)} · Jami savdo: ${money(r.incomeTotal)}</small></div>
      <div class="stat bad"><span class="muted">Chiqim (jami)</span><b>${money(r.outflowTotal)}</b><small>Xarid: ${money(r.purchaseCost)} · Xarajat: ${money(r.expenseCost)} · Qaytarish: ${money(r.refundAmount)}</small></div>
      <div class="stat ${r.netIncome >= 0 ? 'ok' : 'bad'}"><span class="muted">Sof natija (kirim − chiqim)</span><b>${money(r.netIncome)}</b><small>Bekor qilingan buyurtma: ${money(r.cancelledAmount)}</small></div>
      <div class="stat"><span class="muted">Olingan qurilmalar (kirim)</span><b>+${r.devicesIn} dona</b><small>Omborga qo'shilgan qurilmalar soni</small></div>
      <div class="stat"><span class="muted">Sotilgan qurilmalar (chiqim)</span><b>${r.devicesSold} dona</b><small>Bekor qilingan: ${r.devicesCancelled} dona${r.devicesAdjusted ? ` · Hisobdan: ${r.devicesAdjusted} dona` : ''}</small></div>
      <div class="stat"><span class="muted">Hozir omborda qolgan</span><b>${r.inventory.totalStock} dona</b><small>${r.inventory.activeProducts} faol mahsulot · Qiymati: ${money(r.inventory.stockValue)}</small></div>
      <div class="stat"><span class="muted">Buyurtmalar (${esc(r.short)})</span><b>${r.ordersTotal} ta</b><small>✅ ${r.ordersPaid} to'langan · ⏳ ${r.ordersPending} kutilmoqda · ❌ ${r.ordersCancelled} bekor</small></div>
      <div class="stat"><span class="muted">To'lov turlari bo'yicha</span><b>${r.byMethod.online.orders + r.byMethod.cod.orders + r.byMethod.installment.orders} ta</b><small>Onlayn: ${r.byMethod.online.orders} · Kuryerga: ${r.byMethod.cod.orders} · Bo'lib: ${r.byMethod.installment.orders}</small></div>
    </div>

    <div class="rep-grid2">
      <form class="panel" id="movForm">
        <h2>Kirim / chiqim kiritish</h2>
        <div class="form">
          <label>Amal turi
            <select name="kind" id="movKind">
              <option value="in">📥 Qurilma olindi (omborga kirim)</option>
              <option value="adjust">📉 Qurilma chiqimi (ombordan ayirish)</option>
              <option value="expense">💸 Xarajat / pul chiqimi</option>
            </select>
          </label>
          <label id="movProdWrap">Mahsulot
            <select name="productId">
              ${prods.length ? prods.map((p) => `<option value="${p.id}">${esc(p.name_uz)} (${p.stock} ta)</option>`).join('') : '<option value="">Avval mahsulot qo\'shing</option>'}
            </select>
          </label>
          <label id="movQtyWrap">Soni (dona)<input name="qty" type="number" min="1" max="100000" value="1"></label>
          <label id="movUnitWrap">1 dona xarid narxi (ixtiyoriy, so'm)<input name="unitPrice" type="number" min="0" step="1000" placeholder="0"></label>
          <label id="movAmtWrap" hidden>Chiqim summasi, so'm<input name="amount" type="number" min="1" step="1000" placeholder="50000"></label>
          <label class="wide">Izoh<input name="note" maxlength="200" placeholder="Masalan: Yetkazib beruvchidan olindi / Reklama xarajati"></label>
        </div>
        <div class="row end" style="margin-top:12px"><span class="err sp" id="movErr" role="alert"></span><button class="btn sm" type="submit">Saqlash</button></div>
      </form>

      <form class="panel" id="repTgForm">
        <div class="row" style="margin-bottom:8px"><h2 class="sp" style="margin:0">Telegram bot hisobotlari</h2>${tgBadge}</div>
        <p class="muted" style="margin:0 0 10px">Telegram username'ingizni kiriting va botga <b>/start</b> bosing: kunlik, haftalik va oylik hisobotlar hamda kam qoldiq xabarlari Telegram akkauntingizga boradi. Botda <code>/hisobot</code> buyrug'i ham ishlaydi.</p>
        <div class="form">
          <label>Telegram username<input name="telegram" value="${esc(t.username ? '@' + t.username : '')}" placeholder="@telegram_username" maxlength="40"></label>
          <label class="chk" style="align-self:end;padding-bottom:8px"><input type="checkbox" name="reportsAuto" ${t.reportsAuto !== false ? 'checked' : ''}>Avtomatik kunlik / haftalik / oylik hisobot yuborish</label>
        </div>
        <div class="row" style="margin-top:10px;gap:8px">
          <button class="btn sm" type="submit">Saqlash</button>
          ${t.botLink ? `<a class="btn ghost sm" href="${esc(t.botLink)}" target="_blank" rel="noopener">Botni ochish (@${esc(t.bot)})</a>` : ''}
          <span class="err sp" id="repTgErr" role="alert"></span>
        </div>
      </form>
    </div>

    <div class="rep-grid2">
      <div class="panel scroll">
        <h2>Eng ko'p sotilgan mahsulotlar (${esc(r.short)})</h2>
        ${r.topProducts.length ? `<table class="tbl"><thead><tr><th>Mahsulot</th><th>Sotildi</th><th>Summa</th></tr></thead><tbody>
          ${r.topProducts.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${p.qty} dona</td><td>${money(p.amount)}</td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">Tanlangan davrda hali sotuv bo\'lmagan.</p>'}
      </div>

      <div class="panel scroll">
        <h2>Kam qolgan mahsulotlar (&lt; 5 dona)</h2>
        ${r.lowStock.length ? `<table class="tbl"><thead><tr><th>Mahsulot</th><th>Qoldiq</th><th>Narxi</th></tr></thead><tbody>
          ${r.lowStock.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td><span class="pill ${p.stock === 0 ? 'bad' : 'warn'}">${p.stock} ta</span></td><td>${money(p.price)}</td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">Barcha mahsulotlar omborda yetarli.</p>'}
      </div>
    </div>

    <div class="panel scroll">
      <h2>Kirim-chiqim harakatlari (${esc(r.short)})</h2>
      ${r.movements.length ? `<table class="tbl"><thead><tr><th>Sana</th><th>Turi</th><th>Mahsulot</th><th>Soni</th><th>Summa</th><th>Izoh</th></tr></thead><tbody>
        ${r.movements.map((mv) => {
          const [tone, lbl] = MOV_BADGE[mv.kind] || ['', mv.kind];
          return `<tr><td>${when(mv.createdAt)}</td><td><span class="pill ${tone}">${lbl}</span></td><td>${esc(mv.productName) || '<span class="muted">—</span>'}</td><td>${mv.qty ? `${mv.kind === 'in' ? '+' : '-'}${mv.qty} dona` : '—'}</td><td>${mv.amount ? money(mv.amount) : '—'}</td><td>${esc(mv.note) || '<span class="muted">—</span>'}</td></tr>`;
        }).join('')}
      </tbody></table>` : '<p class="muted">Tanlangan davrda kirim-chiqim yozuvlari yo\'q. Mahsulot qo\'shilganda yoki yuqoridagi formadan kiritilganda shu yerda ko\'rinadi.</p>'}
    </div>`;
  syncMovFields();
}
function syncMovFields() {
  const k = $('#movKind'); if (!k) return;
  const exp = k.value === 'expense';
  const isIn = k.value === 'in';
  if ($('#movQtyWrap')) $('#movQtyWrap').hidden = exp;
  if ($('#movUnitWrap')) $('#movUnitWrap').hidden = !isIn;
  if ($('#movAmtWrap')) $('#movAmtWrap').hidden = !exp;
  if ($('#movProdWrap')) $('#movProdWrap').hidden = exp;
}

document.addEventListener('click', async (e) => {
  // Akkount menyusi: tashqariga bosilsa yopiladi
  const acc = e.target.closest('.acc');
  if (!acc) document.querySelectorAll('.acc-menu').forEach((m) => { m.hidden = true; const btn = m.parentElement && m.parentElement.querySelector('.acc-btn'); if (btn) btn.setAttribute('aria-expanded', 'false'); });
  const t = e.target.closest('[data-tab]'); if (t) return go(t.dataset.tab);
  if (e.target.id === 'imgViewer') return closeViewer();
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'acc-toggle') {
    const menu = b.parentElement && b.parentElement.querySelector('.acc-menu');
    if (!menu) return;
    const open = menu.hidden;
    document.querySelectorAll('.acc-menu').forEach((m) => { m.hidden = true; });
    menu.hidden = !open;
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    return;
  }
  if (a === 'img-view') return openViewer(b.dataset.src, chat.draft && chat.draft.name_uz);
  if (a === 'img-close') return closeViewer();
  try {
    if (a === 'logout') { await api('POST', '/api/auth/logout').catch(() => {}); location.href = '/'; }
    else if (a === 'new') form(null);
    else if (a === 'img-clear') { chat.image = ''; chat.imagePreview = ''; chat.imageSource = ''; renderChat(); }
    else if (a === 'ai-image') {
      if (!chat.draft || !chat.draft.name_uz || chat.imgBusy) return;
      chat.imgBusy = true; renderChat();
      const t0 = Date.now(); const tick = setInterval(() => { const el = $('#imgSec'); if (el) el.textContent = Math.min(22, Math.floor((Date.now() - t0) / 1000)); }, 250);
      try {
        const d = await api('POST', '/api/seller/ai-image', { name: chat.draft.name_uz, brand: chat.draft.brand }, 22000);
        chat.image = d.imageUrl;
        chat.imagePreview = d.imagePreview || '';
        chat.imageSource = d.source || '';
        chat.imgNote = '';
        const show = chat.imagePreview || chat.image;
        chat.msgs.push({ role: 'assistant', text: `🖼 Rasmni topdim${d.source ? ` (${d.source})` : ''}. U mahsulot kartasida turibdi.`, preview: show });
        toast("AI rasm topdi. Ko'rib chiqing");
        openViewer(show, chat.draft.name_uz);
      }
      catch (er) { chat.imgNote = er.detail || ''; throw er; }
      finally { clearInterval(tick); chat.imgBusy = false; renderChat(); }
    }
    else if (a === 'ai-reset') { if (!chat.msgs.length || confirm("Suhbat va qoralama o'chadi. Davom etasizmi?")) { resetChat(); renderChat(); } }
    else if (a === 'ai-edit') {
      const p = draftToProduct();
      // Rasm data: bo'lsa serverga yuklaymiz, aks holda forma uni rad etadi va rasm do'konda ko'rinmaydi
      if (p.image && p.image.startsWith('data:')) {
        const m = p.image.match(/^data:([^;]+);base64,(.+)$/);
        if (m) { const up = await api('POST', '/api/seller/upload', { data: m[2] }); chat.image = up.url; p.image = up.url; } else p.image = '';
      }
      await go('products'); form(p);
    }
    else if (a === 'ai-confirm') {
      const d = chat.draft; if (!d || chat.missing.length) return;
      b.disabled = true;
      const ru = (x, y) => (Array.isArray(x) && x.length ? x : y);
      let imageUrl = chat.image || chat.imagePreview || '';
      // data: URL bo'lsa avval serverga yuklash (aks holda validatsiya rad etadi)
      if (imageUrl.startsWith('data:')) {
        const m = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (m) {
          const up = await api('POST', '/api/seller/upload', { data: m[2] });
          imageUrl = up.url; chat.image = imageUrl;
        } else imageUrl = '';
      }
      if (imageUrl && !/^\/(uploads|images)\//.test(imageUrl)) imageUrl = '';
      const saved = await api('POST', '/api/seller/products', { ...d, benefits_ru: ru(d.benefits_ru, d.benefits_uz), specs_ru: ru(d.specs_ru, d.specs_uz), image: imageUrl, active: true });
      // Rasm do'kon katalogida (haridorlar ko'radigan joyda) ham chiqishi uchun serverda saqlanganini tekshiramiz
      toast(imageUrl && !(saved && saved.image) ? "Mahsulot sotuvga chiqdi, lekin rasm saqlanmadi: «Tahrirlash» orqali rasm yuklang" : (imageUrl ? "Mahsulot rasmi bilan sotuvga chiqdi (do'konda ko'rinadi)" : 'Mahsulot tasdiqlandi va sotuvga chiqdi'));
      resetChat(); go('products');
    }
    else if (a === 'edit') form(list.find((p) => p.dbId === +b.dataset.id));
    else if (a === 'cancel') $('#formBox').innerHTML = '';
    else if (a === 'del') {
      if (!confirm("Mahsulotni o'chirasizmi?")) return;
      const d = await api('DELETE', '/api/seller/products/' + b.dataset.id);
      toast(d.archived ? 'Buyurtmalarda bor, shuning uchun arxivlandi' : "O'chirildi"); go('products');
    }
    else if (a === 'order-status') {
      b.disabled = true;
      try {
        const d = await api('PATCH', '/api/seller/orders/' + encodeURIComponent(b.dataset.n), { status: b.dataset.s });
        toast('Holat yangilandi: ' + (ST[d.status] || d.status));
        await orders($('#main'));
      } finally { b.disabled = false; }
    }
    else if (a === 'rep-period') { repPeriod = b.dataset.p || 'day'; await reports($('#main')); }
    else if (a === 'rep-tg') {
      b.disabled = true;
      try {
        await api('POST', '/api/seller/reports/telegram', { period: repPeriod });
        toast('Hisobot Telegram akkauntingizga yuborildi');
      } finally { b.disabled = false; }
    }
  } catch (er) { fail(er); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'chatForm') return chatSend();
  if (f.id === 'tgForm') {
    try { await api('PUT', '/api/seller/telegram', { telegram: f.telegram.value }); toast('Telegram saqlandi'); await tgPanel(); }
    catch (er) { $('#tgErr').textContent = er.code === 'validation' ? "Username noto'g'ri (5-32 ta harf, raqam yoki _)" : 'Xatolik'; }
    return;
  }
  if (f.id === 'repTgForm') {
    $('#repTgErr').textContent = '';
    try {
      await api('PUT', '/api/seller/telegram', { telegram: f.telegram.value, reportsAuto: f.reportsAuto.checked });
      toast('Telegram hisobot sozlamasi saqlandi');
      await reports($('#main'));
    } catch (er) { $('#repTgErr').textContent = er.code === 'validation' ? "Username noto'g'ri (5-32 ta harf, raqam yoki _)" : 'Xatolik'; }
    return;
  }
  if (f.id === 'movForm') {
    $('#movErr').textContent = '';
    try {
      const kind = f.kind.value;
      const body = {
        kind,
        productId: f.productId ? +f.productId.value : 0,
        qty: f.qty ? +f.qty.value : 0,
        unitPrice: f.unitPrice && f.unitPrice.value !== '' ? +f.unitPrice.value : 0,
        amount: f.amount && f.amount.value !== '' ? +f.amount.value : 0,
        note: f.note.value,
      };
      await api('POST', '/api/seller/reports/movement', body);
      toast('Kirim-chiqim saqlandi');
      await reports($('#main'));
    } catch (er) {
      $('#movErr').textContent = er.code === 'stock' ? ERR.stock : er.code === 'validation' ? "Maydonlarni to'g'ri to'ldiring (xarajatda izoh majburiy)" : 'Xatolik';
    }
    return;
  }
  if (f.id !== 'pf') return;
  try {
    const body = readForm(f);
    if (f.dataset.id) await api('PUT', '/api/seller/products/' + f.dataset.id, body); else await api('POST', '/api/seller/products', body);
    toast('Saqlandi'); go('products');
  } catch (er) { $('#pfErr').textContent = ERR[er.code] || 'Xatolik'; fail(er); }
});
document.addEventListener('keydown', (e) => { if (e.target.id === 'chatText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); chatSend(); } });
document.addEventListener('change', async (e) => {
  if (e.target.id === 'movKind') { syncMovFields(); return; }
  if (e.target.id === 'draftImg') {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try { const up = await uploadImage(file); if (up) { chat.image = up.url; chat.imagePreview = up.preview || ''; chat.imageSource = ''; renderChat(); openViewer(up.preview || up.url, 'Yuklangan rasm'); toast('Rasm yuklandi'); } } catch (er) { fail(er); }
    return;
  }
  if (e.target.id === 'chatImg') {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast('Rasm 4 MB dan katta', true);
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
    chat.pending = { data, name: file.name, preview: `data:${file.type || 'image/png'};base64,${data}` }; return renderChat();
  }
  if (e.target.id !== 'imgFile' || !e.target.files[0]) return;
  try { const up = await uploadImage(e.target.files[0]); if (up) { const url = up.url, show = up.preview || up.url; $('#pf').image.value = url; $('#imgPrev').innerHTML = `<img class="preview" src="${esc(show)}" alt="" data-act="img-view" data-src="${esc(show)}" style="cursor:zoom-in" title="Kattalashtirish"> <button class="btn sm" type="button" data-act="img-view" data-src="${esc(show)}">🔍 Rasmni ko'rish</button>`; openViewer(show, 'Yuklangan rasm'); toast('Rasm yuklandi — to\'liq ko\'rish ochildi'); } }
  catch (er) { fail(er); }
});

(async function boot() {
  try {
    const d = await api('GET', '/api/me'); me = d.user;
    if (me.role !== 'seller') { location.href = '/'; return; }
    cats = (await (await fetch('/api/config')).json()).categories;
    go('products');
  } catch (e) { /* api() ichida yo'naltirildi */ }
})();
