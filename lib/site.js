'use strict';
const U = require('./util');
const Pg = require('./pages');

const e = U.escHtml;
const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');

const L = {
  uz: {
    skip: "Asosiy qismga o'tish", home: 'Bosh sahifa', catalog: 'Katalog', advice: 'AI maslahat', cart: 'Savat',
    search: 'Qidirish', searchPlaceholder: 'Mahsulot yoki brend', help: 'Yordam',
    shop: 'Xarid', contact: 'Aloqa', info: "Ma'lumot", rights: 'Barcha huquqlar himoyalangan',
    breadcrumb: 'Sahifa manzili', updated: 'Yangilangan', toc: 'Mundarija', faq: 'Tez-tez so‘raladigan savollar',
    tocTitle: 'Sahifa bo‘yicha', needHelp: 'Savolingiz bormi?', needHelpText: "Telegramda yozing yoki qo'ng'iroq qiling — ish vaqtida tez javob beramiz.",
    ctaTitle: 'Kerakli qurilmani topdingizmi?', ctaText: 'Katalogda smartfon, audio, aqlli soat va aksessuarlar. Filtrlab, o‘zingizga mosini tanlang.',
    ctaBtn: 'Katalogga o‘tish', contactBtn: 'Savol berish', backToShop: 'Do‘konga qaytish',
    contactTitle: "Bog'lanish ma'lumotlari", contactEmpty: "Aloqa ma'lumotlari tez orada qo'shiladi. Hozircha formadan yozib qoldiring.",
    phone: 'Telefon', telegram: 'Telegram', address: 'Manzil', hours: 'Ish vaqti',
    free: 'yetkazish bepul', order: 'Buyurtma berish', language: 'Til',
    contactLead: "Telefon, Telegram yoki forma orqali yozing. Buyurtma raqamini qo'shsangiz, masalani tezroq hal qilamiz.",
    formEyebrow: 'Aloqa formasi', formTitle: 'Xabar yuboring',
    formText: "Formani to'ldiring — xabar to'g'ridan-to'g'ri Telegram botga tushadi va operator javob beradi.",
    firstName: 'Ism', lastName: 'Familiya', telegramUser: 'Telegram username',
    message: 'Xabar', messageHint: 'ixtiyoriy', messagePlaceholder: 'Savolingiz yoki buyurtma raqamingiz…',
    send: 'Yuborish', sending: 'Yuborilmoqda…',
    formOk: "Rahmat! Xabaringiz yuborildi. Tez orada javob beramiz.",
    formFail: "Ma'lumotlarni tekshiring va qayta yuboring.",
    formRate: "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.",
    formNet: "Aloqa uzildi. Internetni tekshirib, qayta urinib ko'ring.",
    formName: "Ism va familiyani to'liq kiriting (kamida 2 ta harf).",
    formPhone: "Telefon raqami to'liq emas. Namuna: +998 90 123-45-67",
    formTg: 'Telegram username 4-32 belgidan iborat bo‘lishi kerak (harflar, raqamlar, _).',
    formPrivacy: "Ma'lumotlaringiz faqat sizga javob berish uchun ishlatiladi.",
    required: 'majburiy', otherPages: 'Do‘kon sahifalari', quickAnswers: 'Tezkor javoblar',
    contactKicker: 'Biz bilan bog‘lanish',
  },
  ru: {
    skip: 'Перейти к основному содержимому', home: 'Главная', catalog: 'Каталог', advice: 'AI-советник', cart: 'Корзина',
    search: 'Найти', searchPlaceholder: 'Товар или бренд', help: 'Помощь',
    shop: 'Покупки', contact: 'Контакты', info: 'Информация', rights: 'Все права защищены',
    breadcrumb: 'Хлебные крошки', updated: 'Обновлено', toc: 'Содержание', faq: 'Частые вопросы',
    tocTitle: 'По странице', needHelp: 'Есть вопрос?', needHelpText: 'Напишите в Telegram или позвоните — быстро ответим в рабочее время.',
    ctaTitle: 'Нашли нужное устройство?', ctaText: 'В каталоге смартфоны, аудио, умные часы и аксессуары. Отфильтруйте и выберите подходящее.',
    ctaBtn: 'Перейти в каталог', contactBtn: 'Задать вопрос', backToShop: 'Вернуться в магазин',
    contactTitle: 'Контактные данные', contactEmpty: 'Контактные данные скоро появятся. Пока оставьте сообщение через форму.',
    phone: 'Телефон', telegram: 'Telegram', address: 'Адрес', hours: 'Часы работы',
    free: 'доставка бесплатно', order: 'Заказать', language: 'Язык',
    contactLead: 'Напишите в Telegram, позвоните или заполните форму. Укажите номер заказа — решим вопрос быстрее.',
    formEyebrow: 'Форма связи', formTitle: 'Отправьте сообщение',
    formText: 'Заполните форму — сообщение придёт прямо в Telegram-бот, и оператор ответит.',
    firstName: 'Имя', lastName: 'Фамилия', telegramUser: 'Telegram username',
    message: 'Сообщение', messageHint: 'необязательно', messagePlaceholder: 'Ваш вопрос или номер заказа…',
    send: 'Отправить', sending: 'Отправляем…',
    formOk: 'Спасибо! Сообщение отправлено. Мы скоро ответим.',
    formFail: 'Проверьте данные и отправьте ещё раз.',
    formRate: 'Слишком много попыток. Повторите немного позже.',
    formNet: 'Нет связи. Проверьте интернет и попробуйте ещё раз.',
    formName: 'Введите имя и фамилию полностью (не менее 2 букв).',
    formPhone: 'Номер указан не полностью. Пример: +998 90 123-45-67',
    formTg: 'Telegram username должен содержать 4-32 символа (буквы, цифры, _).',
    formPrivacy: 'Данные используются только для ответа на ваше сообщение.',
    required: 'обязательно', otherPages: 'Страницы магазина', quickAnswers: 'Быстрые ответы',
    contactKicker: 'Связаться с нами',
  },
};

