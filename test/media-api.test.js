'use strict';
// 3D/360° media API: admin/sotuvchi CRUD, ommaviy proksi (faqat tasdiqlangan),
// model yuklash va discovery huquq/litsenziya tekshiruvlari.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-media-'));
Object.assign(process.env, {
  DB_PATH: path.join(tmp, 'media.db'),
  UPLOAD_DIR: path.join(tmp, 'up'),
  SEED_DEMO: '1',
  ADMIN_EMAIL: 'media-admin@test.uz',
  ADMIN_PASSWORD: 'MediaPass123',
  PAYMENT_MODE: 'test',
  TRUST_PROXY: '1',
  BASE_URL: 'http://localhost',
  TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '',
  OPENAI_API_KEY: '', OPENAI_BASE_URL: 'https://api.openai.com/v1', OPENAI_MODEL: 'gpt-4o-mini',
  TAVILY_API_KEY: '', GOOGLE_CSE_KEY: '', GOOGLE_CSE_ID: '',
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('../server');
const { db } = require('../lib/db');

let base, server, admin;
let pid, slug, sellerPid;

// Oddiy cookie jar: Set-Cookie javoblarini yig'adi va keyingi so'rovga qo'shadi.
function makeJar() {
  const c = new Map();
  return {
    addFrom(res) {
      const list = typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') || '').split(/,(?=[^;]+=)/);
      for (const sc of list) {
        if (!sc) continue;
        const pair = sc.split(';')[0];
        const i = pair.indexOf('=');
        if (i <= 0) continue;
        const k = pair.slice(0, i).trim();
        const v = pair.slice(i + 1).trim();
        if (!v || /(?:^|;)\s*Max-Age=0(?:;|$)/i.test(sc)) c.delete(k);
        else c.set(k, v);
      }
    },
    str() { return [...c].map(([k, v]) => `${k}=${v}`).join('; '); },
    get(k) { return c.get(k) || ''; },
  };
}

let ipn = 0;
const nextIp = () => { const n = ++ipn; return `10.30.${(n >> 8) & 255}.${n & 255}`; };

async function call(method, url, body, opts = {}) {
  const headers = { 'X-Forwarded-For': opts.ip || nextIp() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const j = opts.jar;
  const ck = j ? j.str() : '';
  if (ck) headers.Cookie = ck;
  if (opts.csrf !== false && j && j.get('tq_csrf')) headers['X-CSRF-Token'] = j.get('tq_csrf');
  const r = await fetch(base + url, {
    method, headers, redirect: 'manual',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (j) j.addFrom(r);
  if (opts.binary) return { status: r.status, headers: r.headers, buf: Buffer.from(await r.arrayBuffer()) };
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers, text };
}

const mediaBase = () => `/api/admin/products/${pid}/media`;
const publicMedia = (id) => `/api/products/${slug}/media/${id}`;

test.before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${server.address().port}`;

  const row = db.prepare('SELECT id, slug FROM products ORDER BY id LIMIT 1').get();
  pid = row.id; slug = row.slug;
  const own = db.prepare('SELECT id FROM products WHERE seller_id=(SELECT id FROM users WHERE phone=?) ORDER BY id LIMIT 1')
    .get('+998900000001');
  sellerPid = own && own.id;

  admin = makeJar();
  const r = await call('POST', '/api/admin/login', { email: 'media-admin@test.uz', password: 'MediaPass123' }, { jar: admin });
  assert.equal(r.status, 200);
  assert.ok(admin.get('tq_csrf'), 'login CSRF cookie berishi kerak');
});

test.after(() => server.close());

test('ruxsatsiz admin media API 401 qaytaradi', async () => {
  assert.equal((await call('GET', mediaBase())).status, 401);
  assert.equal((await call('POST', mediaBase(), { url: '/images/p1.jpg' })).status, 401);
  assert.equal((await call('DELETE', `${mediaBase()}/1`)).status, 401);
});

test('media CRUD: yuklash, ro\'yxat, ommaviy proksi va o\'chirish', async () => {
  const list0 = await call('GET', mediaBase(), undefined, { jar: admin });
  assert.equal(list0.status, 200);
  assert.ok(Array.isArray(list0.data));

  // Xavfli URL rad etiladi.
  const bad = await call('POST', mediaBase(), { kind: 'image', url: 'javascript:alert(1)' }, { jar: admin });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error, 'validation');

  const add = await call('POST', mediaBase(), {
    kind: 'image', mode: 'product', slot: 'back', angle: 180,
    url: '/images/p1.jpg', source: 'upload', license: 'own',
  }, { jar: admin });
  assert.equal(add.status, 201);
  assert.equal(add.data.kind, 'image');
  assert.equal(add.data.mode, 'product');
  assert.equal(add.data.slot, 'back');
  assert.equal(add.data.angle, 180);
  assert.equal(add.data.verified, true);
  const id = add.data.id;

  const list1 = await call('GET', mediaBase(), undefined, { jar: admin });
  assert.ok(list1.data.some((m) => m.id === id));

  // Ommaviy proksi lokal rasmni beradi.
  const img = await call('GET', publicMedia(id), undefined, { binary: true });
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type') || '', /^image\//);
  assert.ok(img.buf.length > 1000);

  const del = await call('DELETE', `${mediaBase()}/${id}`, undefined, { jar: admin });
  assert.equal(del.status, 200);
  assert.equal(del.data.deleted, true);
  assert.ok(!(await call('GET', mediaBase(), undefined, { jar: admin })).data.some((m) => m.id === id));
  assert.equal((await call('GET', publicMedia(id))).status, 404);
});

test('kind va fayl kengaytmasi mosligi tekshiriladi', async () => {
  const imgAsModel = await call('POST', mediaBase(), {
    kind: 'image', url: '/uploads/model.glb',
  }, { jar: admin });
  assert.equal(imgAsModel.status, 400);
  assert.equal(imgAsModel.data.error, 'bad_file_type');

  const modelAsImg = await call('POST', mediaBase(), {
    kind: 'model', url: '/uploads/photo.jpg',
  }, { jar: admin });
  assert.equal(modelAsImg.status, 400);
  assert.equal(modelAsImg.data.error, 'bad_model_type');

  const traversal = await call('POST', mediaBase(), {
    kind: 'image', url: '/uploads/../secret.png',
  }, { jar: admin });
  assert.equal(traversal.status, 400);
  assert.equal(traversal.data.error, 'validation');
});

test('tasdiqlanmagan rasm ommaviy proksida ko\'rinmaydi', async () => {
  const now = Date.now();
  const r = db.prepare(`INSERT INTO product_media(product_id,kind,mode,slot,angle,url,source,license,attribution,verified,sort,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(pid, 'image', 'product', 'front', 0, '/images/p2.jpg', 'upload', 'own', '', 0, 0, now);
  const id = Number(r.lastInsertRowid);

  const list = await call('GET', mediaBase(), undefined, { jar: admin });
  const row = list.data.find((m) => m.id === id);
  assert.ok(row, 'admin ro\'yxatida ko\'rinadi');
  assert.equal(row.verified, false);

  assert.equal((await call('GET', publicMedia(id))).status, 404, 'tasdiqlanmagan rasm berilmasligi kerak');
  assert.equal((await call('DELETE', `${mediaBase()}/${id}`, undefined, { jar: admin })).status, 200);
});

test('GLTF model yuklash va 360° model rejimi', async () => {
  const gltf = Buffer.from(JSON.stringify({
    asset: { version: '2.0', generator: 'texnoqurilma-test' },
    scenes: [{ nodes: [0] }], scene: 0,
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'VEC3' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 }],
    buffers: [{ byteLength: 12, uri: 'data:application/octet-stream;base64,AAAAAAAAAAAAAAAA' }],
  }));
  const up = await call('POST', '/api/admin/upload-model', { data: gltf.toString('base64') }, { jar: admin });
  assert.equal(up.status, 201);
  assert.equal(up.data.type, 'gltf');
  assert.equal(up.data.mime, 'model/gltf+json');
  assert.match(up.data.url, /^\/uploads\/[\w.-]+\.gltf$/);

  const add = await call('POST', mediaBase(), {
    kind: 'model', mode: 'product', url: up.data.url, source: 'upload', license: 'own',
  }, { jar: admin });
  assert.equal(add.status, 201);
  assert.equal(add.data.kind, 'model');
  assert.equal(add.data.mode, 'product');
  assert.equal(add.data.slot, 'front', 'model slot har doim front');
  assert.equal(add.data.angle, 0);

  const d = await call('GET', `/api/products/${slug}/360`);
  assert.equal(d.status, 200);
  assert.equal(d.data.viewer.capabilities.model, true);
  assert.equal(d.data.viewer.status, 'model');
  assert.equal(d.data.viewer.meshGeneration, 'not_configured');

  assert.equal((await call('DELETE', `${mediaBase()}/${add.data.id}`, undefined, { jar: admin })).status, 200);
});

test('discovery: ruxsat, litsenziya va eskirgan token tekshiriladi', async () => {
  const noRights = await call('POST', mediaBase(), {
    kind: 'image', slot: 'front', angle: 0, license: 'permission', discoverToken: 'deadbeef', discoverIndex: 0,
  }, { jar: admin });
  assert.equal(noRights.status, 400);
  assert.equal(noRights.data.error, 'rights_required');

  const noLicense = await call('POST', mediaBase(), {
    kind: 'image', slot: 'front', angle: 0, license: 'unknown', discoverToken: 'deadbeef', discoverIndex: 0, confirmRights: true,
  }, { jar: admin });
  assert.equal(noLicense.status, 400);
  assert.equal(noLicense.data.error, 'license_required');

  const expired = await call('POST', mediaBase(), {
    kind: 'image', slot: 'front', angle: 0, license: 'permission', discoverToken: 'deadbeef', discoverIndex: 0, confirmRights: true,
  }, { jar: admin });
  assert.equal(expired.status, 404);
  assert.equal(expired.data.error, 'discovery_expired');
});

test('CSRF: cookie bor, sarlavha yo\'q bo\'lsa 403', async () => {
  const body = { kind: 'image', mode: 'product', slot: 'front', angle: 0, url: '/images/p1.jpg' };
  const blocked = await call('POST', mediaBase(), body, { jar: admin, csrf: false });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.error, 'csrf');

  const ok = await call('POST', mediaBase(), body, { jar: admin });
  assert.equal(ok.status, 201);
  assert.equal((await call('DELETE', `${mediaBase()}/${ok.data.id}`, undefined, { jar: admin })).status, 200);
});

