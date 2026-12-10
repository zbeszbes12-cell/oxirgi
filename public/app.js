/* ---- ma'lumotlar serverdan keladi (boot() to'ldiradi) ---- */
let I18N = {};
let CONFIG = { freeFrom: 100000, deliveryFee: 30000, categories: [], heroImage: '' };
let PRODUCTS = [];
let CATS = [];
let CATMAP = {};
let BRANDS = [];

/* ---- ikonkalar ---- */
const IC = {
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/>',
  plug: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>',
  watch: '<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3M12 10v2.5l1.5 1"/>',
  house: '<path d="M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5"/><path d="M9.5 15.5a3.5 3.5 0 0 1 5 0"/>',
  mouse: '<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 3v6"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4.3l-.5 4a2.5 2.5 0 0 1-4.3 1.4L14.5 16h-5l-1.7 1.7a2.5 2.5 0 0 1-4.3-1.4l-.5-4A4 4 0 0 1 7 8z"/><path d="M8 11v3M6.5 12.5h3"/>',
  cam: '<rect x="3" y="7" width="14" height="10" rx="2"/><path d="M17 11l4-2.5v7L17 13"/>',
  battery: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M13 8l-3 5h4l-3 5"/>',
  cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3.5h3l2.2 11h10.6l2-8H6.2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  heart: '<path d="M12 20.5s-7.5-4.4-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3.5c0 5.6-7.5 10-7.5 10z"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  rotate: '<path d="M20.4 12a8.4 8.4 0 1 1-2.9-6.35"/><path d="M20.5 3.6v5.1h-5.1"/>'
};
IC.tag = '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>';
IC.box = '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>';
IC.user = '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6"/>';
IC.info = '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>';
IC.truck = '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>';
IC.card = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>';
IC.shield = '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>';
IC.chat = '<path d="M4 5h16v11H9l-5 4z"/>';
const ic = (n, s = 24, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

/* ---- holat ---- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let lang = 'uz';
let cart = [];
let promo = null;
let instMonths = 12;
let selColor = null;
try { lang = localStorage.getItem('tq_lang') || 'uz'; if (lang !== 'uz' && lang !== 'ru') lang = 'uz'; } catch (e) { }
try { cart = JSON.parse(localStorage.getItem('tq_cart') || '[]'); if (!Array.isArray(cart)) cart = []; } catch (e) { cart = []; }
let FAV = new Set();
try { const f = JSON.parse(localStorage.getItem('tq_fav') || '[]'); if (Array.isArray(f)) FAV = new Set(f.filter(x => typeof x === 'string')); } catch (e) { }
const PAGE_SIZE = 12;
const SORTS = ['popular', 'cheap', 'expensive', 'new', 'discount'];
let F = { cat: '', q: '', min: '', max: '', brands: new Set(), stock: false, sale: false, isNew: false, sort: 'popular', page: 1, view: 'grid' };
let RECENT = [];
try { const r = JSON.parse(localStorage.getItem('tq_recent') || '[]'); if (Array.isArray(r)) RECENT = r.filter(x => typeof x === 'string').slice(0, 8); } catch (e) { }

const saveCart = () => { try { localStorage.setItem('tq_cart', JSON.stringify(cart)); } catch (e) { } };
const saveFav = () => { try { localStorage.setItem('tq_fav', JSON.stringify([...FAV])); } catch (e) { } };
const saveRecent = () => { try { localStorage.setItem('tq_recent', JSON.stringify(RECENT)); } catch (e) { } };

/* ---- yordamchi funksiyalar ---- */
function t(path, vars) {
  const v = path.split('.').reduce((o, k) => o == null ? o : o[k], I18N[lang]);
  if (typeof v !== 'string') return v == null ? path : v;
  return vars ? v.replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? vars[k] : m) : v;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
const money = n => `${fmt(n)}\u00A0${t('currency')}`;
const prod = id => PRODUCTS.find(p => p.id === id);
const dp = id => { const p = prod(id); return { name: p.name[lang], short: p.short[lang], benefits: p.benefits[lang], specs: p.specs[lang] }; };
const pname = id => dp(id).name;
const disc = p => p.old ? Math.round((1 - p.price / p.old) * 100) : 0;
const catName = c => CATMAP[c] ? CATMAP[c].name[lang] : c;

/* ---- qidiruv: normalizatsiya, kirill->lotin va sinonimlar ---- */
const CYR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'u', қ: 'q', ғ: 'g', ҳ: 'h'
};
function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[’‘`ʻʼ']/g, '')
    .replace(/[а-яёўқғҳ]/g, ch => CYR[ch] ?? ch)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
// Mahsulot TURI bo'yicha ko'p tilli qidiruv.
// Maqsad: "sichqoncha", "mishka", "mouse", "мышь" — barchasi bitta turdagi
// (brenddan qat'i nazar) hamma mahsulotni chiqaradi.
// words — o'sha turni bildiruvchi so'zlar (uz lotin/kirill, rus, ingliz).
// norm() kirillni lotinga o'giradi, shuning uchun kirillcha variantlar ham ishlaydi.
const TYPES = {
  phone: { types: ['phone'], words: ['telefon', 'telefonlar', 'telefoni', 'smartfon', 'smartfonlar', 'smartfoni', 'phone', 'phones', 'smartphone', 'smartphones', 'mobile', 'mobilniy', 'sotoviy', 'apparat', 'телефон', 'смартфон', 'мобильный', 'сотовый', 'аппарат'] },
  mouse: { types: ['mouse'], words: ['sichqoncha', 'sichqonchalar', 'sichqonchasi', 'sichqon', 'sichqoni', 'mish', 'mishka', 'mishki', 'mysh', 'myshka', 'myshki', 'mouse', 'mice', 'mouses', 'мышь', 'мышка', 'мыши'] },
  keyboard: { types: ['keyboard'], words: ['klaviatura', 'klaviaturalar', 'klaviaturasi', 'klavisha', 'klavishalar', 'keyboard', 'keyboards', 'qwerty', 'клавиатура', 'клавиша', 'клавиши'] },
  monitor: { types: ['monitor'], words: ['monitor', 'monitori', 'monitorlar', 'monitors', 'displey', 'displeyi', 'display', 'ekran', 'монитор', 'дисплей', 'экран'] },
  headphone: { types: ['headphone', 'headset'], words: ['naushnik', 'naushniki', 'naushniklar', 'quloqchin', 'quloqchinlar', 'qulaqchin', 'garnitura', 'garnituralar', 'headphone', 'headphones', 'earphone', 'earphones', 'earbud', 'earbuds', 'headset', 'headsets', 'наушники', 'наушник', 'гарнитура'] },
  smartwatch: { types: ['smartwatch'], words: ['soat', 'soati', 'soatlar', 'soatlari', 'aqlli soat', 'smart soat', 'smartwatch', 'smartwatches', 'smart watch', 'watch', 'watches', 'chasy', 'соат', 'часы', 'смарт часы', 'смарт-часы'] },
  camera: { types: ['camera'], words: ['kamera', 'kameralar', 'kamerasi', 'videokamera', 'videokameralar', 'camera', 'cameras', 'cam', 'cams', 'камера', 'видеокамера', 'видеонаблюдение'] },
  hub: { types: ['hub'], words: ['hub', 'hubs', 'koncentrator', 'xab', 'хаб', 'концентратор'] },
  sensor: { types: ['sensor'], words: ['sensor', 'sensors', 'datchik', 'datchiklar', 'датчик', 'сенсор'] },
  speaker: { types: ['speaker'], words: ['dinamik', 'dinamiki', 'dinamiklar', 'kolonka', 'kolonkalar', 'kolonkasi', 'speaker', 'speakers', 'акустика', 'колонка', 'динамик'] },
  lamp: { types: ['lamp'], words: ['lampa', 'lampalar', 'lampochka', 'chiroq', 'chiroqlar', 'lamp', 'lamps', 'лампа', 'светильник', 'свет'] },
  plug: { types: ['plug'], words: ['plug', 'plugs', 'rozetka', 'rozetkalar', 'вилка', 'розетка'] },
  doorbell: { types: ['doorbell'], words: ['doorbell', 'video doorbell', 'zvonok', 'qongiroq', 'qongiroqcha', 'звонок'] },
  charger: { types: ['charger', 'adapter'], words: ['zaryadlovchi', 'zaryadlovchilar', 'zaryadka', 'zaryadnoe', 'zaryadnik', 'charger', 'chargers', 'charging', 'adapter', 'adapters', 'gan', 'блок питания', 'зарядка', 'зарядное', 'адаптер'] },
  powerbank: { types: ['powerbank'], words: ['power bank', 'powerbank', 'powerbanks', 'poverbank', 'pauerbank', 'akkumulyator', 'akkumulyatorlar', 'павербанк', 'повербанк', 'внешний аккумулятор', 'аккумулятор'] },
  cable: { types: ['cable', 'hdmi'], words: ['cable', 'cables', 'kabel', 'kabeli', 'kabellar', 'shnur', 'provod', 'hdmi', 'кабель', 'шнур', 'провод'] },
  cardreader: { types: ['cardreader'], words: ['card reader', 'cardreader', 'kartrider', 'картридер'] },
  dock: { types: ['dock'], words: ['dock', 'docks', 'dok', 'dock station', 'docking station', 'doking', 'док'] },
  stand: { types: ['stand'], words: ['stand', 'stands', 'podstavka', 'stoyka', 'подставка', 'стойка'] },
  gamepad: { types: ['gamepad'], words: ['gamepad', 'gamepads', 'geympad', 'geympadi', 'joystick', 'joysticks', 'joystik', 'controller', 'controllers', 'kontroller', 'джойстик', 'геймпад', 'контроллер'] },
  racingwheel: { types: ['racingwheel'], words: ['rul', 'ruli', 'rulcha', 'steering wheel', 'racing wheel', 'wheel', 'wheels', 'руль'] },
};
// Bitta turning bir nechta ichki turi bo'lishi mumkin (masalan adapter — charger).
const DETAIL_GROUP = { headset: 'headphone', adapter: 'charger', hdmi: 'cable' };
// norm() qilingan so'z -> guruh
const TYPE_WORD = new Map();
for (const [group, def] of Object.entries(TYPES)) {
  for (const w of def.words) {
    const n = norm(w);
    if (n && !TYPE_WORD.has(n)) TYPE_WORD.set(n, group);
  }
}
// Ko'p so'zli tur nomlari (power bank, card reader, racing wheel, блок питания...)
const TYPE_PHRASES = [];
for (const [group, def] of Object.entries(TYPES)) {
  for (const w of def.words) {
    const n = norm(w);
    if (n.includes(' ')) TYPE_PHRASES.push({ phrase: n, group });
  }
}
TYPE_PHRASES.sort((a, b) => b.phrase.split(' ').length - a.phrase.split(' ').length || b.phrase.length - a.phrase.length);
function typeGroupsForToken(tok) {
  const n = norm(tok);
  if (!n) return null;
  if (TYPE_WORD.has(n)) return new Set([TYPE_WORD.get(n)]);
  if (n.length < 4) return null;
  const hit = new Set();
  for (const [w, g] of TYPE_WORD) {
    if (w.length >= 4 && (w.startsWith(n) || n.startsWith(w))) hit.add(g);
  }
  return hit.size ? hit : null;
}
// So'rovni bo'laklarga ajratadi: tur guruhi (ko'p so'zli ibora yoki bitta so'z) va oddiy so'zlar.
function queryParts(raw) {
  const q = norm(raw);
  if (!q) return [];
  let rest = ' ' + q + ' ';
  const parts = [];
  for (const { phrase, group } of TYPE_PHRASES) {
    const p = ' ' + phrase + ' ';
    if (rest.includes(p)) { parts.push({ group }); rest = rest.replace(p, ' '); }
  }
  for (const w of rest.trim().split(' ').filter(Boolean)) {
    const groups = typeGroupsForToken(w);
    parts.push(groups ? { groups } : { word: w });
  }
  return parts;
}
// Har bir mahsulotning aniq turi (nom/model bo'yicha, kategoriyaga tayanmasdan).
function detectType(p) {
  if (p._type) return p._type;
  const model = ((p.specs && p.specs.uz) || []).find(x => Array.isArray(x) && /^(model|модель)$/i.test(String(x[0])));
  const n = norm([p.name.uz, p.name.ru, p.brand, p.sku, model ? model[1] : ''].join(' '));
  const has = (...ws) => ws.some(w => n.includes(norm(w)));
  let t;
  if (p.cat === 'phones') t = 'phone';
  else if (p.cat === 'audio') t = 'headphone';
  else if (p.cat === 'watches') t = 'smartwatch';
  else if (p.cat === 'accessories') {
    if (has('power bank', 'powerbank', 'poverbank', 'magnetic')) t = 'powerbank';
    else if (has('card reader', 'cardreader')) t = 'cardreader';
    else if (has('hub')) t = 'hub';
    else if (has('dock')) t = 'dock';
    else if (has('stand')) t = 'stand';
    else if (has('hdmi')) t = 'hdmi';
    else if (has('cable', 'kabel')) t = 'cable';
    else if (has('adapter')) t = 'adapter';
    else t = 'charger';
  } else if (p.cat === 'smarthome') {
    if (has('hub')) t = 'hub';
    else if (has('sensor')) t = 'sensor';
    else if (has('nest mini', 'speaker', 'dinamik', 'kolonka')) t = 'speaker';
    else if (has('lamp')) t = 'lamp';
    else if (has('plug')) t = 'plug';
    else if (has('doorbell')) t = 'doorbell';
    else t = 'camera';
  } else if (p.cat === 'pc') {
    if (has('mouse', 'sichqon', 'mx master', 'deathadder', 'm185')) t = 'mouse';
    else if (has('keyboard', 'klaviatura', 'k70', 'k2 pro', 'apex', 'blackwidow', 'strix scope')) t = 'keyboard';
    else if (has('ultragear', 'odyssey', 'u2723', 'monitor')) t = 'monitor';
    else if (has('cloud iii', 'headset', 'garnitura', 'kraken')) t = 'headset';
    else t = 'pc';
  } else if (p.cat === 'gaming') {
    if (has('racing wheel', 't248', 'g29')) t = 'racingwheel';
    else if (has('k503', 'keyboard', 'klaviatura')) t = 'keyboard';
    else if (has('cloud stinger', 'kraken', 'headset', 'garnitura')) t = 'headset';
    else t = 'gamepad';
  } else t = p.cat;
  p._type = t;
  return t;
}
function groupOfProduct(p) {
  if (!p._group) { const t = detectType(p); p._group = DETAIL_GROUP[t] || t; }
  return p._group;
}
// Har bir qurilma uchun qo'shimcha nomlar: brend, model, taxallus.
const ALIASES = {
  p1: ['samsung', 'galaxy', 'a25', 'galaxy a25', 'a256', 'sm a256', '5g', 'telefon'],
  p2: ['anker', '323', 'a2331', 'charger', 'zaryadlovchi', 'adapter', 'usb c'],
  p3: ['xiaomi', 'redmi', 'buds', 'buds 5', 'tws', 'naushnik', 'quloqchin'],
  p4: ['amazfit', 'bip', 'bip 5', 'watch', 'soat', 'smart watch'],
  p5: ['xiaomi', 'mi', 'power bank', 'powerbank', '10000 mah', '22 5 w', 'pb1022zm'],
  p6: ['tp link', 'tplink', 'tapo', 'c210', 'kamera', 'camera', 'wifi'],
  p7: ['logitech', 'm185', 'mouse', 'sichqoncha'],
  p8: ['logitech', 'f310', 'gamepad', 'geympad', 'joystick']
};
function searchHay(p) {
  if (!p._hay) p._hay = norm([p.name.uz, p.name.ru, p.brand, p.sku, catName(p.cat), p.short.uz, p.short.ru, (ALIASES[p.id] || []).join(' ')].join(' '));
  return p._hay;
}
function matchesQuery(p, raw) {
  const parts = queryParts(raw);
  if (!parts.length) return true;
  const hay = searchHay(p), compact = hay.replace(/ /g, '');
  const group = groupOfProduct(p);
  return parts.every(part => {
    // Tur guruhi (sichqoncha/mishka/mouse/мышь/power bank...): faqat shu turdagi mahsulotlar.
    if (part.group) return part.group === group;
    if (part.groups) return part.groups.has(group);
    // Brend, model, xususiyat: oddiy matn qidiruvi.
    const n = part.word;
    return hay.includes(n) || compact.includes(n.replace(/ /g, ''));
  });
}
// Natijalarni dolzarblik bo'yicha tartiblash: tur va aniq model/taxallus yuqoriroq turadi.
function tokenScore(p, tok) {
  const groups = typeGroupsForToken(tok);
  if (groups) return groups.has(groupOfProduct(p)) ? 9 : 0;
  const alts = [tok];
  const name = norm(p.name.uz + ' ' + p.name.ru);
  const aliases = norm((ALIASES[p.id] || []).join(' '));
  const meta = norm([p.brand, p.sku, catName(p.cat), p.short.uz, p.short.ru].join(' '));
  const words = (s) => ' ' + s + ' ';
  let best = 0;
  for (const a of alts) {
    const n = norm(a); if (!n) continue;
    if (words(aliases).includes(' ' + n + ' ')) best = Math.max(best, 6);
    if (words(name).includes(' ' + n + ' ')) best = Math.max(best, 5);
    if (words(name).includes(' ' + n)) best = Math.max(best, 4);
    if (name.includes(n)) best = Math.max(best, 2);
    if (meta.includes(n)) best = Math.max(best, 1);
  }
  return best;
}
function searchScore(p, raw) {
  const group = groupOfProduct(p);
  return queryParts(raw).reduce((sum, part) => {
    if (part.group) return sum + (part.group === group ? 9 : 0);
    if (part.groups) return sum + (part.groups.has(group) ? 9 : 0);
    return sum + tokenScore(p, part.word);
  }, 0);
}

// CSP inline event handler'larni bloklaydi; rasm yuklanmasa shu delegatsiya bilan almashtiramiz.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG' || img.dataset.imgFailed) return;
  img.dataset.imgFailed = '1';
  const box = img.closest('.pv');
  if (!box) return;
  img.style.display = 'none';
  const miss = document.createElement('span');
  miss.className = 'pv-miss';
  miss.textContent = lang === 'ru' ? 'Нет фото' : "Rasm yo'q";
  box.appendChild(miss);
}, true);

function pv(p, extra = '', imgLink = false) {
  const tint = CATMAP[p.cat] ? CATMAP[p.cat].tint : '#E6EBFF';
  const img = `<img src="${esc(p.image)}" alt="${esc(p.name[lang])}" loading="lazy" width="400" height="400">`;
  const inner = p.image
    ? (imgLink
      ? `<a class="pv-link" href="${esc(p.image)}" target="_blank" rel="noopener" title="${lang === 'ru' ? 'Открыть фото' : 'Rasmni to\'liq ko\'rish'}">${img}</a>`
      : img)
    : ic(p.icon, 48, 1.4);
  return `<div class="pv ${extra}" style="--tint:${esc(tint)}">${inner}</div>`;
}

function stockBadge(p) {
  if (p.stock === 0) return `<span class="stock no">${t('card.out')}</span>`;
  if (p.stock <= 5) return `<span class="stock low">${t('card.low', { n: p.stock })}</span>`;
  return `<span class="stock ok">${t('card.inStock')}</span>`;
}

function card(p) {
  const out = p.stock === 0;
  const fav = FAV.has(p.id);
  const badges = [];
  if (out) badges.push(`<span class="tag tag--out">${t('badges.out')}</span>`);
  else {
    if (p.old) badges.push(`<span class="tag">-${disc(p)}%</span>`);
    if (p.isNew) badges.push(`<span class="tag tag--new">${t('card.new')}</span>`);
  }
  return `<article class="card card--market ${out ? 'out' : ''}">
    <div class="card__badges">${badges.join('')}</div>
    <button class="fav ${fav ? 'on' : ''}" type="button" data-act="fav" data-id="${p.id}" aria-pressed="${fav}" aria-label="${t(fav ? 'card.favRemove' : 'card.favAdd')}">${ic('heart', 18, 2)}</button>
    ${p.image ? `<a class="card__imgopen" href="${esc(p.image)}" target="_blank" rel="noopener" aria-label="${lang === 'ru' ? 'Открыть фото' : 'Rasmni to\'liq ko\'rish'}" title="${lang === 'ru' ? 'Открыть фото' : 'Rasmni to\'liq ko\'rish'}">${ic('eye', 16, 2)}</a>` : ''}
    <a class="cover" href="/product/${p.id}">
      ${pv(p)}
      ${p.brand ? `<span class="card__brand">${esc(p.brand)}</span>` : ''}
      <h3>${esc(pname(p.id))}</h3>
      <span class="card__short">${esc(dp(p.id).short)}</span>
    </a>
    <div class="card__meta">${stockBadge(p)}</div>
    <div class="row"><span class="price">${money(p.price)}</span>${p.old ? `<span class="old">${fmt(p.old)}</span>` : ''}</div>
    ${p.stock > 0 ? `<div class="card__month">${t('card.month', { n: 12, sum: money(instSample(p.price).monthly) })}</div>` : ''}
    <div class="card__actions">
      <button class="btn btn--sm btn--block" data-act="add" data-id="${p.id}" ${out ? 'disabled' : ''}>${ic('cart', 18)}${t('product.addToCart')}</button>
      <button class="qvbtn" type="button" data-act="quick" data-id="${p.id}" aria-label="${t('card.quick')}" title="${t('card.quick')}">${ic('eye', 18, 2)}</button>
    </div>
    ${p.has3d ? `<a class="card360" href="/product/${encodeURIComponent(p.id)}/360" aria-label="${t('view360.open')}" title="${t('view360.open')}">
      <span class="card360__icon" aria-hidden="true">${ic('rotate', 16, 2)}</span>
      <span class="card360__label">${t('view360.open')}</span>
      <span class="card360__arrow" aria-hidden="true">→</span>
    </a>` : ''}
  </article>`;
}

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---- savat hisob-kitobi ---- */
function lineKey(l) { return l.id + '|' + (l.color || ''); }
/* Bo'lib to'lash qoidasi: 500 000 - 1 000 000 so'm oralig'iga 10%, aks holda 15%. */
const INST_PLANS = [3, 6, 12];
function instPercent(price) {
  const n = Number(price) || 0;
  return n >= 500000 && n <= 1000000 ? 10 : 15;
}
function instUnitPrice(price) {
  const n = Number(price) || 0;
  return Math.round(n * (100 + instPercent(n)) / 100);
}
function cartInstallment(months) {
  const m = INST_PLANS.includes(Number(months)) ? Number(months) : (INST_PLANS.includes(Number(instMonths)) ? Number(instMonths) : 12);
  if (!cart.length) return null;
  const lines = cart.map((l) => ({ p: prod(l.id), qty: l.qty })).filter((x) => x.p);
  if (lines.length !== cart.length) return null;
  const base = lines.reduce((s, x) => s + instUnitPrice(x.p.price) * x.qty, 0);
  const free = base > CONFIG.freeFrom;
  const fee = base > 0 && !free ? CONFIG.deliveryFee : 0;
  const total = base + fee;
  const monthly = Math.ceil(total / m);
  return { months: m, monthly, total, fee, free, base };
}
/* Karta va mahsulot sahifasida 12 oylik namunaviy to'lovni ko'rsatamiz. */
function instSample(price) {
  const total = instUnitPrice(price);
  return { months: 12, total, monthly: Math.ceil(total / 12) };
}
function selectedPay(fallback) {
  const el = document.querySelector('#checkout input[name=pay]:checked');
  return el ? el.value : (fallback || 'card');
}
function totals(payMethod) {
  const sub = cart.reduce((s, l) => s + prod(l.id).price * l.qty, 0);
  const inst = cartInstallment();
  const pay = payMethod || (typeof document !== 'undefined' ? selectedPay() : 'card');
  const useInst = pay === 'installment' && !!inst;
  if (useInst) {
    return { sub, d: 0, after: inst.base, free: inst.free, fee: inst.fee, total: inst.total, inst, useInst: true };
  }
  const d = promo ? Math.round(sub * promo.p / 100) : 0;
  const after = sub - d;
  const free = after > CONFIG.freeFrom;
  const fee = cart.length && !free ? CONFIG.deliveryFee : 0;
  return { sub, d, after, free, fee, total: after + fee, inst, useInst: false };
}
const cartCount = () => cart.reduce((s, l) => s + l.qty, 0);

function addToCart(id, color, qty = 1) {
  const p = prod(id);
  if (!p || p.stock === 0) return false;
  const color2 = p.colors.length ? (p.colors.some(c => c.uz === color) ? color : p.colors[0].uz) : '';
  const ex = cart.find(l => l.id === id && (l.color || '') === color2);
  const cur = ex ? ex.qty : 0;
  if (cur + qty > p.stock) { toast(t('errors.stock', { n: p.stock })); return false; }
  if (ex) ex.qty += qty; else cart.push({ id, color: color2, qty });
  saveCart(); updateBadges(); toast(t('product.added'));
  return true;
}

/* ---- umumiy matn ---- */
function subst(x) {
  return String(x).replace(/\{(free_from|delivery_fee|ttl)\}/g, (m, k) => fmt(k === 'free_from' ? CONFIG.freeFrom : k === 'delivery_fee' ? CONFIG.deliveryFee : CONFIG.orderTtlMin));
}

/* ---- sahifa qobig'i ---- */
function renderChrome(route) {
  document.documentElement.lang = lang;
  $('#skip').textContent = t('nav.skip');
  const PAGES = CONFIG.pages || [];
  $('#hdr').innerHTML = `
    <header class="header"><div class="wrap">
      <a class="logo" href="/" aria-label="${t('brand.name')}"><i></i><span>Texno<b>qurilma</b></span></a>
      <form class="search" role="search" id="searchForm">
        <label class="sr" for="q">${t('nav.search')}</label>
        <input id="q" type="search" placeholder="${esc(t('nav.searchPlaceholder'))}" value="${esc(route === 'catalog' ? F.q : '')}" autocomplete="off">
        <button class="btn btn--sm" type="submit" aria-label="${t('nav.search')}">${ic('search', 20)}</button>
      </form>
      <div class="lang" role="group" aria-label="${t('nav.language')}">
        <button type="button" data-act="lang" data-lang="uz" aria-pressed="${lang === 'uz'}">UZ</button>
        <button type="button" data-act="lang" data-lang="ru" aria-pressed="${lang === 'ru'}">RU</button>
      </div>
      ${ME ? `<div class="userbox">
        <button class="usertoggle" type="button" data-act="userMenu" aria-expanded="false" aria-label="${t('user.menu')}">
          <span class="user-ava" aria-hidden="true">${esc((ME.name || '?').trim().slice(0, 1).toUpperCase())}</span>
          <span class="uname">${esc(ME.name.split(' ')[0])}</span>
          <span class="user-chev" aria-hidden="true"></span>
        </button>
        <div class="usermenu" hidden>
          <div class="usermenu__head">
            <span class="user-ava user-ava--lg" aria-hidden="true">${esc((ME.name || '?').trim().slice(0, 1).toUpperCase())}</span>
            <div class="usermenu__meta"><b>${esc(ME.name)}</b><span class="muted">${esc(ME.phone)}</span><span class="usermenu__role">${t('user.' + ME.role)}</span></div>
          </div>
          <div class="usermenu__actions">
            ${ME.role === 'seller' ? `<a class="usermenu__link" href="/seller">${t('user.sellerPanel')}</a>` : ''}
            <a class="usermenu__link" href="/orders">${t('user.orders')}</a>
            <button class="usermenu__link usermenu__out" type="button" data-act="logout">${t('user.logout')}</button>
          </div>
        </div>
      </div>` : ''}
      <a class="cartlink" href="/cart" aria-label="${t('nav.cart')}">${ic('cart', 26)}<span class="lbl">${t('nav.cart')}</span><span class="n" data-badge>${cartCount()}</span></a>
    </div>
    <nav class="navlinks" aria-label="${t('nav.menu')}"><div class="wrap">
      <a href="/catalog" ${route === 'catalog' ? 'aria-current="page"' : ''}>${t('nav.catalog')}</a>
      <a href="/orders" ${route === 'orders' ? 'aria-current="page"' : ''}>${t('nav.orders')}</a>
      <a href="/advice" ${route === 'advice' ? 'aria-current="page"' : ''}>${t('nav.advice')}</a>
      ${PAGES.map(p => `<a href="/${p.slug}">${esc(p.title[lang] || p.title.uz)}</a>`).join('')}
    </div></nav>
    ${PRODUCTS.some((p) => p.has3d) ? `<a class="info360" href="/catalog">
      <span class="info360__badge" aria-hidden="true">${ic('rotate', 15, 2.1)}<span>360°</span></span>
      <span class="info360__text">${t('nav.info360')}</span>
      <span class="info360__arrow" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg></span>
    </a>` : ''}
  </header>`;
  $('#nav').innerHTML = `<nav class="bottomnav" aria-label="Menu">
    <a href="/" ${route === 'home' ? 'aria-current="page"' : ''}>${ic('house')}<span class="bnl">${t('nav.homeShort')}</span></a>
    <a href="/catalog" ${route === 'catalog' ? 'aria-current="page"' : ''}>${ic('grid')}<span class="bnl">${t('nav.catalog')}</span></a>
    <a href="/advice" ${route === 'advice' ? 'aria-current="page"' : ''}>${ic('chat')}<span class="bnl">${t('nav.adviceShort')}</span></a>
    <a href="/cart" ${route === 'cart' ? 'aria-current="page"' : ''}>${ic('cart')}<span class="bnl">${t('nav.cart')}</span><span class="n" data-badge>${cartCount()}</span></a>
    <a href="/orders" ${route === 'orders' ? 'aria-current="page"' : ''}>${ic('box')}<span class="bnl">${t('nav.ordersShort')}</span></a>
  </nav>`;
  $('#ftr').innerHTML = `<footer class="footer"><div class="wrap">
    <div class="cols">
      <div><a class="logo" href="/" style="color:#fff"><i></i><span>Texno<b style="color:#8FA0FF">qurilma</b></span></a>
        <p style="margin-top:10px;color:#C9D0DC;max-width:30ch">${t('brand.tagline')}</p></div>
      <div><h3>${t('footer.shop')}</h3><ul><li><a href="/catalog">${t('nav.catalog')}</a></li><li><a href="/cart">${t('nav.cart')}</a></li><li><a href="/contacts">${t('footer.contacts')}</a></li></ul></div>
      <div><h3>${t('footer.contact')}</h3><ul>${footContact()}</ul></div>
    </div>
    <p class="copy">\u00A9 2026 ${t('brand.name')}. ${t('footer.rights')}</p>
  </div></footer>`;
  document.body.classList.toggle('is-product', route === 'product');
  updateBadges();
}
function footContact() {
  const c = CONFIG.contact || {}, out = [];
  if (c.phone) out.push(`<li><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a></li>`);
  if (c.telegram) out.push(`<li><a href="https://t.me/${esc(c.telegram)}" target="_blank" rel="noopener noreferrer">Telegram @${esc(c.telegram)}</a></li>`);
  if (c.hours) out.push(`<li>${esc(c.hours)}</li>`);
  return out.length ? out.join('') : `<li><a href="/contacts">${t('footer.contacts')}</a></li>`;
}
function updateBadges() {
  const n = cartCount();
  $$('[data-badge]').forEach(b => { b.textContent = n; b.style.display = n ? '' : 'none'; });
}

/* ---- ko'rinishlar ---- */
function viewHome() {
  const popular = [...PRODUCTS].sort((a, b) => b.pop - a.pop).slice(0, 4);
  const sale = PRODUCTS.filter(p => p.old).slice(0, 4);
  const fresh = PRODUCTS.filter(p => p.isNew).slice(0, 4);
  const tg = CONFIG.contact && CONFIG.contact.telegram;
  document.title = t('seo.homeTitle');
  $('meta[name=description]').content = t('seo.homeDesc');
  return `
  <section class="hero"><div class="wrap hero__in">
    <div>
      <h1>${t('hero.title')}</h1>
      <p class="lead">${t('hero.text')}</p>
      <div class="hero__cta">
        <a class="btn" href="/catalog">${t('hero.cta')}</a>
        <a class="btn btn--ghost" href="/catalog?sale=1">${t('hero.ctaSecondary')}</a>
      </div>
    </div>
    <div class="slab" aria-hidden="true">
      ${CONFIG.heroImage ? `<img class="slab__img" src="${esc(CONFIG.heroImage)}" alt="">` : `<svg class="s1" viewBox="0 0 24 24">${IC.phone}</svg>
      <svg class="s2" viewBox="0 0 24 24">${IC.headphones}</svg>
      <svg class="s3" viewBox="0 0 24 24">${IC.watch}</svg>`}
    </div>
  </div></section>

  <section class="trust"><div class="wrap"><ul>${t('home.trust').map((x, i) => `<li>${ic(['truck', 'card', 'shield', 'chat'][i], 22, 1.8)}<span>${x}</span></li>`).join('')}</ul></div></section>

  <section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('categories.title')}</h2></div>
    <div class="cats">
      ${CONFIG.categories.map(c => `<a class="cat" style="--tint:${esc(c.tint)}" href="/catalog?cat=${encodeURIComponent(c.slug)}">${ic(IC[c.icon] ? c.icon : 'grid', 30, 1.6)}<span>${esc(c.name[lang])}</span></a>`).join('')}
      <a class="cat" style="--tint:#fff;border-color:var(--line)" href="/catalog">${ic('grid', 30, 1.6)}<span>${t('catalog.all')}</span></a>
    </div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('sections.popular')}</h2><a href="/catalog">${t('sections.seeAll')}</a></div>
    <div class="grid">${popular.map(card).join('')}</div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="benefits">
      ${t('benefits.items').map(b => `<div><h3>${b.title}</h3><p>${b.text}</p></div>`).join('')}
    </div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('sections.sale')}</h2><a href="/catalog?sale=1">${t('sections.seeAll')}</a></div>
    <div class="grid">${sale.map(card).join('')}</div>
  </div></section>

  ${fresh.length ? `<section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('home.newTitle')}</h2><a href="/catalog">${t('sections.seeAll')}</a></div>
    <div class="grid">${fresh.map(card).join('')}</div>
  </div></section>` : ''}

  <section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('home.howTitle')}</h2></div>
    <ol class="steps">${t('home.how').map((h, i) => `<li><b>${i + 1}</b><h3>${h.t}</h3><p>${h.x}</p></li>`).join('')}</ol>
  </div></section>

  ${BRANDS.length ? `<section class="section"><div class="wrap">
    <div class="section__head"><h2>${t('home.brandsTitle')}</h2></div>
    <div class="brands">${BRANDS.map(b => `<a href="/catalog?brand=${encodeURIComponent(b)}">${esc(b)}</a>`).join('')}</div>
  </div></section>` : ''}

  <section class="section"><div class="wrap wrap--narrow">
    <div class="section__head"><h2>${t('home.faqTitle')}</h2></div>
    <div class="faq">${t('home.faq').map(f => `<details><summary>${f.q}</summary><p>${esc(subst(f.a))}</p></details>`).join('')}</div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="cta"><div><h2>${t('home.ctaTitle')}</h2><p>${t('home.ctaText')}</p></div>
      <div class="cta__btns"><a class="btn" href="/contacts">${t('home.ctaBtn')}</a>
      ${tg ? `<a class="btn btn--ghost" href="https://t.me/${esc(tg)}" target="_blank" rel="noopener noreferrer">${t('home.ctaTg')}</a>` : ''}</div></div>
  </div></section>`;
}

/* ---- katalog: filtrlar, saralash, ko'rinish ---- */
const PRICE_RANGES = [
  { min: '', max: '200000' },
  { min: '200000', max: '500000' },
  { min: '500000', max: '1000000' },
  { min: '1000000', max: '3000000' },
  { min: '3000000', max: '' },
];
const isRange = (r) => F.min === r.min && F.max === r.max;
const rangeLabel = (r) => {
  if (r.max && !r.min) return t('catalog.upto', { sum: money(+r.max) });
  if (r.min && r.max) return `${fmt(+r.min)} – ${fmt(+r.max)}`;
  return t('catalog.fromPrice', { sum: money(+r.min) });
};
const catCount = (slug) => PRODUCTS.reduce((n, p) => n + (p.cat === slug && p.stock > 0 ? 1 : 0), 0);
const brandCount = (b) => PRODUCTS.reduce((n, p) => n + (p.brand === b && p.stock > 0 ? 1 : 0), 0);

function filtered() {
  const q = F.q.trim();
  let list = PRODUCTS.filter(p => {
    if (F.cat && p.cat !== F.cat) return false;
    if (q && !matchesQuery(p, q)) return false;
    if (F.min !== '' && p.price < +F.min) return false;
    if (F.max !== '' && p.price > +F.max) return false;
    if (F.brands.size && !F.brands.has(p.brand)) return false;
    if (F.stock && p.stock === 0) return false;
    if (F.sale && !p.old) return false;
    if (F.isNew && !p.isNew) return false;
    return true;
  });
  const sorters = {
    popular: (a, b) => b.pop - a.pop,
    cheap: (a, b) => a.price - b.price,
    expensive: (a, b) => b.price - a.price,
    new: (a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || b.pop - a.pop,
    discount: (a, b) => disc(b) - disc(a) || b.pop - a.pop,
  };
  if (q && (F.sort === 'popular' || !SORTS.includes(F.sort))) {
    return list.sort((a, b) => searchScore(b, q) - searchScore(a, q) || sorters.popular(a, b));
  }
  return list.sort(sorters[F.sort] || sorters.popular);
}

function activeChips() {
  const chips = [];
  const chip = (kind, label) => chips.push(`<button type="button" class="fchip" data-act="chip" data-kind="${esc(kind)}" aria-label="${esc(label)} — ${t('catalog.removeFilter')}">${esc(label)}${ic('close', 14, 2.2)}</button>`);
  if (F.cat) chip('cat', catName(F.cat));
  if (F.q) chip('q', `«${F.q}»`);
  if (F.min !== '' || F.max !== '') chip('price', `${F.min !== '' ? fmt(+F.min) : '0'} – ${F.max !== '' ? fmt(+F.max) : '∞'}`);
  F.brands.forEach(b => chip('brand:' + b, b));
  if (F.stock) chip('stock', t('catalog.inStockOnly'));
  if (F.sale) chip('sale', t('catalog.onSaleOnly'));
  if (F.isNew) chip('new', t('catalog.newOnly'));
  if (!chips.length) return '';
  return `<div class="chipsrow"><span class="chipsrow__label">${t('catalog.active')}</span>${chips.join('')}
    ${chips.length > 1 ? `<button type="button" class="clearall" data-act="reset">${t('catalog.clearAll')}</button>` : ''}</div>`;
}

function viewCatalog() {
  const title = F.cat ? catName(F.cat) : t('catalog.title');
  document.title = `${title} | ${t('brand.name')}`;
  const md = $('meta[name=description]'); if (md) md.content = t('seo.catalogDesc');
  return `<div class="wrap catalog">
    <nav class="crumbs" aria-label="${t('catalog.breadcrumb')}">
      <a href="/">${t('nav.home')}</a>${ic('chevron', 14, 2)}
      <a href="/catalog">${t('nav.catalog')}</a>
      ${F.cat ? `${ic('chevron', 14, 2)}<b>${esc(catName(F.cat))}</b>` : (F.q ? `${ic('chevron', 14, 2)}<b>«${esc(F.q)}»</b>` : '')}
    </nav>

    <div class="cathead">
      <div>
        <h1>${F.q ? t('catalog.searchResults', { q: esc(F.q) }) : esc(title)}</h1>
        <p class="cathead__meta" aria-live="polite">${t('catalog.found', { n: filtered().length })}${CONFIG.freeFrom ? ` · ${t('catalog.freeHint', { sum: money(CONFIG.freeFrom) })}` : ''}</p>
      </div>
      <div class="cattools">
        <label class="sortbox"><span class="sr">${t('catalog.sortBy')}</span>
          <select id="sort">${SORTS.map(k => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${t('catalog.sort.' + k)}</option>`).join('')}</select>
        </label>
        <div class="viewtoggle" role="group" aria-label="${t('catalog.view')}">
          <button type="button" data-act="view" data-view="grid" aria-pressed="${F.view === 'grid'}" aria-label="${t('catalog.viewGrid')}" title="${t('catalog.viewGrid')}">${ic('grid', 18)}</button>
          <button type="button" data-act="view" data-view="list" aria-pressed="${F.view === 'list'}" aria-label="${t('catalog.viewList')}" title="${t('catalog.viewList')}">${ic('list', 18)}</button>
        </div>
        <button class="btn btn--ghost btn--sm filterbtn" type="button" data-act="filterOpen">${ic('sliders', 18)}${t('catalog.filters')}</button>
      </div>
    </div>

    <div class="catrail" aria-label="${t('catalog.category')}">
      <button type="button" class="rail ${F.cat === '' ? 'on' : ''}" data-act="cat" data-cat="">${t('catalog.all')}<span>${PRODUCTS.reduce((n, p) => n + (p.stock > 0 ? 1 : 0), 0)}</span></button>
      ${CATS.map(c => `<button type="button" class="rail ${F.cat === c ? 'on' : ''}" data-act="cat" data-cat="${esc(c)}">${esc(catName(c))}<span>${catCount(c)}</span></button>`).join('')}
    </div>

    <div class="catlayout">
      <div class="backdrop" id="backdrop" hidden data-act="filterClose"></div>
      <aside class="sheet" id="sheet" aria-label="${t('catalog.filters')}">
        <div class="sheet__head"><b>${t('catalog.filters')}</b>
          <button class="iconbtn sheet__close" type="button" data-act="filterClose" aria-label="${t('catalog.close')}">${ic('close', 18)}</button></div>
        <fieldset><legend>${t('catalog.category')}</legend>
          <label class="check"><input type="radio" name="fcat" value="" ${F.cat === '' ? 'checked' : ''}>${t('catalog.all')}</label>
          ${CATS.map(c => `<label class="check"><input type="radio" name="fcat" value="${esc(c)}" ${F.cat === c ? 'checked' : ''}>${esc(catName(c))}<span>${catCount(c)}</span></label>`).join('')}
        </fieldset>
        <fieldset><legend>${t('catalog.price')}</legend>
          <div class="pair">
            <div><label class="sr" for="fmin">${t('catalog.priceFrom')}</label><input id="fmin" inputmode="numeric" placeholder="${t('catalog.priceFrom')}" value="${esc(F.min)}"></div>
            <div><label class="sr" for="fmax">${t('catalog.priceTo')}</label><input id="fmax" inputmode="numeric" placeholder="${t('catalog.priceTo')}" value="${esc(F.max)}"></div>
          </div>
          <div class="ranges">${PRICE_RANGES.map((r, i) => `<button type="button" class="range ${isRange(r) ? 'on' : ''}" data-act="range" data-i="${i}" aria-pressed="${isRange(r)}">${esc(rangeLabel(r))}</button>`).join('')}</div>
        </fieldset>
        <fieldset><legend>${t('catalog.brand')}</legend>
          ${BRANDS.map(b => `<label class="check"><input type="checkbox" name="fbrand" value="${esc(b)}" ${F.brands.has(b) ? 'checked' : ''}>${esc(b)}<span>${brandCount(b)}</span></label>`).join('') || `<p class="muted">—</p>`}
        </fieldset>
        <fieldset><legend>${t('catalog.availability')}</legend>
          <label class="check"><input type="checkbox" id="fstock" ${F.stock ? 'checked' : ''}>${t('catalog.inStockOnly')}</label>
          <label class="check"><input type="checkbox" id="fsale" ${F.sale ? 'checked' : ''}>${t('catalog.onSaleOnly')}</label>
          <label class="check"><input type="checkbox" id="fnew" ${F.isNew ? 'checked' : ''}>${t('catalog.newOnly')}</label>
        </fieldset>
        <div class="foot">
          <button class="btn apply" type="button" data-act="filterClose">${t('catalog.apply')}</button>
          <button class="btn btn--ghost btn--sm" type="button" data-act="reset">${t('catalog.reset')}</button>
        </div>
      </aside>
      <div class="catmain">
        <div class="activefilters" id="activefilters"></div>
        <div id="results" class="${F.view === 'list' ? 'is-list' : ''}"></div>
      </div>
    </div>
  </div>`;
}

function syncURL() {
  if (location.pathname.replace(/\/$/, '') !== '/catalog') return;
  const p = new URLSearchParams();
  if (F.cat) p.set('cat', F.cat);
  if (F.q) p.set('q', F.q);
  if (F.min !== '') p.set('min', F.min);
  if (F.max !== '') p.set('max', F.max);
  [...F.brands].sort().forEach(b => p.append('brand', b));
  if (F.stock) p.set('stock', '1');
  if (F.sale) p.set('sale', '1');
  if (F.isNew) p.set('new', '1');
  if (F.sort !== 'popular') p.set('sort', F.sort);
  if (F.view !== 'grid') p.set('view', F.view);
  if (F.page > 1) p.set('page', String(F.page));
  const qs = p.toString();
  try {
    history.replaceState(null, '', '/catalog' + (qs ? '?' + qs : ''));
    lastHash = location.pathname + '?' + location.search.slice(1);
  } catch (e) { /* file:// yoki eski brauzer */ }
}

function updateResults() {
  const list = filtered();
  const title = F.q ? t('catalog.searchResults', { q: F.q }) : (F.cat ? catName(F.cat) : t('catalog.all'));
  const h1 = $('.cathead h1'); if (h1) h1.textContent = title;
  const meta = $('.cathead__meta');
  if (meta) meta.textContent = t('catalog.found', { n: list.length }) + (CONFIG.freeFrom ? ` · ${t('catalog.freeHint', { sum: money(CONFIG.freeFrom) })}` : '');
  const af = $('#activefilters'); if (af) af.innerHTML = activeChips();
  syncURL();
  const box = $('#results'); if (!box) return;
  box.classList.toggle('is-list', F.view === 'list');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><h2>${t('catalog.empty.title')}</h2><p>${t('catalog.empty.text')}</p><button class="btn" type="button" data-act="reset">${t('catalog.empty.cta')}</button></div>`;
    return;
  }
  const shown = list.slice(0, F.page * PAGE_SIZE);
  const rest = list.length - shown.length;
  box.innerHTML = `<div class="grid${F.view === 'list' ? ' grid--list' : ''}">${shown.map(card).join('')}</div>
    <div class="more">
      <p class="more__meta">${t('catalog.shown', { a: shown.length, n: list.length })}</p>
      ${rest > 0 ? `<button class="btn btn--ghost" type="button" data-act="more">${t('catalog.showMore', { n: Math.min(rest, PAGE_SIZE) })}</button>` : ''}
    </div>`;
}

/* ---- tez ko'rish ---- */
let quickId = null, quickColor = null;
function quickView(id) {
  const p = prod(id); if (!p) return;
  quickId = id; quickColor = p.colors.length ? p.colors[0].uz : '';
  const d = dp(id), out = p.stock === 0;
  const box = $('#quick'); if (!box) return;
  box.innerHTML = `<div class="quick__backdrop" data-act="quickClose"></div>
    <div class="quick__panel" role="dialog" aria-modal="true" aria-labelledby="quickTitle">
      <button class="quick__close" type="button" data-act="quickClose" aria-label="${t('catalog.close')}">${ic('close', 20)}</button>
      <div class="quick__media">${pv(p, '', true)}</div>
      <div class="quick__info">
        ${p.brand ? `<span class="card__brand">${esc(p.brand)}</span>` : ''}
        <h2 id="quickTitle">${esc(d.name)}</h2>
        <p class="quick__short">${esc(d.short)}</p>
        ${stockBadge(p)}
        <div class="quick__price"><span class="price">${money(p.price)}</span>${p.old ? `<span class="old">${fmt(p.old)}</span><span class="tag">-${disc(p)}%</span>` : ''}</div>
        <div class="card__month">${t('card.month', { n: 12, sum: money(instSample(p.price).monthly) })}</div>
        ${p.colors.length ? `<div class="quick__colors"><p>${t('product.color')}</p><div class="chips" role="group" aria-label="${t('product.color')}">
          ${p.colors.map(c => `<button class="chip" type="button" data-act="qcolor" data-color="${esc(c.uz)}" aria-pressed="${quickColor === c.uz}">${esc(c[lang])}</button>`).join('')}</div></div>` : ''}
        <ul class="ticks">${d.benefits.map(b => `<li>${ic('check', 18, 2.2)}<span>${esc(b)}</span></li>`).join('')}</ul>
        <div class="quick__actions">
          <button class="btn" type="button" data-act="qadd" data-id="${p.id}" ${out ? 'disabled' : ''}>${ic('cart', 18)}${t('product.addToCart')}</button>
          <a class="btn btn--ghost" href="/product/${p.id}">${t('card.details')}</a>
          ${p.has3d ? `<a class="btn btn--ghost btn--360" href="/product/${encodeURIComponent(p.id)}/360" aria-label="${t('view360.open')}">
            <span class="b360" aria-hidden="true">${ic('rotate', 23, 2)}</span>
            <span class="b360__label">${t('view360.open')}</span>
            <svg class="b360__arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg>
          </a>` : ''}
        </div>
      </div>
    </div>`;
  box.hidden = false;
  document.body.classList.add('is-locked');
  setTimeout(() => { const b = box.querySelector('.quick__close'); if (b) b.focus(); }, 30);
}
function closeQuick() {
  const box = $('#quick'); if (!box) return;
  box.hidden = true; box.innerHTML = '';
  document.body.classList.remove('is-locked');
  quickId = null; quickColor = null;
}

function viewProduct(id) {
  const p = prod(id);
  if (!p) return `<div class="wrap"><div class="empty" style="margin-top:24px"><h2>${t('product.notFound')}</h2><a class="btn" href="/catalog">${t('product.back')}</a></div></div>`;
  const d = dp(id);
  document.title = `${d.name} | ${t('brand.name')}`;
  if (p.colors.length && !p.colors.some(c => c.uz === selColor)) selColor = p.colors[0].uz;
  const out = p.stock === 0, low = p.stock > 0 && p.stock <= 5;
  const similar = PRODUCTS.filter(x => x.id !== id && x.cat === p.cat).concat(PRODUCTS.filter(x => x.id !== id && x.cat !== p.cat)).slice(0, 4);
  const stock = out ? `<span class="stock no">${t('product.outOfStock')}</span>`
    : low ? `<span class="stock low">${t('product.lowStock', { n: p.stock })}</span>`
      : `<span class="stock ok">${ic('check', 16, 2.4)}${t('product.inStock')}</span>`;
  return `<div class="wrap">
    <a class="crumb" href="/catalog${'?cat=' + p.cat}">\u2039 ${t('product.back')}</a>
    <div class="pdp">
      ${pv(p, '', true)}
      <div class="pdp__info">
        ${p.brand || p.sku ? `<p class="brand">${[p.brand && `${t('product.brand')}: ${esc(p.brand)}`, p.sku && `${t('product.sku')}: ${esc(p.sku)}`].filter(Boolean).join('. ')}</p>` : ''}
        <h1>${esc(d.name)}</h1>
        <p>${esc(d.short)}</p>
        ${stock}
        <div class="bigprice"><span class="price">${money(p.price)}</span>${p.old ? `<span class="old">${fmt(p.old)}</span><span class="tag">-${disc(p)}%</span>` : ''}</div>
        <div class="note" style="margin:8px 0 0"><b>${t('checkout.installment')}:</b> ${t('card.month', { n: 12, sum: money(instSample(p.price).monthly) })} · ${t('cart.total')}: ${money(instSample(p.price).total)}</div>
        ${p.colors.length ? `<div><p style="font-weight:600;margin-bottom:8px">${t('product.color')}</p><div class="chips" role="group" aria-label="${t('product.color')}">
          ${p.colors.map(c => `<button class="chip" type="button" data-act="color" data-color="${esc(c.uz)}" aria-pressed="${selColor === c.uz}">${esc(c[lang])}</button>`).join('')}</div></div>` : ''}
        <div class="ctas">
          <button class="btn" data-act="add" data-id="${p.id}" ${out ? 'disabled' : ''}>${ic('cart', 20)}${t('product.addToCart')}</button>
          <button class="btn btn--ghost" data-act="buy" data-id="${p.id}" ${out ? 'disabled' : ''}>${t('product.buyNow')}</button>
          ${p.has3d ? `<a class="btn btn--ghost btn--360" href="/product/${encodeURIComponent(p.id)}/360" aria-label="${t('view360.open')}">
            <span class="b360" aria-hidden="true">${ic('rotate', 23, 2)}</span>
            <span class="b360__label">${t('view360.open')}</span>
            <svg class="b360__arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6"/></svg>
          </a>` : ''}
        </div>
        <div><h3 style="margin-bottom:10px">${t('product.benefits')}</h3>
          <ul class="ticks">${d.benefits.map(b => `<li>${ic('check', 20, 2.2)}<span>${esc(b)}</span></li>`).join('')}</ul></div>
        <div class="info2">
          <div><b>${t('product.delivery.title')}</b><span>${t('product.delivery.text')}</span></div>
          <div><b>${t('product.warranty.title')}</b><span>${t('product.warranty.text')}</span></div>
        </div>
      </div>
    </div>
    <section class="section"><h2 style="margin-bottom:14px">${t('product.specs')}</h2>
      <dl class="specs">${d.specs.map(s => `<div><dt>${esc(s[0])}</dt><dd>${esc(s[1])}</dd></div>`).join('')}</dl>
    </section>
    <section class="section"><h2 style="margin-bottom:14px">${t('product.similar')}</h2>
      <div class="grid">${similar.map(card).join('')}</div>
    </section>
  </div>
  <div class="buybar"><div><span class="price">${money(p.price)}</span><div class="card__month" style="margin:0">${t('card.month', { n: 12, sum: money(instSample(p.price).monthly) })}</div></div>
    <button class="btn" data-act="add" data-id="${p.id}" ${out ? 'disabled' : ''}>${t('product.addToCart')}</button></div>`;
}

function viewCart(paySel) {
  document.title = `${t('nav.cart')} | ${t('brand.name')}`;
  if (!cart.length) {
    return `<div class="wrap"><div class="empty" style="margin-top:24px"><h1>${t('cart.empty.title')}</h1><p>${t('cart.empty.text')}</p><a class="btn" href="/catalog">${t('cart.empty.cta')}</a></div></div>`;
  }
  let pay = paySel || 'card';
  if (pay === 'installment' && !cartInstallment()) pay = 'card';
  const T = totals(pay);
  const pct = Math.min(100, Math.round(T.after / CONFIG.freeFrom * 100));
  const remain = Math.max(1, CONFIG.freeFrom + 1 - T.after);
  const planCard = (m) => {
    const q = cartInstallment(m); if (!q) return '';
    return `<button class="inst-plan${instMonths === m ? ' on' : ''}" type="button" role="radio" aria-checked="${instMonths === m}" data-act="instplan" data-months="${m}">
      <span class="inst-plan__name">${t('checkout.planMonths', { n: m })}</span>
      <span class="inst-plan__price">${money(q.monthly)}</span>
      <span class="inst-plan__sub">${t('checkout.planPerMonth')}</span>
      <span class="inst-plan__total">${t('checkout.planTotal', { sum: money(q.total) })}</span>
    </button>`;
  };
  return `<div class="wrap">
    <h1 style="margin-top:20px">${t('cart.title')}</h1>
    <div class="cartgrid">
      <div>
        <div class="panel">
          <div class="meter ${T.free ? 'done' : ''}" id="meter">
            <p>${T.free ? t('cart.freeReached') : t('cart.freeProgress', { sum: fmt(remain) })}</p>
            <div class="track"><div class="fill" id="fill" style="width:0%" data-w="${pct}"></div></div>
          </div>
          <h2>${t('cart.items')}</h2>
          ${cart.map((l, i) => {
    const p = prod(l.id);
    return `<div class="line">
              <a href="/product/${p.id}">${pv(p)}</a>
              <div>
                <a href="/product/${p.id}">${esc(pname(p.id))}</a>
                ${l.color ? `<div class="sub">${t('product.color')}: ${esc((p.colors.find(c => c.uz === l.color) || {})[lang] || l.color)}</div>` : ''}
                <div class="ctl">
                  <div class="qty">
                    <button type="button" data-act="dec" data-i="${i}" aria-label="${t('cart.decrease')}" ${l.qty <= 1 ? 'disabled' : ''}>${ic('minus', 18)}</button>
                    <output aria-live="polite">${l.qty}</output>
                    <button type="button" data-act="inc" data-i="${i}" aria-label="${t('cart.increase')}" ${l.qty >= p.stock ? 'disabled' : ''}>${ic('plus', 18)}</button>
                  </div>
                  <span class="price">${money(p.price * l.qty)}</span>
                  <button class="iconbtn" type="button" data-act="rm" data-i="${i}">${ic('trash', 18)}${t('cart.remove')}</button>
                </div>
              </div>
            </div>`;
  }).join('')}
        </div>

        <form class="panel" id="checkout" novalidate style="margin-top:20px">
          <fieldset class="group"><legend>${t('checkout.contact')}</legend>
            <div class="field"><label for="cname">${t('checkout.name')}</label>
              <input id="cname" name="name" autocomplete="name"><div class="err" id="e-name"></div></div>
            <div class="field"><label for="cphone">${t('checkout.phone')}</label>
              <input id="cphone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+998 90 123-45-67"><div class="err" id="e-phone"></div></div>
          </fieldset>
          <fieldset class="group"><legend>${t('checkout.delivery')}</legend>
            <div class="field"><label for="creg">${t('checkout.region')}</label>
              <select id="creg" name="region"><option value="">${t('checkout.regionPlaceholder')}</option>${t('regions').map((r, i) => `<option value="${i}">${r}</option>`).join('')}</select><div class="err" id="e-region"></div></div>
            <div class="field"><label for="caddr">${t('checkout.address')}</label>
              <textarea id="caddr" name="address" autocomplete="street-address" placeholder="${esc(t('checkout.addressPlaceholder'))}"></textarea><div class="err" id="e-address"></div></div>
            <div class="field"><label for="ccom">${t('checkout.comment')}</label><textarea id="ccom" name="comment"></textarea></div>
          </fieldset>
          <fieldset class="group"><legend>${t('checkout.payment')}</legend>
            <div class="pay pay--methods">
              <label class="payopt"><input type="radio" name="pay" value="card" ${pay==='card'?'checked':''}>
                <span class="paytext"><b>${t('checkout.online')}</b><small>${t('checkout.onlineHint')}</small></span></label>
              <label class="payopt"><input type="radio" name="pay" value="cod" ${pay==='cod'?'checked':''}>
                <span class="paytext"><b>${t('checkout.cod')}</b><small>${t('checkout.codHint')}</small></span></label>
              ${T.inst ? `<label class="payopt payopt--inst"><input type="radio" name="pay" value="installment" ${pay==='installment'?'checked':''}>
                <span class="paytext"><b>${t('checkout.installment')}</b><small>${t('checkout.installmentHint', { n: T.inst.months, sum: money(T.inst.monthly) })}</small></span></label>` : ''}
            </div>
            <p class="note pay-note" data-pay-note="card" ${pay!=='card'?'hidden':''}>${t('checkout.cardHint')}</p>
            <p class="note test pay-note" data-pay-note="card" ${pay!=='card'?'hidden':''}>${t('checkout.alifWarn')}</p>
            <p class="note pay-note" data-pay-note="cod" ${pay!=='cod'?'hidden':''}>${t('checkout.codHint')}</p>
            ${T.inst ? `<div class="inst-card" data-pay-note="installment" ${pay!=='installment'?'hidden':''}>
              <div class="inst-card__head">
                <b>${t('checkout.installment')}</b>
                <span>${t('checkout.installmentLead')}</span>
              </div>
              <div class="inst-plans" role="radiogroup" aria-label="${t('checkout.installmentPlans')}">
                ${INST_PLANS.map(planCard).join('')}
              </div>
              <p class="note inst-note">${t('checkout.installmentNote', { n: T.inst.months, monthly: money(T.inst.monthly), total: money(T.inst.total) })}</p>
              <div class="field" style="margin:0">
                <label for="cjshshir">${t('checkout.jshshir')}</label>
                <input id="cjshshir" name="jshshir" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="${esc(t('checkout.jshshirPlaceholder'))}" value="">
                <div class="err" id="e-jshshir"></div>
              </div>
            </div>` : ''}
            <div class="err" id="e-pay" style="color:var(--err);font-size:.88rem"></div>
          </fieldset>
        </form>
      </div>

      <aside class="panel">
        <h2>${t('cart.title')}</h2>
        ${T.useInst ? `<div class="promomsg ok" role="status">${t('checkout.installmentNote', { n: T.inst.months, monthly: money(T.inst.monthly), total: money(T.inst.total) })}</div>` : `<label for="promo" style="display:block;margin-bottom:6px">${t('cart.promo')}</label>
        <div class="promo"><input id="promo" placeholder="${esc(t('cart.promoPlaceholder'))}" value="${promo ? esc(promo.code) : ''}" autocapitalize="characters"><button class="btn btn--sm btn--ghost" type="button" data-act="promo">${t('cart.promoApply')}</button></div>
        <div class="promomsg ${promo ? 'ok' : ''}" id="promomsg" role="status">${promo ? t('cart.promoOk', { p: promo.p }) : ''}</div>`}
        <div class="sum">
          <div><span>${t('cart.subtotal')}</span><span>${money(T.sub)}</span></div>
          ${T.d ? `<div><span>${t('cart.discount')}</span><span>-${money(T.d)}</span></div>` : ''}
          <div><span>${t('cart.delivery')}</span><span>${T.free ? t('cart.free') : money(T.fee)}</span></div>
          ${T.useInst ? `<div><span>${t('checkout.installmentMonthly')}</span><span>${money(T.inst.monthly)} × ${T.inst.months}</span></div>` : ''}
          <div class="total"><span>${t('cart.total')}</span><span>${money(T.total)}</span></div>
        </div>
        <button class="btn btn--block" type="submit" form="checkout" id="submit" style="margin-top:16px">${t(T.useInst ? 'checkout.submitInstallment' : pay === 'cod' ? 'checkout.submitCod' : 'checkout.submit')}</button>
        <p class="note" style="margin-top:12px">${t('checkout.agree')}</p>
      </aside>
    </div>
  </div>`;
}

let pollTimer = null;
function viewSuccess() {
  document.title = `${t('success.title')} | ${t('brand.name')}`;
  return `<div class="wrap"><div class="success" id="successBox" aria-live="polite"><h1>${t('success.checking')}</h1></div></div>`;
}
function paintSuccess(kind, num) {
  const box = $('#successBox'); if (!box) return;
  const n = esc(num);
  if (kind === 'paid') box.innerHTML = `<div class="ok">${ic('check', 32, 2.6)}</div><h1>${t('success.title')}</h1><p>${t('success.text', { num: n })}</p><a class="btn" href="/catalog">${t('success.cta')}</a>`;
  else if (kind === 'pending') box.innerHTML = `<h1>${t('success.pendingTitle')}</h1><p>${t('success.pendingText', { num: n })}</p><button class="btn" type="button" data-act="refreshStatus">${t('success.refresh')}</button><a class="btn btn--ghost" href="/cart">${t('nav.cart')}</a>`;
  else if (kind === 'failed') box.innerHTML = `<h1>${t('success.failedTitle')}</h1><p>${t('success.failedText', { num: n })}</p><a class="btn" href="/cart">${t('nav.cart')}</a>`;
  else box.innerHTML = `<h1>${t('success.pendingTitle')}</h1><p>${t('success.unknownText', { num: n })}</p><a class="btn" href="/catalog">${t('success.cta')}</a>`;
}
async function checkSuccess(num) {
  let last = null; try { last = JSON.parse(sessionStorage.getItem('tq_last') || 'null'); } catch (e) { }
  if (!last || last.num !== num) { paintSuccess('unknown', num); return; }
  let tries = 0, done = false;
  const poll = async () => {
    tries++;
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(num)}?phone=${encodeURIComponent(last.phone)}`);
      if (!r.ok) throw new Error('status');
      const d = await r.json();
      if (d.paymentStatus === 'PAID') { cart = []; promo = null; saveCart(); updateBadges(); paintSuccess('paid', num); done = true; }
      else if (d.status === 'CANCELLED' || d.paymentStatus === 'FAILED') { paintSuccess('failed', num); done = true; }
      else paintSuccess('pending', num);
    } catch (e) { paintSuccess('pending', num); }
    if (done || tries >= 30) clearInterval(pollTimer);
  };
  await poll();
  if (!done) pollTimer = setInterval(poll, 4000);
}

