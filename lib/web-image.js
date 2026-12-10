'use strict';
// Mahsulot rasmini internetdan topish — asosan Google Images, aniq mahsulot nomi bilan.
const dns = require('dns').promises;
const net = require('net');
const cfg = require('./config');

const deps = { lookup: (h) => dns.lookup(h, { all: true }) };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80')) return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? isPrivateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('bad_protocol');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('bad_port');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await deps.lookup(host);
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('private_address');
}

async function safeGet(url, { maxBytes, timeoutMs = 8000, referer, signal }) {
  let cur = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(cur);
    const r = await fetch(cur, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,image/avif,image/webp,image/*;q=0.9,*/*;q=0.5', 'Accept-Language': 'en-US,en;q=0.9,ru;q=0.6', ...(referer ? { Referer: referer } : {}) }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = new URL(r.headers.get('location'), cur); continue; }
    if (!r.ok) throw new Error('http_' + r.status);
    const len = Number(r.headers.get('content-length') || 0);
    if (len > maxBytes) throw new Error('too_big');
    const chunks = []; let total = 0;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader();
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) { try { await rd.cancel(); } catch { /* */ } throw new Error('too_big'); }
        chunks.push(Buffer.from(value));
      }
    } else { const b = Buffer.from(await r.arrayBuffer()); if (b.length > maxBytes) throw new Error('too_big'); chunks.push(b); }
    return { buf: Buffer.concat(chunks), type: r.headers.get('content-type') || '', url: cur.toString() };
  }
  throw new Error('too_many_redirects');
}

function imageKind(buf) {
  if (buf.length > 4 && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (buf.length > 3 && buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return '';
}

function imageSize(buf) {
  try {
    const k = imageKind(buf);
    if (k === 'image/png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (k === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
      return null;
    }
    if (k === 'image/webp') {
      const t = buf.subarray(12, 16).toString();
      if (t === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (t === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
    }
  } catch { /* */ }
  return null;
}

const abs = (v, base) => { try { return new URL(String(v).replace(/&amp;/g, '&'), base).toString(); } catch { return ''; } };

function ogImages(html, base) {
  const out = [];
  for (const t of html.match(/<(meta|link)\b[^>]*>/gi) || []) {
    const key = (t.match(/\b(?:property|name|rel|itemprop)=["']([^"']+)["']/i) || [])[1];
    if (!key || !/^(og:image(:secure_url|:url)?|twitter:image(:src)?|image_src|image)$/i.test(key)) continue;
    const val = (t.match(/\b(?:content|href)=["']([^"']+)["']/i) || [])[1];
    const u = val && abs(val, base); if (u) out.push(u);
  }
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n.image) for (const im of [].concat(n.image)) { const u = abs(typeof im === 'string' ? im : im && (im.url || im.contentUrl), base); if (u) out.push(u); }
        Object.values(n).forEach(walk);
      };
      walk(JSON.parse(m[1]));
    } catch { /* */ }
  }
  return [...new Set(out)];
}

const BAD_EXT = /\.(svg|gif|ico|bmp)(\?|$)/i;
// Mahsulot bilan aloqasi yo'q manbalar (ilmiy/tibbiy bazalar, stok-foto, ensiklopediya).
// Bunday hostlardan rasm "mahsulot rasmi" sifatida qabul qilinmaydi.
const BAD_HOST_RE = /(^|\.)(ncbi\.nlm\.nih\.gov|nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|researchgate\.net|sciencedirect\.com|springer\.com|mdpi\.com|nature\.com|wikipedia\.org|wikimedia\.org|shutterstock\.com|istockphoto\.com|gettyimages\.com|dreamstime\.com|alamy\.com|123rf\.com|depositphotos\.com|freepik\.com)$/i;
const brief = (e) => String((e && e.message) || e).slice(0, 60);
const cfgLocal = { budgetMs: 10000 };

