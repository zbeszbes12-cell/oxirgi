# Texnoqurilma: onlayn do'kon

Node.js 24 + SQLite (`node:sqlite`). Tashqi paketlar yo'q — `npm install` kerak emas.

## Ishga tushirish
```bash
node -v                       # 22.5 yoki yuqori bo'lishi kerak
cp .env.example .env          # kerak bo'lsa to'ldiring
node server.js                # http://localhost:3000
node --disable-warning=ExperimentalWarning --test   # to'liq avtomatik testlar
```
- Do'kon: `/`, admin panel: `/admin`.
- Birinchi ishga tushirishda admin yaratiladi. `ADMIN_PASSWORD` bermasangiz, parol konsolda **bir marta** chiqadi.
- Parolni almashtirish: `npm run create-admin -- email@misol.uz YangiParol123`.
- Demo mahsulotlarni admin paneldan o'chiring (yoki `SEED_DEMO=0` bilan toza boshlang).

## Internetga chiqarish
GitHub faqat kodni saqlaydi; Node.js serverini ishga tushirmaydi. Doimiy havola uchun
Render yoki VPS (Node.js 24 + systemd) kerak. Repoda `render.yaml` va Oracle/VPS uchun
`deploy/oracle-setup.sh` + `deploy/oracle-README.md` tayyor. Muhim: `BASE_URL` ni haqiqiy
domeningizga qo'ying, `data/` papkasini (baza + yuklamalar) doimiy diskda saqlang.