/* ---- buyurtmalarim ---- */
const ORDER_STAGES = ['collecting', 'ready', 'shipping', 'pickup'];
function orderDate(ts) {
  try { return new Date(ts).toLocaleString(lang === 'ru' ? 'ru-RU' : 'uz-UZ', { dateStyle: 'medium', timeStyle: 'short' }); }
  catch (e) { return ''; }
}
function viewOrders() {
  document.title = `${t('orders.title')} | ${t('brand.name')}`;
  return `<div class="wrap"><section class="orders">
    <div class="section__head"><h1>${t('orders.title')}</h1></div>
    <p class="orders__sub">${t('orders.sub')}</p>
    <div id="ordersList" aria-live="polite"><p class="muted">${t('orders.loading')}</p></div>
  </section></div>`;
}
function orderCard(o) {
  const cancelled = o.status === 'CANCELLED';
  const stage = Number(o.stage) || 0;
  const paid = o.paymentStatus === 'PAID';
  const cod = o.paymentMethod === 'cod';
  const inst = o.installment;
  const instFull = !!(inst && inst.months === 1); // eski (1 oylik) buyurtmalar uchun
  const payLabel = paid ? t('orders.paid') : cod && o.paymentStatus === 'PENDING' ? t('orders.codPending')
    : instFull && o.paymentStatus === 'PENDING' ? t('orders.fullPay')
    : inst && o.paymentStatus === 'PENDING' ? t('orders.installment')
    : o.paymentStatus === 'PENDING' ? t('orders.pending') : esc(o.paymentStatus);
  const track = cancelled ? `<p class="order-cancel">${ic('close', 18, 2)}${t('orders.cancelled')}</p>` : `<ol class="order-track" aria-label="${t('orders.statusLabel')}">
      ${ORDER_STAGES.map((k, i) => `<li class="${stage === i + 1 ? 'current' : stage > i + 1 ? 'done' : ''}"><span class="dot" aria-hidden="true"></span><b>${t('orders.status.' + k)}</b></li>`).join('')}
    </ol>`;
  return `<article class="order-card${cancelled ? ' is-cancelled' : ''}">
    <div class="order-card__top">
      <div><p class="order-card__num">${esc(o.number)}</p><p class="order-card__date">${esc(orderDate(o.createdAt))}</p></div>
      <div class="order-card__meta"><span class="order-pay ${paid ? 'ok' : 'warn'}">${payLabel}</span><b>${money(o.total)}</b>${inst && !instFull ? `<div class="muted" style="font-size:.85em">${t('orders.installmentPlan', { n: inst.months, sum: money(inst.monthly) })}</div>` : ''}</div>
    </div>
    ${track}
    <div class="order-card__body">
      <ul class="order-items">
        ${(o.items || []).map((i) => `<li><span>${esc(i.name)}${i.color ? ` <em>${esc(i.color)}</em>` : ''} ×${i.qty}</span><b>${money(i.price * i.qty)}</b></li>`).join('')}
      </ul>
      <div class="order-side">
        <p><span aria-hidden="true">📍</span>${esc(o.region)}, ${esc(o.address)}</p>
        ${o.comment ? `<p class="muted"><span aria-hidden="true">💬</span>${esc(o.comment)}</p>` : ''}
        ${o.payUrl && !paid ? `<a class="btn btn--sm" href="${esc(o.payUrl)}">${t('orders.payNow')}</a>` : ''}
        ${(cod || inst) && o.receiptUrl && !cancelled ? `<a class="btn btn--sm btn--ghost" href="${esc(o.receiptUrl)}">${t('orders.receipt')}</a>` : ''}
      </div>
    </div>
  </article>`;
}
async function loadOrders() {
  const box = $('#ordersList'); if (!box) return;
  try {
    const r = await fetch('/api/my/orders');
    if (!r.ok) throw new Error('orders');
    const list = await r.json();
    box.innerHTML = list.length
      ? list.map(orderCard).join('')
      : `<div class="empty"><h2>${t('orders.empty')}</h2><p>${t('orders.emptyText')}</p><a class="btn" href="/catalog">${t('orders.emptyCta')}</a></div>`;
  } catch (e) {
    box.innerHTML = `<div class="empty"><h2>${t('orders.error')}</h2><p>${t('orders.errorText')}</p><button class="btn" type="button" data-act="reloadOrders">${t('orders.retry')}</button></div>`;
  }
}

