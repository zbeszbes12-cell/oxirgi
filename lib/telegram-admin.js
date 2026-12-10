'use strict';
// Telegram bot: admin rejimi. Faqat adminlar (TELEGRAM_ADMIN_IDS) uchun, faqat shaxsiy chatda.
// OpenAI buyruqni tushunadi (qaysi amal, qaysi buyurtma/mahsulot), bajarishni esa shu fayldagi tekshiriladigan kod qiladi.
// OpenAI'ga buyurtma/mijoz ma'lumotlari berilmaydi: faqat adminning o'z matni.
const crypto = require('crypto');
const cfg = require('./config');
const U = require('./util');
const { db } = require('./db');
const O = require('./orders');
const { askOpenai } = require('./openai');
const { money, orderText } = require('./telegram');
const SR = require('./seller-reports');

const esc = U.escHtml;
const ST = { NEW: 'Yangi', CONFIRMED: 'Tasdiqlangan', PACKED: 'Tayyor', SHIPPED: "Yo'lda", READY: 'Olib ketish mumkin', DELIVERED: 'Yetkazildi', CANCELLED: 'Bekor qilingan' };
const PAY = { PENDING: 'Kutilmoqda', PAID: "To'langan", FAILED: 'Muvaffaqiyatsiz', REFUNDED: 'Qaytarilgan', REFUND_DUE: 'Pulni qaytarish kerak' };
const FILTERS = ['open', 'new', 'unpaid', 'paid', 'cancelled', 'today', 'all'];
const ACTIONS = new Set(['orders', 'order', 'cancel', 'paid', 'status', 'product', 'price', 'stock', 'visibility', 'stats', 'ask', 'none']);
const LABELS = new Set(['🛍 Katalog', '🛒 Savat', 'ℹ️ Yordam']); // mijoz menyusi tugmalari: admin rejimiga kirmaydi
const BIG_PRICE_CHANGE = 0.5; // narx 50% dan ko'p o'zgarsa tasdiq so'raladi
const PENDING_TTL = 5 * 60_000;

const HELP = [
  '🛠 <b>Admin rejimi</b>',
  "Oddiy so'z bilan buyruq bering, men bajaraman:",
  '',
  '• «TQ-123456 ni bekor qil»',
  "• «TQ-123456 to'langan» (to'lovni qabul qilish)",
  "• «TQ-123456 yo'lda» (tasdiqlandi / tayyor / yo'lda / yetkazildi)",
  "• «yangi buyurtmalar», «to'lanmaganlar», «bugungi hisobot»",
  '• «Samsung A25 narxini 3 200 000 qil»',
  '• «p7 omborda 20 ta», «p7 ga 5 ta qo\'sh», «p3 ni yashir»',
  '',
  '/orders — ochiq buyurtmalar · /stats — hisobot',
  "Aniq bo'lmagan buyruqda (masalan «oxirgi buyurtmani bekor qil») avval tasdiq so'rayman.",
  'Mijoz sifatida ko\'rish uchun /catalog ni bosing.',
].join('\n');

