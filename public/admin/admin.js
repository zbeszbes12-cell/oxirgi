'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const when = (t) => (t ? new Date(t).toLocaleString('uz-UZ', { dateStyle: 'short', timeStyle: 'short' }) : '');
const ICONS = ['phone', 'plug', 'headphones', 'watch', 'house', 'mouse', 'gamepad', 'cam', 'battery', 'grid'];
const ST = { NEW: 'Yangi', CONFIRMED: 'Tasdiqlangan', PACKED: 'Tayyor', SHIPPED: "Yo'lda", READY: 'Olib ketish mumkin', DELIVERED: 'Yetkazildi', CANCELLED: 'Bekor qilingan' };
const PAY = { PENDING: 'Kutilmoqda', PAID: "To'langan", FAILED: 'Muvaffaqiyatsiz', REFUNDED: 'Qaytarilgan', REFUND_DUE: 'Pulni qaytarish kerak' };
const NEXT = ['NEW', 'CONFIRMED', 'PACKED', 'SHIPPED', 'READY', 'DELIVERED'];
const PM = { payme: 'Payme', click: 'Click', uzum: 'Uzum Bank', humo: 'Humo', paynet: 'Paynet', bank: 'Bank ilovasi', card: "Onlayn to'lov", cod: "Kelganda to'lash", installment: "Bo'lib to'lash", alif: 'Alif (0)' };
const payText = (o) => (o.payment_status === 'PENDING' && o.payment_method === 'cod'
  ? "Kuryerga to'lanadi" : o.payment_status === 'PENDING' && o.payment_method === 'installment'
  ? `Bo'lib to'lash${o.inst_months ? ` (${o.inst_months} oy)` : ''}` : PAY[o.payment_status] || o.payment_status);
const ERR = { bad_credentials: "Email yoki parol noto'g'ri", phone_taken: 'Bu telefon raqami allaqachon ro\'yxatda', rate_limited: "Juda ko'p urinish. Birozdan keyin qayta urining", validation: "Maydonlarni tekshiring (nom, narx, qoldiq to'g'ri bo'lishi kerak)", exists: 'Bunday nom allaqachon bor', category_not_empty: "Kategoriyada mahsulot bor, avval ularni ko'chiring", bad_file_type: 'Faqat PNG, JPG yoki WEBP rasm', bad_file: 'Fayl bo\'sh yoki 4 MB dan katta', bad_card: "Karta raqami 16-19 xonali, karta egasi ismi to'g'ri bo'lishi kerak", bad_transition: "Bu holatga o'tib bo'lmaydi", unauthorized: 'Qayta kiring' };

let state = { tab: 'dashboard', cats: [], me: null, view: null };
let toastT;
function toast(msg, bad) {
  const el = $('#toast'); el.textContent = msg; el.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => (el.className = 'toast'), 2600);
}
function csrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)tq_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
async function ensureCsrf() {
  if (csrfToken()) return csrfToken();
  try {
    const r = await fetch('/api/csrf', { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    return d.token || csrfToken();
  } catch { return csrfToken(); }
}
async function api(method, url, body) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && method !== 'HEAD') {
    const t = await ensureCsrf();
    if (t) headers['X-CSRF-Token'] = t;
  }
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/api/admin/login') { state.me = null; renderLogin(); throw Object.assign(new Error('unauthorized'), { code: 'unauthorized', handled: true }); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'xato'), { code: d.error });
  return d;
}
const fail = (e) => { if (!e.handled) toast(ERR[e.code] || 'Xatolik yuz berdi. Qayta urinib ko\'ring', true); };

/* Rasmni to'liq o'lchamda ko'rish */
function closeViewer() { const v = $('#imgViewer'); if (v) v.remove(); document.removeEventListener('keydown', viewerKey); document.body.style.overflow = ''; }
function viewerKey(e) { if (e.key === 'Escape') closeViewer(); }
function openViewer(url, caption) {
  if (!url) return; closeViewer();
  const v = document.createElement('div'); v.id = 'imgViewer'; v.className = 'imgviewer'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
  v.innerHTML = `<div class="iv-box"><button class="iv-close" data-act="img-close" aria-label="Yopish">&times;</button>
    <img src="${esc(url)}" alt="${esc(caption || 'Mahsulot rasmi')}">
    <p class="iv-cap">${esc(caption || 'Mahsulot rasmi')}</p>
    <div class="iv-actions"><a class="btn ghost sm iv-open" href="${esc(url)}" target="_blank" rel="noopener">Yangi oynada ochish</a>
    <button class="btn sm" type="button" data-act="img-close">Yopish</button></div></div>`;
  document.body.appendChild(v); document.body.style.overflow = 'hidden'; document.addEventListener('keydown', viewerKey);
}

/* ---------- kirish ---------- */
function renderLogin() {
  $('#root').innerHTML = `<form class="panel login" id="loginForm"><h1>Texnoqurilma admin</h1>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Parol<input name="password" type="password" autocomplete="current-password" required></label>
    <label id="totpWrap" hidden>2FA kod (Google Authenticator)<input name="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 xonali kod"></label>
    <div class="err" id="loginErr" role="alert"></div><button class="btn" type="submit">Kirish</button></form>`;
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const d = await api('POST', '/api/admin/login', { email: f.email.value, password: f.password.value, totp: f.totp.value });
      if (d.needTotp) {
        $('#totpWrap').hidden = false;
        f.totp.focus();
        $('#loginErr').textContent = '2FA kodini kiriting';
        return;
      }
      state.me = true; await boot();
    } catch (er) {
      $('#loginErr').textContent = er.code === 'bad_totp' ? '2FA kod noto\'g\'ri' : (ERR[er.code] || 'Xatolik');
    }
  });
}

