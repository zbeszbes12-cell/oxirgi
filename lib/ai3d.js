'use strict';
// Rasm -> haqiqiy 3D model (AI) quvuri.
//
// Halollik qoidalari:
//   - Model faqat foydalanuvchi tasdiqlagan mahsulot rasmlaridan yaratiladi.
//   - Quti (package) rasmi model manbasi bo'lib ishlatilmaydi.
//   - Natija "taxminiy AI rekonstruksiyasi" deb belgilanadi, fotogrammetriya emas.
//   - API kaliti faqat serverda; brauzerga hech qachon qaytarilmaydi.
//   - Provayder javobini so'rov ichida kutmaymiz: ish SQLite'da saqlanadi va
//     fon ishchisi bosqichma-bosqich tekshiradi (server timeout'i 30 s).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { db, tx } = require('./db');
const M3D = require('./model3d');
const W = require('./web-image');

const PROVIDER = 'meshy';
const MAX_IMAGES = cfg.ai3d.maxSourceImages;
const VIEW_ORDER = { front: 0, angle: 1, right: 2, left: 3, back: 4, top: 5, bottom: 6 };
const VIEW_LABEL = {
  front: 'Oldi', right: "O'ng", back: 'Orqa', left: 'Chap',
  top: 'Tepa', bottom: 'Past', angle: 'Burchak',
};
const PREVIEW_MAX = 4 * 1024 * 1024;

const fail = (code, detail) => {
  const e = new Error(code);
  e.code = code;
  if (detail) e.detail = String(detail).slice(0, 400);
  return e;
};

function apiKey() {
  return String(process.env.MESHY_API_KEY || cfg.ai3d.meshy.apiKey || '').trim();
}
function baseUrl() {
  return String(process.env.MESHY_BASE_URL || cfg.ai3d.meshy.baseUrl || 'https://api.meshy.ai').replace(/\/$/, '');
}
// Kalit bor-yo'qligi har chaqiruvda tekshiriladi (test va .env o'zgarishi uchun).
function available() { return !!apiKey(); }
function meshCapability() { return available() ? 'available' : 'not_configured'; }

function productRow(id) {
  return db.prepare('SELECT * FROM products WHERE id=?').get(Number(id));
}

/* ---------------- lokal rasmlar ---------------- */
function localFile(url) {
  const s = String(url || '');
  if (!/^\/(uploads|images)\/[\w.\-]+$/i.test(s)) return null;
  const up = s.startsWith('/uploads/');
  const base = up ? cfg.uploadDir : path.join(cfg.publicDir, 'images');
  return path.join(base, s.slice(up ? '/uploads/'.length : '/images/'.length));
}

function usable(url) {
  const f = localFile(url);
  if (!f) return false;
  try {
    const st = fs.statSync(f);
    return st.isFile() && st.size >= 64;
  } catch { return false; }
}

function readImage(url) {
  const f = localFile(url);
  if (!f) return null;
  try {
    const buf = fs.readFileSync(f);
    if (!buf.length) return null;
    const mime = W.imageKind(buf);
    if (!mime) return null;
    return { buf, mime };
  } catch { return null; }
}

function deleteUpload(url) {
  const f = localFile(url);
  if (!f) return;
  try { fs.unlinkSync(f); } catch { /* fayl allaqachon yo'q */ }
}

function savePreview(buf) {
  if (!buf || !buf.length || buf.length > PREVIEW_MAX) return '';
  const mime = W.imageKind(buf);
  if (!mime) return '';
  const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  try { fs.mkdirSync(cfg.uploadDir, { recursive: true }); } catch { /* */ }
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  try {
    fs.writeFileSync(path.join(cfg.uploadDir, name), buf);
    return `/uploads/${name}`;
  } catch { return ''; }
}

