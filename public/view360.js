'use strict';
/* Mahsulotni 3D / 360° ko'rish sahifasi (ES modul).
 *
 * Ko'rsatish tartibi backend bilan bir xil va halol:
 *   1) Haqiqiy GLB/GLTF model  -> Three.js, kamerani aylantirish.
 *   2) Tasdiqlangan rasm kadrlari -> 360° halqa (burchak bo'yicha).
 *   3) Bir nechta rasm          -> galereya.
 *   4) Media yo'q               -> ochiq xabar; soxta 3D yasalmaydi.
 *
 * Tashqi kutubxona faqat model kerak bo'lganda dinamik yuklanadi:
 * CSP 'self' sharoitida lokal /vendor fayllari ishlatiladi.
 */

const I18N = {
  uz: {
    pageTitle: "Mahsulotni 3D ko'rish",
    home: 'Bosh sahifa',
    catalog: 'Katalog',
    product: 'Mahsulot',
    kicker: "3D · 360° ko'rish",
    open: 'Mahsulot sahifasi',
    drag: 'Torting',
    loading: 'Mahsulot yuklanmoqda...',
    loadingModel: '3D model yuklanmoqda...',
    loadingFrames: 'Rasmlar yuklanmoqda...',
    readyModel: 'Tayyor — modelni har tomondan aylantiring',
    readyFrames: 'Tayyor — tortib 360° aylantiring',
    readyGallery: "Galereya — o'q yoki strelkalar bilan varaqlang",
    empty: "Media yo'q",
    notFound: 'Mahsulot topilmadi',
    notFoundText: 'Katalogga qaytib, boshqa mahsulotni tanlang.',
    error: "Yuklab bo'lmadi",
    errorText: "Ma'lumotni olishning imkoni bo'lmadi. Sahifani yangilab ko'ring.",
    modelFailed: "3D model yuklanmadi — tasdiqlangan rasmlar ko'rsatilmoqda.",
    noMedia: "Bu mahsulot uchun 3D model yoki tasdiqlangan rasmlar hali yuklanmagan. Soxta model yaratilmaydi.",
    badgeModel: 'Haqiqiy 3D model',
    badgeAiModel: 'AI taxminiy 3D model',
    badgeFrames: '360° rasmlar',
    badgeGallery: 'Foto galereya',
    badgeEmpty: "Media yo'q",
    attribution: 'Manba',
    license: 'litsenziya',
    hintModel: "Sichqoncha yoki barmoq bilan torting — modelni aylantirasiz. G'ildirak yoki ikki barmoq bilan yaqinlashtiring.",
    hintFrames: "Chapga-o'ngga torting — mahsulotning turli tomonlarini ko'rasiz. G'ildirak bilan yaqinlashtiring.",
    hintGallery: "Rasmlarni o'q yoki strelkalar bilan varaqlang. Yaqinlashtirish uchun g'ildirak yoki ikki barmoq.",
    view: { front: 'Oldi', right: "O'ng", back: 'Orqa', left: 'Chap', top: 'Tepa', bottom: 'Past' },
    unavailable: "Bu tomon rasmi yuklanmagan",
    box: 'Qutisi',
    productMode: 'Mahsulot',
  },
  ru: {
    pageTitle: 'Товар в 3D',
    home: 'Главная',
    catalog: 'Каталог',
    product: 'Товар',
    kicker: '3D · просмотр 360°',
    open: 'Страница товара',
    drag: 'Потяните',
    loading: 'Загружаем товар...',
    loadingModel: 'Загружаем 3D-модель...',
    loadingFrames: 'Загружаем фотографии...',
    readyModel: 'Готово — вращайте модель со всех сторон',
    readyFrames: 'Готово — потяните для обзора 360°',
    readyGallery: 'Галерея — листайте колесом или стрелками',
    empty: 'Нет медиа',
    notFound: 'Товар не найден',
    notFoundText: 'Вернитесь в каталог и выберите другой товар.',
    error: 'Не удалось загрузить',
    errorText: 'Не получилось получить данные. Обновите страницу.',
    modelFailed: '3D-модель не загрузилась — показаны подтверждённые фото.',
    noMedia: 'Для этого товара ещё нет 3D-модели или подтверждённых фото. Поддельная модель не создаётся.',
    badgeModel: 'Настоящая 3D-модель',
    badgeAiModel: 'Приблизительная 3D-модель ИИ',
    badgeFrames: 'Фото 360°',
    badgeGallery: 'Фотогалерея',
    badgeEmpty: 'Нет медиа',
    attribution: 'Источник',
    license: 'лицензия',
    hintModel: 'Потяните мышью или пальцем — модель повернётся. Колесо или два пальца — масштаб.',
    hintFrames: 'Потяните влево-вправо — товар покажет разные стороны. Колесо — масштаб.',
    hintGallery: 'Листайте фото стрелками. Масштаб — колесо или два пальца.',
    view: { front: 'Спереди', right: 'Справа', back: 'Сзади', left: 'Слева', top: 'Сверху', bottom: 'Снизу' },
    unavailable: 'Фото этой стороны не загружено',
    box: 'Коробка',
    productMode: 'Товар',
  },
};

const VIEW_ORDER = ['front', 'right', 'back', 'left', 'top', 'bottom'];
const VIEW_TARGET = {
  front: { theta: 0, phi: Math.PI / 2, ring: 0 },
  right: { theta: Math.PI / 2, phi: Math.PI / 2, ring: 90 },
  back: { theta: Math.PI, phi: Math.PI / 2, ring: 180 },
  left: { theta: -Math.PI / 2, phi: Math.PI / 2, ring: 270 },
  top: { theta: 0, phi: 0.34, ring: 315 },
  bottom: { theta: 0, phi: Math.PI - 0.34, ring: 135 },
};
const BADGE_CLASS = { model: '', '360': '', gallery: 'is-gallery', empty: 'is-empty' };

