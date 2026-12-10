/* Alohida ma'lumot sahifalari: savat soni va aloqa formasi (Telegram botga yuboradi). */
(function () {
  try {
    var raw = localStorage.getItem('tq_cart');
    var cart = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(cart)) cart = [];
    var n = cart.reduce(function (s, l) { return s + (Math.max(0, Math.floor(Number(l && l.qty) || 0))); }, 0);
    var badge = document.querySelector('[data-cart-count]');
    if (badge) {
      badge.textContent = String(n);
      badge.hidden = n === 0;
    }
  } catch (e) { /* localStorage o'chirilgan: badge ko'rinmaydi */ }

  var form = document.getElementById('contactForm');
  if (!form) return;
  var status = form.querySelector('.cform__status');
  var btn = form.querySelector('button[type=submit]');
  var ds = form.dataset;
  var NAMES = ['firstName', 'lastName', 'phone', 'telegram', 'message'];
  var nameRe = /^[\p{L}][\p{L}\s'’ʻ.-]{1,59}$/u;

  function csrfToken() {
    var m = document.cookie.match(/(?:^|;\s*)tq_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }
  async function ensureCsrf() {
    if (csrfToken()) return csrfToken();
    try {
      var r = await fetch('/api/csrf', { credentials: 'same-origin' });
      var d = await r.json().catch(function () { return {}; });
      return d.token || csrfToken();
    } catch (e) { return csrfToken(); }
  }
  function field(name) { return form.elements.namedItem(name); }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function intlPhone(v) {
    var d = digits(v);
    if (d.length === 9) d = '998' + d;
    return /^998\d{9}$/.test(d) ? '+' + d : '';
  }
  function mark(el, bad) {
    var wrap = el.closest ? el.closest('.cform__field') : null;
    if (wrap) wrap.classList.toggle('invalid', !!bad);
    el.setAttribute('aria-invalid', bad ? 'true' : 'false');
  }
  function setStatus(text, kind) {
    if (!status) return;
    status.textContent = text || '';
    status.className = 'cform__status' + (kind ? ' is-' + kind : '');
  }

  NAMES.forEach(function (name) {
    var el = field(name);
    if (!el) return;
    el.addEventListener('input', function () { mark(el, false); });
  });

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    // Honeypot maydoni to'ldirilgan bo'lsa — bot. Hech narsa qilmaymiz.
    if (String(field('website') && field('website').value || '').trim()) return;

    var first = String(field('firstName').value || '').trim();
    var last = String(field('lastName').value || '').trim();
    var phone = intlPhone(field('phone').value);
    var tg = String(field('telegram').value || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@+/, '');
    var msg = String(field('message').value || '').trim();

    var bad = [];
    if (!nameRe.test(first)) { mark(field('firstName'), true); bad.push({ el: field('firstName'), msg: ds.msgName }); }
    if (!nameRe.test(last)) { mark(field('lastName'), true); bad.push({ el: field('lastName'), msg: ds.msgName }); }
    if (!phone) { mark(field('phone'), true); bad.push({ el: field('phone'), msg: ds.msgPhone }); }
    if (tg && !/^[A-Za-z0-9_]{4,32}$/.test(tg)) { mark(field('telegram'), true); bad.push({ el: field('telegram'), msg: ds.msgTg }); }

    if (bad.length) {
      setStatus(bad[0].msg, 'bad');
      if (bad[0].el && bad[0].el.focus) bad[0].el.focus();
      return;
    }

    btn.disabled = true;
    form.classList.add('is-busy');
    setStatus(ds.msgSending, '');
    try {
      var csrf = await ensureCsrf();
      var headers = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      var r = await fetch('/api/contact', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify({ firstName: first, lastName: last, phone: phone, telegram: tg, message: msg }),
      });
      var data = {};
      try { data = await r.json(); } catch (e) { data = {}; }
      if (r.ok && data.ok) {
        form.reset();
        NAMES.forEach(function (name) { var el = field(name); if (el) mark(el, false); });
        setStatus(ds.msgOk, 'ok');
      } else if (r.status === 429) {
        setStatus(ds.msgRate, 'bad');
      } else {
        setStatus(ds.msgFail, 'bad');
      }
    } catch (e) {
      setStatus(ds.msgNet, 'bad');
    } finally {
      btn.disabled = false;
      form.classList.remove('is-busy');
    }
  });
})();
