'use strict';
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { db, tx, getSetting, setSetting } = require('./db');
const { hashPassword, token } = require('./util');
const { linkLocalImages } = require('./catalog');
const { seedPages } = require('./pages');

const i18n = (l) => JSON.parse(fs.readFileSync(path.join(cfg.publicDir, 'i18n', `${l}.json`), 'utf8'));

const CATS = [
  ['phones', 'phone', '#E6EBFF'], ['accessories', 'plug', '#FFE9DF'], ['audio', 'headphones', '#E3F4EC'],
  ['watches', 'watch', '#F1E8FF'], ['smarthome', 'house', '#FFF3D6'], ['pc', 'mouse', '#E1F0F8'], ['gaming', 'gamepad', '#FFE4EA'],
];
// id, kategoriya, brend, narx, eski narx, qoldiq, mashhurlik, yangi, sku, ikonka, ranglar
const PRODUCTS = [
  ['p1', 'phones', 'Samsung', 3290000, 0, 12, 98, 1, 'SM-A256E/DS', 'phone',
    [{ uz: "Qora-ko'k", ru: 'Чёрно-синий' }, { uz: "Och ko'k", ru: 'Голубой' }]],
  ['p2', 'accessories', 'Anker', 189000, 249000, 40, 90, 0, 'A2331', 'plug', []],
  ['p3', 'audio', 'Xiaomi', 349000, 0, 25, 95, 1, 'Redmi Buds 5', 'headphones',
    [{ uz: 'Qora', ru: 'Чёрный' }, { uz: 'Oq', ru: 'Белый' }]],
  ['p4', 'watches', 'Amazfit', 549000, 649000, 9, 80, 0, 'A2215', 'watch', [{ uz: 'Qora', ru: 'Чёрный' }]],
  ['p5', 'accessories', 'Xiaomi', 219000, 0, 3, 85, 0, 'PB1022ZM', 'battery', []],
  ['p6', 'smarthome', 'TP-Link', 259000, 0, 0, 70, 1, 'Tapo C210', 'cam', []],
  ['p7', 'pc', 'Logitech', 89000, 0, 60, 75, 0, '910-002235', 'mouse', [{ uz: 'Kulrang', ru: 'Серый' }]],
  ['p8', 'gaming', 'Logitech', 199000, 239000, 14, 65, 1, '940-004127', 'gamepad', []],
];

// Eski (o'ylab topilgan) demo nomlari. Faqat shu nom bilan turgan qatorlarni yangilaymiz,
// admin tahrirlagan mahsulotlarga tegmaymiz.
const OLD_DEMO_NAMES = {
  p1: 'Nova X5 smartfoni, 8/256 GB',
  p2: 'Volta GaN 65 W zaryadlovchi',
  p3: 'Pixa Air simsiz naushniklari',
  p4: 'Nova Watch S aqlli soati',
  p5: 'Volta 20 000 mAh powerbank',
  p6: 'Pixa Cam 2K aqlli kamera',
  p7: 'Nova Silent simsiz sichqonchasi',
  p8: 'Pixa G2 geympadi',
};
const DEMO_SELLER = { name: 'Demo Sotuvchi', phone: '+998900000001', password: 'Demo1234', shop: 'Texno Demo' };
const DEMO_SELLER_SLUGS = ['p3', 'p7'];
const DEMO_CATALOG_VERSION = '2';