/* ---------------- til ---------------- */
function pickLang() {
  try {
    const saved = localStorage.getItem('tq_lang');
    if (saved === 'ru' || saved === 'uz') return saved;
  } catch { /* localStorage o'chirilgan */ }
  return String(document.documentElement.lang || '').toLowerCase().startsWith('ru') ? 'ru' : 'uz';
}
const lang = pickLang();
const T = I18N[lang] || I18N.uz;
const $ = (id) => document.getElementById(id);

const el = {
  stage: $('stage'), scene: $('scene'), threeHost: $('threeHost'), ringView: $('ringView'),
  ringInner: $('ringInner'), ringImg: $('ringImg'), ringImgB: $('ringImgB'), galleryView: $('galleryView'), galleryImg: $('galleryImg'),
  loader: $('loader'), loaderText: $('loaderText'), empty: $('empty'), emptyTitle: $('emptyTitle'), emptyText: $('emptyText'),
  viewTag: $('viewTag'), angle: $('angle'), angleText: $('angleText'), modes: $('modes'),
  viewBtns: $('viewBtns'), tools: $('tools'), thumbs: $('thumbs'), dragHint: $('dragHint'), dragText: $('dragText'),
  prodName: $('prodName'), prodMeta: $('prodMeta'), prodPrice: $('prodPrice'), viewerBadge: $('viewerBadge'),
  hint: $('hint'), viewerNote: $('viewerNote'), attr: $('attr'), statusText: $('statusText'),
  homeLabel: $('homeLabel'), crumbCatalog: $('crumbCatalog'), crumbProduct: $('crumbProduct'), crumbSep: $('crumbSep'),
  openProduct: $('openProduct'), openLabel: $('openLabel'), toCatalog: $('toCatalog'), catalogLabel: $('catalogLabel'),
  kicker: $('kicker'), vaiText: $('vaiText'), dragIcon: document.querySelector('#dragHint .vdrag__icon'),
};

const state = {
  slug: '', data: null, modeId: '', mode: null, kind: 'empty',
  // model kamerasi (sferik)
  theta: 0, targetTheta: 0, phi: Math.PI / 2, targetPhi: Math.PI / 2,
  zoom: 1, targetZoom: 1,
  ringAngle: 0, ringTarget: 0, ringIndex: -1, ringFront: false,
  galleryIndex: 0, panX: 0, panY: 0,
  auto: true, autoPauseUntil: 0, dragging: false,
  pointers: new Map(), drag: null, pinch: null,
  mountToken: 0, model: null, loopId: 0, lastTs: 0, ringFrames: [], thumbs: [], viewState: {},
};

/* ---------------- kichik yordamchilar ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm360 = (deg) => ((deg % 360) + 360) % 360;
const rad = (deg) => (deg * Math.PI) / 180;
const wrapPi = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const nearestAngle = (current, target) => current + wrapPi(target - current);
const wrapDeg = (d) => {
  let x = ((d + 180) % 360 + 360) % 360 - 180;
  return x;
};
const nearestDeg = (current, target) => current + wrapDeg(target - current);
const ringDelta = (a, b) => {
  let d = Math.abs(norm360(a) - norm360(b));
  return d > 180 ? 360 - d : d;
};
const fmtMoney = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const setHidden = (node, hidden) => { if (node) node.hidden = !!hidden; };

function showLoader(text) {
  setText(el.loaderText, text || T.loading);
  setHidden(el.loader, false);
  el.stage.dataset.ready = '';
}
function hideLoader() {
  setHidden(el.loader, true);
  el.stage.dataset.ready = '1';
}
function showEmpty(title, text) {
  hideLoader();
  setHidden(el.empty, false);
  setText(el.emptyTitle, title || T.notFound);
  setText(el.emptyText, text || T.notFoundText);
}
function hideEmpty() { setHidden(el.empty, true); }
function setStatus(text) { setText(el.statusText, text); }

function showStage(kind) {
  state.kind = kind;
  setHidden(el.threeHost, kind !== 'model');
  setHidden(el.ringView, kind !== 'ring');
  setHidden(el.galleryView, kind !== 'gallery');
  el.stage.dataset.kind = kind;
  setText(el.viewTag, kind === 'model' ? '3D' : kind === 'ring' ? '360°' : kind === 'gallery' ? 'GALEREYA' : '—');
  el.viewTag.classList.toggle('is-gallery', kind === 'gallery');
}

/* ---------------- statik tarjimalar ---------------- */
function applyStaticI18n() {
  document.title = `${T.pageTitle} | Texnoqurilma`;
  setText(el.homeLabel, T.home);
  setText(el.crumbCatalog, T.catalog);
  setText(el.crumbProduct, T.product);
  setText(el.kicker, T.kicker);
  setText(el.openLabel, T.open);
  setText(el.catalogLabel, T.catalog);
  setText(el.dragText, T.drag);
  setText(el.hint, T.hintModel);
  setText(el.loaderText, T.loading);
  el.toCatalog.href = '/catalog';
  el.crumbCatalog.href = '/catalog';
  for (const btn of el.viewBtns.querySelectorAll('[data-view]')) {
    const view = btn.dataset.view;
    if (T.view[view]) {
      btn.textContent = T.view[view];
      btn.title = T.view[view];
    }
  }
  if (el.dragIcon) el.dragIcon.textContent = '↔';
}

/* ---------------- mahsulot ma'lumotlari ---------------- */
function slugFromPath() {
  const m = location.pathname.match(/\/product\/([^/]+)\/360\/?$/i);
  if (m) {
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }
  return new URLSearchParams(location.search).get('slug') || '';
}

