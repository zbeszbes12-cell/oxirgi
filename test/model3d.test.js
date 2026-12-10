'use strict';
// GLB/GLTF model tekshiruvchi va saqlovchi modul testlari.
// Tashqi resursli modellar rad etilishi (CSP 'self') va noto'g'ri fayllar
// hech qachon diskka yozilmasligi tekshiriladi.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tq-m3d-'));
Object.assign(process.env, {
  UPLOAD_DIR: path.join(tmp, 'uploads'),
  DB_PATH: path.join(tmp, 'm3d.db'),
  SEED_DEMO: '0',
});

const test = require('node:test');
const assert = require('node:assert/strict');
const M3D = require('../lib/model3d');

const DATA_URI = 'data:application/octet-stream;base64,AAAAAA==';

// Minimal, to'g'ri GLB: sarlavha + JSON chunk (+ ixtiyoriy BIN chunk).
function makeGlb(doc, { headerVersion = 2, bin = null, truncate = 0 } = {}) {
  const jsonBuf = Buffer.from(JSON.stringify(doc), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const chunks = [];
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jsonChunk.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4); // JSON
  chunks.push(jh, jsonChunk);
  if (bin) {
    const binPad = (4 - (bin.length % 4)) % 4;
    const binChunk = Buffer.concat([bin, Buffer.alloc(binPad, 0)]);
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(binChunk.length, 0);
    bh.writeUInt32LE(0x004e4942, 4); // BIN
    chunks.push(bh, binChunk);
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(headerVersion, 4);
  header.writeUInt32LE(12 + body.length, 8);
  const out = Buffer.concat([header, body]);
  return truncate ? out.subarray(0, out.length - truncate) : out;
}

const MIN_DOC = { asset: { version: '2.0', generator: 'test' } };

function expectCode(fn, code) {
  assert.throws(fn, (e) => {
    assert.equal(e.code, code);
    return true;
  }, `kutilgan xato: ${code}`);
}

test('GLB: to\'g\'ri sarlavha, JSON chunk va BIN chunk qabul qilinadi', () => {
  const glb = makeGlb(
    { asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: DATA_URI }], meshes: [{}, {}], nodes: [{}] },
    { bin: Buffer.alloc(4) },
  );
  const info = M3D.inspect(glb);
  assert.equal(info.type, 'glb');
  assert.equal(info.mime, 'model/gltf-binary');
  assert.equal(info.meta.version, '2.0');
  assert.equal(info.meta.meshes, 2);
  assert.equal(info.meta.nodes, 1);
  assert.ok(info.binLength >= 4);
});

test('GLTF: faqat data: URI resurslari bilan qabul qilinadi', () => {
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 4, uri: DATA_URI }],
    images: [{ uri: 'data:image/png;base64,iVBORw0KGgo=' }],
    materials: [{}],
  };
  const info = M3D.inspect(Buffer.from(JSON.stringify(doc)));
  assert.equal(info.type, 'gltf');
  assert.equal(info.mime, 'model/gltf+json');
  assert.equal(info.meta.version, '2.0');
  assert.equal(info.meta.materials, 1);
});

test('bo\'sh va buzuq fayllar rad etiladi, diskka yozilmaydi', () => {
  expectCode(() => M3D.inspect(Buffer.alloc(0)), 'empty_model');
  expectCode(() => M3D.inspect(Buffer.from('bu model emas, oddiy matn')), 'bad_model_json');
  expectCode(() => M3D.inspect(Buffer.from('{ "asset": { "version": "2.0" }')), 'bad_model_json');
  // GLB: JSON chunk ichida buzuq JSON
  const badJson = makeGlb(MIN_DOC);
  const start = 12 + 8;
  badJson.write('not-json', start, 'latin1');
  expectCode(() => M3D.inspect(badJson), 'bad_model_json');
  const before = fs.existsSync(process.env.UPLOAD_DIR) ? fs.readdirSync(process.env.UPLOAD_DIR).length : 0;
  expectCode(() => M3D.save(Buffer.from('buzuq')), 'bad_model_json');
  const after = fs.existsSync(process.env.UPLOAD_DIR) ? fs.readdirSync(process.env.UPLOAD_DIR).length : 0;
  assert.equal(after, before, 'buzuq model diskka yozilmasligi kerak');
});

test('tashqi http(s) yoki fayl havolali resurslar rad etiladi', () => {
  expectCode(() => M3D.inspect(Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 8, uri: 'https://example.com/model.bin' }],
  }))), 'external_model_resource');
  expectCode(() => M3D.inspect(Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    images: [{ uri: 'http://cdn.example.com/tex.png' }],
  }))), 'external_model_resource');
  expectCode(() => M3D.inspect(Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 8, uri: '//example.com/model.bin' }],
  }))), 'external_model_resource');
  // GLB ichidagi tashqi havola ham rad etiladi.
  expectCode(() => M3D.inspect(makeGlb({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 8, uri: 'https://example.com/x.bin' }],
  })), 'external_model_resource');
});

test('GLB sarlavhasi: noto\'g\'ri versiya va kesilgan fayl aniqlanadi', () => {
  expectCode(() => M3D.inspect(makeGlb(MIN_DOC, { headerVersion: 1 })), 'unsupported_model_version');
  // Sarlavha 2, lekin asset.version 1 -> rad etiladi.
  expectCode(() => M3D.inspect(makeGlb({ asset: { version: '1.0' } })), 'unsupported_model_version');
  // Oxirgi baytlar kesilgan: e'lon qilingan uzunlik fayldan katta.
  expectCode(() => M3D.inspect(makeGlb(MIN_DOC, { truncate: 6 })), 'truncated_model');
  // Juda kichik GLB.
  expectCode(() => M3D.inspect(Buffer.from('glTF')), 'model_too_small');
});

test('save: faylni UPLOAD_DIR ga yozadi va url/type/mime qaytaradi', () => {
  const gltf = Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 4, uri: DATA_URI }],
  }));
  const saved = M3D.save(gltf);
  assert.match(saved.url, /^\/uploads\/[\w.-]+\.gltf$/);
  assert.equal(saved.type, 'gltf');
  assert.equal(saved.mime, 'model/gltf+json');
  assert.equal(saved.size, gltf.length);
  const file = path.join(process.env.UPLOAD_DIR, path.basename(saved.url));
  assert.ok(fs.existsSync(file), 'fayl diskda bo\'lishi kerak');
  assert.equal(fs.statSync(file).size, gltf.length);

  const glb = makeGlb({ asset: { version: '2.0' } });
  const savedGlb = M3D.save(glb);
  assert.match(savedGlb.url, /^\/uploads\/[\w.-]+\.glb$/);
  assert.equal(savedGlb.type, 'glb');
  assert.equal(savedGlb.mime, 'model/gltf-binary');
  assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, path.basename(savedGlb.url))));
});

test('chegara: GLB va GLTF uchun hajm cheklovlari belgilangan', () => {
  assert.equal(M3D.GLB_MAX, 24 * 1024 * 1024);
  assert.equal(M3D.GLTF_MAX, 8 * 1024 * 1024);
  // Katta deb belgilangan bufer tekshiruvda hajm xatosini beradi (yozilmaydi).
  const huge = Buffer.alloc(M3D.GLTF_MAX + 1, 0x20);
  expectCode(() => M3D.inspect(huge), 'model_too_large');
});