// ——— Aniq mahsulot nomi bilan Google Images ———
function googleImages(html) {
  const out = [];
  // "ou" — original image URL (Google Images JSON)
  for (const m of html.matchAll(/"ou":"(https?:[^"]+)"/g)) {
    try { out.push(JSON.parse('"' + m[1].replace(/\\u/g, '\\u') + '"')); } catch {
      out.push(m[1].replace(/\\u003d/g, '=').replace(/\\u0026/g, '&').replace(/\\u002F/g, '/').replace(/\\\//g, '/'));
    }
  }
  for (const m of html.matchAll(/\["(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) out.push(m[1]);
  for (const m of html.matchAll(/imgurl=(https?%3A%2F%2F[^&]+)/gi)) {
    try { out.push(decodeURIComponent(m[1])); } catch { /* */ }
  }
  return [...new Set(out)].filter((u) => /^https?:\/\//i.test(u) && !BAD_EXT.test(u) && !/gstatic\.com\/images\?|logo|sprite|icon|1x1|pixel/i.test(u));
}

async function googleCandidates(q, signal) {
  // Aniq nom: quotes bilan qidiruv + mahsulot fotosi. Noma'lum nomlar uchun
  // quotes'siz variant ham qo'shiladi — shunda Google har qanday nomga rasm qaytaradi.
  const queries = [
    `"${q}"`,
    `${q} product photo`,
    `${q}`,
    `${q} buy`,
  ];
  const all = [];
  for (const qq of queries) {
    if (signal.aborted) break;
    try {
      const u = 'https://www.google.com/search?' + new URLSearchParams({
        q: qq, tbm: 'isch', hl: 'en', safe: 'active', tbs: 'itp:photo,isz:m',
      });
      const g = await safeGet(u, { maxBytes: 3_000_000, timeoutMs: 4000, signal, referer: 'https://www.google.com/' });
      const list = googleImages(g.buf.toString('utf8'));
      for (const x of list) if (!all.includes(x)) all.push(x);
      if (all.length >= 8) break;
    } catch { /* keyingi so'rov */ }
  }
  return all;
}

function bingImages(html) {
  const out = [];
  for (const m of html.matchAll(/murl(?:&quot;|["']):(?:&quot;|["'])(https?:[^"'&\\]+?)(?:&quot;|["'])/g)) out.push(m[1]);
  return [...new Set(out)];
}
async function bingCandidates(q, signal, loose = false) {
  const g = await safeGet('https://www.bing.com/images/search?' + new URLSearchParams({
    q: loose ? q : `"${q}" product`,
    form: 'HDRSC2', first: '1',
    qft: '+filterui:imagesize-large+filterui:photo-photo',
  }), { maxBytes: 2_500_000, timeoutMs: 3500, signal });
  const html = g.buf.toString('utf8');
  const withTitle = [];
  for (const m of html.matchAll(/\bm="(\{[^"]*murl[^"]*\})"/g)) {
    try {
      const o = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
      if (o.murl) withTitle.push({ url: o.murl, ctx: `${o.t || ''} ${o.desc || ''} ${o.purl || ''}` });
    } catch { /* */ }
  }
  const seenU = new Set(withTitle.map((x) => x.url));
  return [...withTitle, ...bingImages(html).filter((u) => !seenU.has(u)).map((u) => ({ url: u, ctx: '' }))];
}

async function cseCandidates(q, signal) {
  if (!cfg.cse.key || !cfg.cse.cx) return [];
  const u = new URL('https://www.googleapis.com/customsearch/v1');
  // Aniq mahsulot nomi
  u.search = new URLSearchParams({
    key: cfg.cse.key, cx: cfg.cse.cx, q: `"${q}"`, searchType: 'image', num: '10',
    safe: 'active', imgType: 'photo', imgSize: 'large',
  }).toString();
  const r = await fetch(u, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) });
  if (!r.ok) throw new Error('cse_http_' + r.status);
  const d = await r.json().catch(() => null);
  return ((d && d.items) || []).map((i) => i.link).filter(Boolean);
}

async function tavilyCandidates(q, signal) {
  if (!cfg.tavily.key) return [];
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.tavily.key },
    body: JSON.stringify({ query: `"${q}" product photo official`, include_images: true, include_image_descriptions: true, max_results: 8, search_depth: 'basic' }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  });
  if (!r.ok) throw new Error('tavily_http_' + r.status);
  const d = await r.json().catch(() => null);
  const imgs = ((d && d.images) || []).map((i) => (typeof i === 'string' ? { url: i, ctx: '' } : i && i.url ? { url: i.url, ctx: i.description || '' } : null)).filter(Boolean);
  const pages = ((d && d.results) || []).filter((x) => x && x.url).map((x) => ({ url: x.url, ctx: x.title || '' }));
  return [...imgs, ...pages];
}

// Prefer official brand / known retailer hostnames
function scoreHost(host, brand) {
  const h = String(host || '').toLowerCase();
  const b = String(brand || '').toLowerCase().replace(/\s+/g, '');
  if (!h) return 0;
  if (b && h.includes(b)) return 100; // apple.com for Apple
  if (/\b(apple|samsung|xiaomi|mi\.com|sony|lg\.com|huawei|honor|anker|amazon|gsmarena|dns-shop|citilink|mvideo|wildberries|uzum)\b/i.test(h)) return 80;
  if (/\b(store|shop|official|cdn)\b/i.test(h)) return 40;
  if (/\b(pinterest|facebook|tiktok|imgur|reddit)\b/i.test(h)) return -20;
  return 10;
}

// Rang/so'zlarni Google uchun inglizchasiga yaqinlashtirish
function normalizeQuery(name, brand) {
  let s = String(name || '').trim();
  const map = [
    [/\boq\b/gi, 'white'], [/\bqora\b/gi, 'black'], [/\bkulrang\b/gi, 'gray'],
    [/\bko'?k\b/gi, 'blue'], [/\bqizil\b/gi, 'red'], [/\byashil\b/gi, 'green'],
    [/\bsariq\b/gi, 'yellow'], [/\bpushti\b/gi, 'pink'], [/\btilla\b/gi, 'gold'],
    [/\bkumush\b/gi, 'silver'], [/\bsimsiz\b/gi, 'wireless'], [/\bnaushnik(lar)?\b/gi, 'earbuds'],
    [/\bsmartfon(i|lar)?\b/gi, ''], [/\btelefon(i|lar)?\b/gi, ''],
    [/\baqli\s+soat(i)?\b/gi, 'smartwatch'], [/\bzaryadlovchi\b/gi, 'charger'],
    [/\bquvvat\s*banki\b/gi, 'power bank'],
  ];
  for (const [re, to] of map) s = s.replace(re, to);
  s = s.replace(/\s+/g, ' ').trim();
  if (brand && !s.toLowerCase().includes(String(brand).toLowerCase())) s = brand + ' ' + s;
  return s;
}


// ——— Aynan o'sha mahsulotni tanlash: nomzodning matni (sarlavha, sahifa va rasm URL) mahsulot nomiga mosligini tekshiramiz ———
const COLORS = new Set(['white', 'black', 'gray', 'grey', 'blue', 'red', 'green', 'yellow', 'pink', 'gold', 'silver', 'purple', 'orange']);
const GENERIC = new Set(['earbuds', 'smartwatch', 'charger', 'power', 'bank', 'wireless', 'official', 'product', 'new', 'original', 'smartphone', 'phone', 'the', 'and', 'with', 'for']);
const URL_NOISE = new Set(['media', 'catalog', 'product', 'products', 'images', 'image', 'upload', 'uploads', 'files', 'static', 'assets', 'content', 'cache', 'resize', 'thumb', 'thumbs', 'thumbnail', 'photo', 'photos', 'picture', 'pictures', 'large', 'small', 'medium', 'original', 'full', 'main', 'item', 'items', 'data', 'wp', 'jpeg', 'jpg', 'png', 'webp', 'www', 'html', 'index', 'default']);
const VARIANTS = ['pro', 'max', 'plus', 'ultra', 'mini', 'lite', 'fe', 'air', 'se'];
const words = (t) => String(t || '').toLowerCase().replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, (m, d, l) => d + ' ' + l).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const rawWords = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
function productProfile(q, brand) {
  const toks = [...new Set(rawWords(q))].filter((w) => w.length > 0);
  const storage = (w) => /^\d+(gb|tb|mb)$/.test(w);
  const core = toks.filter((w) => !COLORS.has(w) && !GENERIC.has(w) && !storage(w));
  const models = core.filter((w) => /\d/.test(w) && !(brand && w === String(brand).toLowerCase()));
  return {
    core, models, colors: toks.filter((w) => COLORS.has(w)),
    variants: VARIANTS.filter((v) => toks.includes(v)),
  };
}
// Natija: { reject, reason, score, strong }. Matn ma'lum bo'lmasa (CDN xeshli URL) — betaraf.
function judge(profile, ctx) {
  // URL'larda domen va fayl kengaytmasi hisobga olinmaydi, faqat yo'l (path) so'zlari
  const rw = rawWords(String(ctx).replace(/https?:\/\/[^\/\s]+/g, ' '));
  const known = rw.filter((w) => /^[a-z]{4,}$/.test(w) && !URL_NOISE.has(w)).length >= 2;
  if (!known) return { reject: false, score: 0, strong: false };
  const set = new Set(rw);
  const has = (t) => set.has(t) || (t.length > 3 && rw.some((w) => w.includes(t)));
  const found = profile.core.filter(has);
  const ratio = profile.core.length ? found.length / profile.core.length : 0;
  const missingModel = profile.models.filter((m) => !has(m));
  if (missingModel.length) return { reject: true, reason: `boshqa model (${missingModel[0]} yo'q)` };
  if (ratio < 0.6) return { reject: true, reason: 'nomi mos emas' };
  let score = Math.round(ratio * 160);
  const extra = VARIANTS.filter((v) => set.has(v) && !profile.variants.includes(v));
  if (extra.length) return { reject: true, reason: `boshqa versiya (${extra[0]})` };
  if (profile.colors.length) {
    if (profile.colors.some((c) => set.has(c))) score += 25;
    else if ([...COLORS].some((c) => set.has(c))) score -= 40;
  }
  return { reject: false, score, strong: ratio >= 0.99 };
}
function pageTitle(html) {
  const og = (html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i) || [])[1];
  const t = (html.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1];
  return String(og || t || '').replace(/&amp;/g, '&').replace(/&#39;|&quot;/g, "'");
}

function findProductImage({ name, brand }) {
  // Aniq qidiruv: to'liq nom + Google uchun normallashtirilgan variant
  const fullName = String(name || '').trim();
  const q = normalizeQuery(fullName, brand) || fullName || [brand, name].filter(Boolean).join(' ').trim();
  if (!q) return Promise.reject(new Error('no_query'));
  const short = [brand, ...q.split(/\s+/).slice(0, 5)].filter(Boolean).join(' ');
  const profile = productProfile(q, brand);
  const ctrl = new AbortController(); const signal = ctrl.signal;
  const trace = []; const why = {}; const seen = new Set(); let pendingSources = 0;
  const t0 = Date.now(); const left = () => Math.max(400, cfgLocal.budgetMs - (Date.now() - t0));
  const note = (k) => { why[k] = (why[k] || 0) + 1; };

  // Nomzodlarni ball bilan yig'ib, eng yaxshisini tanlash (birinchi kelgan emas)
  const candidates = []; // { buf, mime, source, score, url } — faqat nomi mos rasmlar

  return new Promise((resolve) => {
    let done = false;
    const finish = (found) => {
      if (done) return; done = true; clearTimeout(timer); ctrl.abort();
      if (!found && candidates.length) {
        candidates.sort((a, b) => b.score - a.score);
        found = candidates[0];
        trace.push('Tanlandi: ' + found.source + ' (ball ' + found.score + ')');
      }
      // Nomi bo'yicha aniq mos rasm topilmadi -> noto'g'ri rasm ko'rsatmaymiz.
      if (!found) {
        const r = Object.entries(why).map(([k, v]) => `${k} x${v}`).join(', ');
        if (r) trace.push('Nomzodlar rad etildi: ' + r);
      }
      resolve({ found: found ? { buf: found.buf, mime: found.mime, source: found.source } : null, trace, ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => {
      if (candidates.length) {
        candidates.sort((a, b) => b.score - a.score);
        finish(candidates[0]);
      } else {
        trace.push(`${cfgLocal.budgetMs / 1000} soniyada mos rasm topilmadi`);
        finish(null);
      }
    }, cfgLocal.budgetMs);

    async function consider(url, depth = 0, page = '', ctx = '') {
      if (done || !url || seen.has(url) || BAD_EXT.test(url)) return;
      seen.add(url);
      // Manba siyosati: ilmiy/tibbiy bazalar, stok-foto va ensiklopediyalar
      // mahsulot rasmi manbasi bo'la olmaydi (masalan NCBI'dan chiqadigan rasm).
      let hostEarly = ''; try { hostEarly = new URL(page || url).hostname; } catch { /* */ }
      if (!hostEarly || BAD_HOST_RE.test(hostEarly)) return note('manba mos emas');
      try {
        let ref; try { ref = new URL(page || url).origin + '/'; } catch { ref = 'https://www.google.com/'; }
        const g = await safeGet(url, { maxBytes: 4 * 1024 * 1024, timeoutMs: Math.min(5000, left()), referer: ref, signal });
        if (done) return;
        // Yo'naltirish (redirect) oxirgi manzilni o'zgartirgan bo'lsa ham tekshiramiz.
        let finalHost = ''; try { finalHost = new URL(g.url).hostname; } catch { /* */ }
        if (finalHost && BAD_HOST_RE.test(finalHost)) return note('manba mos emas');
        const mime = imageKind(g.buf);
        if (!mime) {
          if (depth === 0 && /html|xml/i.test(g.type)) {
            const html = g.buf.toString('utf8');
            const pctx = `${ctx} ${pageTitle(html)} ${g.url}`;
            const pj = judge(profile, pctx);
            if (pj.reject) return note('sahifa: ' + pj.reason);
            return void await Promise.all(ogImages(html, g.url).slice(0, 4).map((i) => consider(i, 1, g.url, pctx)));
          }
          return note('rasm emas');
        }
        if (g.buf.length < 12_000) return note('juda kichik');
        const sz = imageSize(g.buf);
        if (sz && (Math.min(sz.w, sz.h) < 280 || sz.w / sz.h > 2.4 || sz.h / sz.w > 2.4)) return note("o'lchami mos emas");
        const low = String(page || g.url).toLowerCase();
        if (/\b(logo|banner|icon|sprite|avatar|favicon|placeholder|1x1|pixel)\b/.test(low)) return note('mos emas (logo/banner)');
        let host = ''; try { host = new URL(page || g.url).hostname; } catch { /* */ }
        let score = scoreHost(host, brand);
        if (sz) score += Math.min(30, Math.floor(Math.min(sz.w, sz.h) / 40)); // katta rasm yaxshiroq
        // Matn bo'yicha moslik: boshqa model/versiya rad etiladi, aynan o'sha mahsulot yuqori ball oladi
        const j = judge(profile, `${ctx} ${page} ${g.url}`);
        if (j.reject) {
          note(j.reason);
          // Nomi/modeli mos kelmagan rasmni zaxira sifatida ham qaytarmaymiz.
          return;
        }
        score += j.score;
        candidates.push({ buf: g.buf, mime, source: host || 'web', score, url: g.url });
        // Nomi to'liq mos va yaxshi manba topilsa — darhol olamiz (tezlik uchun)
        if (j.strong && score >= 170) finish(candidates[candidates.length - 1]);
      } catch (e) {
        if (!done) note('yuklanmadi' + (/http_\d+|too_big|private_address/.test(e.message) ? ` (${e.message.match(/http_\d+|too_big|private_address/)[0]})` : ''));
      }
    }

    function source(label, get) {
      pendingSources++;
      (async () => {
        try {
          const list = (await get()).map((x) => (typeof x === 'string' ? { url: x, ctx: '' } : x));
          if (!list.length) trace.push(`${label}: natija yo'q`);
          else trace.push(`${label}: ${list.length} ta`);
          // Avval yuqori ehtimolli URLlarni tekshirish
          const ranked = [...list].sort((a, b) => {
            let sa = 0, sb = 0;
            try { sa = scoreHost(new URL(a.url).hostname, brand); } catch { /* */ }
            try { sb = scoreHost(new URL(b.url).hostname, brand); } catch { /* */ }
            return sb - sa;
          });
          await Promise.all(ranked.slice(0, 12).map((x) => consider(x.url, 0, '', x.ctx)));
        } catch (e) { if (!done) trace.push(`${label}: ${brief(e)}`); }
        finally {
          if (--pendingSources === 0) {
            if (candidates.length) {
              candidates.sort((a, b) => b.score - a.score);
              finish(candidates[0]);
            } else finish(null);
          }
        }
      })();
    }

    // 1) Google Images — asosiy (aniq nom)
    source('Google', () => googleCandidates(q, signal));
    // 2) Google CSE (kalit bo'lsa)
    if (cfg.cse.key && cfg.cse.cx) source('Google CSE', () => cseCandidates(q, signal));
    // 3) Bing
    source('Bing', async () => {
      let r = await bingCandidates(q, signal);
      // Noma'lum nom uchun quotes'siz (erkinroq) qidiruvga o'tamiz.
      if (!r.length && !signal.aborted) r = await bingCandidates(q, signal, true);
      if (!r.length && !signal.aborted) r = await bingCandidates(short, signal, true);
      return r;
    });
    // 4) Tavily
    if (cfg.tavily.key) source('Tavily', () => tavilyCandidates(q, signal));
  });
}

module.exports = { tavilyCandidates, findProductImage, isPrivateIp, ogImages, bingImages, imageKind, imageSize, safeGet, normalizeQuery, deps, config: cfgLocal };