function applyProduct(p) {
  const name = (p.name && (p.name[lang] || p.name.uz || p.name.ru)) || p.slug;
  setText(el.prodName, name);
  setText(el.prodMeta, [p.brand, p.sku ? `${T.product} ${p.sku}` : ''].filter(Boolean).join(' · '));
  setText(el.prodPrice, p.price ? `${fmtMoney(p.price)} so'm` : '');
  const productUrl = `/product/${encodeURIComponent(p.slug)}`;
  el.openProduct.href = productUrl;
  el.crumbProduct.href = productUrl;
  setHidden(el.crumbProduct, false);
  setHidden(el.crumbSep, false);
}

/* ---------------- rejim/panel holati ---------------- */
function modeLabel(mode) {
  if (!mode) return '';
  if (mode.id === 'product') return T.productMode;
  if (mode.id === 'box') return T.box;
  return (mode.label && (mode.label[lang] || mode.label.uz)) || mode.id;
}

function badgeFor(kind, mode) {
  if (kind === 'model') return mode && mode.model && mode.model.source === 'meshy-ai' ? T.badgeAiModel : T.badgeModel;
  if (kind === 'ring') return T.badgeFrames;
  if (kind === 'gallery') return T.badgeGallery;
  return T.badgeEmpty;
}

function updatePanel(mode, kind) {
  if (!el.viewerBadge) return;
  setHidden(el.viewerBadge, false);
  el.viewerBadge.className = `vkind ${BADGE_CLASS[kind] || ''}`.trim();
  setText(el.viewerBadge, badgeFor(kind, mode));
  if (el.vaiText) setText(el.vaiText, kind === 'model' ? '3D' : kind === 'ring' ? '360°' : kind === 'gallery' ? 'GALEREYA' : '—');
  setHidden(el.viewerNote, false);
  const note = mode && mode.note ? (mode.note[lang] || mode.note.uz || '') : '';
  setText(el.viewerNote, note || T.noMedia);
  el.viewerNote.classList.toggle('is-warn', kind === 'gallery' || kind === 'empty');
  setText(el.hint, kind === 'model' ? T.hintModel : kind === 'ring' ? T.hintFrames : T.hintGallery);
  updateAttribution(mode);
}

function updateAttribution(mode) {
  if (!el.attr) return;
  const seen = new Set();
  const lines = [];
  const add = (item) => {
    if (!item) return;
    const source = String(item.source || '').trim();
    const license = String(item.license || '').trim();
    const attribution = String(item.attribution || '').trim();
    if (!source && !license && !attribution) return;
    if (['own', 'upload'].includes(license) && ['shop', 'upload'].includes(source) && !attribution) return;
    const line = [source && `${T.attribution}: ${source}`, license && license !== 'own' ? `${T.license}: ${license}` : '', attribution].filter(Boolean).join(' · ');
    if (line && !seen.has(line)) { seen.add(line); lines.push(line); }
  };
  if (mode) {
    add(mode.model);
    for (const f of mode.frames || []) add(f);
    for (const g of mode.gallery || []) add(g);
  }
  if (lines.length) {
    setHidden(el.attr, false);
    setText(el.attr, lines.slice(0, 4).join(' • '));
  } else {
    setHidden(el.attr, true);
    setText(el.attr, '');
  }
}

/* ---------------- rejim tugmalari ---------------- */
let availableModes = [];

function renderModeTabs(modes, selectedId) {
  availableModes = modes;
  el.modes.innerHTML = '';
  const show = modes.length > 1;
  setHidden(el.modes, !show);
  el.stage.classList.toggle('has-modes', show);
  if (!show) return;
  for (const mode of modes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.dataset.mode = mode.id;
    btn.setAttribute('aria-selected', mode.id === selectedId ? 'true' : 'false');
    btn.textContent = modeLabel(mode);
    btn.addEventListener('click', () => {
      if (mode.id !== state.modeId) switchMode(mode.id);
    });
    el.modes.appendChild(btn);
  }
}

function syncModeTabs() {
  for (const btn of el.modes.querySelectorAll('[data-mode]')) {
    btn.setAttribute('aria-selected', btn.dataset.mode === state.modeId ? 'true' : 'false');
  }
}

