'use strict';
// Katalogga 1000 ta yangi, o'zaro farqli mahsulot qo'shadi.
// Takror ishga tushirilsa, mavjud gen-* sluglarini o'zgartirmaydi (INSERT OR IGNORE).
// Ishlatish: node scripts/add-products.js

const { db, tx } = require('../lib/db');

const TOTAL = 1000;
const PREFIX = 'gen-';

const GROUPS = {
  phones: {
    icon: 'phone', images: ['/images/p1.jpg'],
    models: ['Samsung Galaxy A16', 'Samsung Galaxy S24', 'Xiaomi Redmi Note 13', 'Xiaomi Poco X6',
      'Apple iPhone 15', 'Realme 12 Pro', 'OPPO A79', 'vivo Y18', 'Honor X7b', 'OnePlus Nord CE4',
      'Google Pixel 8a', 'Tecno Spark 20', 'Infinix Hot 40', 'Nothing Phone 2a'],
    features: [['8/256 GB', '8/256 ГБ'], ['12/256 GB', '12/256 ГБ'], ['8/128 GB', '8/128 ГБ'],
      ['12/512 GB', '12/512 ГБ'], ['6/128 GB', '6/128 ГБ'], ['16/512 GB', '16/512 ГБ']],
    price: [1400000, 125000],
  },
  accessories: {
    icon: 'plug', images: ['/images/p2.jpg', '/images/p5.jpg'],
    models: ['Anker GaN 65W', 'Xiaomi Power Bank 20000', 'Baseus Magnetic 10000', 'Aukey Cables 100W',
      'UGREEN Hub 7-in-1', 'Samsung Fast Charger 25W', 'Apple USB-C Adapter', 'Hoco Stand B8',
      'Vention HDMI 4K', 'PNY Card Reader', 'Green Cell Cable 2m', 'Promate Dock Station'],
    features: [['65 W, 3 port', '65 Вт, 3 порта'], ['20000 mAh, 22.5 W', '20000 мА·ч, 22.5 Вт'],
      ['10000 mAh, MagSafe', '10000 мА·ч, MagSafe'], ['1.5 m, braided', '1,5 м, армированный'],
      ['4K 60 Hz', '4K 60 Гц'], ['Type-C, PD 3.0', 'Type-C, PD 3.0']],
    price: [190000, 18000],
  },
  audio: {
    icon: 'headphones', images: ['/images/p3.jpg'],
    models: ['Xiaomi Redmi Buds 5', 'Sony WH-1000XM5', 'JBL Tune 770NC', 'Huawei FreeBuds 5i',
      'Apple AirPods Pro 2', 'Samsung Galaxy Buds3', 'Marshall Major V', 'Realme Buds Air 6',
      'Skullcandy Crusher', 'Edifier W820NB', 'Soundcore Liberty 4', 'Bose QuietComfort'],
    features: [['TWS, ANC', 'TWS, ANC'], ['Over-ear, Bluetooth 5.3', 'Полноразмерные, Bluetooth 5.3'],
      ['IPX5, 30 soat', 'IPX5, 30 часов'], ['Hi-Res Audio', 'Hi-Res Audio'],
      ['Low latency 45 ms', 'Задержка 45 мс'], ['Wireless charging', 'Беспроводная зарядка']],
    price: [520000, 45000],
  },
  watches: {
    icon: 'watch', images: ['/images/p4.jpg'],
    models: ['Amazfit GTR 4', 'Apple Watch Series 9', 'Samsung Galaxy Watch6', 'Xiaomi Watch S3',
      'Huawei Watch GT 4', 'Garmin Venu 3', 'Realme Watch 5', 'Honor Watch 4',
      'Noise ColorFit Pro', 'TicWatch Pro 5', 'Haylou RS4', 'OnePlus Watch 2'],
    features: [['46 mm, AMOLED', '46 мм, AMOLED'], ['GPS, 14 kun', 'GPS, 14 дней'],
      ['5 ATM, NFC', '5 ATM, NFC'], ['41 mm, LTE', '41 мм, LTE'],
      ['Blood oxygen', 'Кислород в крови'], ['Sport editions', 'Спортивные режимы']],
    price: [790000, 60000],
  },
  smarthome: {
    icon: 'house', images: ['/images/p6.jpg'],
    models: ['TP-Link Tapo C210', 'Xiaomi Smart Camera 4', 'Hikvision Wi-Fi Cam', 'Reolink Argus 3',
      'Ezviz C6N', 'Samsung SmartThings Hub', 'Aqara Sensor Kit', 'Google Nest Mini',
      'Yeelight Smart Lamp', 'Sonoff Smart Plug', 'Ring Video Doorbell', 'Imou Ranger 2'],
    features: [['2K, 360°', '2K, 360°'], ['4MP, night vision', '4Мп, ночное видение'],
      ['Wi-Fi 6, cloud', 'Wi-Fi 6, облако'], ['Battery, solar', 'Батарея, солнечная панель'],
      ['Matter, HomeKit', 'Matter, HomeKit'], ['Motion sensor', 'Датчик движения']],
    price: [430000, 35000],
  },
  pc: {
    icon: 'mouse', images: ['/images/p7.jpg'],
    models: ['Logitech MX Master 3S', 'Logitech M185', 'Razer DeathAdder V3', 'Corsair K70 RGB',
      'Keychron K2 Pro', 'SteelSeries Apex 5', 'LG UltraGear 27"', 'Samsung Odyssey G5',
      'Dell U2723QE', 'HyperX Cloud III', 'Razer BlackWidow', 'ASUS ROG Strix Scope'],
    features: [['Wireless, 8K DPI', 'Беспроводная, 8K DPI'], ['Mechanical, RGB', 'Механическая, RGB'],
      ['27", 165 Hz QHD', '27", 165 Гц QHD'], ['USB-C, 98W', 'USB-C, 98 Вт'],
      ['7.1 surround', '7.1 surround'], ['Low-profile switches', 'Низкопрофильные переключатели']],
    price: [890000, 70000],
  },
  gaming: {
    icon: 'gamepad', images: ['/images/p8.jpg'],
    models: ['Logitech F310', 'Sony DualSense', 'Xbox Elite Series 2', 'Razer Wolverine V2',
      '8BitDo Ultimate', 'Nintendo Switch Pro', 'Thrustmaster T248', 'Logitech G29',
      'Redragon K503', 'HyperX Cloud Stinger', 'Razer Kraken V3', 'GameSir T4 Pro'],
    features: [['Wired, 12 buttons', 'Проводной, 12 кнопок'], ['Haptic feedback', 'Тактильная отдача'],
      ['Hall effect sticks', 'Холловые стики'], ['Racing wheel, 900°', 'Руль, 900°'],
      ['RGB, 7.1', 'RGB, 7.1'], ['Bluetooth, Switch', 'Bluetooth, Switch']],
    price: [950000, 85000],
  },
};