## Rasmlar
- Admin panel > Mahsulotlar > Tahrirlash > Rasm. PNG, JPG, WEBP, 4 MB gacha.
- 3D/360° media: mahsulot formasidagi **3D / 360° ko'rinish** bo'limidan haqiqiy GLB/GLTF model yoki tomondan olingan tasdiqlangan rasmlar qo'shiladi.
- Yoki `public/images/<mahsulot-kodi>.jpg` (masalan `p3.jpg`) qo'ying va serverni qayta ishga tushiring: rasm mahsulotga avtomatik bog'lanadi.
- Demo katalogdagi 8 ta mahsulot rasmi ishlab chiqaruvchilarning rasmiy saytlaridan (Samsung, Anker, Xiaomi, Amazfit, TP-Link, Logitech) olingan va `public/images/p1.jpg` … `p8.jpg` sifatida 800×800 oq fonli JPG qilib saqlangan.
- Bosh sahifadagi katta banner: `public/images/banner-hero-1.png`.
- Rasm bo'lmasa, ikonka ko'rinadi (sayt baribir ishlaydi).
- Barcha mahsulot rasmlarini internetdan avtomatik yangilash (har biriga o'ziga mos, **takrorlanmagan** rasm): `npm run fetch-images`. Sinov uchun `--limit=20`, to'xtagan joydan davom ettirish uchun `--resume`, faqat bitta kategoriya uchun `--category=phones`. Rasmlar `data/uploads/qimg-...` ga saqlanadi va bazadagi `image` maydoniga yoziladi. Manbalar: Yandex Images (asosiy), DuckDuckGo/Bing (zaxira). Sotuvchi o'zi yuklagan rasmlar `--force` berilmaguncha saqlanadi.

## Nima ishlaydi
Katalog, qidiruv, filtrlar, mahsulot sahifasi (ranglar, qoldiq), savat, promokod, bepul yetkazish (summa chegaradan KO'P bo'lsa), buyurtma berish, UZ/RU, admin panel (mahsulot, kategoriya, buyurtma holatlari, promokod, sozlama, rasm yuklash), aloqa formasi, Telegram xabar, Payme va Click merchant endpointlari.

### 3D / 360° ko'rish va media boshqaruvi
Katalogdagi va mahsulot sahifasidagi **360° ko'rish** tugmasi faqat mahsulotda haqiqiy 3D model yoki kamida 2 ta tasdiqlangan tomon rasmi bo'lganda ko'rsatiladi (`has3d`). Media yo'q mahsulotlarda tugma va 360° banner yashiriladi — bo'sh "360°" sahifasi va'da qilinmaydi. Tugma `/product/<slug>/360` sahifasini ochadi. Ko'rsatish tartibi qat'iy va halol:

1. **Haqiqiy 3D model** (`product_media.kind='model'`) — GLB/GLTF fayl Three.js bilan yuklanadi: tortib aylantirish, zoom, avtomatik aylanish, klaviatura va to'liq ekran.
2. **Tasdiqlangan 360° rasmlar** (`kind='image'`) — oldi/o'ng/orqa/chap/tepa/past slotlari va burchaklari bo'yicha halqa. Mavjud bo'lmagan tomon o'ylab topilmaydi: tepa/past faqat aniq slot rasmi bo'lsa ko'rinadi.
3. **Galereya** — kamida bitta rasm bo'lsa, varaqlanadigan foto galereya.
4. **Media yo'q** — sahifa ochiq xabar beradi; soxta 3D model yaratilmaydi.

`Mahsulot` va `Qutisi` rejimlari alohida. Qutisi rejimi mahsulotning do'kon rasmini meros olmaydi — u faqat `Mahsulot` rejimida oxirgi chora sifatida ishlatiladi.

**Media qanday qo'shiladi:** admin yoki sotuvchi mahsulotni tahrirlaganda paydo bo'lgan **3D / 360° ko'rinish** bo'limida:
- rasm yuklash (bitta rasm uchun tomon + burchak). Bir nechta fayl tanlansa, ular 360° bo'ylab teng taqsimlanadi (4 ta rasm: 0°, 90°, 180°, 270°); PNG/JPG/WEBP, har biri 4 MB gacha. Kamida 2 ta turli tomondan rasm yoki GLB model bo'lsagina 360° rejim yoqiladi;
- GLB/GLTF model yuklash (GLB 24 MB, GLTF 8 MB gacha). Tashqi `http(s)`/fayl havolali model xavfsizlik uchun rad etiladi; ichki resurslar `data:` URI bo'lishi kerak;
- **AI bilan qidirish** — mahsulot nomi, brendi va artikuli bo'yicha ochiq manbalardan nomzodlar. Topilgan rasm **faqat ko'rib chiqish uchun**: litsenziya tanlanmaguncha va egalik huquqi tasdiqlanmaguncha serverga saqlanmaydi. Google Images'dan ruxsatsiz nusxa ko'chirilmaydi.

Brauzerga rasmlar `/api/products/<slug>/360/frame/<i>` yoki `/api/products/<slug>/media/<id>` orqali beriladi va faqat `verified=1` yozuvlar ko'rinadi. CSP `script-src 'self'`; GLTF ichidagi `data:` uchun `connect-src 'self' data:` talab qilinadi. AI/Tavily kalitlari ixtiyoriy: `OPENAI_*`, `TAVILY_API_KEY`, `GOOGLE_CSE_KEY`/`GOOGLE_CSE_ID`.

**Cheklov:** rasmdan haqiqiy 3D mesh (fotogrammetriya) yaratish pullik provayder/API kalitini talab qiladi. Tizim buni soxtalashtirmaydi: API `viewer.meshGeneration = "not_configured"` qaytaradi va mavjud model/rasm/galereyadan foydalanadi.

### Ko'p tilli tur bo'yicha qidiruv
Qidiruv brend nomidan qat'i nazar **mahsulot turi** bo'yicha ishlaydi. `sichqoncha`, `mishka`, `mouse`, `мышь` — barchasi bir xil natija beradi: barcha sichqonchalar. Xuddi shunday `klaviatura`/`keyboard`, `naushnik`/`наушники`, `soat`/`часы`, `kamera`/`камера`, `telefon`/`телефон`, `geympad`/`joystick`, `zaryadlovchi`/`charger`, `power bank`/`paverbank`, `kabel`/`cable`, `monitor`/`монитор` va hokazo. Tur aniqlash model nomi bo'yicha ishlaydi (masalan, bir xil `pc` kategoriyasidagi monitor, klaviatura va sichqoncha aralashmaydi), shu sababli har bir tur faqat o'z mahsulotlarini qaytaradi. Ko'p so'zli so'rovlar ham qo'llanadi: `logitech sichqoncha`, `samsung telefon`, `power bank xiaomi`.

### SEO va ommaviy rasm havolalari
- Har bir mahsulot sahifasi (`/product/<slug>`) server tomonda `title`, `description`, `canonical`, Open Graph (`og:image`) va JSON-LD `Product` bilan chiqariladi — rasm havolasi **to'liq (absolute) URL** ko'rinishida, shuning uchun Google va ijtimoiy tarmoqlarda ko'rinadi (`BASE_URL` ni haqiqiy domeningizga qo'ying).
- `/sitemap.xml` barcha mahsulotlar va ularning rasmlarini (`image:loc`) o'z ichiga oladi; `/robots.txt` sitemap'ga havola beradi.
- Rasmlar `/uploads/...` orqali autentifikatsiyasiz ochiladi va mahsulot kartasi/sahifasida to'liq rasmga havola qilib beriladi.