/* ---------------- kadrlar / galereya ---------------- */
function preloadImages(urls) {
  for (const url of urls) {
    if (!url) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

function nearestFrameIndex(angle) {
  const frames = state.ringFrames;
  if (!frames.length) return -1;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = ringDelta(frames[i].angle, angle);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function setRingFrame(index) {
  const f = state.ringFrames[index];
  if (!f || state.ringIndex === index) return;
  state.ringIndex = index;
  // Ikki qatlam: eski kadr silliq so'nadi, yangisi paydo bo'ladi (keskin sakrash yo'q).
  const next = state.ringFront ? el.ringImg : el.ringImgB;
  const prev = state.ringFront ? el.ringImgB : el.ringImg;
  if (next) {
    next.src = f.url;
    next.alt = `${modeLabel(state.mode)} — ${Math.round(f.angle)}°`;
    next.classList.add('is-on');
  }
  if (prev) {
    prev.classList.remove('is-on');
    // Eski qatlamni keyingi almashinuvga tayyorlab qo'yamiz.
    prev.alt = '';
  }
  state.ringFront = !state.ringFront;
  markThumb(index);
}

function setGalleryIndex(index) {
  const items = state.mode && state.mode.gallery ? state.mode.gallery : [];
  if (!items.length) return;
  state.galleryIndex = ((index % items.length) + items.length) % items.length;
  const item = items[state.galleryIndex];
  if (el.galleryImg) {
    el.galleryImg.src = item.url;
    el.galleryImg.alt = `${modeLabel(state.mode)} — ${state.galleryIndex + 1}/${items.length}`;
  }
  markThumb(state.galleryIndex);
}

function buildThumbs(items, activeIndex) {
  el.thumbs.innerHTML = '';
  state.thumbs = items || [];
  const show = Array.isArray(items) && items.length > 1;
  setHidden(el.thumbs, !show);
  el.stage.classList.toggle('has-thumbs', show);
  if (!show) return;
  items.forEach((item, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.index = String(i);
    btn.setAttribute('aria-label', item.angle != null ? `${Math.round(item.angle)}°` : `${i + 1}`);
    btn.setAttribute('aria-current', i === activeIndex ? 'true' : 'false');
    const img = document.createElement('img');
    img.src = item.url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:2px;display:block';
    btn.appendChild(img);
    btn.addEventListener('click', () => {
      if (state.kind === 'ring') {
        jumpRing(item.angle);
        pauseAuto(900);
      } else if (state.kind === 'gallery') {
        setGalleryIndex(i);
      }
    });
    el.thumbs.appendChild(btn);
  });
}

function markThumb(index) {
  for (const btn of el.thumbs.querySelectorAll('[data-index]')) {
    btn.setAttribute('aria-current', Number(btn.dataset.index) === index ? 'true' : 'false');
  }
}

// 360° kadrlar diskret: tugma bosilganda darhol shu tomonga o'tamiz.
// Drag va avto-aylanish esa animatsiya halqasida silliq davom etadi.
function jumpRing(deg) {
  state.ringTarget = nearestDeg(state.ringAngle, deg);
  state.ringAngle = state.ringTarget;
  const idx = nearestFrameIndex(state.ringAngle);
  setRingFrame(idx);
  setText(el.angleText, `${Math.round(norm360(state.ringAngle))}°`);
}

/* ---------------- avtomatik aylanish ---------------- */
function pauseAuto(ms) {
  state.autoPauseUntil = performance.now() + (ms || 2200);
}
const autoActive = () => state.auto && !state.dragging && performance.now() >= state.autoPauseUntil;

function setAuto(on) {
  state.auto = !!on;
  const btn = el.tools && el.tools.querySelector('[data-act="auto"]');
  if (btn) btn.setAttribute('aria-pressed', state.auto ? 'true' : 'false');
  if (state.auto) pauseAuto(0);
}

/* ---------------- zoom ---------------- */
function setZoom(next) {
  state.targetZoom = clamp(next, 0.55, 2.8);
  if (state.kind === 'model') {
    state.zoom = clamp(state.zoom, 0.55, 2.8);
  } else {
    el.stage.style.setProperty('--v-zoom', String(state.targetZoom));
  }
}
function applyPan() {
  el.stage.style.setProperty('--pan-x', `${state.panX}px`);
  el.stage.style.setProperty('--pan-y', `${state.panY}px`);
}

/* ---------------- ko'rinish tugmalari ---------------- */
function computeViewAvailability(kind, mode) {
  const map = {};
  if (kind === 'model') {
    for (const v of VIEW_ORDER) map[v] = { ok: true };
    return map;
  }
  if (kind !== 'ring') return map;
  const frames = state.ringFrames;
  for (const v of VIEW_ORDER) {
    const target = VIEW_TARGET[v];
    if (!target) continue;
    let bestD = Infinity;
    let best = null;
    for (const f of frames) {
      const d = ringDelta(f.angle, target.ring);
      if (d < bestD) { bestD = d; best = f; }
      if (f.slot === v) { bestD = Math.min(bestD, 0); best = f; }
    }
    const exactSlot = frames.some((f) => f.slot === v);
    // Tepa/past faqat aniq shu tomondan olingan rasm bo'lsa yoqiladi:
    // yon kadrni "tepadan" deb ko'rsatish halol bo'lmaydi.
    const needExact = v === 'top' || v === 'bottom';
    const ok = needExact ? exactSlot : (exactSlot || (!!best && bestD <= 32));
    map[v] = { ok, angle: best ? best.angle : target.ring };
  }
  return map;
}

function hideViewButtons() {
  setHidden(el.viewBtns, true);
  for (const btn of el.viewBtns.querySelectorAll('[data-view]')) {
    btn.disabled = true;
    btn.title = T.unavailable;
  }
}

function syncViewButtons() {
  const kind = state.kind;
  const show = kind === 'model' || kind === 'ring';
  setHidden(el.viewBtns, !show);
  if (!show) {
    for (const btn of el.viewBtns.querySelectorAll('[data-view]')) {
      btn.disabled = true;
      btn.title = T.unavailable;
    }
    return;
  }
  state.viewState = computeViewAvailability(kind, state.mode);
  for (const btn of el.viewBtns.querySelectorAll('[data-view]')) {
    const v = btn.dataset.view;
    const info = state.viewState[v];
    btn.disabled = !info || !info.ok;
    btn.title = info && info.ok ? (T.view[v] || v) : T.unavailable;
  }
}

function goToView(view) {
  const target = VIEW_TARGET[view];
  if (!target) return;
  const info = state.viewState[view];
  if (state.kind === 'model') {
    state.targetTheta = nearestAngle(state.theta, target.theta);
    state.targetPhi = target.phi;
    pauseAuto(1400);
    return;
  }
  if (state.kind !== 'ring' || !info || !info.ok) return;
  jumpRing(info.angle);
  pauseAuto(1400);
}

/* ---------------- Three.js model ---------------- */
let threePromise = null;
let gltfPromise = null;
const loadThree = () => (threePromise ||= import('./vendor/three.module.js'));
const loadGltfLoader = () => (gltfPromise ||= import('./vendor/GLTFLoader.js').then((m) => m.GLTFLoader));

function disposeModel() {
  const ctx = state.model;
  state.model = null;
  if (!ctx) return;
  if (ctx.raf) cancelAnimationFrame(ctx.raf);
  try {
    if (ctx.renderer) {
      ctx.renderer.dispose();
      if (ctx.renderer.forceContextLoss) ctx.renderer.forceContextLoss();
      if (ctx.renderer.domElement && ctx.renderer.domElement.parentNode) {
        ctx.renderer.domElement.parentNode.removeChild(ctx.renderer.domElement);
      }
    }
  } catch { /* */ }
  try {
    if (ctx.scene) {
      ctx.scene.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          for (const key of Object.keys(mat)) {
            const val = mat[key];
            if (val && val.isTexture && val.dispose) val.dispose();
          }
          if (mat.dispose) mat.dispose();
        }
      });
    }
  } catch { /* */ }
  el.threeHost.innerHTML = '';
}

