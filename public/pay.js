'use strict';
/* To'lov sahifasi: provayder tanlash, chek yuklash va tasdiqlash. */
(() => {
  const root = document.getElementById('pay');
  if (!root) return;
  const order = root.dataset.order || '';
  const token = root.dataset.token || '';
  let provider = root.dataset.provider || '';
  let hasReceipt = !!root.dataset.receipt;

  const input = document.getElementById('receiptInput');
  const preview = document.getElementById('receiptPreview');
  const msg = document.getElementById('payMsg');
  const confirmBtn = document.getElementById('confirmBtn');
  const hint = document.getElementById('providerHint');

  // Karta raqamini nusxalash
  const copyBtn = document.querySelector('[data-act="copyCard"]');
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
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const card = copyBtn.dataset.card || root.dataset.card || '';
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(card);
        else {
          const t = document.createElement('textarea');
          t.value = card; t.setAttribute('readonly', '');
          t.style.cssText = 'position:fixed;left:-9999px;top:0';
          document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
        }
        copyBtn.textContent = 'Nusxalandi ✓';
        copyBtn.classList.add('ok');
        setTimeout(() => { copyBtn.textContent = 'Nusxalash'; copyBtn.classList.remove('ok'); }, 1800);
      } catch (_) { copyBtn.textContent = 'Nusxalab bo\'lmadi'; }
    });
  }

  if (!input || !confirmBtn) return; // karta yo'q / to'langan / bekor qilingan holat

  const say = (text, bad) => {
    if (!msg) return;
    msg.textContent = text || '';
    msg.classList.toggle('bad', !!bad);
  };
  const sync = () => { confirmBtn.disabled = !hasReceipt; }; // ilova tanlash ixtiyoriy: chek yuklansa tugma ochiladi

  function setProvider(p) {
    provider = p;
    document.querySelectorAll('[data-provider]').forEach((b) => {
      const on = b.dataset.provider === p;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-selected', on);
    });
    const name = (document.querySelector(`[data-provider="${p}"] b`) || {}).textContent;
    if (hint) hint.textContent = name ? `${name.trim()} tanlandi.` : "O'tkazma qilgan ilovani tanlang.";
    sync();
  }
  document.querySelectorAll('[data-provider]').forEach((b) => {
    b.addEventListener('click', () => setProvider(b.dataset.provider));
  });
  setProvider(provider);

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
      fr.onerror = () => reject(new Error('read'));
      fr.readAsDataURL(file);
    });
  }

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      say('Chek hajmi 5 MB dan oshmasligi kerak.', true);
      input.value = '';
      return;
    }
    say('Chek yuklanmoqda...');
    try {
      const data = await fileToBase64(file);
      const csrf = await ensureCsrf();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      const r = await fetch(`/api/pay/${encodeURIComponent(order)}/receipt`, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({ t: token, data }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422 && d.error === 'receipt_rejected') {
        hasReceipt = false;
        if (preview) { preview.hidden = true; preview.textContent = ''; }
        input.value = '';
        sync();
        say(d.message || "Chek qabul qilinmadi. To'g'ri chekni yuklang.", true);
        return;
      }
      if (!r.ok) throw Object.assign(new Error(d.error || 'upload'), { code: d.error || 'upload' });
      if (d.alreadyPaid) {
        say("Bu buyurtma allaqachon to'langan. Sahifa yangilanadi...");
        setTimeout(() => location.reload(), 900);
        return;
      }
      hasReceipt = true;
      if (preview) {
        preview.hidden = false;
        preview.textContent = '';
        const a = document.createElement('a');
        a.href = d.receiptUrl || '#';
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = 'Yuklangan chekni ko\'rish';
        const b = document.createElement('b');
        b.textContent = file.name;
        preview.append(a, document.createTextNode(' · '), b);
      }
      const ai = d.ai || {};
      say(ai.message ? `Chek yuklandi. ${ai.message}` : 'Chek yuklandi. Endi buyurtmani tasdiqlang.', ai.status === 'warn');
      sync();
    } catch (e) {
      const map = {
        bad_file: 'Fayl bo\'sh yoki 5 MB dan katta.',
        bad_file_type: 'Faqat PNG, JPG, WEBP yoki PDF yuboring.',
        order_cancelled: 'Buyurtma bekor qilingan.',
        rate_limited: 'Juda ko\'p urinish. Birozdan keyin qayta urinib ko\'ring.',
      };
      say(map[e.code || e.message] || 'Chekni yuklab bo\'lmadi. Qayta urinib ko\'ring.', true);
    }
  });

  confirmBtn.addEventListener('click', async () => {
    if (!hasReceipt) { say('Avval to\'lov chekini yuklang.', true); return; }
    const label = confirmBtn.textContent;
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Tasdiqlanmoqda...';
    say('Buyurtma tasdiqlanmoqda...');
    try {
      const csrf = await ensureCsrf();
      const headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      const r = await fetch(`/api/pay/${encodeURIComponent(order)}/confirm`, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({ t: token, provider: provider || 'bank' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'confirm'), { code: d.error || 'confirm' });
      try { localStorage.removeItem('tq_cart'); } catch (_) { /* localStorage yopiq */ }
      showDone(/^TQ-\d{6}$/.test(String(d.number || '')) ? String(d.number) : order, d.paymentStatus === 'PAID');
    } catch (e) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = label;
      const map = {
        receipt_required: 'Avval to\'lov chekini yuklang.',
        order_cancelled: 'Buyurtma bekor qilingan.',
        alif_blocked: 'Alif orqali to\'lov qabul qilinmaydi. Boshqa ilovadan foydalaning.',
        rate_limited: 'Juda ko\'p urinish. Birozdan keyin qayta urinib ko\'ring.',
      };
      say(map[e.code || e.message] || 'Tasdiqlash amalga oshmadi. Qayta urinib ko\'ring.', true);
    }
  });

  function showDone(number, paidNow = true) {
    const main = document.querySelector('.pay-main');
    if (!main) return;
    main.textContent = '';
    const sec = document.createElement('section');
    sec.className = 'pay-done';

    const badge = document.createElement('div');
    badge.className = 'pay-done__badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = paidNow ? '✓' : '⏳';

    const h = document.createElement('h1');
    h.textContent = paidNow ? "To'lov tasdiqlandi" : 'Chek tekshiruvga yuborildi';

    const p = document.createElement('p');
    p.append('Buyurtma ');
    const b = document.createElement('b');
    b.textContent = number;
    p.append(
      b,
      paidNow
        ? ' qabul qilindi. Chek Telegram orqali adminga yuborilgan. Holatini «Buyurtmalarim» bo\'limida kuzatib boring.'
        : ' uchun chek adminga yuborildi. Admin to\'lovni tekshirgach, buyurtma tasdiqlanadi — holatini «Buyurtmalarim» bo\'limida kuzatib boring.'
    );

    const actions = document.createElement('div');
    actions.className = 'pay-done__actions';
    const orders = document.createElement('a');
    orders.className = 'pay-btn';
    orders.href = '/orders';
    orders.textContent = 'Buyurtmalarim';
    const catalog = document.createElement('a');
    catalog.className = 'pay-btn pay-btn--ghost';
    catalog.href = '/catalog';
    catalog.textContent = 'Katalogga qaytish';
    actions.append(orders, catalog);

    sec.append(badge, h, p, actions);
    main.append(sec);
    window.scrollTo(0, 0);
  }
})();