### Aloqa formasi va Telegram
- Forma faqat `/contacts` sahifasida. Maydonlar: telefon, ism, familiya, Telegram username (ixtiyoriy) va xabar (ixtiyoriy).
- Xabar botga borishi uchun `.env` da `TELEGRAM_BOT_TOKEN` va `TELEGRAM_CHAT_ID` ni to'ldiring (`.env.example` ga qarang). Botni chatga qo'shing yoki chat ID ni `getUpdates` orqali oling.
- `POST /api/contact` IP bo'yicha 10 daqiqada 6 ta so'rov bilan cheklangan, `Origin` tekshiriladi va honeypot maydoni bor. Telegram sozlanmagan bo'lsa javob `{ "ok": true, "delivered": false }` bo'ladi.
- Telegram sozlangan, ammo yuborishda xato bo'lsa server `502 delivery_failed` qaytaradi; foydalanuvchi formada qayta urinish haqida xabar oladi.

### Telegram bot orqali buyurtma
Bot shaxsiy chatda to'liq do'kon sifatida ishlaydi (guruhda faqat AI javob beradi):

1. `/start` yoki `/catalog` ni bosing, yoki mahsulot turini yozing: `telefon`, `naushnik`, `Samsung`, `soat` (o'zbekcha, ruscha, ko'plik shakli ham tushuniladi).
2. Bot o'sha turdagi **50 tagacha** mahsulotni raqamlab chiqaradi (eng ommaboplari birinchi). Raqamni bossangiz:
3. **Rasm + ma'lumot** chiqadi: nomi, brend, narx (chegirma bilan), qoldiq, rang tanlash, afzalliklari va xususiyatlari.
4. `🛒 Savatga` yoki `⚡ Hozir buyurtma`. Savatda ➕ ➖ ❌ tugmalari bor.
5. Buyurtma: ism > telefon (tugma bilan yuborish mumkin) > viloyat > manzil > to'lov (kelganda yoki onlayn) > tasdiqlash. Ikkinchi xaridda oldingi ma'lumotlar taklif qilinadi.
6. **Onlayn to'lov botning o'zida** (pastdagi "Botda onlayn to'lov" bo'limiga qarang).

Buyurtma saytdagi bilan bir xil qoidalar bo'yicha yaratiladi (narx va qoldiq serverda tekshiriladi, qoldiq band qilinadi) va adminga Telegram xabari boradi: izohda `🤖 Telegram bot: @username` ko'rinadi. Onlayn to'lovda mijozga to'lov havolasi yuboriladi (`BASE_URL` https bo'lsa tugma sifatida).

- Do'kon qismi OpenAI'ga murojaat qilmaydi, shuning uchun `OPENAI_API_KEY` bo'lmasa ham ishlaydi.
- Ro'yxatdagi mahsulotlar sonini `lib/telegram-shop.js` dagi `MAX_RESULTS` bilan o'zgartirish mumkin (Telegram bitta xabarda 100 tagacha tugmaga ruxsat beradi).
- Savat va kiritilgan ma'lumotlar bot xotirasida saqlanadi: server qayta ishga tushsa, tozalanadi.
- Bot hozircha faqat o'zbekcha. Mijoz kabineti/buyurtma holati bot ichida yo'q.

### Bot tezligi
- Har bir foydalanuvchi alohida "yo'lakda" xizmat ko'rsatiladi: bitta kishining sekin AI so'rovi boshqalarni kutdirmaydi.
- AI javobi alohida yo'lakda: u kutilayotganda tugmalar va katalog darhol ishlaydi.
- Tugma bosilganda Telegram'ga darhol javob qaytariladi (aylanayotgan belgi yo'qoladi).
- Mahsulot rasmi birinchi marta yuklanadi, keyin Telegram `file_id` orqali keshdan yuboriladi.
- AI javobi qisqartirilgan (700 token, 15 soniya limit).

### OpenAI (ChatGPT) AI bot
- Hozirgi sozlama: OpenRouter orqali `openai/gpt-oss-120b` (`.env`: `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`). Tezlik uchun `reasoning: low` va eng tez provayder tanlanadi. Rasmni ko'rish (chek, chatdagi rasm) matn modelida ishlamaydi.
- AI rasm qidirish: nomzodning sarlavhasi/URL'i mahsulot nomi bilan solishtiriladi; boshqa model (A35 ≠ A25) yoki versiya (Pro/Max/Plus) rad etiladi.
- Telegram bot oddiy bildirishnomalardan tashqari savollarga OpenAI AI orqali javob beradi.
- `.env` ga `OPENAI_API_KEY` qo'shing (kalit: https://platform.openai.com/api-keys). Modellar: `gpt-4o-mini` (tez, arzon, standart) va `gpt-4o` (sifatli); admin panel > Sozlamalar'dan almashtiriladi. Ulanishni admin paneldagi OpenAI tekshiruvi (`/api/admin/openai-test`) ko'rsatadi.
- Mahsulot nomiga o'xshamagan matn (savol) AI ga o'tadi. AI standart bo'yicha hamma foydalanuvchi uchun ishlaydi (shaxsiy chatda har qanday xabarga, guruhda esa / buyruq, @eslatma yoki bot xabariga javob bo'lganda). Cheklash uchun `TELEGRAM_AI_CHAT_IDS` ga chat ID larni yozing. Bir nechta chatni vergul bilan yozing; barchasiga ruxsat berish uchun `*` qo'ying.
- Bot `/start`, `/catalog`, `/cart`, `/help`, `/ai <savol>`, `/reset` va `/id` buyruqlarini tushunadi.
- AI javob bera olmasa yoki kalit noto'g'ri bo'lsa, bot do'kon jarayonini to'xtatmaydi: xatolik logga yoziladi va foydalanuvchiga qisqa xabar qaytariladi. `OPENAI_API_KEY` bo'lmasa, bot katalog va buyurtma bilan ishlayveradi, AI javoblari o'chiq bo'ladi.