/* ---------- qobiq ---------- */
const TABS = [['dashboard', 'Boshqaruv'], ['orders', 'Buyurtmalar'], ['cards', 'Kartalar'], ['products', 'Mahsulotlar'], ['categories', 'Kategoriyalar'], ['users', 'Foydalanuvchilar'], ['promos', 'Promokodlar'], ['pages', 'Sahifalar'], ['settings', 'Sozlamalar']];
function shell() {
  $('#root').innerHTML = `<div class="bar"><b>Texnoqurilma</b><nav aria-label="Bo'limlar">${TABS.map(([k, n]) => `<button data-tab="${k}" ${state.tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav>
    <div class="acc">
      <button type="button" class="acc-btn" data-act="acc-toggle" aria-haspopup="menu" aria-expanded="false" title="Administrator">
        <span class="acc-avatar" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
        </span>
        <span class="acc-pulse" aria-hidden="true"></span>
      </button>
      <div class="acc-menu" role="menu" hidden>
        <div class="acc-head">
          <span class="acc-head__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          </span>
          <span class="acc-head__text">
            <span class="acc-head__name">Administrator</span>
            <span class="acc-head__role">root · online</span>
          </span>
        </div>
        <button type="button" class="acc-item acc-out" role="menuitem" data-act="logout">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Chiqish
        </button>
      </div>
    </div>
  </div><main id="main"></main>`;
}
async function go(tab) {
  state.tab = tab; state.view = null; shell();
  const m = $('#main'); m.innerHTML = '<p class="boot">Yuklanmoqda</p>';
  try { await ({ dashboard, orders, cards, products, categories, users, promos, pages, settings }[tab])(m); } catch (e) { fail(e); }
}

/* ---------- boshqaruv ---------- */
async function dashboard(m) {
  const d = await api('GET', '/api/admin/dashboard');
  m.innerHTML = `<h1>Boshqaruv</h1><div class="grid4" style="margin:12px 0">
    <div class="stat"><span class="muted">Bugungi buyurtmalar</span><b>${d.todayOrders}</b></div>
    <div class="stat"><span class="muted">Bugungi tushum (to'langan)</span><b>${money(d.todayRevenue)}</b></div>
    <div class="stat"><span class="muted">Ochiq buyurtmalar</span><b>${d.openOrders}</b></div>
    <div class="stat"><span class="muted">Sotuvchilar</span><b>${d.sellers}</b></div>
    <div class="stat"><span class="muted">Haridorlar</span><b>${d.buyers}</b></div>
    <div class="stat"><span class="muted">Ruxsat kutayotganlar</span><b>${d.pendingUsers}</b></div>
    <div class="stat"><span class="muted">Sotuvdagi mahsulotlar</span><b>${d.products}</b></div></div>
    <div class="panel"><h2>Qoldig'i kam mahsulotlar (3 ta va undan kam)</h2>
    ${d.lowStock.length ? `<table class="tbl"><tbody>${d.lowStock.map((p) => `<tr><td>${esc(p.name_uz)}</td><td><span class="pill ${p.stock ? 'warn' : 'bad'}">${p.stock} ta</span></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Hammasi yetarli</p>'}</div>`;
}

/* ---------- buyurtmalar ---------- */
async function orders(m, filter = {}) {
  const q = new URLSearchParams(filter).toString();
  const list = await api('GET', '/api/admin/orders' + (q ? '?' + q : ''));
  m.innerHTML = `<div class="row"><h1 class="sp">Buyurtmalar</h1>
    <select id="ofStatus" aria-label="Holat bo'yicha"><option value="">Barcha holatlar</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${filter.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <input id="ofQ" placeholder="Raqam, telefon, ism" value="${esc(filter.q || '')}" style="width:220px"></div>
    <div class="panel scroll" style="margin-top:12px">${list.length ? `<table class="tbl"><thead><tr><th>Raqam</th><th>Sana</th><th>Mijoz</th><th>Summa</th><th>Holat</th><th>To'lov</th></tr></thead><tbody>
    ${list.map((o) => `<tr class="click" data-order="${esc(o.number)}"><td><b>${esc(o.number)}</b></td><td>${when(o.created_at)}</td><td>${esc(o.customer_name)}<br><span class="muted">${esc(o.phone)}</span></td><td>${money(o.total)}</td>
    <td><span class="pill ${o.status === 'CANCELLED' ? 'bad' : ['READY', 'DELIVERED'].includes(o.status) ? 'ok' : ''}">${ST[o.status]}</span></td><td><span class="pill ${o.payment_status === 'PAID' ? 'ok' : ['FAILED', 'REFUND_DUE'].includes(o.payment_status) ? 'bad' : 'warn'}">${payText(o)}</span></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Buyurtma yo\'q</p>'}</div><div id="orderDetail"></div>`;
  const reload = () => orders(m, { status: $('#ofStatus').value, q: $('#ofQ').value.trim() }).catch(fail);
  $('#ofStatus').addEventListener('change', reload);
  $('#ofQ').addEventListener('change', reload);
}
async function orderDetail(number) {
  const o = await api('GET', '/api/admin/orders/' + encodeURIComponent(number));
  const i = NEXT.indexOf(o.status);
  const nexts = o.status === 'CANCELLED' ? [] : NEXT.slice(i + 1);
  const isCod = o.payment_method === 'cod';
  const unpaid = o.payment_status === 'PENDING' && o.status !== 'CANCELLED';
  const reviewReceipt = !isCod && unpaid && !!o.receipt_url;
  const canMarkPaid = (isCod && unpaid) || reviewReceipt;
  const receipts = [
    isCod && o.receiptPageUrl && o.status !== 'CANCELLED'
      ? `<a href="${esc(o.receiptPageUrl)}" target="_blank" rel="noopener">Kuryer cheki</a>` : '',
    o.receipt_url ? `<a href="${esc(o.receipt_url)}" target="_blank" rel="noopener">Yuklangan chek</a>` : '',
  ].filter(Boolean).join(' · ');
  const payTone = o.payment_status === 'PAID' ? 'ok' : ['FAILED', 'REFUND_DUE'].includes(o.payment_status) ? 'bad' : 'warn';
  const box = $('#orderDetail');
  box.innerHTML = `<div class="panel"><div class="row"><h2 class="sp">${esc(o.number)}</h2><button class="btn ghost sm" data-act="closeDetail">Yopish</button></div>
    <p><b>${esc(o.customer_name)}</b>, <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a><br>${esc(o.region)}, ${esc(o.address)}${o.comment ? `<br><span class="muted">Izoh: ${esc(o.comment)}</span>` : ''}</p>
    <table class="tbl"><tbody>${o.items.map((it) => `<tr><td>${esc(it.name)}${it.color ? ` (${esc(it.color)})` : ''}</td><td>x${it.qty}</td><td>${money(it.price * it.qty)}</td></tr>`).join('')}
    <tr><td colspan="2" class="muted">Mahsulotlar</td><td>${money(o.subtotal)}</td></tr>
    ${o.discount ? `<tr><td colspan="2" class="muted">Chegirma (${esc(o.promo_code)})</td><td>-${money(o.discount)}</td></tr>` : ''}
    <tr><td colspan="2" class="muted">Yetkazish</td><td>${o.delivery_fee ? money(o.delivery_fee) : 'tekin'}</td></tr>
    <tr><td colspan="2"><b>Jami</b></td><td><b>${money(o.total)}</b></td></tr></tbody></table>
    <p class="paymeta">To'lov: <b>${esc(PM[o.payment_method] || o.payment_method || '')}</b>, <span class="pill ${payTone}">${payText(o)}</span>${receipts ? ` · ${receipts}` : ''}</p>
    ${o.payment_status === 'REFUND_DUE' ? `<div class="notice notice--warn"><div><b>Diqqat: pulni qaytarish kerak</b><span>To'lov tizimi kabinetidan qo'lda qaytaring va holatni tekshiring.</span></div></div>` : ''}
    ${canMarkPaid ? `<div class="notice notice--cod"><div>${reviewReceipt ? `<b>Chek tekshiruvda</b><span>Yuklangan chekni oching, pul kartaga tushganini tekshiring va to'lovni qabul qiling.</span>` : `<b>Kelganda to'lov</b><span>Kuryer chekni ko'rsatib, to'lovni qabul qilgach shu tugmani bosing.</span>`}</div><button class="btn sm" data-act="markPaid" data-n="${esc(o.number)}">To'lovni qabul qilish</button></div>` : ''}
    ${o.status === 'CANCELLED'
      ? `<p class="status-cancel"><span class="pill bad">${ST.CANCELLED}</span> Buyurtma bekor qilingan.</p>`
      : `<div class="statusline" aria-label="Buyurtma bosqichlari">${NEXT.map((s, idx) => `<span class="statusstep ${s === o.status ? 'current' : idx < i ? 'done' : ''}">${ST[s]}</span>`).join('')}</div>`}
    <div class="row">Holat: <span class="pill">${ST[o.status]}</span><span class="sp"></span>
    ${nexts.map((s) => `<button class="btn sm" data-act="status" data-n="${esc(o.number)}" data-s="${s}">${ST[s]}</button>`).join('')}
    ${o.status !== 'CANCELLED' && o.status !== 'DELIVERED' ? `<button class="btn danger sm" data-act="status" data-n="${esc(o.number)}" data-s="CANCELLED">Bekor qilish</button>` : ''}</div>
    ${o.status_updated_by ? `<p class="muted" style="margin:6px 0 0;font-size:.82rem">Holat ${when(o.status_updated_at)} da <b>${esc(o.status_updated_by)}</b> (${o.status_updated_role === 'seller' ? 'savdogar' : 'admin'}) tomonidan yangilangan.</p>` : ''}</div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ---------- to'lov kartalari ---------- */
const fmtCard = (s) => String(s || '').replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');
async function cards(m) {
  const list = await api('GET', '/api/admin/cards');
  m.innerHTML = `<div class="row"><h1 class="sp">To'lov kartalari</h1></div>
    <p class="muted" style="margin:8px 0 12px">Mijoz QR kodni skanerlaganda shu kartaga o'tkazma qiladi. Bir vaqtda faqat bitta faol karta ko'rinadi. <b>Alif qabul qilinmaydi (0).</b></p>
    <form class="panel" id="cardForm"><h2>Karta qo'shish</h2><div class="form">
      <label>Karta raqami<input name="number" inputmode="numeric" placeholder="8600 0000 0000 0000" required maxlength="23" autocomplete="off"></label>
      <label>Karta egasi<input name="holder" placeholder="ISM FAMILIYA" required maxlength="80" autocomplete="off"></label>
      <label>Bank nomi<input name="bank" placeholder="Uzcard / Humo / bank nomi" maxlength="80" autocomplete="off"></label>
      <label class="chk"><input type="checkbox" name="active" checked>Faol karta (mijozlarga shu ko'rinadi)</label>
    </div><div class="row end" style="margin-top:12px"><span class="err sp" id="cfErr" role="alert"></span><button class="btn" type="submit">Kartani qo'shish</button></div></form>
    <div class="panel scroll" style="margin-top:12px">${list.length ? `<table class="tbl"><thead><tr><th>Karta</th><th>Egasi</th><th>Bank</th><th>Holat</th><th></th></tr></thead><tbody>
      ${list.map((c) => `<tr><td><b>${esc(fmtCard(c.number))}</b></td><td>${esc(c.holder)}</td><td>${esc(c.bank) || '<span class="muted">-</span>'}</td>
        <td>${c.active ? '<span class="pill ok">Faol</span>' : '<span class="pill">Nofaol</span>'}</td>
        <td class="row">${c.active ? '' : `<button class="btn sm" data-act="cardActive" data-id="${c.id}">Faol qilish</button>`}
        <button class="btn danger sm" data-act="delCard" data-id="${c.id}">O'chirish</button></td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">Hali karta qo\'shilmagan. Yuqoridagi forma orqali qo\'shing.</p>'}</div>`;
  const num = m.querySelector('[name=number]');
  if (num) num.addEventListener('input', () => { num.value = fmtCard(num.value.replace(/\D/g, '').slice(0, 19)); });
}

/* ---------- mahsulotlar ---------- */
const lines = (a) => (a || []).join('\n');
const specsText = (a) => (a || []).map((x) => `${x[0]}: ${x[1]}`).join('\n');
const colorsText = (a) => (a || []).map((c) => `${c.uz} | ${c.ru}`).join('\n');
async function products(m) {
  state.cats = await api('GET', '/api/admin/categories');
  const list = await api('GET', '/api/admin/products');
  state.products = list;
  m.innerHTML = `<div class="row"><h1 class="sp">Mahsulotlar</h1><button class="btn" data-act="newProduct">Yangi mahsulot</button></div>
    <div id="productForm"></div>
    <div class="panel scroll" style="margin-top:12px"><table class="tbl tbl--nowrap"><thead><tr><th></th><th>Nomi</th><th>Sotuvchi</th><th>Kategoriya</th><th>Narx</th><th>Qoldiq</th><th>Holat</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td>${p.image ? `<a href="${esc(p.image)}" target="_blank" rel="noopener" title="Rasmni to'liq ko'rish"><img class="thumb" src="${esc(p.image)}" alt=""></a>` : '<span class="thumb"></span>'}</td><td class="cut" title="${esc(p.name.uz + ' · ' + p.name.ru)}"><b>${esc(p.name.uz)}</b></td>
    <td class="cut cut--s" title="${esc(p.seller || 'Do\'kon (o\'zimiz)')}">${p.seller ? esc(p.seller) : '<span class="muted">Do\'kon</span>'}</td>
    <td class="cut cut--s">${esc((state.cats.find((c) => c.slug === p.cat) || { name: { uz: p.cat } }).name.uz)}</td><td>${money(p.price)}${p.old ? ` <s class="muted">${money(p.old)}</s>` : ''}</td>
    <td><span class="pill ${p.stock === 0 ? 'bad' : p.stock <= 3 ? 'warn' : 'ok'}">${p.stock}</span></td><td>${p.hidden ? '<span class="pill bad">Yashirilgan</span>' : p.active ? '<span class="pill ok">Sotuvda</span>' : '<span class="pill">Arxiv</span>'}</td>
    <td class="row"><button class="btn ghost sm" data-act="hideProduct" data-id="${p.dbId}" data-h="${p.hidden ? 0 : 1}">${p.hidden ? "Ko'rsat" : 'Yashir'}</button><button class="btn ghost sm" data-act="editProduct" data-id="${p.dbId}">Tahrir</button><button class="btn danger sm" data-act="delProduct" data-id="${p.dbId}">O'chir</button></td></tr>`).join('')}</tbody></table></div>`;
}
function productForm(p) {
  const n = !p;
  p = p || { name: {}, short: {}, benefits: {}, specs: {}, colors: [], cat: state.cats[0] && state.cats[0].slug, icon: 'phone', active: 1, popularity: 50, price: 0, old: 0, stock: 0, image: '' };
  $('#productForm').innerHTML = `<form class="panel" id="pf" data-id="${p.dbId || ''}"><h2>${n ? 'Yangi mahsulot' : 'Tahrirlash'}</h2><div class="form">
    <label>Nomi (o'zbekcha)<input name="name_uz" value="${esc(p.name.uz)}" required maxlength="160"></label>
    <label>Название (русский)<input name="name_ru" value="${esc(p.name.ru)}" required maxlength="160"></label>
    <label>Kategoriya<select name="category">${state.cats.map((c) => `<option value="${esc(c.slug)}" ${c.slug === p.cat ? 'selected' : ''}>${esc(c.name.uz)}</option>`).join('')}</select></label>
    <label>Brend<input name="brand" value="${esc(p.brand)}" maxlength="60"></label>
    <label>Artikul (SKU)<input name="sku" value="${esc(p.sku)}" maxlength="60"></label>
    <label>Narx, so'm<input name="price" type="number" min="0" step="1000" value="${p.price}" required></label>
    <label>Eski narx (chegirma uchun), so'm<input name="old_price" type="number" min="0" step="1000" value="${p.old || 0}"></label>
    <label>Omborda, dona<input name="stock" type="number" min="0" value="${p.stock}" required></label>
    <label>Mashhurlik (0-1000, saralash uchun)<input name="popularity" type="number" min="0" max="1000" value="${p.pop ?? 50}"></label>
    <label>Rasm bo'lmaganda ikonka<select name="icon">${ICONS.map((i) => `<option ${i === p.icon ? 'selected' : ''}>${i}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" name="is_new" ${p.isNew ? 'checked' : ''}>Yangi (belgi)</label>
    <label class="chk"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}>Sotuvda ko'rinsin</label>
    <label class="wide">Qisqa tavsif (UZ)<input name="short_uz" value="${esc(p.short.uz)}" maxlength="300"></label>
    <label class="wide">Краткое описание (RU)<input name="short_ru" value="${esc(p.short.ru)}" maxlength="300"></label>
    <label>Afzalliklari (UZ), har qatorda bittadan<textarea name="benefits_uz">${esc(lines(p.benefits.uz))}</textarea></label>
    <label>Преимущества (RU), по одному в строке<textarea name="benefits_ru">${esc(lines(p.benefits.ru))}</textarea></label>
    <label>Xususiyatlari (UZ), "Nomi: qiymati"<textarea name="specs_uz">${esc(specsText(p.specs.uz))}</textarea></label>
    <label>Характеристики (RU), "Название: значение"<textarea name="specs_ru">${esc(specsText(p.specs.ru))}</textarea></label>
    <label class="wide">Ranglar, har qatorda "Qora | Чёрный" (bo'sh qoldirsangiz, rang tanlanmaydi)<textarea name="colors">${esc(colorsText(p.colors))}</textarea></label>
    <div class="wide"><label>Rasm (PNG, JPG, WEBP, 4 MB gacha)<input type="file" id="imgFile" accept="image/png,image/jpeg,image/webp"></label>
      <input type="hidden" name="image" value="${esc(p.image)}"><div id="imgPrev" style="margin-top:8px">${p.image ? `<img class="preview" src="${esc(p.image)}" alt="" data-act="img-view" data-src="${esc(p.image)}" style="cursor:zoom-in" title="Kattalashtirish"> <button class="btn sm" type="button" data-act="img-view" data-src="${esc(p.image)}">🔍 Rasmni ko'rish</button>` : '<span class="muted">Rasm yuklanmagan</span>'}</div>
      ${p.image ? '<button class="btn ghost sm" type="button" data-act="clearImage">Rasmni olib tashlash</button>' : ''}</div>
  </div><div class="row end" style="margin-top:12px"><span class="err sp" id="pfErr" role="alert"></span><button class="btn ghost" type="button" data-act="cancelForm">Bekor qilish</button><button class="btn" type="submit">Saqlash</button></div></form>`;
  $('#pf').scrollIntoView({ behavior: 'smooth', block: 'start' });
  // 3D/360° media faqat saqlangan mahsulotga qo'shiladi (yangi mahsulotda eslatma).
  if (window.MediaAdmin) {
    window.MediaAdmin.mount({ root: $('#productForm'), productId: p.dbId, api, toast, role: 'admin' });
  }
}
const splitLines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
function readProductForm(f) {
  const specs = (v) => splitLines(v).map((l) => { const i = l.indexOf(':'); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : null; }).filter(Boolean);
  const colors = splitLines(f.colors.value).map((l) => { const [uz, ru] = l.split('|').map((x) => x.trim()); return uz ? { uz, ru: ru || uz } : null; }).filter(Boolean);
  return {
    name_uz: f.name_uz.value, name_ru: f.name_ru.value, category: f.category.value, brand: f.brand.value, sku: f.sku.value,
    price: +f.price.value, old_price: +f.old_price.value || 0, stock: +f.stock.value, popularity: +f.popularity.value || 0,
    icon: f.icon.value, is_new: f.is_new.checked, active: f.active.checked, short_uz: f.short_uz.value, short_ru: f.short_ru.value,
    benefits_uz: splitLines(f.benefits_uz.value), benefits_ru: splitLines(f.benefits_ru.value),
    specs_uz: specs(f.specs_uz.value), specs_ru: specs(f.specs_ru.value), colors, image: f.image.value,
  };
}
async function uploadImage(file) {
  if (file.size > 4 * 1024 * 1024) { toast('Rasm 4 MB dan katta', true); return null; }
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
  return (await api('POST', '/api/admin/upload', { data })).url;
}

/* ---------- kategoriyalar ---------- */
const ROLE = { buyer: 'Haridor', seller: 'Sotuvchi' };
const UST = { active: ['ok', 'Ruxsat berilgan'], blocked: ['bad', 'Bloklangan'], pending: ['warn', 'Ruxsat kutmoqda'] };
async function users(m) {
  const list = await api('GET', '/api/admin/users');
  m.innerHTML = `<h1>Foydalanuvchilar</h1>
    <form class="panel" id="sellerForm" style="margin-top:12px"><h2>Yangi sotuvchi qo'shish</h2><div class="form">
      <label>Ism-familiya<input name="name" required maxlength="80"></label>
      <label>Do'kon nomi<input name="shop" required maxlength="80"></label>
      <label>Telefon (kirish logini)<input name="phone" type="tel" required placeholder="+998 90 123 45 67"></label>
      <label>Telegram username<input name="telegram" maxlength="40" placeholder="@savdogar_uz" autocomplete="off"></label>
      <label>Parol (kamida 6 belgi)<input name="password" type="text" required minlength="6" autocomplete="off"></label></div>
      <div class="row end" style="margin-top:12px"><span class="err sp" id="sfErr" role="alert"></span><button class="btn" type="submit">Sotuvchini qo'shish</button></div>
      <p class="muted" style="margin-top:8px">Telefon va parolni sotuvchiga o'zingiz bering. U saytda "Sotuvchi" bo'limidan kiradi. Telegram username: omborda 5 tadan kam qolsa, bot shu savdogarga xabar yuboradi (savdogar botga /start bosishi kerak).</p></form>
    <div class="panel scroll"><table class="tbl tbl--nowrap"><thead><tr><th>Ism</th><th>Rol</th><th>Telefon</th><th>Telegram</th><th>Do'kon</th><th>Mahs.</th><th>Buyurt.</th><th>Holat</th><th></th></tr></thead><tbody>
    ${list.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${ROLE[u.role]}</td><td>${esc(u.phone)}</td><td>${u.telegram ? '@' + esc(u.telegram) : '<span class="muted">-</span>'}</td><td class="cut cut--s" title="${esc(u.shop || '')}">${esc(u.shop) || '<span class="muted">-</span>'}</td>
      <td>${u.role === 'seller' ? u.products : '<span class="muted">-</span>'}</td><td>${u.orders}</td>
      <td><span class="pill ${UST[u.status][0]}">${UST[u.status][1]}</span></td>
      <td class="row">${u.status === 'active' ? `<button class="btn danger sm" data-act="setUser" data-id="${u.id}" data-s="blocked">Yopish</button>` : `<button class="btn sm" data-act="setUser" data-id="${u.id}" data-s="active">Ruxsat</button>`}
      <button class="btn ghost sm" data-act="userPass" data-id="${u.id}">Parol</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">Hali foydalanuvchi yo\'q</td></tr>'}</tbody></table></div>`;
}

async function categories(m) {
  const list = await api('GET', '/api/admin/categories');
  const row = (c) => `<tr data-slug="${esc(c.slug)}"><td>${esc(c.slug)}</td><td><input data-f="name_uz" value="${esc(c.name.uz)}" aria-label="Nomi UZ"></td><td><input data-f="name_ru" value="${esc(c.name.ru)}" aria-label="Название RU"></td>
    <td><select data-f="icon" aria-label="Ikonka">${ICONS.map((i) => `<option ${i === c.icon ? 'selected' : ''}>${i}</option>`).join('')}</select></td>
    <td><input data-f="tint" type="color" value="${esc(c.tint)}" aria-label="Rang" style="padding:2px;width:56px"></td><td><input data-f="sort" type="number" value="${c.sort}" style="width:70px" aria-label="Tartib"></td>
    <td class="row"><button class="btn sm" data-act="saveCat">Saqlash</button><button class="btn danger sm" data-act="delCat">O'chirish</button></td></tr>`;
  m.innerHTML = `<h1>Kategoriyalar</h1><div class="panel scroll" style="margin-top:12px"><table class="tbl"><thead><tr><th>Kod</th><th>Nomi (UZ)</th><th>Название (RU)</th><th>Ikonka</th><th>Rang</th><th>Tartib</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>
    <form class="panel" id="newCat"><h2>Yangi kategoriya</h2><div class="form"><label>Nomi (UZ)<input name="name_uz" required></label><label>Название (RU)<input name="name_ru" required></label>
    <label>Ikonka<select name="icon">${ICONS.map((i) => `<option>${i}</option>`).join('')}</select></label><label>Rang<input name="tint" type="color" value="#E6EBFF"></label></div>
    <div class="row end" style="margin-top:12px"><button class="btn" type="submit">Qo'shish</button></div></form>`;
}

/* ---------- promokodlar ---------- */
async function promos(m) {
  const list = await api('GET', '/api/admin/promos');
  m.innerHTML = `<h1>Promokodlar</h1><div class="panel scroll" style="margin-top:12px">${list.length ? `<table class="tbl"><thead><tr><th>Kod</th><th>Chegirma</th><th>Min. summa</th><th>Ishlatilgan</th><th>Holat</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td><b>${esc(p.code)}</b></td><td>${p.percent}%</td><td>${money(p.min_total)}</td><td>${p.used}${p.uses_limit ? ' / ' + p.uses_limit : ''}</td><td>${p.active ? '<span class="pill ok">Faol</span>' : '<span class="pill">O\'chiq</span>'}</td>
    <td class="row"><button class="btn ghost sm" data-act="togglePromo" data-code="${esc(p.code)}" data-active="${p.active}" data-p="${p.percent}" data-min="${p.min_total}" data-lim="${p.uses_limit}">${p.active ? "O'chirish" : 'Yoqish'}</button><button class="btn danger sm" data-act="delPromo" data-code="${esc(p.code)}">Yo'q qilish</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Promokod yo\'q</p>'}</div>
    <form class="panel" id="newPromo"><h2>Yangi promokod</h2><div class="form"><label>Kod (lotin harf va raqam)<input name="code" pattern="[A-Za-z0-9_-]{2,30}" required></label>
    <label>Chegirma, % (1-90)<input name="percent" type="number" min="1" max="90" required></label><label>Minimal summa, so'm<input name="min_total" type="number" min="0" value="0"></label>
    <label>Foydalanish limiti (0 = cheklanmagan)<input name="uses_limit" type="number" min="0" value="0"></label></div><div class="row end" style="margin-top:12px"><button class="btn" type="submit">Qo'shish</button></div></form>`;
}

/* ---------- sahifalar ---------- */
async function pages(m) {
  const list = await api('GET', '/api/admin/pages');
  m.innerHTML = `<h1>Sahifalar</h1>
    <p class="muted" style="margin:8px 0 12px">Sahifa matni faqat shu yerda saqlanadi va saytda alohida sahifa sifatida ochiladi. Kafolat, qaytarish va yetkazish shartlarini o'z qoidalaringizga moslab tahrirlang. Format: bo'sh qator = yangi abzats, <code>## </code> = sarlavha, <code>- </code> = ro'yxat. Narxlar uchun <code>{free_from}</code>, <code>{delivery_fee}</code>, <code>{ttl}</code> ishlatiladi (sozlamalardan avtomatik).</p>
    ${list.map((p) => `<details class="panel" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:600">${esc(p.title.uz)} <span class="pill ${p.reviewed ? 'ok' : 'warn'}">${p.reviewed ? 'Tekshirilgan' : 'Namuna, tekshirilmagan'}</span></summary>
      <form class="pageForm" data-slug="${esc(p.slug)}" style="margin-top:12px"><div class="form">
        <label>Sarlavha (UZ)<input name="title_uz" maxlength="120" required value="${esc(p.title.uz)}"></label>
        <label>Matn (UZ)<textarea name="body_uz" rows="14" maxlength="20000" required>${esc(p.body.uz)}</textarea></label>
        <label>Sarlavha (RU)<input name="title_ru" maxlength="120" required value="${esc(p.title.ru)}"></label>
        <label>Matn (RU)<textarea name="body_ru" rows="14" maxlength="20000" required>${esc(p.body.ru)}</textarea></label></div>
        <div class="row end" style="margin-top:12px"><button class="btn" type="submit">Saqlash</button></div></form></details>`).join('')}`;
}

/* ---------- sozlamalar ---------- */
async function settings(m) {
  const s = await api('GET', '/api/admin/settings');
  const me = await api('GET', '/api/admin/me');
  const sec = await api('GET', '/api/admin/security-events').catch(() => ({ events: [] }));
  const events = (sec && sec.events) || [];
  m.innerHTML = `<h1>Sozlamalar</h1><form class="panel" id="setForm" style="margin-top:12px"><div class="form">
    <label>Bepul yetkazish: shu summadan KO'P bo'lsa, so'm<input name="free_from" type="number" min="0" value="${s.free_from}" required></label>
    <label>Yetkazish narxi, so'm<input name="delivery_fee" type="number" min="0" value="${s.delivery_fee}" required></label>
    <label>To'lanmagan buyurtma saqlanish vaqti, daqiqa<input name="order_ttl_min" type="number" min="5" max="1440" value="${s.order_ttl_min}" required></label>
    <label>Yangi haridor ro'yxatdan o'tganda<select name="signup_mode"><option value="open" ${s.signup_mode !== 'approval' ? 'selected' : ''}>Darhol kiradi</option><option value="approval" ${s.signup_mode === 'approval' ? 'selected' : ''}>Men ruxsat bergunimcha kira olmaydi</option></select></label>
    <label>OpenAI modeli (bot, savdogar AI yordamchisi, chek tekshiruvi)<select name="openai_model">${(s.openai_models || []).map((mm) => `<option value="${esc(mm)}" ${mm === s.openai_model ? 'selected' : ''}>${esc(mm)}${/mini/i.test(mm) ? ' (tez, arzon)' : ' (sifatli)'}</option>`).join('')}</select></label></div>
    <h2 style="margin-top:18px">Aloqa ma'lumotlari (saytda ko'rinadi)</h2><div class="form" style="margin-top:8px">
    <label>Telefon<input name="phone" maxlength="30" placeholder="+998 90 123 45 67" value="${esc(s.contact?.phone)}"></label>
    <label>Telegram (faqat foydalanuvchi nomi, masalan texnoqurilma)<input name="telegram" maxlength="80" value="${esc(s.contact?.telegram)}"></label>
    <label>Manzil<input name="address" maxlength="200" value="${esc(s.contact?.address)}"></label>
    <label>Ish vaqti<input name="hours" maxlength="100" placeholder="Har kuni 09:00 dan 20:00 gacha" value="${esc(s.contact?.hours)}"></label></div>
    <div class="row end" style="margin-top:12px"><button class="btn" type="submit">Saqlash</button></div></form>
    <div class="panel"><h2>Tizim holati</h2><p>To'lov: <span class="pill ok">Onlayn karta</span> <span class="pill warn">Kelganda to'lash</span><br>
    Telegram bildirishnoma: <span class="pill ${s.telegram ? 'ok' : 'warn'}">${s.telegram ? 'Ulangan' : 'Ulanmagan'}</span><br>
    OpenAI AI bot: <span class="pill ${s.ai ? 'ok' : 'warn'}">${s.ai ? 'Ulangan' : 'Ulanmagan'}</span></p>
    <div class="row" style="margin-top:8px">
      <button class="btn ghost sm" type="button" data-act="openai-test">OpenAI ulanishini tekshirish</button>
      <button class="btn ghost sm" type="button" data-act="backup-now">Zaxira nusxa olish (backup)</button>
      <span class="muted sp" id="gemOut"></span>
    </div>
    <p class="muted">To'lov kartasini yuqoridagi «Kartalar» bo'limida boshqaring. Telegram va OpenAI kalitlari serverdagi <code>.env</code> faylida o'zgartiriladi (xavfsizlik uchun admin paneldan emas).</p></div>
    <div class="panel"><h2>Admin 2FA (Google Authenticator)</h2>
      <p>Holat: <span class="pill ${me.totpEnabled ? 'ok' : 'warn'}">${me.totpEnabled ? 'Yoqilgan' : "O'chirilgan"}</span> (${esc(me.email || '')})</p>
      <div id="twofaBox" class="row" style="margin-top:8px">
        ${me.totpEnabled
          ? `<input id="totpDisableCode" inputmode="numeric" maxlength="6" placeholder="Joriy 6 xonali kod" style="max-width:200px"><button class="btn danger sm" type="button" data-act="2fa-disable">2FA ni o'chirish</button>`
          : `<button class="btn sm" type="button" data-act="2fa-setup">2FA ni sozlash</button>`}
      </div>
      <div id="twofaSetup" style="margin-top:10px"></div>
    </div>
    <div class="panel scroll"><h2>Xavfsizlik jurnali (oxirgi ${events.length} ta)</h2>
      ${events.length ? `<table class="tbl"><thead><tr><th>Vaqt</th><th>IP</th><th>Amal</th><th>Tafsilot</th><th>Daraja</th></tr></thead><tbody>
        ${events.slice(0, 30).map((ev) => `<tr><td>${when(ev.ts)}</td><td>${esc(ev.ip)}</td><td><b>${esc(ev.action)}</b></td><td>${esc(ev.detail) || '<span class="muted">—</span>'}</td><td><span class="pill ${ev.level === 'critical' ? 'bad' : ev.level === 'warn' ? 'warn' : 'ok'}">${esc(ev.level)}</span></td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Hozircha xavfsizlik yozuvlari yo\'q.</p>'}
    </div>`;
}

/* ---------- tadbirlar ---------- */
document.addEventListener('click', async (e) => {
  const acc = e.target.closest('.acc');
  if (!acc) document.querySelectorAll('.acc-menu').forEach((m) => { m.hidden = true; const btn = m.parentElement && m.parentElement.querySelector('.acc-btn'); if (btn) btn.setAttribute('aria-expanded', 'false'); });
  const tab = e.target.closest('[data-tab]'); if (tab) return go(tab.dataset.tab);
  const row = e.target.closest('[data-order]'); if (row && !e.target.closest('[data-act]')) return orderDetail(row.dataset.order).catch(fail);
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
  if (a === 'img-view') return openViewer(b.dataset.src, 'Mahsulot rasmi');
  if (a === 'img-close') return closeViewer();
  if (e.target.id === 'imgViewer') return closeViewer();
  try {
    if (a === 'openai-test') {
      const out = $('#gemOut'); out.textContent = 'Tekshirilmoqda...'; b.disabled = true;
      try { const d = await api('POST', '/api/admin/openai-test'); out.textContent = d.ok ? `Ishlayapti: ${d.model}, ${d.ms} ms` : `Xato (${d.model}): ${d.error}`; }
      finally { b.disabled = false; }
    } else if (a === 'backup-now') {
      b.disabled = true;
      try { const d = await api('POST', '/api/admin/backup'); toast(`Zaxira nusxa olindi: ${d.path}`); go('settings'); }
      finally { b.disabled = false; }
    } else if (a === '2fa-setup') {
      const d = await api('POST', '/api/admin/2fa/setup');
      $('#twofaSetup').innerHTML = `<p>Google Authenticator ilovasiga quyidagi kalitni qo'shing: <code>${esc(d.secret)}</code></p>
        <div class="row"><input id="totpEnableCode" inputmode="numeric" maxlength="6" placeholder="Ilovadagi 6 xonali kod" style="max-width:200px">
        <button class="btn sm" type="button" data-act="2fa-enable">Tasdiqlash va yoqish</button></div>`;
    } else if (a === '2fa-enable') {
      const code = ($('#totpEnableCode') && $('#totpEnableCode').value || '').trim();
      await api('POST', '/api/admin/2fa/enable', { totp: code });
      toast('2FA yoqildi'); go('settings');
    } else if (a === '2fa-disable') {
      const code = ($('#totpDisableCode') && $('#totpDisableCode').value || '').trim();
      await api('POST', '/api/admin/2fa/disable', { totp: code });
      toast('2FA o\'chirildi'); go('settings');
    } else if (a === 'logout') { await api('POST', '/api/admin/logout'); state.me = null; renderLogin(); }
    else if (a === 'closeDetail') $('#orderDetail').innerHTML = '';
    else if (a === 'status') {
      if (b.dataset.s === 'CANCELLED' && !confirm('Buyurtmani bekor qilasizmi? Mahsulot qoldig\'i qaytariladi.')) return;
      await api('PATCH', '/api/admin/orders/' + encodeURIComponent(b.dataset.n), { status: b.dataset.s });
      toast('Holat yangilandi'); const m = $('#main'); await orders(m); await orderDetail(b.dataset.n);
    }
    else if (a === 'markPaid') {
      if (!confirm("Kuryer to'lovni qabul qildimi? Buyurtma to'langan deb belgilanadi.")) return;
      await api('POST', '/api/admin/orders/' + encodeURIComponent(b.dataset.n) + '/paid');
      toast("To'lov qabul qilindi"); const m = $('#main'); await orders(m); await orderDetail(b.dataset.n);
    }
    else if (a === 'setUser') { await api('PATCH', '/api/admin/users/' + b.dataset.id, { status: b.dataset.s }); toast(b.dataset.s === 'active' ? 'Ruxsat berildi' : 'Kirish yopildi'); go('users'); }
    else if (a === 'userPass') { const p = prompt('Yangi parol (kamida 6 belgi):'); if (!p) return; await api('PATCH', '/api/admin/users/' + b.dataset.id, { password: p }); toast('Parol almashtirildi'); }
    else if (a === 'hideProduct') { await api('PUT', '/api/admin/products/' + b.dataset.id, { hidden: +b.dataset.h }); toast(+b.dataset.h ? 'Mahsulot yashirildi' : "Mahsulot ko'rsatildi"); go('products'); }
    else if (a === 'newProduct') productForm(null);
    else if (a === 'editProduct') productForm(state.products.find((p) => p.dbId === +b.dataset.id));
    else if (a === 'cancelForm') $('#productForm').innerHTML = '';
    else if (a === 'clearImage') { $('#pf').image.value = ''; $('#imgPrev').innerHTML = ''; b.remove(); }
    else if (a === 'delProduct') {
      if (!confirm("Mahsulotni o'chirasizmi? Buyurtmalarda ishlatilgan bo'lsa, arxivga o'tadi.")) return;
      const d = await api('DELETE', '/api/admin/products/' + b.dataset.id); toast(d.archived ? 'Arxivga olindi' : "O'chirildi"); go('products');
    }
    else if (a === 'saveCat') {
      const tr = b.closest('tr'); const g = (f) => tr.querySelector(`[data-f=${f}]`).value;
      await api('PUT', '/api/admin/categories/' + tr.dataset.slug, { name_uz: g('name_uz'), name_ru: g('name_ru'), icon: g('icon'), tint: g('tint'), sort: +g('sort') }); toast('Saqlandi');
    }
    else if (a === 'delCat') { if (!confirm("Kategoriyani o'chirasizmi?")) return; await api('DELETE', '/api/admin/categories/' + b.closest('tr').dataset.slug); go('categories'); }
    else if (a === 'togglePromo') { const d = b.dataset; await api('PUT', '/api/admin/promos/' + d.code, { percent: +d.p, min_total: +d.min, uses_limit: +d.lim, active: d.active !== '1' }); go('promos'); }
    else if (a === 'delPromo') { if (!confirm("Promokodni yo'q qilasizmi?")) return; await api('DELETE', '/api/admin/promos/' + b.dataset.code); go('promos'); }
    else if (a === 'cardActive') { await api('PATCH', '/api/admin/cards/' + b.dataset.id, { active: true }); toast('Faol karta almashtirildi'); go('cards'); }
    else if (a === 'delCard') { if (!confirm("Kartani o'chirasizmi?")) return; await api('DELETE', '/api/admin/cards/' + b.dataset.id); toast("O'chirildi"); go('cards'); }
  } catch (er) { fail(er); }
});

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'imgFile' || !e.target.files[0]) return;
  try {
    const url = await uploadImage(e.target.files[0]); if (!url) return;
    $('#pf').image.value = url; $('#imgPrev').innerHTML = `<img class="preview" src="${esc(url)}" alt="" data-act="img-view" data-src="${esc(url)}" style="cursor:zoom-in" title="Kattalashtirish"> <button class="btn sm" type="button" data-act="img-view" data-src="${esc(url)}">🔍 Rasmni ko'rish</button>`; openViewer(url, 'Yuklangan rasm'); toast("Rasm yuklandi — to'liq ko'rish ochildi. Saqlashni bosing");
  } catch (er) { fail(er); }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  try {
    if (f.id === 'pf') {
      $('#pfErr').textContent = '';
      const body = readProductForm(f);
      await api(f.dataset.id ? 'PUT' : 'POST', '/api/admin/products' + (f.dataset.id ? '/' + f.dataset.id : ''), body);
      toast('Saqlandi'); go('products');
    }
    else if (f.id === 'newCat') { await api('POST', '/api/admin/categories', { name_uz: f.name_uz.value, name_ru: f.name_ru.value, icon: f.icon.value, tint: f.tint.value }); toast("Qo'shildi"); go('categories'); }
    else if (f.id === 'newPromo') {
      await api('PUT', '/api/admin/promos/' + f.code.value.trim().toUpperCase(), { percent: +f.percent.value, min_total: +f.min_total.value || 0, uses_limit: +f.uses_limit.value || 0, active: true }); toast("Qo'shildi"); go('promos');
    }
    else if (f.id === 'cardForm') {
      $('#cfErr').textContent = '';
      try {
        await api('POST', '/api/admin/cards', { number: f.number.value, holder: f.holder.value, bank: f.bank.value, active: f.active.checked });
        toast("Karta qo'shildi"); go('cards');
      } catch (er) { $('#cfErr').textContent = ERR[er.code] || "Kartani qo'shib bo'lmadi"; throw er; }
    }
    else if (f.id === 'sellerForm') {
      try { await api('POST', '/api/admin/users', { name: f.name.value, shop: f.shop.value, phone: f.phone.value, telegram: f.telegram.value, password: f.password.value }); toast("Sotuvchi qo'shildi"); go('users'); }
      catch (er) { $('#sfErr').textContent = er.code === 'phone_taken' ? ERR.phone_taken : er.code === 'validation' ? "Ism, do'kon nomi, telefon (+998...), Telegram username (@..., 5+ belgi) va parolni (6+) tekshiring" : 'Xatolik'; }
    }
    else if (f.id === 'setForm') { await api('PUT', '/api/admin/settings', { signup_mode: f.signup_mode.value, openai_model: f.openai_model.value, free_from: +f.free_from.value, delivery_fee: +f.delivery_fee.value, order_ttl_min: +f.order_ttl_min.value, contact: { phone: f.phone.value, telegram: f.telegram.value, address: f.address.value, hours: f.hours.value } }); toast('Saqlandi'); }
    else if (f.classList.contains('pageForm')) {
      const d = await api('PUT', '/api/admin/pages/' + f.dataset.slug, { title_uz: f.title_uz.value, body_uz: f.body_uz.value, title_ru: f.title_ru.value, body_ru: f.body_ru.value });
      toast('Saqlandi'); const pill = f.querySelector('.pill'); if (pill) { pill.className = 'pill ok'; pill.textContent = 'Tekshirilgan'; }
    }
    else return;
  } catch (er) { if (f.id === 'pf') { $('#pfErr').textContent = ERR[er.code] || 'Xatolik'; } fail(er); }
});

async function boot() {
  try { await api('GET', '/api/admin/me'); state.me = true; } catch { return renderLogin(); }
  go(state.tab);
}
boot();
