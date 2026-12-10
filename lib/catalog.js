'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { db, settingInt, getSetting, LIVE } = require('./db');
const { listPageSummaries } = require('./pages');

const parse = (s, d) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : d; } catch { return d; } };

function publicProduct(r, has3d) {
  const instEnabled = !!r.inst_enabled && r.inst_months > 0 && r.inst_monthly > 0;
  return {
    id: r.slug, cat: r.category, brand: r.brand, sku: r.sku, price: r.price, old: r.old_price, stock: r.stock,
    pop: r.popularity, isNew: r.is_new, icon: r.icon, image: r.image || '',
    // Haqiqiy 3D model yoki kamida 2 ta tasdiqlangan tomon rasmi bo'lsagina true.
    // Shu belgi asosida do'kon 360° havolasini ko'rsatadi (soxta sahifa ochilmaydi).
    has3d: has3d === true,
    colors: parse(r.colors, []),
    name: { uz: r.name_uz, ru: r.name_ru }, short: { uz: r.short_uz, ru: r.short_ru },
    benefits: { uz: parse(r.benefits_uz, []), ru: parse(r.benefits_ru, []) },
    specs: { uz: parse(r.specs_uz, []), ru: parse(r.specs_ru, []) },
    installment: instEnabled ? {
      enabled: true, percent: Number(r.inst_percent) || 0, months: Number(r.inst_months) || 0,
      monthly: Number(r.inst_monthly) || 0, total: Number(r.inst_total) || 0, note: r.inst_note || '',
    } : { enabled: false, percent: 0, months: 0, monthly: 0, total: 0, note: '' },
  };
}
const adminProduct = (r) => {
  const s = r.seller_id ? db.prepare('SELECT name, shop FROM users WHERE id=?').get(r.seller_id) : null;
  return { ...publicProduct(r), dbId: r.id, active: r.active, hidden: r.hidden, sellerId: r.seller_id || null, seller: s ? (s.shop || s.name) : '' };
};

// Bir marta so'rovda barcha mahsulotlar uchun 3D/360 media borligini aniqlaymiz.
// "Bor" = tasdiqlangan model YOKI "product" rejimida kamida 2 ta tasdiqlangan rasm.
function viewerFlags() {
  const map = new Map();
  let rows = [];
  try {
    rows = db.prepare(`SELECT product_id, kind, mode, COUNT(*) AS n
      FROM product_media WHERE verified=1 GROUP BY product_id, kind, mode`).all();
  } catch { return map; }
  const acc = new Map();
  for (const r of rows) {
    const cur = acc.get(r.product_id) || { model: false, frames: 0 };
    if (r.kind === 'model') cur.model = true;
    // Bitta rejim ichida kamida 2 ta rasm bo'lishi kerak (rejimlar aralashtirilmaydi).
    else cur.frames = Math.max(cur.frames, Number(r.n) || 0);
    acc.set(r.product_id, cur);
  }
  for (const [pid, f] of acc) map.set(pid, !!(f.model || f.frames >= 2));
  return map;
}

const listProducts = () => {
  const flags = viewerFlags();
  return db.prepare(`SELECT * FROM products WHERE ${LIVE} ORDER BY popularity DESC, id`).all()
    .map((r) => publicProduct(r, flags.get(r.id)));
};
const listCategories = () => db.prepare('SELECT * FROM categories ORDER BY sort, slug').all()
  .map((c) => ({ slug: c.slug, name: { uz: c.name_uz, ru: c.name_ru }, icon: c.icon, tint: c.tint, sort: c.sort }));

function findImage(base) {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    if (fs.existsSync(path.join(cfg.publicDir, 'images', `${base}.${ext}`))) return `/images/${base}.${ext}`;
  }
  return '';
}

function publicConfig() {
  return {
    baseUrl: cfg.baseUrl,
    freeFrom: settingInt('free_from'), deliveryFee: settingInt('delivery_fee'),
    orderTtlMin: settingInt('order_ttl_min'), paymentMode: cfg.payment.mode, heroImage: findImage('banner-hero-1'),
    contact: { phone: getSetting('contact_phone') || '', telegram: getSetting('contact_telegram') || '', address: getSetting('contact_address') || '', hours: getSetting('contact_hours') || '' },
    categories: listCategories(),
    pages: listPageSummaries(),
  };
}

// public/images/<slug>.* mavjud bo'lsa, rasmi bo'sh mahsulotlarga avtomatik bog'laydi
function linkLocalImages() {
  const rows = db.prepare("SELECT id, slug FROM products WHERE image=''").all();
  for (const r of rows) { const img = findImage(r.slug); if (img) db.prepare('UPDATE products SET image=? WHERE id=?').run(img, r.id); }
}

module.exports = { publicProduct, adminProduct, listProducts, listCategories, publicConfig, linkLocalImages, findImage, parse };