## Muhim: to'lov haqida
- `PAYMENT_MODE=test` da to'lov **simulyatsiya**: haqiqiy pul yechilmaydi.
- Payme (`POST /api/payments/payme`) va Click (`POST /api/payments/click`) endpointlari protokol bo'yicha yozilgan va testlarda tekshirilgan, lekin **haqiqiy Payme/Click bilan sinalmagan**. Live'ga o'tishdan oldin ularning sandbox muhitida sinang. Merchant shartnomasi sizdan.
- Summa har doim serverda hisoblanadi. Qoldiq buyurtma paytida band qilinadi, 30 daqiqa to'lanmasa bo'shatiladi (sozlanadi).

## Bilgan cheklovlar
- Do'kon (bosh sahifa, katalog, savat) SPA bo'lib qoladi, ma'lumot sahifalari esa serverda alohida HTML bo'lib chiqadi: `/delivery`, `/payment`, `/warranty`, `/about`, `/contacts`.
- Katalog brauzerda filtrlanadi: bir necha yuz mahsulotgacha qulay. Katta assortiment uchun keyingi bosqichda server tomonida sahifalash qo'shiladi.
- Mijoz kabineti, sharhlar, SMS tasdiqlash hozircha yo'q.
- Brauzerdagi savat `localStorage`da, serverda emas.
- Rasm → 3D mesh avtomatik generatsiyasi yo'q: buning uchun pullik tashqi provayder kerak. 3D ko'rinish uchun haqiqiy GLB/GLTF model yoki turli tomondan olingan tasdiqlangan rasmlar yuklanadi.

## Zaxira nusxa
`data/` papkasini (baza + yuklangan rasmlar) muntazam nusxalang. Baza: `data/shop.db` (WAL rejimida `shop.db-wal` ham bor, serverni to'xtatib nusxalash eng xavfsiz).

## Tuzilma
```
server.js        HTTP server, API, statik fayllar, 3D/360 media endpointlari
lib/             baza, buyurtma, to'lov, katalog, Telegram (telegram-shop.js: bot do'koni, telegram-ai.js: polling va AI),
                 view360.js (media manifest/qidiruv), model3d.js (GLB/GLTF tekshiruv), image-search.js
public/          do'kon (index.html, app.js, app.css, i18n/), admin/, seller/,
                 view360.html/css/js (3D ko'rish), media-admin.js (umumiy media UI), vendor/ (lokal Three.js)
test/            avtomatik testlar (model3d, media-api, view360 va boshqalar)
scripts/         create-admin.js, backup-db.js, add-products.js, fetch-product-images.js
```

## Sahifalar

Do'kon qismi (bosh sahifa, katalog, mahsulot, savat, to'lov natijasi) bitta SPA ichida ishlaydi. Ma'lumot sahifalari esa server tomonidan alohida HTML bo'lib chiqariladi va haqiqiy manzillarga ega: `/delivery`, `/payment`, `/warranty`, `/about`, `/contacts`.

