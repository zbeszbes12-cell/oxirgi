'use strict';
// Mahsulot rasmini internetdan topish.
// Asosiy manba: Yandex Images (tez va aniq), zaxira: DuckDuckGo (Bing natijalari), Bing.
// Maqsad: har bir mahsulotga o'ziga mos, boshqalarnikidan farqli (takrorlanmagan) rasm.
const crypto = require('crypto');
const { safeGet, imageKind, imageSize } = require('./web-image');

const BAD_URL = /\.(svg|gif|ico|bmp)(\?|$)/i;
const BAD_WORD = /\b(logo|sprite|icon|favicon|placeholder|avatar|banner|1x1|pixel|watermark)\b/i;

const hashOf = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// O'zbekcha so'zlarni inglizchaga yaqinlashtirish (qidiruv aniqroq bo'lishi uchun)
const WORD_MAP = [
  [/\bsmartfon(i|lar)?\b/gi, ''], [/\btelefon(i|lar)?\b/gi, ''],
  [/\bsimsiz\b/gi, 'wireless'], [/\bnaushnik(lar)?(i)?\b/gi, 'headphones'],
  [/\bsichqoncha(si)?\b/gi, 'mouse'], [/\bklaviatura(si)?\b/gi, 'keyboard'],
  [/\bgeympad(i)?\b/gi, 'gamepad'], [/\baqlli\s+soat(i)?\b/gi, 'smartwatch'],
  [/\bzaryadlovchi\b/gi, 'charger'], [/\bquvvat\s*banki\b/gi, 'power bank'],
  [/\bkamera(si)?\b/gi, 'camera'], [/\bkabel(i)?\b/gi, 'cable'],
  [/\bdinamik(lar)?(i)?\b/gi, 'speaker'],
  [/\boq\b/gi, 'white'], [/\bqora\b/gi, 'black'], [/\bkulrang\b/gi, 'gray'],
  [/\bko'?k\b/gi, 'blue'], [/\bqizil\b/gi, 'red'], [/\byashil\b/gi, 'green'],
  [/\bsariq\b/gi, 'yellow'], [/\bpushti\b/gi, 'pink'], [/\btilla\b/gi, 'gold'],
  [/\bkumush\b/gi, 'silver'], [/\bbinafsha\b/gi, 'purple'],
];

function cleanText(s) {
  let t = String(s || '').trim();
  for (const [re, to] of WORD_MAP) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
}

// specs_uz ichidan toza model nomini olish (masalan: "Samsung Galaxy A16")
function modelFromSpecs(specsJson) {
  let specs;
  try { specs = JSON.parse(specsJson); } catch { return ''; }
  if (!Array.isArray(specs)) return '';
  for (const row of specs) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const k = String(row[0] || '').toLowerCase();
    if (k === 'model' || k === 'модель') return String(row[1] || '').trim();
  }
  return '';
}

function firstColorUz(colorsJson) {
  try {
    const a = JSON.parse(colorsJson);
    if (Array.isArray(a) && a.length) return (a[0] && (a[0].uz || a[0])) || '';
  } catch { /* */ }
  return '';
}

// Mahsulot uchun qidiruv so'rovlari (eng aniqdan boshlab)
function queriesForProduct(p) {
  const name = String(p.name_uz || '').replace(/\s*\(NX-\d+\)\s*$/i, '').trim();
  const brand = String(p.brand || '').trim();
  const model = modelFromSpecs(p.specs_uz);
  const base = model || name;
  const cleaned = cleanText(base);
  const full = cleanText(name);
  const color = firstColorUz(p.colors);
  const out = [];
  const add = (q) => {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (q && !out.some((x) => x.toLowerCase() === q.toLowerCase())) out.push(q);
  };
  add(cleaned);
  if (color) add(`${cleaned} ${cleanText(color)}`);
  add(`${cleaned} product photo`);
  add(full);
  if (brand && !cleaned.toLowerCase().includes(brand.toLowerCase())) add(`${brand} ${cleaned}`);
  return out;
}