const COLOR_SETS = [
  [{ uz: 'Qora', ru: 'Чёрный' }, { uz: 'Oq', ru: 'Белый' }],
  [{ uz: 'Kulrang', ru: 'Серый' }, { uz: 'Ko‘k', ru: 'Голубой' }],
  [{ uz: 'Qizil', ru: 'Красный' }, { uz: 'Qora', ru: 'Чёрный' }, { uz: 'Oltin', ru: 'Золотой' }],
  [{ uz: 'Yashil', ru: 'Зелёный' }, { uz: 'Oq', ru: 'Белый' }],
  [{ uz: 'Binafsha', ru: 'Фиолетовый' }, { uz: 'Qora', ru: 'Чёрный' }],
  [],
];

const CAT_KEYS = Object.keys(GROUPS);
const rnd = (n) => Math.floor(Math.random() * n);
const pad = (n) => String(n).padStart(4, '0');

function build(i) {
  const cat = CAT_KEYS[i % CAT_KEYS.length];
  const g = GROUPS[cat];
  const model = g.models[Math.floor(i / CAT_KEYS.length) % g.models.length];
  const brand = model.split(' ')[0];
  const fi = Math.floor(i / (CAT_KEYS.length * g.models.length)) % g.features.length;
  const [fuz, fru] = g.features[fi];
  const colors = COLOR_SETS[i % COLOR_SETS.length];
  const colorUz = colors.length ? colors.map(c => c.uz).join(', ') : 'Turli xil';
  const colorRu = colors.length ? colors.map(c => c.ru).join(', ') : 'Различные';
  const code = `NX-${pad(i + 1)}`;
  const [base, step] = g.price;
  const price = base + ((i * step) % 11) * step + (i % 5) * (step / 2);
  const finalPrice = Math.round(price / 1000) * 1000;
  const oldPrice = i % 4 === 0 ? Math.round(finalPrice * 1.15 / 1000) * 1000 : 0;
  const stock = i % 17 === 0 ? 0 : i % 7 === 0 ? 1 + (i % 3) : 4 + (i % 60);
  const pop = 10 + (i * 37) % 90;
  const isNew = i % 6 === 0 ? 1 : 0;
  const image = g.images[i % g.images.length];

  const specsUz = [
    ['Brend', brand], ['Model', model], ['Xususiyat', fuz],
    ['Ranglar', colorUz], ['Kafolat', '12 oy'], ['Yetkazib berish', '24 soat ichida'],
  ];
  const specsRu = [
    ['Бренд', brand], ['Модель', model], ['Характеристика', fru],
    ['Цвета', colorRu], ['Гарантия', '12 месяцев'], ['Доставка', 'в течение 24 часов'],
  ];
  const benefitsUz = [`Asl ${brand} mahsuloti`, fuz, '12 oy rasmiy kafolat va tez yetkazib berish'];
  const benefitsRu = [`Оригинальный товар ${brand}`, fru, '12 месяцев официальной гарантии и быстрая доставка'];

  return {
    slug: `${PREFIX}${pad(i + 1)}`, category: cat, brand, sku: code,
    name_uz: `${model} ${fuz} (${code})`, name_ru: `${model} ${fru} (${code})`,
    short_uz: `${fuz}. ${colorUz} ranglarda mavjud.`,
    short_ru: `${fru}. Доступно в цветах: ${colorRu}.`,
    benefits_uz: JSON.stringify(benefitsUz), benefits_ru: JSON.stringify(benefitsRu),
    specs_uz: JSON.stringify(specsUz), specs_ru: JSON.stringify(specsRu),
    colors: JSON.stringify(colors),
    price: finalPrice, old_price: oldPrice, stock, popularity: pop, is_new: isNew,
    icon: g.icon, image, created_at: Date.now() - i * 60000,
  };
}