/* ---------------- mahsulot manbalari ---------------- */
function sourceInfo(product) {
  let rows = [];
  try {
    rows = db.prepare(`SELECT id, url, slot, angle, source, license
      FROM product_media WHERE product_id=? AND kind='image' AND mode='product' AND verified=1
      ORDER BY sort, id`).all(product.id);
  } catch { rows = []; }
  const images = rows.map((r) => ({
    id: r.id,
    url: r.url,
    slot: VIEW_LABEL[r.slot] ? r.slot : 'angle',
    angle: Number(r.angle) || 0,
    source: r.source || 'upload',
    license: r.license || 'own',
    view: VIEW_LABEL[r.slot] || VIEW_LABEL.angle,
    usable: usable(r.url),
  })).sort((a, b) => (VIEW_ORDER[a.slot] ?? 9) - (VIEW_ORDER[b.slot] ?? 9) || a.id - b.id);

  const main = product.image ? {
    url: product.image,
    slot: 'front',
    angle: 0,
    source: 'shop',
    license: 'own',
    view: VIEW_LABEL.front,
    usable: usable(product.image),
  } : null;

  return { main, images };
}

function warningsFor(src) {
  const imgs = src.images.filter((x) => x.usable);
  const main = src.main && src.main.usable ? src.main : null;
  const total = imgs.length + (main ? 1 : 0);
  const out = [{
    code: 'approximate',
    uz: "AI model — bu fotogrammetriya emas, rasmlar asosidagi taxminiy rekonstruksiya. Mayda detallar va ko'rinmagan tomonlar aniq bo'lmasligi mumkin.",
  }];
  if (!total) {
    out.push({ code: 'no_source', uz: "Generatsiya uchun mos rasm yo'q. Avval mahsulotning aniq rasmini yuklang." });
    return out;
  }
  if (!imgs.length && main) {
    out.push({ code: 'main_only', uz: "Faqat do'konning asosiy rasmi bor. Rasmda quti emas, mahsulotning o'zi ko'rsatilganiga ishonch hosil qiling." });
  }
  if (total === 1) {
    out.push({ code: 'single_image', uz: "Bitta rasm bor. Ko'rinmagan tomonlar AI tomonidan taxmin qilinadi — bu model taxminiy bo'ladi." });
  } else if (imgs.length < 2) {
    out.push({ code: 'few_views', uz: "Ko'p tomondan olingan rasmlar kam. Oldi, orqa va yon tomondan rasmlar qo'shsangiz, model aniqroq bo'ladi." });
  }
  return out;
}

function parseJson(s, d) {
  try { const v = JSON.parse(String(s || '')); return Array.isArray(v) ? v : d; } catch { return d; }
}

function publicJob(r) {
  if (!r) return null;
  return {
    id: r.id,
    status: r.status,
    progress: Number(r.progress) || 0,
    quality: r.quality || 'standard',
    imageCount: Number(r.image_count) || 0,
    error: r.error || '',
    modelUrl: r.model_url || '',
    previewUrl: r.preview_url || '',
    mediaId: r.media_id || null,
    sources: parseJson(r.source_json, []).map((s) => ({
      url: s.url, slot: s.slot || 'angle', view: s.view || '', source: s.source || 'upload',
    })),
    createdAt: r.created_at || null,
    updatedAt: r.updated_at || null,
    finishedAt: r.finished_at || 0,
  };
}

function statusForProduct(productOrId) {
  const product = typeof productOrId === 'object' ? productOrId : productRow(productOrId);
  if (!product) throw fail('not_found');
  let jobs = [];
  try {
    jobs = db.prepare('SELECT * FROM ai3d_jobs WHERE product_id=? ORDER BY id DESC LIMIT 12').all(product.id);
  } catch { jobs = []; }
  const active = jobs.find((j) => j.status === 'pending' || j.status === 'working') || null;
  const latest = jobs[0] || null;
  let aiModels = [];
  try {
    aiModels = db.prepare(`SELECT id, url, created_at FROM product_media
      WHERE product_id=? AND kind='model' AND source='meshy-ai' ORDER BY id DESC`).all(product.id)
      .map((r) => ({ id: r.id, url: r.url, createdAt: r.created_at }));
  } catch { aiModels = []; }
  const sources = sourceInfo(product);
  return {
    slug: product.slug,
    provider: PROVIDER,
    configured: available(),
    capability: meshCapability(),
    maxImages: MAX_IMAGES,
    qualities: ['standard', 'high'],
    supported: true,
    sources,
    warnings: warningsFor(sources),
    active: publicJob(active),
    latest: publicJob(latest),
    jobs: jobs.slice(0, 6).map(publicJob),
    aiModels,
  };
}