const SYSTEM = [
  "Sen onlayn do'kon egasining buyruqlarini tushunadigan tahlilchisan. Matn o'zbek, rus yoki ingliz tilida bo'lishi mumkin.",
  'FAQAT bitta JSON obyekt qaytar, boshqa hech narsa yozma. Sen hech narsani bajarmaysan, faqat buyruq turini aniqlaysan.',
  '{"action": "orders|order|cancel|paid|status|product|price|stock|visibility|stats|ask|none",',
  ' "number": "TQ-123456" yoki "last" (oxirgi/so\'nggi buyurtma) yoki null,',
  ' "customer": mijoz ismi yoki telefoni (raqam aytilmasa) yoki null,',
  ' "status": "NEW|CONFIRMED|PACKED|SHIPPED|READY|DELIVERED" yoki null,',
  ' "filter": "open|new|unpaid|paid|cancelled|today|all" yoki null,',
  ' "query": mahsulot nomi/kodi yoki null,',
  ' "price": butun son (so\'mda) yoki null,',
  ' "stock": omborni aniq shu songa qo\'yish yoki null,',
  ' "delta": omborga qo\'shish (+) yoki ayirish (-) yoki null,',
  ' "visible": true/false/null,',
  ' "reply": action=ask bo\'lsa, nimani aniqlashtirish kerakligi, 1 qisqa o\'zbekcha gap}',
  '',
  'Amallar: orders=buyurtmalar ro\'yxati; order=bitta buyurtma haqida ma\'lumot; cancel=buyurtmani bekor qilish;',
  "paid=to'lov qabul qilindi deb belgilash; status=buyurtma holatini o'zgartirish; product=mahsulot haqida (narx, ombor);",
  "price=narxni o'zgartirish; stock=ombor sonini o'zgartirish; visibility=mahsulotni saytdan yashirish (visible=false) yoki ko'rsatish (true);",
  "stats=bugungi hisobot/statistika; ask=buyruq ma'lum, lekin muhim ma'lumot yetishmaydi; none=bu do'kon boshqaruvi buyrug'i emas (salom, savol, mahsulot qidirish).",
  "Holatlar: NEW=yangi, CONFIRMED=tasdiqlandi, PACKED=tayyor/yig'ildi, SHIPPED=yo'lda/jo'natildi, READY=olib ketish mumkin, DELIVERED=yetkazildi/topshirildi.",
  "Narx: «1.2 mln»=1200000, «850 ming»=850000. Buyurtma raqamini FAQAT matnda aniq yozilgan bo'lsa ber, o'ylab topma.",
  "Buyruq inkor bo'lsa («bekor qilma», «kerak emas») yoki noaniq bo'lsa, action=none yoki ask qaytar. Taxmin qilma.",
].join('\n');

