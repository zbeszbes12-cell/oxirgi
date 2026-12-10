'use strict';
// Mahsulotni 3D / 360° ko'rish.
//
// Tartib (halollik birinchi o'rinda):
//   1) Sotuvchi/admin yuklagan haqiqiy GLB/GLTF model  -> Three.js bilan ko'rsatiladi.
//   2) Turli tomondan tasdiqlangan haqiqiy rasmlar      -> rasm-kadrlar halqasi (360°).
//   3) Faqat bitta rasm bo'lsa                         -> galereya (orqa tomon o'ylab topilmaydi).
//   4) Hech narsa yo'q bo'lsa                          -> ochiq xabar, soxta 3D yasalmaydi.
//
// Internetdan rasm qidirish faqat admin/sotuvchi so'roviga ko'ra ishlaydi va
// topilganlar avtomatik saytga qo'shilmaydi: avval egasi ruxsatni tasdiqlaydi.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { db, LIVE } = require('./db');
const { askOpenai } = require('./openai');
const W = require('./web-image');
const A3D = require('./ai3d');

const MAX_FRAMES = 24;
const SEARCH_BUDGET = 22_000;
const DISCOVERY_TTL = 10 * 60_000;
const DISCOVERY_MAX = 24;
const SLOT_ANGLE = { front: 0, right: 90, back: 180, left: 270, angle: 45, top: 315, bottom: 135 };
const SLOTS = Object.keys(SLOT_ANGLE);
const MODE_LABEL = { product: { uz: 'Mahsulot', ru: 'Товар' }, box: { uz: 'Qutisi', ru: 'Коробка' } };

// Admin "AI topdi" ro'yxati: token -> nomzodlar (xotirada, 10 daqiqa).
const discoveries = new Map();

function productBySlug(slug) {
  return db.prepare(`SELECT id, slug, name_uz, name_ru, brand, sku, image, category, price
    FROM products WHERE slug=? AND ${LIVE}`).get(String(slug || ''));
}

/* ---------------- rasm tekshirish (eski API bilan mos) ---------------- */
function imageMime(buf, type) {
  const k = W.imageKind(buf);
  if (k) return k;
  const ct = String(type || '').toLowerCase();
  if (buf.length > 16 && buf.subarray(4, 8).toString() === 'ftyp') {
    const brand = buf.subarray(8, 12).toString().toLowerCase();
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }
  if (/^image\/(jpeg|jpg|png|webp)$/.test(ct)) return ct.replace('jpg', 'jpeg');
  return '';
}

function validate(buf, type) {
  if (!buf || buf.length < 12_000 || buf.length > 4 * 1024 * 1024) return null;
  const mime = imageMime(buf, type);
  if (!mime) return null;
  const sz = W.imageSize(buf);
  if (sz) {
    if (Math.min(sz.w, sz.h) < 240) return null;
    if (sz.w / sz.h > 2.4 || sz.h / sz.w > 2.4) return null;
  }
  return { mime, w: sz ? sz.w : null, h: sz ? sz.h : null };
}

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function baseQueries(name, brand) {
  const n = clean([brand, name].filter(Boolean).join(' '), 160) || clean(name, 160);
  return [
    n,
    `${n} front view official product photo`,
    `${n} back view official product photo`,
    `${n} left side view`,
    `${n} right side view`,
    `${n} top angle view`,
  ].map((q) => clean(q, 120)).filter(Boolean);
}

function parseJson(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(s); } catch { /* pastda */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* */ } }
  return null;
}

async function aiQueries(name, brand, signal) {
  try {
    const raw = await askOpenai({
      system: 'You are an image-search query planner for an electronics shop. Return ONLY JSON: {"queries":["..."]}. Make 4 short English image search queries for the exact product: front, back, left/right side and top/angle views. The device must be unboxed and alone: never ask for retail box or packaging. Keep the exact brand and model; never invent model numbers. No markdown.',
      messages: [{ role: 'user', text: `Product: ${clean(name, 160) || 'unknown'}\nBrand: ${clean(brand, 60) || 'unknown'}` }],
      json: true, maxTokens: 320, timeoutMs: 8000, fast: true, temperature: 0.1,
    });
    const d = parseJson(raw);
    const list = Array.isArray(d && d.queries) ? d.queries : [];
    return list.map((q) => clean(q, 120)).filter((q) => q.length > 2).slice(0, 5);
  } catch { return []; }
}