function seedCatalog(demo) {
  if (db.prepare('SELECT COUNT(*) c FROM categories').get().c > 0) return false;
  const uz = i18n('uz'), ru = i18n('ru');
  tx(() => {
    CATS.forEach(([slug, icon, tint], i) => db.prepare('INSERT INTO categories(slug,name_uz,name_ru,icon,tint,sort) VALUES(?,?,?,?,?,?)')
      .run(slug, uz.categories[slug], ru.categories[slug], icon, tint, i));
    if (!cfg.seedDemo) return;
    for (const [id, cat, brand, price, old, stock, pop, isNew, sku, icon, colors] of PRODUCTS) {
      const a = uz.demoProducts[id], b = ru.demoProducts[id];
      const sellerId = demo && DEMO_SELLER_SLUGS.includes(id) ? demo.id : null;
      db.prepare(`INSERT INTO products(slug,category,brand,sku,name_uz,name_ru,short_uz,short_ru,benefits_uz,benefits_ru,specs_uz,specs_ru,colors,
        price,old_price,stock,popularity,is_new,icon,seller_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, cat, brand, sku, a.name, b.name, a.short, b.short, JSON.stringify(a.benefits), JSON.stringify(b.benefits),
          JSON.stringify(a.specs), JSON.stringify(b.specs), JSON.stringify(colors), price, old, stock, pop, isNew, icon, sellerId, Date.now());
    }
    db.prepare("INSERT OR IGNORE INTO promos(code,percent) VALUES('TEZ10',10)").run();
  });
  return true;
}

// Test uchun sun'iy sotuvchi. Har doim faqat yo'q bo'lsa yaratiladi.
function ensureDemoSeller() {
  if (!cfg.seedDemo) return null;
  const found = db.prepare('SELECT * FROM users WHERE phone=?').get(DEMO_SELLER.phone);
  if (found) return found;
  const r = db.prepare("INSERT INTO users(role,name,phone,pass_hash,shop,status,created_at) VALUES('seller',?,?,?,?,'active',?)")
    .run(DEMO_SELLER.name, DEMO_SELLER.phone, hashPassword(DEMO_SELLER.password), DEMO_SELLER.shop, Date.now());
  return db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid));
}

// Mavjud bazadagi eski demo mahsulotlarni real qurilmalarga almashtiradi.
// Bir marta ishlaydi (demo_catalog_version), shuning uchun keyingi admin tahrirlari saqlanadi.
function refreshDemoCatalog(demo) {
  if (getSetting('demo_catalog_version') === DEMO_CATALOG_VERSION) return false;
  if (!cfg.seedDemo) { setSetting('demo_catalog_version', DEMO_CATALOG_VERSION); return false; }
  const uz = i18n('uz'), ru = i18n('ru');
  tx(() => {
    for (const [id, , brand, , , , , , sku, icon, colors] of PRODUCTS) {
      const row = db.prepare('SELECT id, name_uz, seller_id FROM products WHERE slug=?').get(id);
      if (!row || row.name_uz !== OLD_DEMO_NAMES[id]) continue;
      const a = uz.demoProducts[id], b = ru.demoProducts[id];
      db.prepare(`UPDATE products SET brand=?, sku=?, name_uz=?, name_ru=?, short_uz=?, short_ru=?, benefits_uz=?, benefits_ru=?,
        specs_uz=?, specs_ru=?, colors=?, icon=?, image='' WHERE id=?`)
        .run(brand, sku, a.name, b.name, a.short, b.short, JSON.stringify(a.benefits), JSON.stringify(b.benefits),
          JSON.stringify(a.specs), JSON.stringify(b.specs), JSON.stringify(colors), icon, row.id);
      if (demo && DEMO_SELLER_SLUGS.includes(id) && !row.seller_id) {
        db.prepare('UPDATE products SET seller_id=? WHERE id=?').run(demo.id, row.id);
      }
    }
    setSetting('demo_catalog_version', DEMO_CATALOG_VERSION);
  });
  return true;
}

function ensureAdmin() {
  if (db.prepare('SELECT COUNT(*) c FROM admins').get().c > 0) return;
  const pw = cfg.adminPassword || token(9);
  db.prepare('INSERT INTO admins(email,pass_hash) VALUES(?,?)').run(cfg.adminEmail.toLowerCase(), hashPassword(pw));
  if (!cfg.adminPassword) {
    console.log('\n==============================================');
    console.log(' Admin yaratildi (parol faqat bir marta ko\'rsatiladi):');
    console.log(`   email : ${cfg.adminEmail}\n   parol : ${pw}`);
    console.log(' Parolni almashtirish: node scripts/create-admin.js <email> <yangi parol>');
    console.log('==============================================\n');
  }
}

function init() {
  const demo = ensureDemoSeller();
  seedCatalog(demo);
  seedPages();
  refreshDemoCatalog(demo);
  linkLocalImages();
  ensureAdmin();
}
module.exports = { init, DEMO_SELLER };