const norm = (s) => String(s || '').toLowerCase().replace(/[ʻʼ'’`‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const numbersIn = (text) => [...String(text).matchAll(/(?<!\d)(?:TQ[-\s]?)?(\d{6})(?!\d)/gi)].map((m) => 'TQ-' + m[1]);
const trunc = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const int = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

const ERRORS = {
  not_found: 'Topilmadi.', bad_transition: "Bu holatga o'tkazib bo'lmaydi (orqaga yoki bir xil holat, yoki buyurtma bekor qilingan).",
  order_cancelled: 'Buyurtma bekor qilingan.', validation: "Qiymat noto'g'ri.",
};
const errText = (e) => ERRORS[e && e.code] || `Xatolik: ${esc((e && e.message) || 'noma\'lum')}`;

// ---------- buyruqni tushunish ----------
function normalizeIntent(j) {
  if (!j || typeof j !== 'object' || !ACTIONS.has(j.action)) return { action: 'none' };
  return {
    action: j.action,
    number: j.number ? String(j.number).trim().slice(0, 20) : null,
    customer: j.customer ? String(j.customer).trim().slice(0, 60) : null,
    status: O.STATUSES.includes(j.status) ? j.status : null,
    filter: FILTERS.includes(j.filter) ? j.filter : null,
    query: j.query ? String(j.query).trim().slice(0, 80) : null,
    price: int(j.price), stock: int(j.stock), delta: int(j.delta),
    visible: typeof j.visible === 'boolean' ? j.visible : null,
    reply: j.reply ? String(j.reply).slice(0, 200) : '',
  };
}

async function aiIntent(text) {
  const raw = await askOpenai({ system: SYSTEM, messages: [{ role: 'user', text }], json: true, maxTokens: 350, timeoutMs: 10_000, fast: true });
  return normalizeIntent(JSON.parse(raw));
}

// OpenAI bo'lmasa: faqat buyurtma raqami bilan aniq buyruqlar.
function ruleIntent(text) {
  const t = text.toLowerCase().replace(/[ʻʼ’`‘]/g, "'");
  if (/(^|\s)(qilma|qilmang|kerak emas|emas|не|нет|don'?t)(\s|$)/.test(t)) return { action: 'ask', reply: 'Buyruqni aniqroq yozing.' };
  const nums = numbersIn(text);
  if (nums.length !== 1) return { action: 'none' };
  const base = { number: nums[0] };
  if (/bekor|отмен|cancel/.test(t)) return { ...base, action: 'cancel' };
  if (/to'?landi|to'?lov.*(qabul|tasdiq)|оплач|\bpaid\b/.test(t)) return { ...base, action: 'paid' };
  const st = [[/yetkazildi|topshirildi|доставлен/, 'DELIVERED'], [/olib ketish/, 'READY'], [/yo'?lda|jo'?natildi|в пути/, 'SHIPPED'],
    [/tayyor|yig'?ildi|готов/, 'PACKED'], [/tasdiqla|подтверд/, 'CONFIRMED']].find(([re]) => re.test(t));
  if (st) return { ...base, action: 'status', status: st[1] };
  return { ...base, action: 'order' };
}

// ---------- ma'lumot qidirish ----------
function findProducts(q) {
  const nq = norm(q);
  if (!nq) return [];
  const all = db.prepare('SELECT * FROM products ORDER BY id DESC').all();
  const exact = all.filter((p) => [p.slug, p.sku, p.name_uz, p.name_ru].some((v) => v && norm(v) === nq));
  if (exact.length) return exact;
  const toks = nq.split(' ').filter((t) => t.length >= 2);
  return toks.length ? all.filter((p) => { const hay = norm([p.name_uz, p.name_ru, p.brand, p.sku, p.slug].join(' ')); return toks.every((t) => hay.includes(t)); }) : [];
}
const productState = (p) => (!p.active ? "arxivda (o'chirilgan)" : p.hidden ? 'yashirilgan' : 'sotuvda');
const productLine = (p) => `• ${esc(trunc(p.name_uz, 50))} — kod: <code>${esc(p.slug)}</code>, ${money(p.price)}, ${p.stock} ta`;
function productCard(p) {
  return [`📦 <b>${esc(p.name_uz)}</b>`, `Kod: <code>${esc(p.slug)}</code>${p.sku ? ' · ' + esc(p.sku) : ''}${p.brand ? ' · ' + esc(p.brand) : ''}`,
    `💰 ${money(p.price)}${p.old_price > p.price ? ` (eski: ${money(p.old_price)})` : ''}`, `📦 Omborda: ${p.stock} ta`, `👁 ${productState(p)}`].join('\n');
}
const payLabel = (o) => (o.payment_status === 'PENDING' && o.payment_method === 'cod' ? "Kuryerga to'lanadi" : PAY[o.payment_status] || o.payment_status);
const orderLine = (o) => `<code>${esc(o.number)}</code> · ${ST[o.status] || o.status} · ${esc(payLabel(o))} · ${money(o.total)} · ${esc(trunc(o.customer_name, 20))}`;

function resolveProduct(it) {
  if (!it.query) return { error: 'Qaysi mahsulot? Nomi yoki kodini yozing (masalan: p7).' };
  const rows = findProducts(it.query);
  if (!rows.length) return { error: `❌ «${esc(trunc(it.query, 40))}» bo'yicha mahsulot topilmadi.` };
  if (rows.length > 1) return { error: `Bir nechta mahsulot topildi, kodini yozing:\n${rows.slice(0, 8).map(productLine).join('\n')}${rows.length > 8 ? `\n…va yana ${rows.length - 8} ta` : ''}` };
  return { product: rows[0] };
}

function resolveOrder(it, text, force) {
  if (it.number && it.number.toLowerCase() === 'last') {
    const o = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 1').get();
    return o ? { order: o, inferred: true } : { error: "Hozircha buyurtma yo'q." };
  }
  if (it.number) {
    const d = (it.number.match(/(\d{6})/) || [])[1];
    const n = d ? 'TQ-' + d : '';
    // OpenAI o'ylab topgan raqam bajarilmaydi: raqam adminning matnida aynan bo'lishi shart.
    if (!n || (!force && !numbersIn(text).includes(n))) return { error: 'Buyurtma raqamini aniq yozing (masalan: TQ-123456).' };
    const o = db.prepare('SELECT * FROM orders WHERE number=?').get(n);
    return o ? { order: o, inferred: false } : { error: `❌ ${esc(n)} raqamli buyurtma topilmadi.` };
  }
  if (it.customer) {
    const q = `%${it.customer.replace(/[%_\\]/g, '')}%`;
    const rows = db.prepare(`SELECT * FROM orders WHERE customer_name LIKE ? OR phone LIKE ?
      ORDER BY (status NOT IN ('DELIVERED','CANCELLED')) DESC, id DESC LIMIT 6`).all(q, q);
    if (!rows.length) return { error: `❌ «${esc(it.customer)}» nomli mijozning buyurtmasi topilmadi.` };
    if (rows.length > 1) return { error: `Bir nechta buyurtma topildi, raqamini yozing:\n${rows.map(orderLine).join('\n')}` };
    return { order: rows[0], inferred: true };
  }
  return { error: 'Qaysi buyurtma? Raqamini yozing (masalan: TQ-123456).' };
}

function listOrders(filter) {
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const where = {
    open: "status NOT IN ('DELIVERED','CANCELLED')", new: "status='NEW'", unpaid: "payment_status='PENDING' AND status<>'CANCELLED'",
    paid: "payment_status='PAID'", cancelled: "status='CANCELLED'", today: `created_at>=${day.getTime()}`, all: '1=1',
  }[filter || 'open'];
  const total = db.prepare(`SELECT COUNT(*) n FROM orders WHERE ${where}`).get().n;
  const rows = db.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY id DESC LIMIT 10`).all();
  const title = { open: 'Ochiq', new: 'Yangi', unpaid: "To'lanmagan", paid: "To'langan", cancelled: 'Bekor qilingan', today: 'Bugungi', all: 'Barcha' }[filter || 'open'];
  if (!rows.length) return `${title} buyurtmalar yo'q.`;
  return `<b>${title} buyurtmalar</b> (${total} ta${total > rows.length ? `, oxirgi ${rows.length} tasi` : ''}):\n${rows.map(orderLine).join('\n')}`;
}

function statsText() {
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const today = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN payment_status='PAID' THEN total END),0) rev FROM orders WHERE created_at>=? AND status<>'CANCELLED'").get(day.getTime());
  const cnt = (q) => Number(db.prepare(q).get().n);
  const low = db.prepare('SELECT slug, name_uz, stock FROM products WHERE active=1 AND stock<=3 ORDER BY stock LIMIT 8').all();
  return ['📊 <b>Bugungi hisobot</b>', `Buyurtmalar: ${today.n} ta`, `To'langan tushum: ${money(Number(today.rev))}`,
    `Ochiq buyurtmalar: ${cnt("SELECT COUNT(*) n FROM orders WHERE status NOT IN ('DELIVERED','CANCELLED')")} ta`,
    `To'lov kutilayotgan: ${cnt("SELECT COUNT(*) n FROM orders WHERE payment_status='PENDING' AND status<>'CANCELLED' AND payment_method<>'cod'")} ta (onlayn)`,
    low.length ? `\n⚠️ Qoldiq kam:\n${low.map((p) => `• ${esc(trunc(p.name_uz, 40))} — ${p.stock} ta (<code>${esc(p.slug)}</code>)`).join('\n')}` : ''].filter(Boolean).join('\n');
}

// ---------- modul ----------
function createAdmin(api) {
  const pending = new Map();
  const isAdmin = (id) => !!id && cfg.telegram.adminIds.includes(String(id));
  const send = (chatId, text, extra = {}) => api.call('sendMessage', { chat_id: chatId, text: String(text).slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

  function audit(ctx, text, action, result) {
    try {
      db.prepare('INSERT INTO admin_log(tg_id,tg_name,text,action,result,at) VALUES(?,?,?,?,?,?)')
        .run(String(ctx.id), ctx.name, String(text).slice(0, 500), action, String(result).replace(/<[^>]+>/g, '').slice(0, 300), Date.now());
    } catch (e) { console.error('[admin-log]', e.message); }
    console.log(`[telegram-admin] ${ctx.name} (${ctx.id}): ${action} · ${String(result).replace(/<[^>]+>/g, '').slice(0, 120)}`);
  }

  // Bot orqali buyurtma bergan mijozga xabar (sayt mijozlariga yuborilmaydi).
  async function tellCustomer(order, text) {
    const m = /\(ID (\d+)\)\s*$/.exec(order.comment || '');
    if (!m) return;
    await send(m[1], text).catch(() => {});
  }
  // Xabarlar boshqa chatga (guruhga) boradigan bo'lsa, u yerda ham iz qoladi.
  async function trail(ctx, line) {
    const target = String(cfg.telegram.chatId || '');
    if (target && target !== String(ctx.chatId)) await send(target, `🛠 ${esc(ctx.name)}: ${line}`).catch(() => {});
  }

  function confirmPrompt(ctx, it, text, question) {
    if (pending.size > 200) for (const [k, v] of pending) if (v.exp < Date.now()) pending.delete(k);
    const id = crypto.randomBytes(4).toString('hex');
    pending.set(id, { adminId: String(ctx.id), chatId: String(ctx.chatId), it, text, exp: Date.now() + PENDING_TTL });
    return { text: `⚠️ ${question}\n\nDavom etaymi?`, markup: { inline_keyboard: [[{ text: '✅ Ha, bajar', callback_data: `adm:y:${id}` }, { text: '✖ Yo\'q', callback_data: `adm:n:${id}` }]] } };
  }

  // Natija: { text, markup?, changed? }. force=true: tasdiq olingan.
  async function run(ctx, it, text, force = false) {
    try {
      switch (it.action) {
        case 'stats': return { text: statsText() };
        case 'orders': return { text: listOrders(it.filter) };
        case 'ask': return { text: esc(it.reply || 'Buyruqni aniqroq yozing.') };

        case 'order': case 'cancel': case 'paid': case 'status': {
          const r = resolveOrder(it, text, force);
          if (r.error) return { text: r.error };
          const o = r.order;
          const fixed = { ...it, number: o.number, customer: null }; // tasdiqdan keyin aynan shu buyurtma
          if (it.action === 'order') return { text: orderText(o, O.getOrderItems(o.id), '📦') + `\n📌 Holat: ${ST[o.status] || o.status} · ${esc(payLabel(o))}${o.receipt_url ? '\n🧾 Chek yuklangan' : ''}` };
          if (it.action === 'status' && !it.status) return { text: 'Qaysi holatga o\'tkazay? (tasdiqlandi, tayyor, yo\'lda, yetkazildi)' };
          if (it.action === 'cancel') {
            if (o.status === 'CANCELLED') return { text: `ℹ️ ${esc(o.number)} allaqachon bekor qilingan.` };
            if (o.status === 'DELIVERED') return { text: `⛔ ${esc(o.number)} yetkazib berilgan, bekor qilib bo'lmaydi.` };
          }
          if (it.action === 'paid') {
            if (o.payment_status === 'PAID') return { text: `ℹ️ ${esc(o.number)} allaqachon to'langan.` };
            if (o.status === 'CANCELLED') return { text: `⛔ ${esc(o.number)} bekor qilingan, to'lovni qabul qilib bo'lmaydi.` };
          }
          if (r.inferred && !force) {
            const verb = { cancel: 'bekor qilaymi', paid: "to'langan deb belgilaymi", status: `«${ST[it.status] || ''}» holatiga o'tkazaymi` }[it.action];
            return confirmPrompt(ctx, fixed, text, `${esc(o.number)} (${esc(o.customer_name)}, ${money(o.total)}) buyurtmani ${verb}?`);
          }
          let line; let reply;
          if (it.action === 'cancel') {
            const u = O.setStatus(o.id, 'CANCELLED');
            line = `${o.number} bekor qilindi`;
            reply = `✅ <b>${esc(o.number)}</b> bekor qilindi. Ombor qaytarildi.${u.payment_status === 'REFUND_DUE' ? "\n⚠️ Buyurtma to'langan edi: pulni mijozga qaytaring." : ''}`;
            await tellCustomer(o, `❌ Buyurtmangiz ${esc(o.number)} bekor qilindi. Savol bo'lsa, biz bilan bog'laning.`);
          } else if (it.action === 'paid') {
            O.markPaid(o.id, true);
            line = `${o.number} to'langan deb belgilandi`;
            reply = `✅ <b>${esc(o.number)}</b> to'langan deb belgilandi (${money(o.total)}).`;
            await tellCustomer(o, `✅ Buyurtma ${esc(o.number)} uchun to'lov tasdiqlandi. Rahmat! 🙏`);
          } else {
            const u = O.setStatus(o.id, it.status);
            line = `${o.number} holati: ${ST[u.status]}`;
            reply = `✅ <b>${esc(o.number)}</b> holati: <b>${ST[u.status]}</b>.`;
            await tellCustomer(o, `📦 Buyurtma ${esc(o.number)} holati: <b>${ST[u.status]}</b>.`);
          }
          await trail(ctx, esc(line));
          return { text: reply, changed: line };
        }

        case 'product': case 'price': case 'stock': case 'visibility': {
          const r = resolveProduct(it);
          if (r.error) return { text: r.error };
          const p = r.product;
          if (it.action === 'product') return { text: productCard(p) };
          let line;
          if (it.action === 'price') {
            if (it.price === null || it.price <= 0 || it.price > 1_000_000_000) return { text: 'Yangi narxni yozing (so\'mda, masalan: 3 200 000).' };
            if (!force && p.price > 0 && Math.abs(it.price - p.price) / p.price > BIG_PRICE_CHANGE) {
              return confirmPrompt(ctx, { ...it, query: p.slug }, text, `<b>${esc(p.name_uz)}</b> narxi ${money(p.price)} dan ${money(it.price)} ga o'zgaradi (${Math.round((it.price / p.price - 1) * 100)}%). To'g'rimi?`);
            }
            db.prepare('UPDATE products SET price=?, old_price=CASE WHEN old_price<=? THEN 0 ELSE old_price END WHERE id=?').run(it.price, it.price, p.id);
            line = `${p.name_uz}: narx ${money(p.price)} → ${money(it.price)}`;
          } else if (it.action === 'stock') {
            let next;
            if (it.stock !== null) next = it.stock;
            else if (it.delta !== null) {
              next = p.stock + it.delta;
              if (next < 0) return { text: `Omborda faqat ${p.stock} ta, undan ko'p ayirib bo'lmaydi.` };
            } else return { text: 'Omborni nechtaga qo\'yay? (masalan: «20 ta» yoki «5 ta qo\'sh»)' };
            if (next < 0 || next > 1_000_000) return { text: "Ombor soni 0 dan 1 000 000 gacha bo'lsin." };
            db.prepare('UPDATE products SET stock=? WHERE id=?').run(next, p.id);
            if (p.seller_id) {
              if (next > p.stock) SR.recordMovement({ sellerId: p.seller_id, productId: p.id, productName: p.name_uz, kind: 'in', qty: next - p.stock, note: "Admin bot orqali to'ldirdi" });
              else if (next < p.stock) SR.recordMovement({ sellerId: p.seller_id, productId: p.id, productName: p.name_uz, kind: 'adjust', qty: p.stock - next, note: 'Admin bot orqali kamaytirdi' });
            }
            line = `${p.name_uz}: ombor ${p.stock} → ${next} ta`;
          } else {
            if (it.visible === null) return { text: "Yashiray yoki ko'rsatay? Aniq yozing." };
            db.prepare('UPDATE products SET hidden=? WHERE id=?').run(it.visible ? 0 : 1, p.id);
            line = `${p.name_uz}: ${it.visible ? "saytda ko'rsatildi" : 'saytdan yashirildi'}${it.visible && !p.active ? " (lekin mahsulot arxivda, admin panelda yoqing)" : ''}`;
          }
          await trail(ctx, esc(line));
          return { text: `✅ ${esc(line)}`, changed: line };
        }
        default: return { text: '' };
      }
    } catch (e) {
      console.error('[telegram-admin]', e && e.message ? e.message : e);
      return { text: `⚠️ ${errText(e)}` };
    }
  }

  const ctxOf = (from, chatId) => ({ id: from.id, chatId, name: from.username ? '@' + from.username : from.first_name || String(from.id) });

  // true: xabar admin buyrug'i sifatida qayta ishlandi. false: oddiy bot (do'kon/AI) davom etadi.
  async function message(msg) {
    const from = msg && msg.from;
    if (!msg || !msg.chat || msg.chat.type !== 'private' || !from || !isAdmin(from.id)) return false;
    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (!text || LABELS.has(text)) return false;
    const chatId = msg.chat.id;
    const ctx = ctxOf(from, chatId);

    if (text.startsWith('/')) {
      const cmd = text.split(/\s+/)[0].replace(/@.*$/, '').toLowerCase();
      if (cmd === '/admin' || cmd === '/panel') { await send(chatId, HELP); return true; }
      if (cmd === '/orders' || cmd === '/stats') {
        const r = await run(ctx, { action: cmd === '/stats' ? 'stats' : 'orders', filter: 'open' }, text);
        await send(chatId, r.text); return true;
      }
      return false; // /catalog, /ai, /id ... oddiy bot
    }
    if (!U.rateLimit('tg-admin:' + from.id, 40, 60_000)) { await send(chatId, 'Sekinroq: daqiqada 40 tadan ko\'p buyruq bermang.'); return true; }

    let it; let viaAi = false;
    if (cfg.openai.apiKey) {
      try { it = await aiIntent(text); viaAi = true; } catch (e) { console.error('[telegram-admin] AI:', e && e.message ? e.message : e); }
    }
    if (!it) it = ruleIntent(text);
    if (!it || it.action === 'none') return false;

    const r = await run(ctx, it, text);
    if (!r.text) return false;
    await send(chatId, r.text, r.markup ? { reply_markup: r.markup } : {});
    audit(ctx, text, `${it.action}${viaAi ? '' : ' (qoida)'}`, r.changed || (r.markup ? 'tasdiq so\'raldi' : r.text));
    return true;
  }

  async function callback(cq) {
    const ack = (t) => api.call('answerCallbackQuery', { callback_query_id: cq.id, ...(t ? { text: t } : {}) }).catch(() => {});
    const msg = cq && cq.message;
    if (!cq || !cq.from || !isAdmin(cq.from.id) || !msg || !msg.chat || msg.chat.type !== 'private') return ack("Ruxsat yo'q");
    const [, act, id] = String(cq.data).split(':');
    const p = pending.get(id);
    if (!p || p.exp < Date.now() || p.adminId !== String(cq.from.id)) { await ack('Tugma eskirgan'); return; }
    pending.delete(id);
    api.call('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    const ctx = ctxOf(cq.from, msg.chat.id);
    if (act !== 'y') { await ack('Bekor qilindi'); await send(msg.chat.id, "Bekor qilindi, hech narsa o'zgarmadi."); return; }
    await ack('Bajarilmoqda...');
    const r = await run(ctx, p.it, p.text, true);
    await send(msg.chat.id, r.text || 'Bajarildi.');
    audit(ctx, p.text, `${p.it.action} (tasdiq)`, r.changed || r.text);
  }

  return { isAdmin, message, callback, HELP };
}

module.exports = { createAdmin, ruleIntent, normalizeIntent, numbersIn, HELP };