/* ---------------- ish yaratish ---------------- */
function createJob(productOrId, body = {}, actor = {}) {
  const product = typeof productOrId === 'object' ? productOrId : productRow(productOrId);
  if (!product) throw fail('not_found');
  if (!available()) throw fail('ai3d_not_configured');
  const active = db.prepare("SELECT id FROM ai3d_jobs WHERE product_id=? AND status IN ('pending','working') LIMIT 1").get(product.id);
  if (active) throw fail('job_active');

  const info = sourceInfo(product);
  const wanted = Array.isArray(body.mediaIds)
    ? body.mediaIds.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 40)
    : [];
  const byId = new Map(info.images.filter((x) => x.usable).map((x) => [x.id, x]));
  const picked = [];
  const seen = new Set();
  const add = (s) => {
    if (!s || !s.usable || seen.has(s.url)) return;
    seen.add(s.url);
    picked.push(s);
  };
  for (const id of wanted) add(byId.get(id));
  if (body.includeMain !== false) add(info.main);

  if (!picked.length) throw fail('no_source_images');
  const front = picked.find((s) => s.slot === 'front');
  const ordered = (front ? [front, ...picked.filter((s) => s !== front)] : picked).slice(0, MAX_IMAGES);

  if (body.confirmMatch !== true) throw fail('confirm_match_required');
  if (ordered.length === 1 && body.confirmSingle !== true) throw fail('confirm_single_required');
  const mainOnly = ordered.every((s) => s.source === 'shop');
  if (mainOnly && body.confirmUnboxed !== true) throw fail('confirm_unboxed_required');
  if (ordered.some((s) => s.license === 'unknown')) throw fail('license_required');

  const quality = body.quality === 'high' ? 'high' : 'standard';
  const now = Date.now();
  const source = ordered.map((s) => ({
    url: s.url, slot: s.slot, view: s.view, source: s.source || 'upload', license: s.license || 'own',
  }));
  const r = db.prepare(`INSERT INTO ai3d_jobs(
    product_id, provider, provider_task_id, status, progress, quality, source_json, image_count,
    model_url, preview_url, media_id, error, created_by, user_id, created_at, updated_at, finished_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    product.id, PROVIDER, '', 'pending', 0, quality, JSON.stringify(source), ordered.length,
    '', '', null, '', String(actor.role || 'admin'), actor.userId || null, now, now, 0,
  );
  const job = db.prepare('SELECT * FROM ai3d_jobs WHERE id=?').get(Number(r.lastInsertRowid));
  return { job: publicJob(job), status: statusForProduct(product) };
}

/* ---------------- provayder ---------------- */
function providerError(status, data) {
  const map = {
    400: 'provider_bad_request',
    401: 'provider_unauthorized',
    402: 'provider_credits',
    403: 'provider_forbidden',
    404: 'provider_not_found',
    409: 'provider_conflict',
    429: 'provider_rate_limited',
  };
  const detail = data && (data.message || data.error || data.detail);
  return fail(map[status] || 'provider_error', detail || `http_${status}`);
}

async function providerRequest(method, urlPath, body) {
  const key = apiKey();
  if (!key) throw fail('ai3d_not_configured');
  let r;
  try {
    r = await fetch(baseUrl() + urlPath, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(cfg.ai3d.meshy.requestTimeoutMs),
    });
  } catch (e) {
    throw fail('provider_unreachable', e && e.message);
  }
  let data = null;
  try { data = await r.json(); } catch { /* bo'sh javob */ }
  if (!r.ok) throw providerError(r.status, data);
  return data;
}

function providerKind(job) {
  return Number(job.image_count) > 1 ? 'multi-image-to-3d' : 'image-to-3d';
}

function taskErrorText(task) {
  const e = task && task.task_error;
  if (!e) return '';
  if (typeof e === 'string') return e.slice(0, 300);
  if (typeof e === 'object') return String(e.message || e.code || JSON.stringify(e)).slice(0, 300);
  return '';
}

function payloadFor(images, quality) {
  const payload = {
    target_formats: ['glb'],
    should_texture: true,
    enable_pbr: !!cfg.ai3d.meshy.enablePbr,
    should_remesh: true,
    target_polycount: quality === 'high' ? 50_000 : 20_000,
  };
  if (cfg.ai3d.meshy.model) payload.ai_model = cfg.ai3d.meshy.model;
  if (images.length > 1) {
    payload.image_urls = images.map((im) => `data:${im.mime};base64,${im.buf.toString('base64')}`);
  } else {
    payload.image_url = `data:${images[0].mime};base64,${images[0].buf.toString('base64')}`;
  }
  return payload;
}

async function startJob(job) {
  const product = productRow(job.product_id);
  if (!product) throw fail('product_not_found');
  const declared = parseJson(job.source_json, []);
  const images = [];
  for (const s of declared) {
    const im = readImage(s.url);
    if (im) images.push({ ...s, ...im });
  }
  if (!images.length) throw fail('no_source_images');
  const kind = images.length > 1 ? 'multi-image-to-3d' : 'image-to-3d';
  const out = await providerRequest('POST', `/openapi/v1/${kind}`, payloadFor(images, job.quality));
  const taskId = out && (out.result || out.id);
  if (!taskId) throw fail('provider_bad_response');
  db.prepare(`UPDATE ai3d_jobs SET provider_task_id=?, status='working', progress=1,
    image_count=?, error='', updated_at=? WHERE id=? AND status='pending'`)
    .run(String(taskId), images.length, Date.now(), job.id);
}

async function download(url, maxBytes) {
  let u;
  try { u = new URL(String(url || '')); } catch { throw fail('bad_model_url'); }
  if (!/^https?:$/.test(u.protocol)) throw fail('bad_model_url');
  const base = new URL(baseUrl());
  const mock = /^(127\.0\.0\.1|localhost|\[::1\])$/i.test(base.hostname);
  if (mock && u.hostname === base.hostname) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(cfg.ai3d.meshy.requestTimeoutMs) });
      if (!r.ok) throw fail('download_failed', `http_${r.status}`);
      const len = Number(r.headers.get('content-length') || 0);
      if (len > maxBytes) throw fail('model_too_large');
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > maxBytes) throw fail('model_too_large');
      return { buf, type: r.headers.get('content-type') || '' };
    } catch (e) {
      if (e.code) throw e;
      throw fail('download_failed', e && e.message);
    }
  }
  try {
    return await W.safeGet(u.toString(), { maxBytes, timeoutMs: cfg.ai3d.meshy.requestTimeoutMs });
  } catch (e) {
    throw fail(e && e.message === 'too_big' ? 'model_too_large' : 'download_failed', e && e.message);
  }
}

function insertModelMedia(productId, saved) {
  const now = Date.now();
  const r = db.prepare(`INSERT INTO product_media(
    product_id, kind, mode, slot, angle, url, source, license, attribution, verified, sort, created_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    productId, 'model', 'product', 'front', 0, saved.url,
    'meshy-ai', 'ai-generated', 'AI taxminiy rekonstruksiyasi (Meshy)', 1, 0, now,
  );
  return Number(r.lastInsertRowid);
}