const unesc = (s) => String(s || '')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#x2F;/g, '/')
  .replace(/&#47;/g, '/').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");

// ——— Yandex Images ———
function parseYandex(html) {
  const out = [];
  const re = /&quot;alt&quot;:&quot;((?:(?!&quot;).)*)&quot;,&quot;width&quot;:(\d+),&quot;height&quot;:(\d+),(?:(?!&quot;origUrl&quot;).)*?&quot;origUrl&quot;:&quot;((?:(?!&quot;).)*)&quot;/g;
  let m;
  while ((m = re.exec(html))) {
    out.push({ url: unesc(m[4]), title: unesc(m[1]), w: +m[2] || 0, h: +m[3] || 0, page: '', source: 'Yandex' });
  }
  // Juftlik topilmagan origUrl'lar ham qo'shiladi
  for (const x of html.matchAll(/&quot;origUrl&quot;:&quot;((?:(?!&quot;).)*)&quot;/g)) {
    const u = unesc(x[1]);
    if (u && !out.some((o) => o.url === u)) out.push({ url: u, title: '', w: 0, h: 0, page: '', source: 'Yandex' });
  }
  // Yandex o'zining tez thumbnaillari — original yuklanmasa zaxira sifatida
  for (const x of html.matchAll(/(https:\/\/avatars\.mds\.yandex\.net\/i\?id=[^"&\\]+(?:&amp;[^"\\]*)?)/g)) {
    const u = unesc(x[1]);
    if (u && !out.some((o) => o.url === u)) out.push({ url: u, title: '', w: 0, h: 0, page: '', source: 'Yandex-thumb', thumb: true });
  }
  return out;
}

async function yandexCandidates(query, page, signal) {
  const u = 'https://yandex.com/images/search?' + new URLSearchParams({ text: query, p: String(page || 0) });
  let lastErr;
  for (let i = 0; i < 2; i++) {
    if (signal && signal.aborted) throw new Error('aborted');
    try {
      const r = await safeGet(u, { maxBytes: 8_000_000, timeoutMs: 15_000, signal, referer: 'https://yandex.com/images/' });
      const html = r.buf.toString('utf8');
      if (/showcaptcha|captcha\?|smart-captcha/i.test(html)) throw new Error('captcha');
      const list = parseYandex(html);
      if (list.length) return list;
      throw new Error('empty');
    } catch (e) {
      lastErr = e;
      if (signal && signal.aborted) throw e;
      await sleep(500 * (i + 1));
    }
  }
  throw lastErr || new Error('yandex_failed');
}