- Har bir sahifa UZ/RU, bo'limlar ro'yxati, tez faktlar, FAQ va bog'lanish blokini o'z ichiga oladi. `?lang=uz|ru` bilan tilni almashtirish mumkin.
- Matn faqat bitta joyda — `lib/pages.js` va admin panelning **Sahifalar** bo'limida saqlanadi; mijoz tomonida dublikat yo'q. Dastlabki matn **namuna** ("tekshirilmagan" belgisi bilan): kafolat, qaytarish va yetkazish shartlarini o'zingiz tasdiqlang.
- `/contacts` sahifasida aloqa formasi bor: ism, familiya, telefon, Telegram username va ixtiyoriy xabar. Xabar `POST /api/contact` orqali serverga boradi va `lib/telegram.js` dagi `notify()` bilan Telegram botga yuboriladi. TELEGRAM_BOT_TOKEN/CHAT_ID sozlanmagan bo'lsa forma muvaffaqiyat qaytaradi, lekin xabar faqat konsolga log qilinadi.
- Matn formati: bo'sh qator = abzats, `## ` = sarlavha, `- ` = ro'yxat. `{free_from}`, `{delivery_fee}`, `{ttl}` sozlamalardan avtomatik to'ldiriladi.
- Telefon, Telegram, manzil, ish vaqti: admin **Sozlamalar** bo'limida. Kiritilmaguncha saytda ko'rinmaydi.

## Tez ishga tushirish va manzillar