/* ---- AI maslahat ---- */
let ADVICE = { msgs: [], busy: false };
try {
  const saved = JSON.parse(sessionStorage.getItem('tq_advice') || 'null');
  if (saved && Array.isArray(saved)) ADVICE.msgs = saved.slice(-20);
} catch (_) { }
function saveAdvice() {
  try { sessionStorage.setItem('tq_advice', JSON.stringify(ADVICE.msgs.slice(-20))); } catch (_) { }
}
function adviceProductCard(p) {
  const full = prod(p.slug);
  const img = full ? pv(full) : (p.image
    ? `<div class="pv"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" width="400" height="400"></div>`
    : `<div class="pv">${ic('phone', 40, 1.4)}</div>`);
  const inStock = Number(p.stock) > 0;
  return `<article class="advice-pick">
    <a class="advice-pick__media" href="${esc(p.url)}">${img}</a>
    <div class="advice-pick__body">
      <a class="advice-pick__title" href="${esc(p.url)}">${esc(p.name)}</a>
      <div class="advice-pick__price"><span class="price">${money(p.price)}</span>${p.oldPrice ? `<span class="old">${fmt(p.oldPrice)}</span>` : ''}</div>
      ${p.reason ? `<p class="advice-pick__reason">${esc(p.reason)}</p>` : ''}
      <div class="advice-pick__acts">
        <button class="btn btn--sm" type="button" data-act="add" data-id="${esc(p.slug)}" ${inStock ? '' : 'disabled'}>${ic('cart', 16)}${t('product.addToCart')}</button>
        <a class="btn btn--sm btn--ghost" href="${esc(p.url)}">${t('card.details')}</a>
      </div>
    </div>
  </article>`;
}
function renderAdviceLog() {
  const log = $('#adviceLog'); if (!log) return;
  const items = [{ role: 'assistant', text: t('advice.welcome') }, ...ADVICE.msgs];
  log.innerHTML = items.map((m) => {
    const isUser = m.role === 'user';
    const picks = !isUser && Array.isArray(m.products) && m.products.length
      ? `<div class="advice-picks" aria-label="${t('advice.picksLabel')}">${m.products.map(adviceProductCard).join('')}</div>`
      : '';
    const note = !isUser && m.missing
      ? `<p class="advice-note">${ic('info', 15, 2)}<span>${t('advice.notifiedAdmin')}</span></p>`
      : '';
    return `<div class="advice-msg ${isUser ? 'is-user' : 'is-ai'}${m.err ? ' is-err' : ''}">
      <div class="advice-msg__bubble">${esc(m.text)}${note}</div>
      ${picks}
    </div>`;
  }).join('') + (ADVICE.busy ? `<div class="advice-msg is-ai is-busy"><div class="advice-msg__bubble">${t('advice.thinking')}</div></div>` : '');
  const hints = $('#adviceHints'); if (hints) hints.hidden = ADVICE.msgs.length > 0 || ADVICE.busy;
  const rst = $('[data-act="adviceReset"]'); if (rst) rst.hidden = ADVICE.msgs.length === 0;
  const btn = $('#adviceSend'); if (btn) btn.disabled = ADVICE.busy;
  log.scrollTop = log.scrollHeight;
}
function viewAdvice() {
  document.title = `${t('advice.title')} | ${t('brand.name')}`;
  const examples = Array.isArray(t('advice.examples')) ? t('advice.examples') : [];
  return `<div class="wrap"><section class="advice">
    <div class="section__head">
      <div><h1>${t('advice.title')}</h1><p class="advice__sub">${t('advice.sub')}</p></div>
      <button class="btn btn--sm btn--ghost" type="button" data-act="adviceReset" ${ADVICE.msgs.length ? '' : 'hidden'}>${t('advice.reset')}</button>
    </div>
    <div class="advice__box">
      <div id="adviceLog" class="advice__log" aria-live="polite"></div>
      <div id="adviceHints" class="advice__hints" ${ADVICE.msgs.length ? 'hidden' : ''}>
        ${examples.map((ex) => `<button type="button" class="advice__chip" data-act="advicePick" data-q="${esc(ex)}">${esc(ex)}</button>`).join('')}
      </div>
      <form id="adviceForm" class="advice__form" novalidate>
        <label class="sr" for="adviceInput">${t('advice.title')}</label>
        <textarea id="adviceInput" rows="2" maxlength="800" placeholder="${esc(t('advice.placeholder'))}"></textarea>
        <button class="btn" type="submit" id="adviceSend">${t('advice.send')}</button>
      </form>
    </div>
  </section></div>`;
}
function bindAdvice() {
  renderAdviceLog();
  const inp = $('#adviceInput');
  if (inp && !ADVICE.busy) inp.focus();
}
async function sendAdvice(preset) {
  const inp = $('#adviceInput');
  const raw = preset !== undefined ? preset : (inp ? inp.value : '');
  const text = String(raw || '').trim();
  if (!text || ADVICE.busy) return;
  if (inp && preset === undefined) inp.value = '';
  const history = ADVICE.msgs.filter((m) => !m.err).slice(-8).map((m) => ({ role: m.role, text: m.text }));
  ADVICE.msgs.push({ role: 'user', text });
  ADVICE.busy = true;
  renderAdviceLog();
  try {
    const r = await fetch('/api/ai-advice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, history, lang }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = d.error === 'ai_off' ? t('advice.errOff')
        : d.error === 'rate_limited' ? t('advice.errRate')
          : t('advice.errFail');
      ADVICE.msgs.push({ role: 'assistant', text: msg, err: true });
    } else {
      ADVICE.msgs.push({
        role: 'assistant',
        text: d.reply || '',
        products: Array.isArray(d.products) ? d.products : [],
        missing: !!d.missing,
      });
    }
  } catch (_) {
    ADVICE.msgs.push({ role: 'assistant', text: t('advice.errFail'), err: true });
  }
  ADVICE.busy = false;
  saveAdvice();
  renderAdviceLog();
}