async function mountModel(mode, token) {
  showLoader(T.loadingModel);
  showStage('model');
  el.stage.style.setProperty('--v-zoom', '1');
  applyPan();
  if (el.ringImg) el.ringImg.removeAttribute('src');
  if (el.ringImgB) el.ringImgB.removeAttribute('src');
  if (el.ringInner) el.ringInner.querySelectorAll('.vringview__img').forEach((im, i) => im.classList.toggle('is-on', i === 0));
  state.ringFront = false; state.ringIndex = -1;
  if (el.galleryImg) el.galleryImg.removeAttribute('src');
  setHidden(el.dragHint, false);
  setHidden(el.viewBtns, false);
  const autoBtn = el.tools && el.tools.querySelector('[data-act="auto"]');
  if (autoBtn) setHidden(autoBtn, false);
  syncViewButtons();
  buildThumbs([], -1);

  let THREE;
  let GLTFLoader;
  try {
    [THREE, GLTFLoader] = await Promise.all([loadThree(), loadGltfLoader()]);
  } catch {
    if (token !== state.mountToken) return;
    return modelFailed(mode, token);
  }
  if (token !== state.mountToken) return;

  let gltf;
  try {
    const loader = new GLTFLoader();
    gltf = await new Promise((resolve, reject) => {
      loader.load(mode.model.url, resolve, (ev) => {
        if (token !== state.mountToken) return;
        if (ev && ev.total) {
          const pct = clamp(Math.round((ev.loaded / ev.total) * 100), 0, 100);
          setText(el.loaderText, `${T.loadingModel} ${pct}%`);
        }
      }, reject);
    });
  } catch {
    if (token !== state.mountToken) return;
    return modelFailed(mode, token);
  }
  if (token !== state.mountToken) return;

  const host = el.threeHost;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 120);

  const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!root) return modelFailed(mode, token);

  // Modelni markazga keltirib, sahnaga sig'adigan o'lchamga keltiramiz.
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  root.position.sub(center);
  root.scale.setScalar(2.25 / maxDim);
  root.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root);
  root.position.y += -1.12 - fitted.min.y;
  scene.add(root);

  scene.add(new THREE.HemisphereLight(0xcdeeff, 0x080d18, 1.15));
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));

  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(4.5, 6, 5.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6fe6ff, 1.25);
  fill.position.set(-5.5, 2.5, -3.5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xff3f95, 0.55);
  rim.position.set(0, -4, -5.5);
  scene.add(rim);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const mat of mats) {
        if ('envMapIntensity' in mat) mat.envMapIntensity = 1.1;
        mat.needsUpdate = true;
      }
    }
  });

  state.theta = state.targetTheta = 0;
  state.phi = state.targetPhi = Math.PI / 2;
  state.zoom = state.targetZoom = 1;

  const baseRadius = 4.35;
  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    state.model = { THREE, renderer, scene, camera, root, baseRadius, resize, ro, token };
  } else {
    window.addEventListener('resize', resize);
    state.model = { THREE, renderer, scene, camera, root, baseRadius, resize, ro: null, token };
  }

  updateModelCamera(1);
  renderer.render(scene, camera);
  hideLoader();
  startLoop();
  setHidden(el.dragHint, false);
  setStatus(T.readyModel);
}

function modelFailed(mode, token) {
  if (token !== state.mountToken) return;
  disposeModel();
  const hasFrames = (mode.frames && mode.frames.length >= 2) || (mode.gallery && mode.gallery.length > 0);
  const fallbackKind = hasFrames ? (mode.frames && mode.frames.length >= 2 ? 'ring' : 'gallery') : 'empty';
  if (el.viewerBadge) {
    el.viewerBadge.className = `vkind ${BADGE_CLASS[fallbackKind] || ''}`.trim();
    setText(el.viewerBadge, badgeFor(fallbackKind, mode));
  }
  if (el.vaiText) setText(el.vaiText, fallbackKind === 'ring' ? '360°' : 'GALEREYA');
  setHidden(el.viewerNote, false);
  setText(el.viewerNote, T.modelFailed);
  el.viewerNote.classList.add('is-warn');
  if (hasFrames) {
    // Model yuklanmasa ham soxta narsa yasamaymiz: tasdiqlangan rasmlarga o'tamiz.
    if (mode.frames && mode.frames.length >= 2) mountRing(mode, token);
    else mountGallery(mode, token);
    return;
  }
  showStage('empty');
  hideViewButtons();
  setHidden(el.thumbs, true);
  setHidden(el.dragHint, true);
  showEmpty(T.error, T.modelFailed);
  setStatus(T.modelFailed);
}

function updateModelCamera(k) {
  const ctx = state.model;
  if (!ctx) return;
  const tt = ctx.THREE;
  state.theta += (state.targetTheta - state.theta) * k;
  state.phi += (state.targetPhi - state.phi) * k;
  state.zoom += (state.targetZoom - state.zoom) * k;
  const radius = ctx.baseRadius / clamp(state.zoom, 0.55, 2.8);
  const sinPhi = Math.sin(state.phi);
  ctx.camera.position.set(
    radius * sinPhi * Math.sin(state.theta),
    radius * Math.cos(state.phi) + 0.05,
    radius * sinPhi * Math.cos(state.theta),
  );
  ctx.camera.lookAt(0, 0.02, 0);
}