Windows: `start.bat` ni ikki marta bosing (brauzer o'zi ochiladi). Mac/Linux: `./start.sh`, so'ng http://localhost:3000. Node.js 22.5+ kerak. Admin paroli birinchi ishga tushishda terminalda bir marta ko'rsatiladi.

Asosiy manzillar: `/`, `/catalog`, `/product/<id>`, `/cart`, `/success` (SPA) hamda `/delivery`, `/payment`, `/warranty`, `/about`, `/contacts` (alohida HTML). Qo'shimcha: `/admin`, `/sitemap.xml`, `/robots.txt`. Katalog filtrlari URLda saqlanadi: `cat`, `q`, `min`, `max`, `brand`, `stock`, `sale`, `new`, `sort`, `view`, `page`. Dizayn ranglari: `public/theme.css`.

## Kirish, sotuvchilar va admin nazorati

- Saytga kirishda birinchi forma chiqadi: **Haridor** (kirish yoki ro'yxatdan o'tish) va **Sotuvchi** (faqat kirish).
- Sotuvchilarni faqat admin qo'shadi: `/admin` > **Foydalanuvchilar** > "Yangi sotuvchi qo'shish" (ism, do'kon, telefon, parol).
- Sotuvchi `/seller` panelida o'z mahsulotlarini qo'shadi, tahrirlaydi, rasm yuklaydi va o'z buyurtmalarini ko'radi. Mahsuloti sotilgan buyurtmaning holatini (yangi → tasdiqlangan → yig'ilgan → yo'lda → olib ketish mumkin → yetkazildi) shu yerda o'zi yangilaydi; o'zgarish admin panelda ham darhol ko'rinadi. Buyurtmani bekor qilish faqat admin huquqida.
- Admin hamma foydalanuvchini bloklashi ("Kirishni yopish") yoki ruxsat berishi mumkin. **Sozlamalar** > "Yangi haridor ro'yxatdan o'tganda" ni "Men ruxsat bergunimcha kira olmaydi" qilsangiz, har bir haridorni o'zingiz tasdiqlaysiz.
- Admin **Mahsulotlar** bo'limida barcha sotuvchilarning mahsulotlarini ko'radi va "Yashirish" tugmasi bilan saytdan olib tashlay oladi. Bloklangan sotuvchining mahsulotlari ham ko'rinmaydi.
- Mahsulot rasmlari sotuvchi (yoki admin) tomonidan yuklanadi. Demo katalog rasmlari ishlab chiqaruvchining rasmiy materiallaridan olingan; o'z do'koningizga mahsulot qo'shganda faqat o'zingizga tegishli yoki ruxsat berilgan rasmlardan foydalaning. Rasmlar `/uploads/...` havolasi sifatida saqlanadi, do'konda hamma ko'radi va rasmni bosib to'liq o'lchamda ochish mumkin.

## Demo sotuvchi (test uchun)

Test maqsadida sun'iy sotuvchi hisobi mavjud:

- Telefon: `+998900000001`
- Parol: `Demo1234`
- Do'kon: **Texno Demo**
- Kirish: `/seller` (yoki bosh sahifadagi **Sotuvchi** tabi)
- Hisobga `p3` (Xiaomi Redmi Buds 5) va `p7` (Logitech M185) mahsulotlari biriktirilgan.

Hisob faqat `SEED_DEMO=0` bo'lmaganda va bazada hali yo'q bo'lsa yaratiladi. Uni admin panelidan bloklashingiz yoki o'chirishingiz mumkin; qayta ishga tushirishda qayta yaratilmaydi (telefon band bo'lsa).


### Chekni AI bilan tekshirish
Onlayn to'lovda chek yuklanganda (`OPENAI_API_KEY` bor bo'lsa) OpenAI rasmni o'qiydi: bu to'lov chekimi va summa buyurtmaga mosmi. Natija haridorga ko'rsatiladi va adminga Telegram xabarida yuboriladi. AI faqat maslahat beradi, to'lovni o'zi tasdiqlamaydi yoki to'xtatmaydi. Ilova (Payme/Click...) tanlash ixtiyoriy: chek yuklansa «Buyurtmani tasdiqlash» tugmasi ochiladi.


### Botda onlayn to'lov (karta + chek + OpenAI)
1. Mijoz botda "Onlayn to'lash" ni tanlab buyurtma beradi. Bot **admin paneldagi faol kartani** (raqam, egasi, bank) va aniq summani chatga yuboradi. Karta raqami bosib nusxalanadi. Faol karta yo'q bo'lsa, eski usul ishlaydi: to'lov sahifasi havolasi beriladi.
2. Mijoz summani o'tkazib, **chek rasmini (PNG/JPG/WEBP) yoki PDF'ni** botga yuboradi (5 MB gacha). Server qayta ishga tushsa ham bot mijozning to'lanmagan buyurtmasini bazadan topadi.
3. OpenAI chekni o'qiydi. Natija:
   - **Aniq mos** (to'lov cheki, summa buyurtmadan kam emas, o'tkazma muvaffaqiyatli, ko'rinib tursa karta oxirgi 4 raqami mos): buyurtma darhol "to'langan" bo'ladi, adminga **chek rasmi + buyurtma + AI xulosasi** bilan "✅ Buyurtma tasdiqlandi" xabari boradi.
   - **Chek emas yoki summa kam**: chek rad etiladi, mijozga sabab yoziladi, admin bezovta qilinmaydi.
   - **Ishonchsiz** (OpenAI o'chiq/xato, summa o'qilmadi, o'tkazma muvaffaqiyatsiz ko'rindi, karta mos kelmadi): to'lov **avtomatik tasdiqlanmaydi**. Adminga "🕵️ Chekni qo'lda tekshiring" xabari boradi, admin panelda buyurtma ochilganda **"To'lovni qabul qilish"** tugmasi chiqadi. Chek yuborilgan buyurtma shu vaqt ichida avtomatik bekor qilinmaydi (muddat chek vaqtidan qayta hisoblanadi).
4. Cheklar: bir chatdan 10 daqiqada 6 tagacha chek, buyurtma berish 5 tagacha.

**Ehtiyot bo'ling:** AI soxta (tahrirlangan) skrinshotni ushlay olmasligi mumkin. Katta summalar uchun pul kartaga haqiqatan tushganini bank ilovasida tekshirib turing. Admin xabaridagi chek rasmi shu uchun yuboriladi.


### Botda admin rejimi
Oddiy mijozlar uchun bot o'zgarmagan. **Bot egasi (admin)** shaxsiy chatda oddiy so'z bilan buyruq bersa, bot bajaradi.

**Sozlash:** `.env` da `TELEGRAM_ADMIN_IDS=123456789` (vergul bilan bir nechta). ID ni botga `/id` deb yozib bilasiz. Bo'sh qoldirsangiz va `TELEGRAM_CHAT_ID` shaxsiy chat (musbat son) bo'lsa, shu odam admin bo'ladi. Guruh ID si (manfiy) admin bo'lolmaydi. Admin buyruqlari faqat **shaxsiy chatda** ishlaydi.

**Buyruq misollari** (o'zbekcha, ruscha yoki inglizcha):
- `TQ-123456 ni bekor qil` · `TQ-123456 to'langan` · `TQ-123456 yo'lda` (tasdiqlandi, tayyor, yo'lda, yetkazildi)
- `TQ-123456` (buyurtma ma'lumoti) · `yangi buyurtmalar` · `to'lanmaganlar` · `bugungi hisobot`
- `Samsung A25 narxini 3 200 000 qil` · `p7 omborda 20 ta` · `p7 ga 5 ta qo'sh` · `p3 ni yashir` / `p3 ni ko'rsat`
- `/admin` (yordam) · `/orders` (ochiq buyurtmalar) · `/stats` (hisobot)

**Qanday ishlaydi va nega xavfsiz:**
- OpenAI faqat buyruqni **tushunadi** (qaysi amal, qaysi buyurtma/mahsulot). Bajarishni tekshiriladigan kod qiladi. OpenAI'ga buyurtma va mijoz ma'lumotlari berilmaydi.
- Buyurtma raqami adminning matnida **aynan yozilgan** bo'lishi shart: OpenAI o'ylab topgan raqam bajarilmaydi.
- Raqam aytilmasa (`oxirgi buyurtmani bekor qil`, `Alining buyurtmasini bekor qil`) yoki narx 50% dan ko'p o'zgarsa, bot avval **✅ Ha / ✖ Yo'q** tugmalari bilan tasdiq so'raydi. Tasdiq aynan ko'rsatilgan buyurtmaga tegishli bo'ladi.
- Inkor yoki noaniq buyruq (`bekor qilma`) bajarilmaydi. Holat orqaga qaytmaydi, yetkazilgan buyurtma bekor bo'lmaydi.
- Har bir buyruq `admin_log` jadvaliga yoziladi (kim, nima, natija). `TELEGRAM_CHAT_ID` boshqa chat (guruh) bo'lsa, o'zgarishlar o'sha yerga ham yoziladi.
- Bot orqali buyurtma bergan mijozga bekor qilish, to'lovni tasdiqlash va holat o'zgarishi haqida xabar boradi (sayt mijozlariga emas).
- `OPENAI_API_KEY` bo'lmasa yoki OpenAI xato bersa, buyurtma raqami bilan aniq buyruqlar (bekor, to'langan, holat, ma'lumot) oddiy qoidalar bilan ishlayveradi. Narx, ombor va yashirish uchun OpenAI kerak.
- Admin mijoz sifatida ham xarid qila oladi: `/catalog` yoki buyurtma qadamlari vaqtida matn do'konga tegishli bo'ladi.
- Mijoz bo'lmagan buyruq (`Salom`, mahsulot nomi) oddiy bot (do'kon/AI) javobiga o'tadi.


### Savdogar: AI bilan mahsulot qo'shish
`/seller` > **AI bilan qo'shish**. Savdogar AI bilan chatda gaplashadi (nomi, narxi, soni, ranglari, rasm), AI mahsulot kartasini (UZ + RU) qoralama qilib o'ng tomonda ko'rsatadi.
- Mahsulot bazaga **faqat savdogar "Tasdiqlash va sotuvga chiqarish" ni bosganda** yoziladi. "Formada tahrirlash" qoralamani oddiy formaga ochadi.
- Narx va ombordagi son savdogar aytmaguncha bo'sh qoladi (AI taxmin qilmaydi), shuning uchun tasdiqlab bo'lmaydi. Kategoriya serverda tekshiriladi.
- Rasmni chatga biriktirsa, AI uni ko'radi va rasm mahsulotga biriktiriladi (PNG/JPG/WEBP, 4 MB).
- `POST /api/seller/ai-chat` (10 daqiqada 40 ta so'rov). `OPENAI_API_KEY` bo'lmasa `503 ai_off`: savdogar oddiy formadan foydalanadi.
- **Rasm:** qoralama panelida "Rasm yuklash" (o'z rasmi) yoki **"AI rasm topsin"** tugmasi bor. AI ochiq manbalardan (Bing, Google CSE, Tavily) rasm qidiradi va nomzodning sarlavhasi/modeli mahsulot nomiga mosligini tekshiradi. Boshqa model/versiya (masalan A35 ≠ A25, Pro/Max varianti) va ilmiy/tibbiy bazalar hamda stok-foto saytlari rad etiladi. Mos rasm topilmasa **noto'g'ri rasm qo'yilmaydi** — savdogarga o'zi yuklash taklif qilinadi. Savdogar rasmni ko'rib, tasdiqlasa mahsulot sotuvga chiqadi. `.env` da `GOOGLE_CSE_KEY` va `GOOGLE_CSE_ID` berilsa, Google rasm qidiruvi ham ishlatiladi.
- Xavfsizlik: faqat http(s), ichki tarmoq manzillari yopiq, rasm turi va hajmi (4 MB) tekshiriladi. Internetdan olingan rasm huquqi savdogar zimmasida: panelda shu haqda eslatma bor.
- **Rasm qidirish (ko'pi bilan 10 soniya):** OpenAI (qidiruv so'rovlari uchun), kalitsiz rasm qidiruvi (Bing) va `GOOGLE_CSE_KEY` bo'lsa Google rasm qidiruvi **bir vaqtda** ishlaydi; eng mos rasm tanlanadi. Nomzodning manbasi, turi, hajmi va o'lchami (kamida 250 px) tekshiriladi; sahifa bo'lsa undagi og:image/JSON-LD rasmi olinadi. Vaqt: `lib/web-image.js` dagi `config.budgetMs`. Topilmasa panelda va logda (`[seller-ai-image]`) sababi chiqadi.

### AI chatda rasm: "rasmni AI qo'ysin"
Savdogar AI bilan mahsulot qo'shayotganda AI rasm haqida so'raydi: o'zi yuklaydimi yoki AI topsinmi. Savdogar "rasmni AI qo'ysin" desa, server o'sha zahoti OpenAI + Google/Bing qidiruvi bilan rasm topadi (`lib/web-image.js`) va qoralama yonida ko'rsatadi, rasm manbasi (sayt nomi) bilan. Savdogar ko'rib, mos bo'lsa «Tasdiqlash», bo'lmasa o'zi yuklaydi yoki yana «AI rasm topsin»ni bosadi. Topilmasa sababi chiqadi. Tasdiqlamaguncha mahsulot sotuvga chiqmaydi.

### Savdogar Telegram'i, ombor ogohlantirishi va ta'minotchiga so'rov
- **Username:** admin sotuvchi qo'shganda (`/admin` > Foydalanuvchilar) "Telegram username" maydoni bor. Savdogar uni `/seller` > Mahsulotlarim > "Telegram ogohlantirishlari" blokidan ham kiritishi/almashtirishi mumkin. Maydon ixtiyoriy, lekin usiz ogohlantirish bormaydi.
- **Muhim cheklov:** Telegram bot odamga faqat u botga **/start** bosgandan keyin yoza oladi. Savdogar botga shu username'li akkauntdan /start bossin: bot "Ulandi" deydi, panelda "Bot ulangan" ko'rinadi. Username'ni solishtirish katta-kichik harfga bog'liq emas.
- **Ombor ogohlantirishi:** buyurtmadan keyin mahsulot omborida **5 tadan kam** (`LOW_STOCK` in `lib/restock.js`) qolsa, bot mahsulot egasiga xabar yuboradi (0 bo'lsa "tugadi"). Har bir kamaytiruvchi buyurtmada yuboriladi; qo'lda tahrirlashda yuborilmaydi. Do'konning o'z mahsulotlari uchun yuborilmaydi. Xabar bormasa buyurtma baribir bajariladi.
- **Sotib olish so'rovi:** xabardagi «🛒 Sotib olish» tugmasini faqat mahsulot egasi bosa oladi. Bot ketma-ket so'raydi: (1) ta'minotchi savdogarning Telegram username'i ("unga xabar jo'nataman"), (2) nechta dona, (3) savdogarning o'z username'i (tugma bilan tasdiqlanadi yoki qo'lda yoziladi). Keyin ta'minotchiga xabar boradi: qaysi savdogar (do'kon nomi), nechta mahsulot olmoqchi va "Gaplashish uchun" uning username'i, `@username ga yozish` tugmasi bilan.
- Ta'minotchi botga hali /start bosmagan bo'lsa, so'rov bazada (`restock_requests`) saqlanadi va u /start bosishi bilan yetkaziladi (7 kun). Savdogarga buni bot aytadi.
- Jarayon xotirada (30 daqiqa); `/cancel` yoki ✖ tugmasi bilan bekor qilinadi.
#   s a v d o _ s a y t  
 #   s a v d o _ s a y t  
 #   o x i r g i  
 