/* ---------------- lokal fayllar ---------------- */
function localPath(url) {
  const s = String(url || '');
  if (!/^\/(uploads|images)\/[\w.\-]+$/i.test(s)) return null;
  const isUp = s.startsWith('/uploads/');
  const base = isUp ? cfg.uploadDir : path.join(cfg.publicDir, 'images');
  return path.join(base, s.slice(isUp ? '/uploads/'.length : '/images/'.length));
}

function localImage(url) {
  const file = localPath(url);
  if (!file) return null;
  try {
    const buf = fs.readFileSync(file);
    if (buf.length < 64) return null;
    const mime = imageMime(buf, '');
    if (!mime) return null;
    const sz = W.imageSize(buf);
    return { buf, mime, w: sz ? sz.w : null, h: sz ? sz.h : null };
  } catch { return null; }
}

/* ---------------- ommaviy media modeli ---------------- */
function mediaPublicUrl(product, row) {
  if (/^\/(uploads|images)\//i.test(row.url)) return row.url;
  return `/api/products/${encodeURIComponent(product.slug)}/media/${row.id}`;
}

function buildFrames(product, rows, version, allowShopFallback) {
  const angles = new Set();
  const images = rows.filter((r) => r.kind === 'image');
  const frames = images.map((r, i) => {
    let angle = Number(r.angle);
    if (!Number.isFinite(angle) || (angle === 0 && r.slot !== 'front')) angle = SLOT_ANGLE[r.slot] ?? Math.round((i * 360) / Math.max(1, images.length));
    angle = ((Math.round(angle) % 360) + 360) % 360;
    // Ikki kadr bir xil burchakka tushsa, keyingisini eng yaqin bo'sh joyga suramiz.
    let n = 0;
    while (angles.has(angle) && n < 24) { angle = (angle + 15) % 360; n++; }
    angles.add(angle);
    const url = mediaPublicUrl(product, r);
    return {
      id: r.id, url, angle,
      slot: SLOTS.includes(r.slot) ? r.slot : 'angle',
      view: SLOTS.includes(r.slot) ? r.slot : 'angle',
      source: r.source || 'upload', license: r.license || '', attribution: r.attribution || '',
      mime: '', w: null, h: null,
    };
  }).sort((a, b) => a.angle - b.angle);
  // Mahsulotning o'z rasmini zaxira sifatida qo'shamiz (agar boshqa rasm yo'q bo'lsa).
  // Faqat "product" rejimida: quti rejimiga mahsulot rasmini qutisi deb ko'rsatmaymiz.
  if (allowShopFallback && !frames.length && product.image) {
    const img = localImage(product.image);
    if (img) {
      frames.push({
        id: null, url: product.image, angle: 0, slot: 'front', view: 'front',
        source: 'shop', license: 'own', attribution: '', mime: img.mime, w: img.w, h: img.h,
        buf: img.buf,
        legacyUrl: `/api/products/${encodeURIComponent(product.slug)}/360/frame/0?v=${version}`,
      });
    }
  }
  return frames;
}

function buildGallery(product, rows, frames) {
  const gallery = rows.filter((r) => r.kind === 'image').map((r) => ({
    id: r.id, url: mediaPublicUrl(product, r), slot: SLOTS.includes(r.slot) ? r.slot : 'angle',
    source: r.source || 'upload', license: r.license || '', attribution: r.attribution || '',
  }));
  if (!gallery.length && frames.length) {
    for (const f of frames) gallery.push({ id: f.id, url: f.url, slot: f.slot, source: f.source, license: f.license, attribution: f.attribution });
  }
  return gallery;
}

function noteFor(mode) {
  if (mode.status === 'model') {
    if (mode.model && mode.model.source === 'meshy-ai') {
      return {
        code: 'ai_model',
        uz: "Bu 3D model rasmlar asosida sun'iy intellekt yaratgan taxminiy rekonstruksiya. Bu fotogrammetriya emas: ko'rinmagan tomonlar va mayda detallar aniqlikda farq qilishi mumkin.",
        ru: 'Эта 3D-модель — приблизительная реконструкция, созданная ИИ по фотографиям. Это не фотограмметрия: невидимые стороны и мелкие детали могут отличаться.',
      };
    }
    return {
      code: 'real_model',
      uz: "Bu mahsulot uchun haqiqiy 3D model (GLB/GLTF) yuklangan — uni har tomondan aylantirib ko'rishingiz mumkin.",
      ru: 'Для этого товара загружена настоящая 3D-модель (GLB/GLTF) — её можно вращать со всех сторон.',
    };
  }
  if (mode.status === '360') {
    return {
      code: 'verified_frames',
      uz: "360° ko'rinish tasdiqlangan haqiqiy rasmlardan yig'ilgan. Orqa tomon o'ylab topilmagan.",
      ru: 'Круговой обзор собран из подтверждённых реальных фотографий. Обратная сторона не выдумана.',
    };
  }
  if (mode.status === 'gallery') {
    const onlyShop = mode.gallery.length === 1 && mode.gallery[0].source === 'shop';
    if (onlyShop) {
      return {
        code: 'single_image',
        uz: "Hozircha faqat bitta tasdiqlangan rasm mavjud. Haqiqiy 360° uchun qo'shimcha tomondan olingan rasmlar yoki GLB model kerak — ular yuklanmaguncha orqa tomon ko'rsatilmaydi.",
        ru: 'Пока есть только одно подтверждённое фото. Для настоящего 360° нужны снимки с других сторон или GLB-модель — без них обратная сторона не показывается.',
      };
    }
    return {
      code: 'gallery_only',
      uz: "Bu mahsulotda to'liq 360° uchun yetarli tasdiqlangan rasm yo'q — galereya ko'rsatilmoqda.",
      ru: 'Для полного 360° недостаточно подтверждённых фото — показана галерея.',
    };
  }
  return {
    code: 'no_media',
    uz: "Bu mahsulot uchun 3D model yoki rasmlar hali yuklanmagan. Soxta model yaratilmaydi.",
    ru: 'Для этого товара ещё нет 3D-модели или фотографий. Поддельная модель не создаётся.',
  };
}

function buildMode(product, id, rows, version) {
  const models = rows.filter((r) => r.kind === 'model').map((r) => ({
    id: r.id, url: mediaPublicUrl(product, r), source: r.source || 'upload',
    license: r.license || '', attribution: r.attribution || '',
    mime: /\.gltf$/i.test(r.url) ? 'model/gltf+json' : 'model/gltf-binary',
  }));
  const frames = buildFrames(product, rows, version, id === 'product');
  const gallery = buildGallery(product, rows, frames);
  const status = models.length ? 'model' : frames.length >= 2 ? '360' : gallery.length ? 'gallery' : 'empty';
  const mode = { id, label: MODE_LABEL[id], status, model: models[0] || null, models, frames, gallery, count: frames.length };
  mode.note = noteFor(mode);
  return mode;
}

function buildEntry(product) {
  const rows = db.prepare('SELECT * FROM product_media WHERE product_id=? AND verified=1 ORDER BY mode, kind, sort, angle, id').all(product.id);
  const version = crypto.createHash('sha1')
    .update(String(product.slug) + '|' + String(product.image || '') + '|' + rows.map((r) => `${r.id}:${r.url}:${r.angle}`).join(','))
    .digest('hex').slice(0, 10);
  const modes = ['product', 'box'].map((id) => buildMode(product, id, rows.filter((r) => r.mode === id), version));
  const present = modes.filter((m) => m.status !== 'empty');
  const primary = present.find((m) => m.id === 'product') || present[0] || modes[0];
  const defaultMode = primary.id;
  const updatedAt = rows.reduce((s, r) => Math.max(s, Number(r.created_at) || 0), 0);
  return { product, modes, primary, defaultMode, version, updatedAt, ai: primary.frames.some((f) => f.source && f.source !== 'shop' && f.source !== 'upload') };
}

async function get360(slug) {
  const product = productBySlug(slug);
  if (!product) return null;
  return { product, entry: buildEntry(product), cached: false };
}

function publicMode(mode) {
  return {
    id: mode.id, label: mode.label, status: mode.status, count: mode.count, note: mode.note,
    model: mode.model ? { url: mode.model.url, mime: mode.model.mime, source: mode.model.source, license: mode.model.license, attribution: mode.model.attribution } : null,
    frames: mode.frames.map((f) => ({
      url: f.url, angle: f.angle, view: f.view, slot: f.slot, source: f.source,
      license: f.license, attribution: f.attribution, mime: f.mime, w: f.w, h: f.h,
    })),
    gallery: mode.gallery,
  };
}

function publicResult(product, entry, cached) {
  const p = entry.primary;
  const frames = p.frames.map((f, i) => ({
    url: f.legacyUrl || f.url,
    mime: f.mime, w: f.w, h: f.h, source: f.source,
    view: f.view || '', angle: Number(f.angle) || 0,
  }));
  return {
    slug: product.slug,
    name: { uz: product.name_uz, ru: product.name_ru },
    brand: product.brand || '',
    sku: product.sku || '',
    price: product.price,
    image: product.image || '',
    count: frames.length,
    ai: !!entry.ai,
    cached: !!cached,
    frames,
    defaultMode: entry.defaultMode,
    modes: entry.modes.map(publicMode),
    viewer: {
      status: p.status,
      note: p.note,
      capabilities: {
        model: !!p.model,
        frames: p.frames.length >= 2,
        gallery: p.gallery.length > 0,
        box: entry.modes.some((m) => m.id === 'box' && m.status !== 'empty'),
      },
      aiModel: !!(p.model && p.model.source === 'meshy-ai'),
      // Haqiqiy mesh generatsiyasi (rasm -> 3D) pullik provayder talab qiladi.
      // Kalit bo'lmasa soxta model yasamaymiz — buni API ham, UI ham ochiq aytadi.
      meshGeneration: A3D.meshCapability(),
      meshProvider: 'meshy',
    },
    updatedAt: entry.updatedAt || null,
  };
}

async function getFrame(slug, index) {
  const product = productBySlug(slug);
  if (!product) return null;
  const entry = buildEntry(product);
  const f = entry.primary.frames[Number(index)];
  if (!f) return null;
  if (f.buf && f.mime) return { buf: f.buf, mime: f.mime };
  const img = localImage(f.url);
  if (img) return { buf: img.buf, mime: img.mime };
  return null;
}

async function getMedia(slug, id) {
  const product = productBySlug(slug);
  if (!product) return null;
  const row = db.prepare('SELECT * FROM product_media WHERE id=? AND product_id=? AND kind=? AND verified=1').get(Number(id), product.id, 'image');
  if (!row) return null;
  const img = localImage(row.url);
  if (img) return img;
  if (/^https?:\/\//i.test(row.url)) {
    try {
      const g = await W.safeGet(row.url, { maxBytes: 4 * 1024 * 1024, timeoutMs: 8000 });
      const mime = imageMime(g.buf, g.type);
      return mime ? { buf: g.buf, mime } : null;
    } catch { return null; }
  }
  return null;
}

/* ---------------- AI/rasm qidiruv (faqat admin tasdig'i uchun) ---------------- */
const PACK_RE = /\b(retail\s+box|box|boxes|packaging|packaged|carton|sealed|unboxing|quti|korobka)\b/i;
const COLLAGE_RE = /\b(front\s+and\s+back|back\s+and\s+front|both\s+(the\s+)?(front|back)|front\s*&\s*back|two\s+views?|2\s*views?|collage|multiple\s+angles|comparison|vs)\b/i;
const BAD_RE = /\b(logo|sprite|icon|favicon|placeholder|avatar|banner|1x1|pixel|watermark)\b/i;
const GENERIC = new Set(['the', 'and', 'with', 'for', 'official', 'product', 'photo', 'new', 'original', 'smartphone', 'phone', 'series']);
// Mahsulotga aloqasi yo'q, lekin Google/Bing'da osongina chiqib qoladigan manbalar.
// Masalan "Redmi Note 13" qidiruvida ilmiy/tibbiy rasm bazalari ham chiqadi —
// ularni mahsulot rasmi deb ko'rsatish xato. Bunday hostlar butunlay rad etiladi.
const BAD_HOST_RE = /(^|\.)(ncbi\.nlm\.nih\.gov|nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|researchgate\.net|sciencedirect\.com|springer\.com|mdpi\.com|nature\.com|wikipedia\.org|wikimedia\.org|shutterstock\.com|istockphoto\.com|gettyimages\.com|dreamstime\.com|alamy\.com|123rf\.com|depositphotos\.com|freepik\.com)$/i;
// Ishonchli manbalar: matn (sarlavha) bo'sh bo'lsa ham, faqat shu hostlardan rasm olamiz.
const TRUSTED_HOST_RE = /\b(apple|samsung|xiaomi|mi\.com|sony|lg\.com|huawei|honor|anker|logitech|dyson|bosch|philips|jbl|canon|nikon|garmin|amazon|mediamarkt|bestbuy|gsmarena|uzum|asaxiy|olx)\b/i;

function profileOf(name, brand) {
  const toks = String(`${brand} ${name}`).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !GENERIC.has(w));
  return { tokens: [...new Set(toks)].slice(0, 10), brand: String(brand || '').toLowerCase().trim() };
}