const svg = (body, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICON = {
  cart: svg('<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3.5h3l2.2 11h10.6l2-8H6.2"/>', 22),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', 18),
  chevron: svg('<path d="M9 6l6 6-6 6"/>', 16),
  check: svg('<path d="M4 12.5l5 5L20 6.5"/>', 18),
  truck: svg('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>'),
  card: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>'),
  shield: svg('<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  phone: svg('<path d="M6.5 3h3l1.5 4-2 1.5a13 13 0 0 0 6.5 6.5L17 13l4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 3.8 5.2 2 2 0 0 1 5.8 3z"/>'),
  telegram: svg('<path d="M21 4L3 11.2l5.8 2 2.2 6.1 3.2-3.8 4.5 3.2z"/><path d="M8.8 13.2l8-5.4-6 6.6"/>'),
  pin: svg('<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
};

function subst(text, cfg, extra = {}) {
  const c = cfg.contact || {};
  const map = {
    free_from: fmt(cfg.freeFrom), delivery_fee: fmt(cfg.deliveryFee), ttl: cfg.orderTtlMin,
    phone: c.phone || '', telegram: c.telegram || '', address: c.address || '', hours: c.hours || '',
    ...extra,
  };
  return String(text || '').replace(/\{(free_from|delivery_fee|ttl|phone|telegram|address|hours)\}/g, (m, k) => map[k] || m);
}

function markup(text, cfg) {
  const toc = [];
  let n = 0;
  const html = subst(String(text || '').replace(/\r/g, ''), cfg).split(/\n{2,}/).map((block) => {
    const lines = block.split('\n').filter((l) => l.trim());
    if (!lines.length) return '';
    let out = '', list = [], para = [];
    const flushList = () => { if (list.length) { out += `<ul>${list.map((l) => `<li>${e(l)}</li>`).join('')}</ul>`; list = []; } };
    const flushPara = () => { if (para.length) { out += `<p>${para.map(e).join('<br>')}</p>`; para = []; } };
    for (const line of lines) {
      if (line.startsWith('## ')) {
        flushList(); flushPara();
        const title = line.slice(3);
        const id = `sec-${++n}`;
        toc.push({ id, title });
        out += `<h2 id="${id}">${e(title)}</h2>`;
      } else if (line.startsWith('- ')) {
        flushPara(); list.push(line.slice(2));
      } else {
        flushList(); para.push(line);
      }
    }
    flushList(); flushPara();
    return out;
  }).join('');
  return { html, toc };
}

function telHref(phone) {
  return `tel:${e(String(phone).replace(/[^\d+]/g, ''))}`;
}

function contactRows(cfg, l) {
  const c = cfg.contact || {}, rows = [];
  if (c.phone) rows.push([l.phone, `<a href="${telHref(c.phone)}">${e(c.phone)}</a>`]);
  if (c.telegram) rows.push([l.telegram, `<a href="https://t.me/${e(c.telegram)}" target="_blank" rel="noopener noreferrer">@${e(c.telegram)}</a>`]);
  if (c.address) rows.push([l.address, e(c.address)]);
  if (c.hours) rows.push([l.hours, e(c.hours)]);
  return rows;
}

function contactCard(cfg, l) {
  const rows = contactRows(cfg, l);
  if (!rows.length) return `<p class="ipage__contact-empty">${e(l.contactEmpty)}</p>`;
  return `<dl class="contactcard">${rows.map((r) => `<div><dt>${e(r[0])}</dt><dd>${r[1]}</dd></div>`).join('')}</dl>`;
}

function contactTiles(cfg, l) {
  const c = cfg.contact || {}, items = [];
  if (c.phone) items.push({ href: telHref(c.phone), icon: ICON.phone, label: l.phone, value: c.phone });
  if (c.telegram) items.push({ href: `https://t.me/${e(c.telegram)}`, icon: ICON.telegram, label: l.telegram, value: '@' + c.telegram, external: true });
  if (c.address) items.push({ icon: ICON.pin, label: l.address, value: c.address });
  if (c.hours) items.push({ icon: ICON.clock, label: l.hours, value: c.hours });
  if (!items.length) return `<p class="ipage__contact-empty">${e(l.contactEmpty)}</p>`;
  return `<div class="ctiles">${items.map((it) => {
    const inner = `<span class="ctile__ic">${it.icon}</span><span class="ctile__txt"><span>${e(it.label)}</span><b>${e(it.value)}</b></span>`;
    return it.href
      ? `<a class="ctile" href="${it.href}"${it.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`
      : `<div class="ctile">${inner}</div>`;
  }).join('')}</div>`;
}

function contactForm(l) {
  return `<form class="cform" id="contactForm" novalidate
    data-msg-ok="${e(l.formOk)}"
    data-msg-sending="${e(l.sending)}"
    data-msg-fail="${e(l.formFail)}"
    data-msg-rate="${e(l.formRate)}"
    data-msg-net="${e(l.formNet)}"
    data-msg-name="${e(l.formName)}"
    data-msg-phone="${e(l.formPhone)}"
    data-msg-tg="${e(l.formTg)}">
    <div class="cform__head">
      <p class="eyebrow">${e(l.formEyebrow)}</p>
      <h2>${e(l.formTitle)}</h2>
      <p>${e(l.formText)}</p>
    </div>
    <div class="cform__grid">
      <label class="cform__field"><span>${e(l.firstName)} <em>*</em></span>
        <input name="firstName" type="text" maxlength="60" autocomplete="given-name" placeholder="${e(l.firstName)}" required>
      </label>
      <label class="cform__field"><span>${e(l.lastName)} <em>*</em></span>
        <input name="lastName" type="text" maxlength="60" autocomplete="family-name" placeholder="${e(l.lastName)}" required>
      </label>
      <label class="cform__field"><span>${e(l.phone)} <em>*</em></span>
        <input name="phone" type="tel" inputmode="tel" maxlength="30" autocomplete="tel" placeholder="+998 90 123-45-67" required>
      </label>
      <label class="cform__field"><span>${e(l.telegramUser)}</span>
        <input name="telegram" type="text" maxlength="80" autocomplete="off" placeholder="@username">
      </label>
      <label class="cform__field cform__field--full"><span>${e(l.message)} <small>${e(l.messageHint)}</small></span>
        <textarea name="message" rows="4" maxlength="1200" placeholder="${e(l.messagePlaceholder)}"></textarea>
      </label>
    </div>
    <input class="cform__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="cform__foot">
      <button class="btn" type="submit">${e(l.send)}</button>
      <p class="cform__status" role="status" aria-live="polite"></p>
    </div>
    <p class="cform__privacy">${e(l.formPrivacy)}</p>
  </form>`;
}

function pageLinks(pages, lang, active) {
  return pages.map((p) => `<a href="/${e(p.slug)}"${p.slug === active ? ' aria-current="page"' : ''}>${e(p.title[lang] || p.title.uz)}</a>`).join('');
}

function renderInfoPage(slug, lang, cfg) {
  const l = L[lang] || L.uz;
  const page = Pg.getPage(slug);
  if (!page) return null;
  const details = Pg.pageDetails(slug, lang) || { lead: '', facts: [], faq: [] };
  const pages = Pg.listPageSummaries().map((p) => ({ ...p, title: { uz: p.title.uz, ru: p.title.ru } }));
  const body = markup(page.body[lang] || page.body.uz, cfg);
  const title = page.title[lang] || page.title.uz;
  const lead = subst(details.lead || '', cfg);
  const desc = String(lead.replace(/\s+/g, ' ')).slice(0, 180);
  const facts = (details.facts || []).map(([label, value]) => [label, subst(value, cfg)]).filter(([, v]) => v && !/\{\w+\}/.test(v));
  const faq = details.faq || [];
  const updated = page.updatedAt ? new Date(page.updatedAt).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'uz-UZ', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const pageIcon = (Pg.META[slug] || {}).icon || 'info';
  const q = (s) => e(s);

  const factsHtml = facts.length ? `<ul class="ipage__facts">${facts.map(([k, v]) => `<li><b>${e(v)}</b><span>${e(k)}</span></li>`).join('')}</ul>` : '';
  const faqHtml = faq.length ? `<section class="ipage__section ipage__faqsec" aria-labelledby="faq-title">
      <div class="ipage__section-head"><p class="eyebrow">${e(l.quickAnswers)}</p><h2 id="faq-title">${e(l.faq)}</h2></div>
      <div class="faq">${faq.map(([a, b]) => `<details><summary>${e(a)}</summary><p>${e(subst(b, cfg))}</p></details>`).join('')}</div>
    </section>` : '';
  const contactBlock = slug === 'contacts' ? `<section class="ipage__contact" id="contact" aria-labelledby="contact-title">
      <div class="ipage__contact-grid">
        <div class="ipage__contact-side">
          <p class="eyebrow">${e(l.contactKicker)}</p>
          <h2 id="contact-title">${e(l.contactTitle)}</h2>
          <p class="ipage__contact-lead">${e(l.contactLead)}</p>
          ${contactTiles(cfg, l)}
        </div>
        ${contactForm(l)}
      </div>
    </section>` : '';
  const helpActions = [
    cfg.contact && cfg.contact.telegram ? `<a class="btn" href="https://t.me/${e(cfg.contact.telegram)}" target="_blank" rel="noopener noreferrer">Telegram</a>` : '',
    cfg.contact && cfg.contact.phone ? `<a class="btn btn--ghost" href="${telHref(cfg.contact.phone)}">${e(cfg.contact.phone)}</a>` : `<a class="btn btn--ghost" href="/contacts">${e(l.contactBtn)}</a>`,
  ].filter(Boolean).join('');

  const heroActions = `<a class="btn" href="/catalog">${e(l.ctaBtn)}</a>
        <a class="btn btn--ghost" href="${slug === 'contacts' ? '#contact' : '/contacts'}">${e(l.contactBtn)}</a>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${q(title)} | Texnoqurilma</title>
<meta name="description" content="${q(desc)}">
<link rel="canonical" href="${q(cfg.baseUrl)}/${q(slug)}${lang === 'ru' ? '?lang=ru' : ''}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Texnoqurilma">
<meta property="og:title" content="${q(title)}">
<meta property="og:description" content="${q(desc)}">
<meta property="og:url" content="${q(cfg.baseUrl)}/${q(slug)}">
<meta name="theme-color" content="#04060c">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700&family=Unbounded:wght@500;600;700&display=swap&subset=cyrillic,latin" rel="stylesheet">
<link rel="stylesheet" href="/app.css">
<link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/pages.css">
<script src="/pages.js" defer></script>
</head>
<body class="is-info-page ipage--${q(slug)}">
<div class="bgfx" aria-hidden="true"></div>
<a class="skip" href="#main">${e(l.skip)}</a>
<header class="site-head">
  <div class="wrap site-head__bar">
    <a class="logo" href="/" aria-label="Texnoqurilma"><i></i><span>Texno<b>qurilma</b></span></a>
    <form class="site-search" action="/catalog" method="get" role="search">
      <label class="sr" for="q">${e(l.search)}</label>
      <input id="q" name="q" type="search" placeholder="${e(l.searchPlaceholder)}" autocomplete="off">
      <button class="btn btn--sm" type="submit" aria-label="${e(l.search)}">${ICON.search}</button>
    </form>
    <div class="lang" role="group" aria-label="${e(l.language)}">
      <a href="?lang=uz" aria-pressed="${lang === 'uz'}"${lang === 'uz' ? ' aria-current="true"' : ''}>UZ</a>
      <a href="?lang=ru" aria-pressed="${lang === 'ru'}"${lang === 'ru' ? ' aria-current="true"' : ''}>RU</a>
    </div>
    <a class="site-cart" href="/cart">${ICON.cart}<span>${e(l.cart)}</span><b data-cart-count hidden>0</b></a>
  </div>
  <nav class="site-nav" aria-label="${e(l.help)}"><div class="wrap">
    <a href="/catalog">${e(l.catalog)}</a>
    <a href="/advice">${e(l.advice)}</a>
    ${pageLinks(pages, lang, slug)}
  </div></nav>
</header>
<main id="main" tabindex="-1">
  <div class="wrap ipage">
    <nav class="crumbs" aria-label="${e(l.breadcrumb)}"><a href="/">${e(l.home)}</a><span>${ICON.chevron}</span><a href="/catalog">${e(l.catalog)}</a><span>${ICON.chevron}</span><b>${e(title)}</b></nav>
    <section class="ipage__hero${facts.length ? ' has-facts' : ''}">
      <div class="ipage__hero-main">
        <span class="ipage__badge">${ICON[pageIcon] || ICON.info}</span>
        <p class="eyebrow">${e(l.info)}${updated ? ` · ${e(l.updated)} ${e(updated)}` : ''}</p>
        <h1>${e(title)}</h1>
        ${lead ? `<p class="ipage__lead">${e(lead)}</p>` : ''}
        <div class="ipage__actions">${heroActions}</div>
      </div>
      ${factsHtml}
    </section>

    ${slug === 'contacts' ? contactBlock : ''}

    <div class="ipage__layout">
      <article class="prose ipage__body" id="content">${body.html}</article>
    </div>

    ${faqHtml}

    <section class="ipage__help" aria-label="${e(l.needHelp)}">
      <div><p class="eyebrow">${e(l.help)}</p><h2>${e(l.needHelp)}</h2><p>${e(l.needHelpText)}</p></div>
      <div class="ipage__help-actions">${helpActions}</div>
    </section>

    <section class="cta ipage__cta">
      <div><h2>${e(l.ctaTitle)}</h2><p>${e(l.ctaText)}</p></div>
      <div class="cta__btns"><a class="btn" href="/catalog">${e(l.ctaBtn)}</a><a class="btn btn--ghost" href="/cart">${e(l.cart)}</a></div>
    </section>

    <nav class="ipage__pagechips" aria-label="${e(l.otherPages)}">
      <a href="/catalog">${e(l.catalog)}</a>
      ${pageLinks(pages, lang, slug)}
    </nav>
  </div>
</main>
<footer class="footer site-foot">
  <div class="wrap">
    <div class="cols">
      <div>
        <a class="logo" href="/" style="color:#fff"><i></i><span>Texno<b style="color:#8FA0FF">qurilma</b></span></a>
      </div>
      <div><h3>${e(l.shop)}</h3><ul><li><a href="/catalog">${e(l.catalog)}</a></li><li><a href="/cart">${e(l.cart)}</a></li><li><a href="/contacts">${e(l.contactBtn)}</a></li></ul></div>
      <div><h3>${e(l.info)}</h3><ul>${pages.map((p) => `<li><a href="/${e(p.slug)}">${e(p.title[lang] || p.title.uz)}</a></li>`).join('')}</ul></div>
      <div><h3>${e(l.contact)}</h3><ul>${contactRows(cfg, l).map((r) => `<li>${r[1]}</li>`).join('') || `<li><a href="/contacts">${e(l.contactBtn)}</a></li>`}</ul></div>
    </div>
    <p class="copy">© 2026 Texnoqurilma. ${e(l.rights)}</p>
  </div>
</footer>
</body>
</html>`;
}

module.exports = { renderInfoPage, markup, subst, contactCard };