/* ---- marshrutlash ---- */
let lastHash = null;
function route() {
  const path = location.pathname, qs = location.search.slice(1), h = path + '?' + qs;
  const parts = path.split('/').filter(Boolean);
  const qp = new URLSearchParams(qs || '');
  const fresh = h !== lastHash; lastHash = h;
  const name = parts[0] || 'home';
  if (name === 'catalog' && fresh) {
    const page = Math.max(1, Math.floor(+qp.get('page')) || 1);
    F = {
      cat: qp.get('cat') || '',
      q: qp.get('q') || '',
      min: qp.get('min') || '',
      max: qp.get('max') || '',
      brands: new Set(qp.getAll('brand').filter(Boolean)),
      stock: qp.get('stock') === '1',
      sale: qp.get('sale') === '1',
      isNew: qp.get('new') === '1',
      sort: SORTS.includes(qp.get('sort')) ? qp.get('sort') : 'popular',
      page,
      view: qp.get('view') === 'list' ? 'list' : 'grid',
    };
  }
  clearInterval(pollTimer);
  closeQuick();
  renderChrome(name);
  const app = $('#app');
  if (name === 'catalog') { app.innerHTML = viewCatalog(); updateResults(); }
  else if (name === 'product') { app.innerHTML = viewProduct(parts[1]); }
  else if (name === 'cart') { app.innerHTML = viewCart(); requestAnimationFrame(() => requestAnimationFrame(() => { const f = $('#fill'); if (f) f.style.width = f.dataset.w + '%'; })); }
  else if (name === 'success') { const num = qp.get('num') || ''; app.innerHTML = viewSuccess(); checkSuccess(num); }
  else if (name === 'orders') { app.innerHTML = viewOrders(); loadOrders(); }
  else if (name === 'advice') { app.innerHTML = viewAdvice(); bindAdvice(); }
  else app.innerHTML = viewHome();
  if (fresh) window.scrollTo(0, 0);
}