// ——— DuckDuckGo Images (Bing natijalari) ———
async function duckCandidates(query, signal) {
  const pageUrl = 'https://duckduckgo.com/?' + new URLSearchParams({ q: query, iax: 'images', ia: 'images' });
  let html = '';
  for (let i = 0; i < 3 && !html; i++) {
    if (signal && signal.aborted) throw new Error('aborted');
    try {
      const page = await safeGet(pageUrl, { maxBytes: 3_000_000, timeoutMs: 12_000, signal, referer: 'https://duckduckgo.com/' });
      html = page.buf.toString('utf8');
    } catch (e) {
      if (signal && signal.aborted) throw e;
      await sleep(400 * (i + 1));
    }
  }
  const vqd = (html.match(/vqd=["']?([\d-]+)/) || html.match(/[?&]vqd=([\d-]+)/) || [])[1];
  if (!vqd) throw new Error('no_vqd');
  const u = 'https://duckduckgo.com/i.js?' + new URLSearchParams({ l: 'us-en', o: 'json', q: query, vqd, f: ',,,', p: '1' });
  let lastErr;
  for (let i = 0; i < 2; i++) {
    if (signal && signal.aborted) throw new Error('aborted');
    try {
      const r = await safeGet(u, { maxBytes: 6_000_000, timeoutMs: 12_000, signal, referer: 'https://duckduckgo.com/' });
      const d = JSON.parse(r.buf.toString('utf8'));
      if (d && d.challenge) throw new Error('challenge');
      return ((d && d.results) || [])
        .filter((x) => x && x.image && /^https?:/i.test(x.image))
        .map((x) => ({
          url: x.image, page: x.url || '', title: x.title || '',
          w: Number(x.width) || 0, h: Number(x.height) || 0, source: x.source || 'DuckDuckGo',
        }));
    } catch (e) {
      lastErr = e;
      if (signal && signal.aborted) throw e;
      await sleep(500 * (i + 1));
    }
  }
  throw lastErr || new Error('duck_failed');
}

// ——— Bing (zaxira) ———
async function bingCandidates(query, signal) {
  async function get(first) {
    const u = 'https://www.bing.com/images/async?' + new URLSearchParams({
      q: query, first: String(first), count: '35', mkt: 'en-US', setlang: 'en', cc: 'US',
      tsc: 'ImageBasicHover', datsrc: 'I', layout: 'RowBased', mmasync: '1',
    });
    const r = await safeGet(u, { maxBytes: 6_000_000, timeoutMs: 12_000, signal, referer: 'https://www.bing.com/images/search?q=' + encodeURIComponent(query) });
    const html = r.buf.toString('utf8');
    const out = [];
    for (const m of html.matchAll(/\bm="(\{[^"]*murl[^"]*\})"/g)) {
      try {
        const o = JSON.parse(unesc(m[1]));
        if (o.murl) out.push({ url: o.murl, title: o.t || '', w: Number(o.mw) || 0, h: Number(o.mh) || 0, page: o.purl || '', source: 'Bing' });
      } catch { /* */ }
    }
    return out;
  }
  const a = await get(0);
  if (a.length) return a;
  return get(1);
}

// Bitta so'rov uchun nomzodlar: Yandex → DuckDuckGo → Bing
async function candidatesFor(query, signal) {
  try {
    const y = await yandexCandidates(query, 0, signal);
    if (y.length) return y;
  } catch { /* keyingi manba */ }
  if (signal && signal.aborted) return [];
  try {
    const d = await duckCandidates(query, signal);
    if (d.length) return d;
  } catch { /* keyingi manba */ }
  if (signal && signal.aborted) return [];
  try { return await bingCandidates(query, signal); } catch { return []; }
}

function hostOf(u) {
  try { return new URL(u).hostname; } catch { return ''; }
}

function rankCandidate(c, brand) {
  const t = `${c.title} ${c.url} ${c.page}`.toLowerCase();
  let s = 0;
  if (brand && t.includes(String(brand).toLowerCase())) s += 30;
  const mn = Math.min(c.w || 0, c.h || 0);
  if (mn >= 900) s += 34; else if (mn >= 600) s += 26; else if (mn >= 450) s += 18; else if (mn >= 320) s += 10;
  if (/\b(amazon|official|store|shop|samsung|apple|xiaomi|sony|logitech)\b/.test(t)) s += 8;
  if (/\b(vs|versus|comparison|compare)\b/.test(t)) s -= 15;
  if (BAD_WORD.test(t)) s -= 120;
  return s;
}

// Yuklangan rasm mos keladimi? { mime } yoki null
function acceptable(buf, metaUrl) {
  if (!buf || buf.length < 12_000) return null;
  if (BAD_URL.test(metaUrl) || BAD_WORD.test(metaUrl)) return null;
  const mime = imageKind(buf);
  if (!mime) return null;
  const sz = imageSize(buf);
  if (sz) {
    const mn = Math.min(sz.w, sz.h);
    if (mn < 260) return null;
    const ratio = Math.max(sz.w, sz.h) / Math.max(1, mn);
    if (ratio > 3.2) return null;
  }
  return mime;
}

// Bitta mahsulotga mos, hali ishlatilmagan rasmni topib yuklaydi.
// usedHash — sha1 hash'lar to'plami (global, takrorlanmaslik uchun)
// usedUrl  — avval yuklangan URL'lar to'plami
async function fetchUniqueImage(product, { usedHash, usedUrl, maxTries = 24, signal } = {}) {
  usedHash = usedHash || new Set();
  usedUrl = usedUrl || new Set();
  const queries = queriesForProduct(product);
  const tried = new Set();
  let tries = 0;

  const tryList = async (list) => {
    const cands = list
      .filter((c) => c && c.url && /^https?:/i.test(c.url) && !tried.has(c.url) && !usedUrl.has(c.url))
      .sort((a, b) => rankCandidate(b, product.brand) - rankCandidate(a, product.brand));
    for (const c of cands) {
      if (tries >= maxTries) return null;
      if (signal && signal.aborted) throw new Error('aborted');
      tried.add(c.url);
      tries++;
      let g;
      try { g = await safeGet(c.url, { maxBytes: 4 * 1024 * 1024, timeoutMs: 6_000, signal, referer: c.page || 'https://yandex.com/' }); } catch { continue; }
      const mime = acceptable(g.buf, c.url);
      if (!mime) continue;
      const hash = hashOf(g.buf);
      if (usedHash.has(hash)) continue;
      usedHash.add(hash);
      usedUrl.add(c.url);
      return { buf: g.buf, mime, hash, source: c.source || hostOf(c.url), url: c.url, title: c.title, query: product._q || '', tries };
    }
    return null;
  };

  for (const q of queries) {
    if (signal && signal.aborted) throw new Error('aborted');
    let list;
    try { list = await candidatesFor(q, signal); } catch { continue; }
    let found = await tryList(list);
    if (found) { found.query = q; return found; }
    if (tries >= maxTries) break;
    // 30 ta natija yetmasa (bir modelning ko'p variantlari) — Yandex 2-sahifasi
    try {
      const more = await yandexCandidates(q, 1, signal);
      found = await tryList(more);
      if (found) { found.query = q + ' (p2)'; return found; }
    } catch { /* */ }
    if (tries >= maxTries) break;
  }
  return null;
}

module.exports = {
  queriesForProduct, yandexCandidates, duckCandidates, bingCandidates, candidatesFor,
  fetchUniqueImage, acceptable, rankCandidate, hashOf, modelFromSpecs, cleanText,
};
