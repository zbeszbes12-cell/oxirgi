'use strict';
// Barcha mahsulot rasmlarini internetdan (Google/Bing natijalari — DuckDuckGo Images)
// topib, har biriga alohida (takrorlanmagan) rasm qo'yadi.
//
// Ishlatish:
//   node scripts/fetch-product-images.js                 // hammasi
//   node scripts/fetch-product-images.js --limit=20      // sinov
//   node scripts/fetch-product-images.js --category=phones
//   node scripts/fetch-product-images.js --only=p1,p2
//   node scripts/fetch-product-images.js --resume        // qolganlarini davom ettirish
//   node scripts/fetch-product-images.js --concurrency=5
//
// Eslatma: sotuvchi o'zi yuklagan (/uploads/ ichidagi qimg- bo'lmagan) rasmlar
// --force berilmaguncha saqlanadi.

const fs = require('fs');
const path = require('path');
const cfg = require('../lib/config');
const { db } = require('../lib/db');
const Sec = require('../lib/security');
const { fetchUniqueImage, hashOf } = require('../lib/image-search');

// ---------- argumentlar ----------
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return def;
  const eq = hit.indexOf('=');
  return eq >= 0 ? hit.slice(eq + 1) : true;
};
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
const LIMIT = num(arg('limit', 0), 0);
const CONCURRENCY = num(arg('concurrency', 5), 5);
const MAX_TRIES = num(arg('max-tries', 16), 16);
const CATEGORY = arg('category', '');
const ONLY = String(arg('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const RESUME = !!arg('resume', false);
const FORCE = !!arg('force', false);
const DRY = !!arg('dry', false);
const NO_BACKUP = !!arg('no-backup', false);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isOurImage = (img) => /\/uploads\/qimg-[0-9a-f]+\.(jpg|jpeg|png|webp)$/i.test(img || '');
const isRealUpload = (img) => /^\/uploads\//.test(img || '') && !isOurImage(img);

function extFor(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function saveImage(buf, mime, hash) {
  const name = `qimg-${hash.slice(0, 20)}.${extFor(mime)}`;
  const file = path.join(cfg.uploadDir, name);
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  fs.writeFileSync(file, buf);
  return { url: `/uploads/${name}`, file };
}

// ---------- tanlash ----------
let rows = db.prepare('SELECT id, slug, category, brand, name_uz, specs_uz, colors, image FROM products ORDER BY id').all();
if (ONLY.length) rows = rows.filter((r) => ONLY.includes(r.slug));
if (CATEGORY) rows = rows.filter((r) => r.category === CATEGORY);
rows = rows.filter((r) => FORCE || !isRealUpload(r.image));
if (RESUME) rows = rows.filter((r) => !isOurImage(r.image));
if (LIMIT) rows = rows.slice(0, LIMIT);

if (!rows.length) {
  console.log('Ishlanadigan mahsulot topilmadi.');
  process.exit(0);
}

console.log(`Mahsulotlar: ${rows.length}. Concurrency: ${CONCURRENCY}. Resume: ${RESUME}. Dry: ${DRY}`);

// Mavjud noyob rasmlarni hash setga yig'amiz (takror bo'lmasligi uchun)
const usedHash = new Set();
const usedUrl = new Set();
function rememberFile(url) {
  if (!url) return;
  const rel = url.replace(/^\/(uploads|images)\//, '');
  const candidates = [
    path.join(cfg.uploadDir, rel),
    path.join(cfg.publicDir, 'images', rel),
  ];
  for (const f of candidates) {
    try { if (fs.existsSync(f)) { usedHash.add(hashOf(fs.readFileSync(f))); return; } } catch { /* */ }
  }
}
for (const r of db.prepare("SELECT slug, image FROM products WHERE image LIKE '/uploads/qimg-%'").all()) rememberFile(r.image);
if (!FORCE) for (const r of db.prepare("SELECT slug, image FROM products WHERE image LIKE '/uploads/%'").all()) rememberFile(r.image);
console.log(`Avvaldan band rasm hash'lari: ${usedHash.size}`);

if (!NO_BACKUP && !DRY) {
  try { console.log('Baza zaxirasi:', Sec.backupDatabase(cfg.dbPath, path.join(cfg.root, 'data', 'backups'))); }
  catch (e) { console.warn('Zaxira olinmadi:', e.message); }
}

// ---------- ish ----------
const report = [];
const started = Date.now();
let ok = 0, failed = 0, skipped = 0, done = 0;
const updateImage = db.prepare('UPDATE products SET image=? WHERE id=?');

async function processOne(p) {
  const t0 = Date.now();
  let found = null;
  let lastErr = '';
  for (let attempt = 0; attempt < 2 && !found; attempt++) {
    try {
      found = await fetchUniqueImage(p, { usedHash, usedUrl, maxTries: MAX_TRIES });
    } catch (e) { lastErr = e && e.message; }
    if (!found && attempt === 0) await sleep(600 + Math.floor(Math.random() * 600));
  }
  if (!found) {
    failed++;
    report.push({ slug: p.slug, ok: false, error: lastErr || 'not_found', old: p.image });
    console.log(`✗ ${p.slug} — rasm topilmadi${lastErr ? ' (' + lastErr + ')' : ''}`);
    return;
  }
  let url = found.url;
  if (!DRY) {
    const saved = saveImage(found.buf, found.mime, found.hash);
    updateImage.run(saved.url, p.id);
    url = saved.url;
  }
  ok++;
  report.push({
    slug: p.slug, ok: true, image: url, source: found.source, query: found.query,
    title: (found.title || '').slice(0, 120), hash: found.hash, bytes: found.buf.length, tries: found.tries, ms: Date.now() - t0,
  });
  if (ok <= 5 || ok % 25 === 0) console.log(`✓ ${ok}/${rows.length} ${p.slug} → ${url} (${found.source})`);
}

async function worker() {
  for (;;) {
    const idx = done++;
    if (idx >= rows.length) return;
    const p = rows[idx];
    try { await processOne(p); }
    catch (e) {
      failed++;
      report.push({ slug: p.slug, ok: false, error: String(e && e.message), old: p.image });
      console.log(`✗ ${p.slug} — ${e && e.message}`);
    }
    // yumshoq pauza — qidiruv serverini bezovta qilmaslik uchun
    await sleep(60 + Math.floor(Math.random() * 160));
  }
}

(async () => {
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  const out = path.join(cfg.root, 'data', 'image-report.json');
  try { fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), ok, failed, skipped, seconds: +sec, items: report }, null, 2)); } catch { /* */ }

  // Yakuniy takrorlanmaslik tekshiruvi
  const check = db.prepare('SELECT COUNT(*) c FROM products WHERE image LIKE ?').get('/uploads/qimg-%').c;
  const distinct = db.prepare('SELECT COUNT(DISTINCT image) c FROM products WHERE image LIKE ?').get('/uploads/qimg-%').c;
  const dup = db.prepare("SELECT image, COUNT(*) c FROM products WHERE image LIKE '/uploads/qimg-%' GROUP BY image HAVING c > 1").all();

  console.log('\n===== YAKUN =====');
  console.log(`Muvaffaqiyatli: ${ok}, xato: ${failed}, jami: ${rows.length}, vaqt: ${sec}s`);
  console.log(`qimg rasmli mahsulotlar: ${check}, noyob: ${distinct}, takror: ${dup.length}`);
  console.log('Hisobot:', out);
  if (failed) process.exitCode = 2;
})();