/* ---- tadbirlar ---- */
function reopenCart() {
  /* formadagi kiritilgan ma'lumotlar savat o'zgarganda yo'qolmasin */
  const old = $('#checkout'); const keep = {};
  if (old) {
    ['name', 'phone', 'region', 'address', 'comment', 'jshshir'].forEach(k => { if (old.elements[k]) keep[k] = old.elements[k].value; });
    keep.pay = old.elements.pay.value;
  }
  if (keep.pay === 'installment' && !cartInstallment()) keep.pay = 'card';
  saveCart(); updateBadges(); $('#app').innerHTML = viewCart(keep.pay || 'card');
  const f2 = $('#checkout');
  if (f2 && old) {
    ['name', 'phone', 'region', 'address', 'comment', 'jshshir'].forEach(k => { if (f2.elements[k] && keep[k] !== undefined) f2.elements[k].value = keep[k] || ''; });
    if (keep.pay && f2.elements.pay) f2.elements.pay.value = keep.pay;
  }
  syncPayChoice();
  requestAnimationFrame(() => requestAnimationFrame(() => { const f = $('#fill'); if (f) f.style.width = f.dataset.w + '%'; }));
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'lang') { lang = b.dataset.lang; try { localStorage.setItem('tq_lang', lang) } catch (_) { } lastHash = location.pathname + '?' + location.search.slice(1); route(); }
  else if (a === 'instplan') { const m = +b.dataset.months; if (INST_PLANS.includes(m)) { instMonths = m; reopenCart(); } }
  else if (a === 'add') { addToCart(b.dataset.id, selColor); }
  else if (a === 'buy') { if (addToCart(b.dataset.id, selColor)) location.href = '/cart'; }
  else if (a === 'color') { selColor = b.dataset.color; $$('[data-act=color]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.color === selColor))); }
  else if (a === 'inc') { const l = cart[+b.dataset.i]; if (l && l.qty < prod(l.id).stock) { l.qty++; reopenCart(); } }
  else if (a === 'dec') { const l = cart[+b.dataset.i]; if (l && l.qty > 1) { l.qty--; reopenCart(); } }
  else if (a === 'rm') { cart.splice(+b.dataset.i, 1); reopenCart(); }
  else if (a === 'promo') {
    const code = ($('#promo').value || '').trim().toUpperCase();
    const m = $('#promomsg');
    fetch('/api/promo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, subtotal: totals().sub }) })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => { promo = { code: d.code, p: d.percent }; reopenCart(); })
      .catch(() => { promo = null; m.className = 'promomsg bad'; m.textContent = t('cart.promoBad'); });
  }
  else if (a === 'refreshStatus') { lastHash = location.pathname + '?' + location.search.slice(1); route(); }
  else if (a === 'reloadOrders') { loadOrders(); }
  else if (a === 'adviceReset') { ADVICE.msgs = []; ADVICE.busy = false; saveAdvice(); renderAdviceLog(); const inp = $('#adviceInput'); if (inp) inp.focus(); }
  else if (a === 'advicePick') { sendAdvice(b.dataset.q || ''); }
  else if (a === 'filterOpen') { const sh = $('#sheet'); if (sh) { sh.classList.add('open'); $('#backdrop').hidden = false; const f = sh.querySelector('input'); if (f) f.focus(); } }
  else if (a === 'filterClose') { const sh = $('#sheet'); if (sh) sh.classList.remove('open'); const bd = $('#backdrop'); if (bd) bd.hidden = true; }
  else if (a === 'reset') {
    F = { cat: '', q: '', min: '', max: '', brands: new Set(), stock: false, sale: false, isNew: false, sort: F.sort, page: 1, view: F.view };
    if ($('#app').querySelector('.catalog')) { $('#app').innerHTML = viewCatalog(); updateResults(); }
  }
  else if (a === 'cat') { F.cat = b.dataset.cat || ''; F.page = 1; $('#app').innerHTML = viewCatalog(); updateResults(); window.scrollTo(0, 0); }
  else if (a === 'view') {
    F.view = b.dataset.view === 'list' ? 'list' : 'grid'; F.page = 1;
    $$('[data-act=view]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.view === F.view)));
    updateResults();
  }
  else if (a === 'more') { F.page++; updateResults(); }
  else if (a === 'range') {
    const r = PRICE_RANGES[+b.dataset.i]; if (!r) return;
    if (isRange(r)) { F.min = ''; F.max = ''; } else { F.min = r.min; F.max = r.max; }
    F.page = 1; $('#app').innerHTML = viewCatalog(); updateResults();
  }
  else if (a === 'chip') {
    const k = b.dataset.kind || '';
    if (k === 'cat') F.cat = '';
    else if (k === 'q') F.q = '';
    else if (k === 'price') { F.min = ''; F.max = ''; }
    else if (k === 'stock') F.stock = false;
    else if (k === 'sale') F.sale = false;
    else if (k === 'new') F.isNew = false;
    else if (k.startsWith('brand:')) F.brands.delete(k.slice(6));
    F.page = 1; $('#app').innerHTML = viewCatalog(); updateResults();
  }
  else if (a === 'fav') {
    const id = b.dataset.id;
    if (FAV.has(id)) FAV.delete(id); else FAV.add(id);
    saveFav();
    const on = FAV.has(id);
    $$('[data-act=fav]').forEach(x => {
      if (x.dataset.id !== id) return;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
      x.setAttribute('aria-label', t(on ? 'card.favRemove' : 'card.favAdd'));
    });
    toast(t(on ? 'card.favAdded' : 'card.favRemoved'));
  }
  else if (a === 'quick') { quickView(b.dataset.id); }
  else if (a === 'quickClose') { closeQuick(); }
  else if (a === 'qcolor') {
    quickColor = b.dataset.color;
    $$('[data-act=qcolor]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.color === quickColor)));
  }
  else if (a === 'qadd') { if (addToCart(b.dataset.id, quickColor)) closeQuick(); }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.name === 'pay' && el.closest('#checkout')) { reopenCart(); return; }
  if (!$('#sheet') && el.id !== 'sort') return;
  if (el.name === 'fcat') {
    F.cat = el.value; F.page = 1;
    $$('.rail').forEach(x => x.classList.toggle('on', (x.dataset.cat || '') === F.cat));
  }
  else if (el.name === 'fbrand') { el.checked ? F.brands.add(el.value) : F.brands.delete(el.value); F.page = 1; }
  else if (el.id === 'fstock') { F.stock = el.checked; F.page = 1; }
  else if (el.id === 'fsale') { F.sale = el.checked; F.page = 1; }
  else if (el.id === 'fnew') { F.isNew = el.checked; F.page = 1; }
  else if (el.id === 'sort') { F.sort = el.value; F.page = 1; }
  else return;
  updateResults();
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'fmin' || el.id === 'fmax') {
    el.value = el.value.replace(/\D/g, '');
    F[el.id === 'fmin' ? 'min' : 'max'] = el.value; F.page = 1; updateResults();
  }
  if (el.id === 'cphone') el.value = fmtPhone(el.value);
  if (el.id === 'cjshshir') el.value = el.value.replace(/\D/g, '').slice(0, 14);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.id === 'adviceInput') {
    e.preventDefault();
    sendAdvice();
    return;
  }
  if (e.key !== 'Escape') return;
  const um = $('.usermenu'), ub = $('[data-act="userMenu"]');
  if (um && !um.hidden) { um.hidden = true; if (ub) ub.setAttribute('aria-expanded', 'false'); }
  const box = $('#quick');
  if (box && !box.hidden) { closeQuick(); return; }
  const sh = $('#sheet');
  if (sh && sh.classList.contains('open')) { sh.classList.remove('open'); const bd = $('#backdrop'); if (bd) bd.hidden = true; }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'searchForm') {
    e.preventDefault();
    const v = $('#q').value.trim();
    location.href = v ? '/catalog?q=' + encodeURIComponent(v) : '/catalog';
  }
  if (e.target.id === 'checkout') { e.preventDefault(); submitOrder(e.target); }
  if (e.target.id === 'adviceForm') { e.preventDefault(); sendAdvice(); }
});