function relevant(profile, text) {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return false; // matn yo'q: nom mosligini isbotlab bo'lmaydi
  if (profile.brand && !t.includes(profile.brand)) return false;
  const hit = profile.tokens.filter((w) => t.includes(w)).length;
  return hit / Math.max(1, Math.min(profile.tokens.length, 6)) >= 0.45;
}

// Nomzodni qabul qilamizmi? Matn bo'lsa — brend/model mosligi majburiy.
// Matn bo'lmasa (CDN xesh URL) — faqat ishonchli host bo'lsa.
function acceptCandidate(profile, host, text) {
  if (BAD_HOST_RE.test(String(host || ''))) return false;
  const hasText = !!String(text || '').trim();
  if (hasText) return relevant(profile, text);
  return TRUSTED_HOST_RE.test(String(host || ''));
}

function delayed(ms, value) {
  let timer;
  const p = new Promise((resolve) => { timer = setTimeout(() => resolve(value), ms); });
  return { p, cancel: () => clearTimeout(timer) };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) { const at = i++; if (at >= items.length) return; try { out[at] = await fn(items[at], at); } catch { out[at] = null; } }
  }));
  return out;
}

// Mahsulot nomi/brendi bo'yicha haqiqiy rasmlarni qidiradi va yuklaydi.
// MUHIM: faqat nomi/brendi/modeli mos keladigan rasmlar qaytadi. Mos kelmasa —
// bo'sh massiv (tasodifiy rasmni "mahsulot rasmi" deb ko'rsatmaymiz).
async function searchProductImages(name, brand, { mode = 'product', limit = 10, signal: outer, useAi = true, budget = SEARCH_BUDGET } = {}) {
  const profile = profileOf(name, brand);
  const isBox = mode === 'box';
  const queries = isBox
    ? [`${[brand, name].filter(Boolean).join(' ')} retail box packaging`, `${name} box`].map((q) => clean(q, 120))
    : baseQueries(name, brand).slice(0, 6);

  const ctrl = new AbortController();
  const signal = outer ? AbortSignal.any([outer, ctrl.signal]) : ctrl.signal;
  const stop = setTimeout(() => ctrl.abort(), budget);
  try {
    let IS = null;
    try { IS = require('./image-search'); } catch { /* */ }
    const lists = [];
    if (IS) {
      let aiList = [];
      if (useAi) {
        const extra = aiQueries(name, brand, signal);
        const late = delayed(6000, []);
        try { aiList = await Promise.race([extra, late.p]) || []; } catch { /* */ } finally { late.cancel(); }
      }
      const qs = [...new Set([...queries, ...aiList.slice(0, 2)])];
      const got = await Promise.allSettled(qs.map((q) => IS.candidatesFor(q, signal)));
      for (const g of got) if (g.status === 'fulfilled') lists.push(...g.value.map((c) => ({ ...c, query: qs[got.indexOf(g)] || '' })));
    }
    // Tavily (kalit bo'lsa) — qo'shimcha manba.
    const tv = await Promise.allSettled(queries.slice(0, 4).map((q) => W.tavilyCandidates(q, signal).catch(() => [])));
    for (const g of tv) if (g.status === 'fulfilled') for (const c of g.value) lists.push({ url: c.url, title: c.ctx || '', page: '', query: '' });

    const seen = new Set();
    const picked = [];
    for (const c of lists) {
      const url = String(c && c.url || '');
      if (!/^https?:/i.test(url) || seen.has(url)) continue;
      seen.add(url);
      const text = [c.title, c.page, c.query].filter(Boolean).join(' ');
      if (BAD_RE.test(url) || BAD_RE.test(text)) continue;
      if (!isBox && (PACK_RE.test(text) || COLLAGE_RE.test(text))) continue;
      let host = ''; try { host = new URL(url).hostname; } catch { /* */ }
      // Nomzodning manbasi/o'lchovi/brendi mos kelmasa — rad etamiz.
      if (!acceptCandidate(profile, host, text)) continue;
      let score = 0;
      if (profile.brand && host.includes(profile.brand)) score += 60;
      if (TRUSTED_HOST_RE.test(host)) score += 30;
      if (isBox && PACK_RE.test(text)) score += 40;
      if (/\b(pinterest|facebook|tiktok|imgur|reddit)\b/i.test(host)) score -= 60;
      const mn = Math.min(Number(c.w) || 0, Number(c.h) || 0);
      score += mn >= 900 ? 32 : mn >= 600 ? 24 : mn >= 400 ? 16 : 4;
      picked.push({ url, title: clean(c.title, 160), page: String(c.page || ''), source: host || 'web', score, w: Number(c.w) || 0, h: Number(c.h) || 0 });
    }
    picked.sort((a, b) => b.score - a.score);

    const candidates = [];
    const seenHash = new Set();
    const chunks = picked.slice(0, 40);
    for (let i = 0; i < chunks.length && candidates.length < limit; i += 6) {
      const got = await mapLimit(chunks.slice(i, i + 6), 6, async (c) => {
        const g = await W.safeGet(c.url, { maxBytes: 4 * 1024 * 1024, timeoutMs: 10_000, signal, referer: c.page || 'https://www.google.com/' });
        const v = validate(g.buf, g.type);
        if (!v) return null;
        return { ...c, buf: g.buf, ...v };
      });
      for (const f of got) {
        if (!f || candidates.length >= limit) continue;
        const h = crypto.createHash('sha1').update(f.buf).digest('hex');
        if (seenHash.has(h)) continue;
        seenHash.add(h);
        candidates.push(f);
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates;
  } finally { clearTimeout(stop); }
}

async function discoverMedia(slug, { limit = 10, mode = 'product', previewPrefix = '' } = {}) {
  // Admin yashirgan/arxiv mahsulotni ham qidirish uchun slug yoki id qabul qilamiz.
  const product = productBySlug(slug) || db.prepare(`SELECT id, slug, name_uz, name_ru, brand, sku, image, category, price
    FROM products WHERE id=?`).get(Number(slug));
  if (!product) return null;
  const name = product.name_ru || product.name_uz || product.slug;
  const brand = product.brand || '';
  const isBox = mode === 'box';
  const t0 = Date.now();
  const candidates = await searchProductImages(name, brand, { mode: isBox ? 'box' : 'product', limit, useAi: true });
  const token = crypto.randomBytes(18).toString('hex');
  discoveries.set(token, { at: Date.now(), productId: product.id, mode: isBox ? 'box' : 'product', candidates });
  for (const [k, v] of discoveries) if (Date.now() - v.at > DISCOVERY_TTL) discoveries.delete(k);
  return {
    token, slug: product.slug, ms: Date.now() - t0,
    candidates: candidates.map((c, i) => ({
      index: i,
      preview: `${previewPrefix || `/api/admin/products/${product.id}/media`}/discover/${token}/${i}`,
      source: c.source, title: c.title, page: c.page, w: c.w, h: c.h, score: c.score,
      view: guessView(c.title + ' ' + c.page),
    })),
  };
}

function guessView(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(back|rear|orqa)\b/.test(s)) return 'back';
  if (/\b(front|screen|display|face|oldi)\b/.test(s)) return 'front';
  if (/\b(side|profile|yon|left|right)\b/.test(s)) return 'side';
  if (/\b(top|angle|three[- ]quarter|corner|45)\b/.test(s)) return 'angle';
  return '';
}

function getDiscovery(token, productId, index) {
  const d = discoveries.get(String(token || ''));
  if (!d || Date.now() - d.at > DISCOVERY_TTL) return null;
  if (Number(productId) !== d.productId) return null;
  const c = d.candidates[Number(index)];
  return c || null;
}

module.exports = {
  get360, publicResult, getFrame, getMedia, productBySlug,
  discoverMedia, searchProductImages, getDiscovery, SLOTS, SLOT_ANGLE,
  _test: { validate, imageMime, baseQueries, buildEntry },
};
