'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

// Windows/lokal sertifikat do'konidagi ildiz CA'larni ham qo'shish (Node 22.15+/24+)
try {
  const tls = require('tls');
  if (typeof tls.getCACertificates === 'function' && typeof tls.setDefaultCACertificates === 'function') {
    tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]);
  }
} catch { /* eski Node versiyasi */ }

// Kichik .env o'quvchi (paket kerak emas). Muhit o'zgaruvchisi .env'dan ustun.
try {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* .env yo'q: normal */ }

const e = process.env;
const port = +e.PORT || 3000;
const baseUrl = (e.BASE_URL || `http://localhost:${port}`).replace(/\/$/, '');
const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const dbPath = e.DB_PATH || path.join(root, 'data', 'shop.db');

module.exports = {
  root,
  port,
  baseUrl,
  secureCookies: baseUrl.startsWith('https://'),
  trustProxy: e.TRUST_PROXY === '1',
  trustCloudflare: e.TRUST_CLOUDFLARE === '1' || e.TRUST_PROXY === '1',
  dbPath,
  // Zaxira nusxalar baza yonida saqlanadi (test/temp bazalar asosiy backups'ni to'ldirmaydi).
  backupDir: e.BACKUP_DIR || path.join(path.dirname(dbPath), 'backups'),
  uploadDir: e.UPLOAD_DIR || path.join(root, 'data', 'uploads'),
  publicDir: path.join(root, 'public'),
  seedDemo: e.SEED_DEMO !== '0',
  adminEmail: e.ADMIN_EMAIL || 'admin@texnoqurilma.uz',
  adminPassword: e.ADMIN_PASSWORD || '',
  telegram: {
    token: e.TELEGRAM_BOT_TOKEN || '',
    chatId: e.TELEGRAM_CHAT_ID || '',
    // AI hamma chatda ishlaydi ('*'). Cheklash uchun TELEGRAM_AI_CHAT_IDS ga chat ID larni yozing.
    aiChatIds: list(e.TELEGRAM_AI_CHAT_IDS || '*'),
    // Botni boshqara oladigan Telegram foydalanuvchi ID lari. Bo'sh bo'lsa va TELEGRAM_CHAT_ID shaxsiy chat (musbat son) bo'lsa, shu odam admin.
    adminIds: (() => {
      const ids = list(e.TELEGRAM_ADMIN_IDS).filter((x) => /^\d+$/.test(x));
      if (!ids.length && /^\d+$/.test(e.TELEGRAM_CHAT_ID || '')) ids.push(e.TELEGRAM_CHAT_ID);
      return ids;
    })(),
  },
  openai: {
    apiKey: e.OPENAI_API_KEY || '',
    model: e.OPENAI_MODEL || 'gpt-4o-mini',
    modelFromEnv: !!e.OPENAI_MODEL,
    baseUrl: (e.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  },
  // Ixtiyoriy: Google Custom Search (rasm qidirish). Bo'lmasa AI rasmiy sahifalardan rasm oladi.
  // GOOGLE_CSE_ID ga adashib Tavily kaliti (tvly-...) qo'yilgan bo'lsa, uni Tavily sifatida ishlatamiz.
  cse: { key: e.GOOGLE_CSE_KEY || '', cx: /^tvly-/.test(e.GOOGLE_CSE_ID || '') ? '' : (e.GOOGLE_CSE_ID || '') },
  tavily: { key: e.TAVILY_API_KEY || (/^tvly-/.test(e.GOOGLE_CSE_ID || '') ? e.GOOGLE_CSE_ID : '') },
  // Rasm -> haqiqiy GLB model (AI). Kalit faqat serverda saqlanadi.
  // Meshy birinchi provayder: 1-4 ta rasm qabul qiladi, natijani imzolangan URL bilan beradi.
  ai3d: {
    provider: 'meshy',
    maxSourceImages: Math.min(4, Math.max(1, +e.AI3D_MAX_IMAGES || 4)),
    meshy: {
      apiKey: e.MESHY_API_KEY || '',
      baseUrl: (e.MESHY_BASE_URL || 'https://api.meshy.ai').replace(/\/$/, ''),
      // Bo'sh bo'lsa Meshy'ning joriy standart modeli ishlatiladi (kelajakda o'zgarishi mumkin).
      model: e.MESHY_AI_MODEL || '',
      pollMs: Math.max(1000, +e.MESHY_POLL_MS || 5000),
      requestTimeoutMs: Math.max(10_000, +e.MESHY_REQUEST_TIMEOUT_MS || 120_000),
      jobTimeoutMs: Math.max(60_000, +e.MESHY_JOB_TIMEOUT_MS || 20 * 60_000),
      enablePbr: e.MESHY_ENABLE_PBR !== '0',
    },
  },
  payment: {
    mode: e.PAYMENT_MODE === 'live' ? 'live' : 'test', // test: ichki simulyator, live: haqiqiy Payme/Click
    payme: { merchantId: e.PAYME_MERCHANT_ID || '', key: e.PAYME_KEY || '', sandbox: e.PAYME_SANDBOX === '1' },
    click: {
      serviceId: e.CLICK_SERVICE_ID || '', merchantId: e.CLICK_MERCHANT_ID || '',
      merchantUserId: e.CLICK_MERCHANT_USER_ID || '', secretKey: e.CLICK_SECRET_KEY || '',
    },
  },
};