function fmtPhone(v) {
  let d = v.replace(/\D/g, ''); if (d.startsWith('998')) d = d.slice(3); d = d.slice(0, 9);
  let o = '+998'; if (d.length) o += ' ' + d.slice(0, 2); if (d.length > 2) o += ' ' + d.slice(2, 5);
  if (d.length > 5) o += '-' + d.slice(5, 7); if (d.length > 7) o += '-' + d.slice(7, 9);
  return o;
}

function syncPayChoice() {
  const sel = document.querySelector('#checkout input[name=pay]:checked');
  const pay = sel ? sel.value : 'card';
  document.querySelectorAll('#checkout [data-pay-note]').forEach((n) => { n.hidden = n.dataset.payNote !== pay; });
  const btn = $('#submit');
  if (btn) btn.textContent = t(pay === 'installment'
    ? 'checkout.submitInstallment'
    : pay === 'cod' ? 'checkout.submitCod' : 'checkout.submit');
}

function submitOrder(form) {
  const el = form.elements;
  const jshshirRaw = el.jshshir ? String(el.jshshir.value || '').replace(/\D/g, '') : '';
  const v = { name: el.name.value.trim(), phone: el.phone.value, region: el.region.value, address: el.address.value.trim(), pay: (el.pay.value || ''), jshshir: jshshirRaw };
  const errs = {};
  if (v.name.length < 2) errs.name = t('errors.name');
  if (v.phone.replace(/\D/g, '').length !== 12) errs.phone = t('errors.phone');
  if (v.region === '') errs.region = t('errors.region');
  if (v.address.length < 5) errs.address = t('errors.address');
  if (!v.pay) errs.pay = t('errors.payment');
  if (v.pay === 'installment' && !cartInstallment()) errs.pay = t('errors.installmentUnavailable');
  if (v.pay === 'installment' && !/^\d{14}$/.test(v.jshshir)) errs.jshshir = t('errors.jshshir');
  const bad = cart.find(l => l.qty > prod(l.id).stock);
  if (bad) errs.pay = errs.pay || t('errors.stock', { n: prod(bad.id).stock });
  ['name', 'phone', 'region', 'address', 'pay', 'jshshir'].forEach(k => {
    const box = $('#e-' + k); if (box) box.textContent = errs[k] || '';
    const inp = k === 'pay' ? null : el[k];
    if (inp) { errs[k] ? inp.setAttribute('aria-invalid', 'true') : inp.removeAttribute('aria-invalid'); if (errs[k]) inp.setAttribute('aria-describedby', 'e-' + k); }
  });
  const first = ['name', 'phone', 'region', 'address', 'jshshir'].find(k => errs[k]);
  if (first) { if (el[first]) el[first].focus(); return; }
  if (errs.pay) { $('#e-pay').scrollIntoView({ block: 'center' }); return; }
  const btn = $('#submit'); const label = btn.textContent; btn.disabled = true;
  btn.textContent = t(v.pay === 'installment'
    ? 'checkout.processingInstallment'
    : v.pay === 'cod' ? 'checkout.processingCod' : 'checkout.processing');
  const payload = {
    name: v.name, phone: v.phone, region: +v.region, address: v.address, comment: el.comment.value, payment: v.pay,
    jshshir: v.pay === 'installment' ? v.jshshir : '', inst_months: v.pay === 'installment' ? instMonths : 0,
    promo: promo ? promo.code : '', lang, items: cart.map(l => ({ id: l.id, color: l.color, qty: l.qty }))
  };
  fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw d; return d; })
    .then(d => {
      try { sessionStorage.setItem('tq_last', JSON.stringify({ num: d.number, phone: v.phone })); } catch (e) { }
      // Bo'lib to'lash va COD → chek; onlayn → to'lov sahifasi
      location.href = (v.pay === 'installment' || v.pay === 'cod') ? (d.receiptUrl || d.payUrl || '/') : (d.payUrl || d.receiptUrl || '/');
    })
    .catch(err => {
      btn.disabled = false; btn.textContent = label;
      const box = $('#e-pay');
      if (err && err.error === 'stock') { box.textContent = t('errors.stock', { n: err.available }); refreshProducts(); }
      else if (err && err.error === 'unavailable') { box.textContent = t('errors.generic'); refreshProducts(); }
      else if (err && err.error === 'promo_invalid') { promo = null; reopenCart(); $('#e-pay').textContent = t('cart.promoBad'); }
      else if (err && err.error === 'validation' && err.fields) { box.textContent = t('errors.' + (Object.keys(err.fields)[0] || 'generic')) || t('errors.generic'); }
      else if (err instanceof TypeError) box.textContent = t('errors.network');
      else box.textContent = t('errors.generic');
      box.scrollIntoView({ block: 'center' });
    });
}