async function finalizeJob(job, task) {
  const cur = db.prepare('SELECT * FROM ai3d_jobs WHERE id=?').get(job.id);
  if (!cur || cur.status !== 'working') return;
  const glbUrl = task && task.model_urls && task.model_urls.glb;
  if (!glbUrl) throw fail('missing_model_url');
  const got = await download(glbUrl, M3D.GLB_MAX);
  let saved;
  try { saved = M3D.save(got.buf); } catch (e) { throw fail(e.code || 'bad_model', e.message); }

  let previewUrl = '';
  const thumb = (task && (task.thumbnail_url || (Array.isArray(task.thumbnail_urls) && task.thumbnail_urls[0]))) || '';
  if (thumb) {
    try {
      const p = await download(thumb, PREVIEW_MAX);
      previewUrl = savePreview(p.buf);
    } catch { /* preview ixtiyoriy */ }
  }

  const oldMedia = db.prepare(`SELECT id, url FROM product_media
    WHERE product_id=? AND kind='model' AND source='meshy-ai'`).all(cur.product_id);
  const oldJobs = db.prepare(`SELECT id, model_url, preview_url, media_id FROM ai3d_jobs
    WHERE product_id=? AND id<>? AND status='ready'`).all(cur.product_id, cur.id);
  let mediaId = null;
  tx(() => {
    for (const m of oldMedia) db.prepare('DELETE FROM product_media WHERE id=?').run(m.id);
    mediaId = insertModelMedia(cur.product_id, saved);
    db.prepare(`UPDATE ai3d_jobs SET model_url='', preview_url='', media_id=NULL
      WHERE product_id=? AND id<>? AND status='ready'`).run(cur.product_id, cur.id);
    db.prepare(`UPDATE ai3d_jobs SET status='ready', progress=100, model_url=?, preview_url=?,
      media_id=?, error='', updated_at=?, finished_at=? WHERE id=?`).run(
      saved.url, previewUrl, mediaId, Date.now(), Date.now(), cur.id,
    );
  });

  // Yangi model eski AI modelni almashtirdi: eski fayllarni diskdan tozalaymiz.
  for (const m of oldMedia) deleteUpload(m.url);
  for (const j of oldJobs) {
    if (j.media_id) continue;
    if (j.preview_url) deleteUpload(j.preview_url);
  }
}