/* ---------------- 360° rasm halqasi ---------------- */
function mountRing(mode, token) {
  const frames = (mode.frames || []).slice().sort((a, b) => a.angle - b.angle);
  state.ringFrames = frames;
  state.ringIndex = -1;
  state.ringFront = false;
  if (el.ringImgB) el.ringImgB.classList.remove('is-on');
  if (el.ringImg) el.ringImg.classList.add('is-on');
  state.ringAngle = state.ringTarget = 0;
  showStage('ring');
  hideEmpty();
  el.stage.style.setProperty('--v-zoom', '1');
  applyPan();
  setHidden(el.threeHost, true);
  setHidden(el.dragHint, false);
  setHidden(el.viewBtns, false);
  setHidden(el.angle, false);
  el.stage.classList.remove('has-modes');
  const autoBtn = el.tools && el.tools.querySelector('[data-act="auto"]');
  if (autoBtn) setHidden(autoBtn, false);

  preloadImages(frames.map((f) => f.url));
  if (!frames.length) {
    showStage('empty');
    hideViewButtons();
    setHidden(el.thumbs, true);
    setHidden(el.dragHint, true);
    showEmpty(T.noMedia, T.noMedia);
    return;
  }
  syncViewButtons();
  setRingFrame(nearestFrameIndex(0));
  buildThumbs(frames.map((f, i) => ({ url: f.url, angle: f.angle, index: i })), state.ringIndex);
  hideLoader();
  startLoop();
  setStatus(frames.length >= 2 ? T.readyFrames : T.readyGallery);
}

/* ---------------- galereya ---------------- */
function mountGallery(mode, token) {
  const items = (mode.gallery && mode.gallery.length ? mode.gallery : (mode.frames || [])).slice();
  state.ringFrames = [];
  state.galleryIndex = 0;
  state.panX = state.panY = 0;
  state.zoom = state.targetZoom = 1;
  showStage('gallery');
  hideEmpty();
  el.stage.style.setProperty('--v-zoom', '1');
  applyPan();
  setHidden(el.dragHint, false);
  hideViewButtons();
  setHidden(el.angle, true);
  const autoBtn = el.tools && el.tools.querySelector('[data-act="auto"]');
  if (autoBtn) setHidden(autoBtn, true);
  el.stage.classList.remove('has-modes');
  if (!items.length) {
    showStage('empty');
    setHidden(el.thumbs, true);
    showEmpty(T.noMedia, T.noMedia);
    return;
  }
  state.mode.gallery = items;
  const multi = items.length > 1;
  for (const btn of el.galleryView.querySelectorAll('[data-act="galPrev"], [data-act="galNext"]')) btn.disabled = !multi;
  preloadImages(items.map((i) => i.url));
  setGalleryIndex(0);
  buildThumbs(items, 0);
  hideLoader();
  setStatus(items.length > 1 ? T.readyGallery : T.readyGallery);
}

/* ---------------- rejim almashtirish ---------------- */
function switchMode(id) {
  const mode = availableModes.find((m) => m.id === id) || availableModes[0];
  if (!mode) return;
  state.modeId = mode.id;
  state.mode = mode;
  syncModeTabs();
  state.mountToken += 1;
  const token = state.mountToken;
  disposeModel();
  hideEmpty();
  el.stage.style.setProperty('--v-zoom', '1');
  applyPan();
  state.theta = state.targetTheta = 0;
  state.phi = state.targetPhi = Math.PI / 2;
  state.zoom = state.targetZoom = 1;
  state.ringAngle = state.ringTarget = 0;
  state.ringIndex = -1;
  state.galleryIndex = 0;
  state.panX = state.panY = 0;
  state.ringFrames = [];
  buildThumbs([], -1);
  updatePanel(mode, mode.status === 'model' ? 'model' : mode.status === '360' ? 'ring' : mode.status === 'gallery' ? 'gallery' : 'empty');

  if (mode.status === 'model' && mode.model && mode.model.url) {
    mountModel(mode, token).catch(() => modelFailed(mode, token));
  } else if (mode.status === '360' && mode.frames && mode.frames.length >= 2) {
    mountRing(mode, token);
  } else if ((mode.gallery && mode.gallery.length) || (mode.frames && mode.frames.length)) {
    mountGallery(mode, token);
  } else {
    showStage('empty');
    hideLoader();
    hideViewButtons();
    setHidden(el.thumbs, true);
    setHidden(el.dragHint, true);
    setHidden(el.angle, true);
    const autoBtn = el.tools && el.tools.querySelector('[data-act="auto"]');
    if (autoBtn) setHidden(autoBtn, true);
    showEmpty(T.empty, T.noMedia);
    setStatus(T.noMedia);
  }
}

/* ---------------- animatsiya halqasi ---------------- */
function startLoop() {
  if (state.loopId) return;
  state.lastTs = 0;
  const step = (ts) => {
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) / 1000) : 0;
    state.lastTs = ts;

    if (state.kind === 'model' && state.model) {
      if (autoActive()) state.targetTheta += dt * 0.55;
      updateModelCamera(Math.min(1, dt * 12));
      state.model.renderer.render(state.model.scene, state.model.camera);
      const deg = Math.round(norm360((state.theta * 180) / Math.PI));
      setText(el.angleText, `${deg}°`);
    } else if (state.kind === 'ring' && state.ringFrames.length) {
      if (autoActive()) state.ringTarget += dt * 16;
      state.ringAngle += wrapPi(rad(state.ringTarget - state.ringAngle)) * Math.min(1, dt * 12);
      const idx = nearestFrameIndex(state.ringAngle);
      setRingFrame(idx);
      setText(el.angleText, `${Math.round(norm360(state.ringAngle))}°`);
    }
    state.loopId = requestAnimationFrame(step);
  };
  state.loopId = requestAnimationFrame(step);
}