const SQL = `INSERT OR IGNORE INTO products(
  slug,category,brand,sku,name_uz,name_ru,short_uz,short_ru,benefits_uz,benefits_ru,
  specs_uz,specs_ru,colors,price,old_price,stock,popularity,is_new,active,hidden,icon,image,created_at
) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?,?,?)`;

const before = db.prepare('SELECT COUNT(*) c FROM products').get().c;
const exists = db.prepare("SELECT COUNT(*) c FROM products WHERE slug LIKE 'gen-%'").get().c;
if (exists >= TOTAL) {
  console.log(`Allaqachon ${exists} ta gen-* mahsulot bor — hech narsa o'zgartirilmadi.`);
  process.exit(0);
}

const insert = db.prepare(SQL);
let added = 0;
tx(() => {
  for (let i = 0; i < TOTAL; i++) {
    const p = build(i);
    const r = insert.run(p.slug, p.category, p.brand, p.sku, p.name_uz, p.name_ru, p.short_uz, p.short_ru,
      p.benefits_uz, p.benefits_ru, p.specs_uz, p.specs_ru, p.colors, p.price, p.old_price, p.stock,
      p.popularity, p.is_new, p.icon, p.image, p.created_at);
    added += r.changes;
  }
});
const after = db.prepare('SELECT COUNT(*) c FROM products').get().c;
console.log(`Qo'shildi: ${added} ta. Jami mahsulot: ${before} -> ${after}.`);