function markError(job, code, detail) {
  db.prepare(`UPDATE ai3d_jobs SET status='error', error=?, updated_at=?, finished_at=?
    WHERE id=? AND status IN ('pending','working')`).run(
    String([code, detail].filter(Boolean).join(': ')).slice(0, 400), Date.now(), Date.now(), job.id,
  );
}

function markCanceled(job, code) {
  db.prepare(`UPDATE ai3d_jobs SET status='canceled', error=?, updated_at=?, finished_at=?
    WHERE id=? AND status IN ('pending','working')`).run(
    String(code || 'canceled').slice(0, 200), Date.now(), Date.now(), job.id,
  );
}

async function pollJob(job) {
  const cur = db.prepare('SELECT * FROM ai3d_jobs WHERE id=?').get(job.id);
  if (!cur || cur.status !== 'working') return;
  if (!cur.provider_task_id) { markError(cur, 'missing_task_id'); return; }
  const kind = providerKind(cur);
  const task = await providerRequest('GET', `/openapi/v1/${kind}/${encodeURIComponent(cur.provider_task_id)}`);
  if (!task || typeof task !== 'object') throw fail('provider_bad_response');
  const st = String(task.status || '').toUpperCase();
  const progress = Math.max(0, Math.min(100, Number(task.progress) || 0));
  if (st === 'SUCCEEDED') { await finalizeJob(cur, task); return; }
  if (st === 'FAILED') { markError(cur, 'provider_failed', taskErrorText(task)); return; }
  if (st === 'CANCELED' || st === 'CANCELLED') { markCanceled(cur, 'provider_canceled'); return; }
  db.prepare(`UPDATE ai3d_jobs SET status='working', progress=?, updated_at=?
    WHERE id=? AND status='working'`).run(progress, Date.now(), cur.id);
}