/* ---------------- pointer: tortish, pinch ---------------- */
function pointerPos(ev) {
  const rect = el.stage.getBoundingClientRect();
  return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
}

el.stage.addEventListener('pointerdown', (ev) => {
  if (ev.button != null && ev.button !== 0 && ev.pointerType === 'mouse') return;
  el.stage.setPointerCapture && el.stage.setPointerCapture(ev.pointerId);
  const p = pointerPos(ev);
  state.pointers.set(ev.pointerId, p);
  state.dragging = true;
  el.stage.classList.add('is-dragging');
  pauseAuto(2600);
  if (state.pointers.size === 1) {
    state.drag = { x: p.x, y: p.y, startX: p.x, startY: p.y, moved: 0 };
    state.pinch = null;
  } else if (state.pointers.size === 2) {
    const pts = [...state.pointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    state.pinch = { dist: Math.max(1, dist), zoom: state.targetZoom };
    state.drag = null;
  }
  ev.preventDefault();
}, { passive: false });

el.stage.addEventListener('pointermove', (ev) => {
  if (!state.pointers.has(ev.pointerId)) return;
  const p = pointerPos(ev);
  state.pointers.set(ev.pointerId, p);
  pauseAuto(2600);

  if (state.pointers.size >= 2 && state.pinch) {
    const pts = [...state.pointers.values()];
    const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    setZoom(state.pinch.zoom * (dist / state.pinch.dist));
    ev.preventDefault();
    return;
  }
  if (!state.drag) return;
  const dx = p.x - state.drag.x;
  const dy = p.y - state.drag.y;
  state.drag.x = p.x;
  state.drag.y = p.y;
  state.drag.moved += Math.abs(dx) + Math.abs(dy);

  if (state.kind === 'model') {
    state.targetTheta -= dx * 0.0072;
    state.targetPhi = clamp(state.targetPhi - dy * 0.0062, 0.34, Math.PI - 0.34);
  } else if (state.kind === 'ring') {
    state.ringTarget -= dx * 0.55;
  } else if (state.kind === 'gallery') {
    if (state.targetZoom > 1.05) {
      state.panX += dx;
      state.panY += dy;
      state.panX = clamp(state.panX, -260, 260);
      state.panY = clamp(state.panY, -260, 260);
      applyPan();
    }
  }
  ev.preventDefault();
}, { passive: false });

function endPointer(ev) {
  if (!state.pointers.has(ev.pointerId)) return;
  const p = state.pointers.get(ev.pointerId);
  state.pointers.delete(ev.pointerId);
  try { el.stage.releasePointerCapture && el.stage.releasePointerCapture(ev.pointerId); } catch { /* */ }

  if (state.pointers.size === 1) {
    const rest = [...state.pointers.values()][0];
    state.drag = { x: rest.x, y: rest.y, startX: rest.x, startY: rest.y, moved: 0 };
    state.pinch = null;
    return;
  }
  if (state.pointers.size === 0) {
    const drag = state.drag;
    state.drag = null;
    state.pinch = null;
    state.dragging = false;
    el.stage.classList.remove('is-dragging');
    pauseAuto(1000);
    if (state.kind === 'gallery' && drag && state.targetZoom <= 1.05) {
      const dx = (p && drag.startX != null) ? p.x - drag.startX : 0;
      if (Math.abs(dx) > 46) setGalleryIndex(state.galleryIndex + (dx < 0 ? 1 : -1));
    }
  }
}
el.stage.addEventListener('pointerup', endPointer);
el.stage.addEventListener('pointercancel', endPointer);
el.stage.addEventListener('lostpointercapture', endPointer);

/* g'ildirak bilan zoom */
el.stage.addEventListener('wheel', (ev) => {
  const delta = ev.deltaY || 0;
  if (!delta) return;
  const factor = Math.exp(-delta * 0.0016);
  setZoom(state.targetZoom * factor);
  pauseAuto(1400);
  ev.preventDefault();
}, { passive: false });

/* ---------------- tugmalar ---------------- */
el.tools.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-act]');
  if (!btn || !el.tools.contains(btn)) return;
  const act = btn.dataset.act;
  if (act === 'zoomIn') setZoom(state.targetZoom * 1.18);
  else if (act === 'zoomOut') setZoom(state.targetZoom / 1.18);
  else if (act === 'reset') resetView();
  else if (act === 'auto') setAuto(!state.auto);
  else if (act === 'full') toggleFullscreen();
});

el.viewBtns.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-view]');
  if (!btn || btn.disabled) return;
  goToView(btn.dataset.view);
});

el.galleryView.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-act]');
  if (!btn) return;
  if (btn.dataset.act === 'galPrev') setGalleryIndex(state.galleryIndex - 1);
  if (btn.dataset.act === 'galNext') setGalleryIndex(state.galleryIndex + 1);
});

function resetView() {
  state.targetTheta = nearestAngle(state.theta, 0);
  state.targetPhi = Math.PI / 2;
  state.targetZoom = 1;
  state.zoom = 1;
  state.ringTarget = nearestDeg(state.ringAngle, 0);
  state.panX = state.panY = 0;
  el.stage.style.setProperty('--v-zoom', '1');
  applyPan();
  if (state.kind === 'ring') {
    state.ringAngle = state.ringTarget;
    setRingFrame(nearestFrameIndex(state.ringAngle));
    setText(el.angleText, '0°');
  }
  if (state.kind === 'gallery') setGalleryIndex(0);
  pauseAuto(600);
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      const p = el.stage.requestFullscreen ? el.stage.requestFullscreen() : null;
      if (p && p.catch) p.catch(() => { /* brauzer ruxsat bermadi */ });
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => { /* */ });
    }
  } catch { /* */ }
}