/* ---- yuklash ---- */
function applyData(cfg, prods) {
  CONFIG = cfg; PRODUCTS = prods;
  CATS = cfg.categories.map(c => c.slug);
  CATMAP = Object.fromEntries(cfg.categories.map(c => [c.slug, c]));
  BRANDS = [...new Set(prods.map(p => p.brand).filter(Boolean))].sort();
  // savatdagi yo'q bo'lgan yoki qoldig'i kamaygan mahsulotlarni tuzatamiz
  cart = cart.filter(l => l && typeof l.id === 'string' && prod(l.id) && prod(l.id).stock > 0)
    .map(l => ({ ...l, qty: Math.max(1, Math.min(Math.floor(+l.qty) || 1, prod(l.id).stock)) }));
  saveCart();
}
async function refreshProducts() {
  try {
    const [cfg, prods] = await Promise.all([fetch('/api/config').then(r => r.json()), fetch('/api/products').then(r => r.json())]);
    applyData(cfg, prods); lastHash = null; route();
  } catch (e) { /* tarmoq xatosi: eski ma'lumot qoladi */ }
}
/* ---- kirish darvozasi: haridor / sotuvchi ---- */
let ME = null;
const _fetch = window.fetch.bind(window);
function readCsrf() {
  const m = document.cookie.match(/(?:^|;\s*)tq_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
window.fetch = (u, o = {}) => {
  const method = String((o && o.method) || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && String(u).startsWith('/api/')) {
    const headers = new Headers(o.headers || {});
    const t = readCsrf();
    if (t && !headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', t);
    o = { ...o, headers, credentials: o.credentials || 'same-origin' };
  }
  return _fetch(u, o).then(r => { if (r.status === 401 && !/\/api\/(auth|me)/.test(String(u))) location.reload(); return r; });
};
try { _fetch('/api/csrf', { credentials: 'same-origin' }).catch(() => {}); } catch { /* */ }

function bgfx() {
  if (document.querySelector('.bgfx')) return;
  const names = ['cart', 'phone', 'headphones', 'watch', 'card', 'truck', 'gamepad', 'plug', 'cam', 'tag', 'box', 'mouse'];
  const el = document.createElement('div'); el.className = 'bgfx'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = Array.from({ length: 18 }, (_, i) => {
    const sz = 26 + (i * 37) % 46, left = (i * 53) % 97, dur = 24 + (i * 7) % 24, delay = -((i * 5) % dur);
    return `<span style="left:${left}%;width:${sz}px;height:${sz}px;animation-duration:${dur}s;animation-delay:${delay}s">${ic(names[i % names.length], sz, 1.3)}</span>`;
  }).join('');
  document.body.prepend(el);
}
const gate = { role: 'buyer', mode: 'register', msg: '' };
(function initGateFromQuery() {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('mode') === 'login' || q.get('login') === '1') gate.mode = 'login';
    if (q.get('register') === '1' || q.get('mode') === 'register') gate.mode = 'register';
    if (q.get('from') === 'seller' || q.get('role') === 'seller') {
      gate.role = 'seller';
      gate.mode = 'login';
    }
  } catch (_) { /* ignore */ }
})();
function renderGate() {
  document.body.classList.add('is-gate');
  document.documentElement.lang = lang;
  document.title = t('gate.title');
  $('#hdr').innerHTML = ''; $('#ftr').innerHTML = ''; $('#nav').innerHTML = '';
  const reg = gate.role === 'buyer' && gate.mode === 'register';
  $('#app').innerHTML = `<section class="gate"><div class="gate__card">
    <div class="gate__top"><a class="logo" href="/" aria-label="${t('brand.name')}"><i></i><span>Texno<b>qurilma</b></span></a>
      <div class="lang" role="group" aria-label="${t('nav.language')}">
        <button type="button" data-act="glang" data-lang="uz" aria-pressed="${lang === 'uz'}">UZ</button>
        <button type="button" data-act="glang" data-lang="ru" aria-pressed="${lang === 'ru'}">RU</button></div></div>
    <h1>${t('gate.title')}</h1><p class="gate__sub">${t('gate.sub')}</p>
    <div class="gate__tabs" role="tablist">
      <button type="button" role="tab" data-act="grole" data-role="buyer" aria-selected="${gate.role === 'buyer'}">${t('gate.tabBuyer')}</button>
      <button type="button" role="tab" data-act="grole" data-role="seller" aria-selected="${gate.role === 'seller'}">${t('gate.tabSeller')}</button></div>
    ${gate.role === 'buyer' ? `<div class="gate__seg">
      <button type="button" data-act="gmode" data-mode="login" aria-pressed="${gate.mode === 'login'}">${t('gate.login')}</button>
      <button type="button" data-act="gmode" data-mode="register" aria-pressed="${gate.mode === 'register'}">${t('gate.register')}</button></div>` : `<p class="gate__note">${t('gate.sellerNote')}</p>`}
    <form id="gateForm" novalidate>
      ${reg ? `<div class="field"><label for="g-name">${t('gate.name')}</label><input id="g-name" name="name" autocomplete="name" maxlength="80"></div>` : ''}
      <div class="field"><label for="g-phone">${t('gate.phone')}</label><input id="g-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+998 90 123-45-67" value="+998 "></div>
      <div class="field"><label for="g-pass">${t('gate.password')}</label><input id="g-pass" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" ${reg ? `placeholder="${esc(t('gate.passHint'))}"` : ''}></div>
      <p class="gate__msg" id="gmsg" role="alert">${gate.msg}</p>
      <button class="btn btn--block" type="submit">${reg ? t('gate.submitRegister') : t('gate.submitLogin')}</button>
    </form></div></section>`;
  const ph = $('#g-phone'); ph.addEventListener('input', () => { ph.value = fmtPhone(ph.value); });
}
async function submitGate(f) {
  const reg = gate.role === 'buyer' && gate.mode === 'register';
  const body = { phone: f.phone.value, password: f.password.value, role: gate.role };
  if (reg) body.name = f.name.value;
  const msg = $('#gmsg'); msg.textContent = ''; const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const r = await _fetch(reg ? '/api/auth/register' : '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 202) { gate.msg = t('gate.pending'); gate.mode = 'login'; renderGate(); return; }
    if (!r.ok) { msg.textContent = t('gate.err.' + (d.error in I18N[lang].gate.err ? d.error : 'generic')); btn.disabled = false; return; }
    if (d.user.role === 'seller') location.href = '/seller';
    else location.href = location.pathname === '/login' ? '/' : location.pathname + location.search;
  } catch (_) { msg.textContent = t('gate.err.generic'); btn.disabled = false; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'glang') { lang = b.dataset.lang; try { localStorage.setItem('tq_lang', lang) } catch (_) { } gate.msg = ''; renderGate(); }
  else if (a === 'grole') { gate.role = b.dataset.role; gate.msg = ''; if (gate.role === 'seller') gate.mode = 'login'; renderGate(); }
  else if (a === 'gmode') { gate.mode = b.dataset.mode; gate.msg = ''; renderGate(); }
  else if (a === 'logout') {
    b.disabled = true;
    try { sessionStorage.removeItem('tq_advice'); } catch (_) { }
    Promise.resolve(!readCsrf() ? _fetch('/api/csrf', { credentials: 'same-origin' }).catch(() => {}) : null)
      .then(() => fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }))
      .finally(() => { ME = null; location.href = '/'; });
  }
  else if (a === 'userMenu') { const m = $('.usermenu'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); }
});
document.addEventListener('click', e => {
  if (e.target.closest('.userbox')) return;
  const m = $('.usermenu'), btn = $('[data-act="userMenu"]');
  if (m && !m.hidden) { m.hidden = true; if (btn) btn.setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('submit', e => { if (e.target.id === 'gateForm') { e.preventDefault(); submitGate(e.target); } });

async function boot() {
  const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  const [uz, ru, cfg] = await Promise.all([get('/i18n/uz.json'), get('/i18n/ru.json'), get('/api/config')]);
  I18N = { uz, ru };
  bgfx();
  const me = await _fetch('/api/me');
  if (me.status === 401) { renderGate(); return; }
  ME = (await me.json()).user;
  if (location.pathname === '/login') { location.replace('/'); return; }
  applyData(cfg, await get('/api/products'));
  route();
}
boot().catch(() => {
  $('#app').innerHTML = '<p class="boot">Sayt yuklanmadi. Sahifani yangilang.<br>Не удалось загрузить сайт. Обновите страницу.</p>';
});