test('sotuvchi faqat o\'z mahsulotining media\'sini boshqaradi; haridor 403', async () => {
  assert.ok(sellerPid, 'demo sotuvchining mahsuloti bo\'lishi kerak');
  const seller = makeJar();
  const lg = await call('POST', '/api/auth/login', { phone: '+998900000001', password: 'Demo1234', role: 'seller' }, { jar: seller });
  assert.equal(lg.status, 200);

  const ownList = await call('GET', `/api/seller/products/${sellerPid}/media`, undefined, { jar: seller });
  assert.equal(ownList.status, 200);
  assert.ok(Array.isArray(ownList.data));

  // Boshqa mahsulot (seller_id boshqa) -> 404.
  assert.equal((await call('GET', `/api/seller/products/${pid}/media`, undefined, { jar: seller })).status, 404);
  assert.equal((await call('POST', `/api/seller/products/${pid}/media`, { kind: 'image', url: '/images/p2.jpg' }, { jar: seller })).status, 404);

  const add = await call('POST', `/api/seller/products/${sellerPid}/media`, {
    kind: 'image', mode: 'product', slot: 'right', angle: 90, url: '/images/p3.jpg',
  }, { jar: seller });
  assert.equal(add.status, 201);
  assert.equal((await call('DELETE', `/api/seller/products/${sellerPid}/media/${add.data.id}`, undefined, { jar: seller })).status, 200);

  // Sotuvchi bo'lmagan foydalanuvchi (haridor) 403 oladi.
  const buyer = makeJar();
  const reg = await call('POST', '/api/auth/register', { name: 'Media Haridor', phone: '+998911234567', password: 'buyer1234' }, { jar: buyer });
  assert.ok([200, 201].includes(reg.status));
  assert.equal((await call('GET', `/api/seller/products/${sellerPid}/media`, undefined, { jar: buyer })).status, 403);
});
