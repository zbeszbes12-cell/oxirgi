# Texnoqurilma — xavfsizlik qatlami

## Mavjud + yangi himoya

| Himoya | Holat |
|--------|--------|
| SQL Injection | Parameterized queries (`node:sqlite` prepared statements) |
| XSS | HTML escape (`esc` / `escHtml`), CSP `script-src 'self'` |
| CSRF | Origin/Sec-Fetch-Site + double-submit cookie `tq_csrf` + `X-CSRF-Token` |
| Rate limit | API 180/min, login/register cheklovlari |
| Brute force | Login fail hisobi, IP vaqtinchalik ban |
| Parollar | scrypt (salt + timing-safe verify) |
| Session | HttpOnly, SameSite, bitta admin sessiyasi, TTL |
| Upload | Magic-byte (PNG/JPG/WEBP), hajm limiti; GLB/GLTF tekshiruv (tashqi resursli model rad etiladi) |
| Headers | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, COOP/CORP, HSTS (HTTPS) |
| Admin 2FA | TOTP (Google Authenticator), `/api/admin/2fa/*` |
| Logging | `security_events` jadvali |
| Backup | `npm run backup` + server ishga tushganda / har 24 soat |
| Cloudflare | `TRUST_CLOUDFLARE=1` → `CF-Connecting-IP` |

## Admin 2FA yoqish

1. Admin panelga kiring.
2. API orqali (yoki keyinroq UI):
   - `POST /api/admin/2fa/setup` → `secret` va `uri` oling
   - Google Authenticator ga `uri` ni skanerlang
   - `POST /api/admin/2fa/enable` body: `{ "totp": "123456" }`
3. Keyingi login: email + parol, so‘ng 6 xonali kod.

O‘chirish: `POST /api/admin/2fa/disable` + joriy TOTP kod.

## Backup

```bash
npm run backup
# yoki cron: 0 3 * * * cd /path && npm run backup
```

Fayllar: `data/backups/shop-*.db` (oxirgi 7 ta saqlanadi).

## Cloudflare

1. Domenni Cloudflare orqali ulang, WAF / DDoS yoqing.
2. `.env`:
   ```
   TRUST_PROXY=1
   TRUST_CLOUDFLARE=1
   BASE_URL=https://sizning-domen.uz
   ```
3. SSL: Full (strict).

## Muhim

- `.env` ni gitga qo‘ymang.
- `ADMIN_PASSWORD` bo‘sh bo‘lsa, birinchi ishga tushirishda tasodifiy parol konsolda chiqadi.
- Productionda `SEED_DEMO=0`, `PAYMENT_MODE=live` faqat kalitlar tayyor bo‘lganda.