document.addEventListener('fullscreenchange', () => {
  const fs = document.fullscreenElement === el.stage;
  const btn = el.tools && el.tools.querySelector('[data-act="full"]');
  if (btn) btn.setAttribute('aria-pressed', fs ? 'true' : 'false');
  if (state.model && state.model.resize) setTimeout(state.model.resize, 60);
});

/* ---------------- klaviatura ---------------- */
el.stage.addEventListener('keydown', (ev) => {
  const key = ev.key;
  const step = ev.shiftKey ? 30 : 12;
  let handled = true;
  if (key === 'ArrowLeft') {
    if (state.kind === 'model') state.targetTheta += rad(step);
    else if (state.kind === 'ring') jumpRing(state.ringAngle + step);
    else if (state.kind === 'gallery') setGalleryIndex(state.galleryIndex - 1);
    else handled = false;
  } else if (key === 'ArrowRight') {
    if (state.kind === 'model') state.targetTheta -= rad(step);
    else if (state.kind === 'ring') jumpRing(state.ringAngle - step);
    else if (state.kind === 'gallery') setGalleryIndex(state.galleryIndex + 1);
    else handled = false;
  } else if (key === 'ArrowUp') {
    if (state.kind === 'model') state.targetPhi = clamp(state.targetPhi - rad(step), 0.34, Math.PI - 0.34);
    else if (state.kind === 'gallery') setGalleryIndex(state.galleryIndex - 1);
    else handled = false;
  } else if (key === 'ArrowDown') {
    if (state.kind === 'model') state.targetPhi = clamp(state.targetPhi + rad(step), 0.34, Math.PI - 0.34);
    else if (state.kind === 'gallery') setGalleryIndex(state.galleryIndex + 1);
    else handled = false;
  } else if (key === '+' || key === '=') setZoom(state.targetZoom * 1.15);
  else if (key === '-' || key === '_') setZoom(state.targetZoom / 1.15);
  else if (key === ' ') setAuto(!state.auto);
  else if (key === 'r' || key === 'R') resetView();
  else if (key === 'f' || key === 'F') toggleFullscreen();
  else handled = false;
  if (handled) {
    pauseAuto(1800);
    ev.preventDefault();
  }
});

/* sahifa ko'rinmasa animatsiyani to'xtatamiz (batareya uchun) */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state.loopId) cancelAnimationFrame(state.loopId);
    state.loopId = 0;
  } else if (state.kind === 'model' || state.kind === 'ring') {
    startLoop();
  }
});

/* ---------------- ma'lumotni yuklash ---------------- */
function selectInitialMode(modes, defaultMode) {
  const present = modes.filter((m) => m && m.status !== 'empty');
  if (!present.length) return null;
  return present.find((m) => m.id === defaultMode) || present.find((m) => m.id === 'product') || present[0];
}

async function boot() {
  applyStaticI18n();
  state.slug = slugFromPath();
  if (!state.slug) {
    showEmpty(T.notFound, T.notFoundText);
    setStatus(T.notFound);
    return;
  }
  showLoader(T.loading);
  setStatus(T.loading);
  let res;
  try {
    res = await fetch(`/api/products/${encodeURIComponent(state.slug)}/360`, {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    showEmpty(T.error, T.errorText);
    setStatus(T.error);
    return;
  }
  if (res.status === 404) {
    showEmpty(T.notFound, T.notFoundText);
    setStatus(T.notFound);
    return;
  }
  if (!res.ok) {
    showEmpty(T.error, T.errorText);
    setStatus(T.error);
    return;
  }
  let data;
  try { data = await res.json(); } catch {
    showEmpty(T.error, T.errorText);
    setStatus(T.error);
    return;
  }
  state.data = data;
  applyProduct(data);
  const allModes = Array.isArray(data.modes) ? data.modes : [];
  const modes = allModes.filter((m) => m && m.status !== 'empty');
  const initial = selectInitialMode(allModes, data.defaultMode);
  if (!initial) {
    // Hech qanday model yoki rasm yo'q: soxta 3D yasamaymiz.
    renderModeTabs([], '');
    state.mode = null;
    state.modeId = '';
    updatePanel(null, 'empty');
    showStage('empty');
    hideLoader();
    hideViewButtons();
    setHidden(el.thumbs, true);
    setHidden(el.dragHint, true);
    setHidden(el.angle, true);
    const autoBtn = el.tools && el.tools.querySelector('[data-act="auto"]');
    if (autoBtn) setHidden(autoBtn, true);
    showEmpty(T.empty, (data.viewer && data.viewer.note && (data.viewer.note[lang] || data.viewer.note.uz)) || T.noMedia);
    setStatus(T.noMedia);
    return;
  }
  renderModeTabs(modes, initial.id);
  switchMode(initial.id);
}

boot().catch(() => {
  showEmpty(T.error, T.errorText);
  setStatus(T.error);
});

// Faqat ?debug=1 bilan ochiladigan diagnostika (ishlab chiqish/qq support uchun).
if (new URLSearchParams(location.search).has('debug')) {
  window.__v360Debug = () => ({
    kind: state.kind, modeId: state.modeId, slug: state.slug,
    ringAngle: state.ringAngle, ringTarget: state.ringTarget,
    theta: state.theta, targetTheta: state.targetTheta,
    zoom: state.zoom, targetZoom: state.targetZoom,
    auto: state.auto, autoPauseUntil: state.autoPauseUntil, dragging: state.dragging,
    viewState: state.viewState, ringFrames: state.ringFrames.map((f) => ({ angle: f.angle, slot: f.slot })),
  });
  window.__v360Go = (view) => goToView(view);
}
