'use strict';
// GLB / GLTF 3D modellarni tekshirish va xavfsiz saqlash.
// Model faqat lokal fayl sifatida beriladi (CSP 'self'), shuning uchun ichki
// JSON'da tashqi http(s) resurslarga havola bo'lsa rad etamiz: aks holda
// GLTFLoader tarmoqqa chiqishga urinadi va model yarim yuklanadi.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');

const GLB_MAX = 24 * 1024 * 1024; // 24 MB
const GLTF_MAX = 8 * 1024 * 1024; // 8 MB (JSON, odatda data: URI bilan)
const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const bad = (code) => { const e = new Error(code); e.code = code; return e; };

function parseJsonChunk(buf) {
  // GLB sarlavhasi: magic(4) version(4) length(4), keyin chunklar.
  if (buf.length < 20) throw bad('model_too_small');
  if (buf.subarray(0, 4).toString('latin1') !== 'glTF') throw bad('bad_model_magic');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw bad('unsupported_model_version');
  const declared = buf.readUInt32LE(8);
  if (declared > buf.length) throw bad('truncated_model');
  if (declared < 20) throw bad('bad_model_length');
  let off = 12, json = null, binLength = 0;
  while (off + 8 <= declared) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    off += 8;
    if (off + len > declared) throw bad('truncated_model_chunk');
    if (type === CHUNK_JSON && !json) json = buf.subarray(off, off + len).toString('utf8');
    else if (type === CHUNK_BIN) binLength += len;
    off += len;
  }
  if (!json) throw bad('missing_model_json');
  let doc;
  try { doc = JSON.parse(json); } catch { throw bad('bad_model_json'); }
  return { doc, binLength };
}

function assertNoExternal(doc) {
  const uris = [];
  for (const b of Array.isArray(doc.buffers) ? doc.buffers : []) if (b && b.uri) uris.push(b.uri);
  for (const im of Array.isArray(doc.images) ? doc.images : []) if (im && im.uri) uris.push(im.uri);
  for (const u of uris) {
    // data: URI ichma-ich; boshqa har qanday URI (http, //, fayl yo'li) taqiqlanadi.
    if (!/^data:[a-z0-9.+\-]+\/[a-z0-9.+\-]+;base64,/i.test(String(u))) throw bad('external_model_resource');
  }
}

function metaFrom(doc) {
  const asset = doc && doc.asset && typeof doc.asset === 'object' ? doc.asset : {};
  const count = (k) => (Array.isArray(doc && doc[k]) ? doc[k].length : 0);
  return {
    version: String(asset.version || ''),
    generator: String(asset.generator || '').slice(0, 120),
    meshes: count('meshes'), nodes: count('nodes'), materials: count('materials'),
    textures: count('textures'), animations: count('animations'), skins: count('skins'),
  };
}

// Bufer turini aniqlaydi va tekshiradi. { type, mime, doc, meta } qaytaradi.
function inspect(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf || '');
  if (!buf.length) throw bad('empty_model');
  if (buf.subarray(0, 4).toString('latin1') === 'glTF') {
    if (buf.length > GLB_MAX) throw bad('model_too_large');
    const { doc, binLength } = parseJsonChunk(buf);
    if (!doc || !doc.asset || !String(doc.asset.version || '').startsWith('2')) throw bad('unsupported_model_version');
    assertNoExternal(doc);
    return { type: 'glb', mime: 'model/gltf-binary', doc, binLength, meta: { ...metaFrom(doc), binaryBytes: binLength } };
  }
  // .gltf: matnli JSON. O'z ichiga data: URI olgan bo'lishi shart.
  if (buf.length > GLTF_MAX) throw bad('model_too_large');
  let doc;
  try { doc = JSON.parse(buf.toString('utf8')); } catch { throw bad('bad_model_json'); }
  if (!doc || !doc.asset || !String(doc.asset.version || '').startsWith('2')) throw bad('unsupported_model_version');
  assertNoExternal(doc);
  return { type: 'gltf', mime: 'model/gltf+json', doc, binLength: 0, meta: metaFrom(doc) };
}

function save(buf) {
  const info = inspect(buf);
  try { fs.mkdirSync(cfg.uploadDir, { recursive: true }); } catch { /* */ }
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${info.type}`;
  const file = path.join(cfg.uploadDir, name);
  fs.writeFileSync(file, buf);
  if (!fs.existsSync(file) || fs.statSync(file).size !== buf.length) throw bad('model_write_failed');
  return { url: `/uploads/${name}`, mime: info.mime, size: buf.length, type: info.type, meta: info.meta };
}

module.exports = { inspect, save, GLB_MAX, GLTF_MAX };