/* ---------------- o'chirish / bekor qilish ---------------- */
async function deleteJob(productOrId, jobId) {
  const product = typeof productOrId === 'object' ? productOrId : productRow(productOrId);
  if (!product) throw fail('not_found');
  const job = db.prepare('SELECT * FROM ai3d_jobs WHERE id=? AND product_id=?').get(Number(jobId), product.id);
  if (!job) throw fail('not_found');
  if (job.status === 'pending' || job.status === 'working') {
    markCanceled(job, 'canceled_by_owner');
    // PENDING vazifani provayderda ham bekor qilishga urinamiz (IN_PROGRESS 409 beradi).
    if (job.provider_task_id) {
      providerRequest('DELETE', `/openapi/v1/${providerKind(job)}/${encodeURIComponent(job.provider_task_id)}`)
        .catch(() => { /* muhim emas */ });
    }
    return { canceled: true, status: statusForProduct(product) };
  }
  const media = job.media_id
    ? db.prepare("SELECT id, url FROM product_media WHERE id=? AND product_id=? AND source='meshy-ai'").get(job.media_id, product.id)
    : null;
  tx(() => {
    if (media) db.prepare('DELETE FROM product_media WHERE id=?').run(media.id);
    db.prepare('DELETE FROM ai3d_jobs WHERE id=?').run(job.id);
  });
  if (media) deleteUpload(media.url);
  if (job.model_url) deleteUpload(job.model_url);
  if (job.preview_url) deleteUpload(job.preview_url);
  return { deleted: true, status: statusForProduct(product) };
}

/* ---------------- fon ishchisi ---------------- */
let running = null;
async function processJobs() {
  if (running) return running;
  running = (async () => {
    try {
      if (!available()) {
        const pending = db.prepare("SELECT id, created_at FROM ai3d_jobs WHERE status='pending'").all();
        for (const j of pending) {
          if (Date.now() - j.created_at > 60_000) {
            markError(j, 'ai3d_not_configured', 'MESHY_API_KEY serverda sozlanmagan');
          }
        }
        return;
      }
      const cutoff = Date.now() - cfg.ai3d.meshy.jobTimeoutMs;
      const stale = db.prepare("SELECT id FROM ai3d_jobs WHERE status IN ('pending','working') AND created_at<?").all(cutoff);
      for (const j of stale) markError(j, 'provider_timeout', 'Generatsiya vaqti tugadi');

      const pending = db.prepare("SELECT * FROM ai3d_jobs WHERE status='pending' ORDER BY id LIMIT 1").get();
      if (pending) {
        try { await startJob(pending); }
        catch (e) { markError(pending, e.code || 'provider_error', e.detail || e.message); }
      }

      const working = db.prepare("SELECT * FROM ai3d_jobs WHERE status='working' ORDER BY updated_at LIMIT 3").all();
      for (const j of working) {
        try { await pollJob(j); }
        catch (e) { markError(j, e.code || 'provider_error', e.detail || e.message); }
      }
    } catch (e) {
      console.error('[ai3d]', e);
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer = null;
let boot = null;
function startWorker() {
  if (timer) return stopWorker;
  const ms = cfg.ai3d.meshy.pollMs;
  const tick = () => { processJobs().catch((e) => console.error('[ai3d]', e)); };
  timer = setInterval(tick, ms);
  if (timer.unref) timer.unref();
  boot = setTimeout(tick, 400);
  if (boot.unref) boot.unref();
  return stopWorker;
}
function stopWorker() {
  if (timer) { clearInterval(timer); timer = null; }
  if (boot) { clearTimeout(boot); boot = null; }
}

module.exports = {
  available, meshCapability, statusForProduct, createJob, deleteJob,
  processJobs, startWorker, stopWorker, _test: { sourceInfo, warningsFor, payloadFor, parseJson },
};
