'use strict';
const { db } = require('./db');

// Yagona manba: sahifa matnlari faqat shu yerda (seed) va bazada saqlanadi.
// Admin panelda tahrirlangan (reviewed=1) sahifalar avtomatik yangilanmaydi.
const SLUGS = ['delivery', 'payment', 'warranty', 'about', 'contacts'];

const META = {
  delivery: { icon: 'truck', sort: 1 },
  payment: { icon: 'card', sort: 2 },
  warranty: { icon: 'shield', sort: 3 },
  about: { icon: 'info', sort: 4 },
  contacts: { icon: 'chat', sort: 5 },
};

const SEED = {
  delivery: {
    uz: ['Yetkazib berish', `Texnoqurilma buyurtmalarini O'zbekistonning barcha hududlariga yetkazib beradi: Toshkentdan Qoraqalpog'istongacha. Har bir buyurtma qadoqlanadi, yo'lga chiqishdan oldin tekshiriladi va kuryerga topshiriladi.

## Yetkazish narxi
- {free_from} so'mdan ortiq buyurtmalarga yetkazish tekin.
- Undan kam buyurtmalarda yetkazish narxi {delivery_fee} so'm bo'lib, savatda va buyurtmani tasdiqlashda ko'rinadi.
- Bir nechta mahsulotni bitta buyurtmada olsangiz, yetkazish narxi umumiy summa bo'yicha bir marta hisoblanadi.

## Yetkazish muddatlari
- Toshkent shahri: odatda 1 ish kuni.
- Viloyat markazlari: 2-3 ish kuni.
- Chekka tumanlar: 3-5 ish kuni.
Aniq muddatni operator buyurtmani tasdiqlashda aytadi. Bayram va dam olish kunlari muddat bir kunga cho'zilishi mumkin.

## Buyurtma qanday yo'lga chiqadi
- Buyurtma qabul qilinadi va to'lov tekshiriladi.
- Operator telefon orqali manzilni tasdiqlaydi.
- Mahsulot qadoqlanadi va kuryerga topshiriladi.
- Kuryer yetib kelganda siz bilan bog'lanadi.

## Qabul qilishda nimalarga e'tibor bering
- Qadoq butunligini va lenta ochilmaganini tekshiring.
- Qurilmani kuryer oldida yoqing va ekranini ko'ring.
- Komplektni (kabel, adapter, hujjatlar) sanab oling.
- Nosozlik sezsangiz, kuryerga ayting va buyurtma raqamini yozib qo'ying.

## Muammo bo'lsa
Buyurtma raqami bilan Aloqa sahifasidagi kanal orqali yozing. Tekshiruv natijasiga ko'ra mahsulot almashtiriladi yoki pul qaytariladi. Yetkazish bo'yicha barcha savollarga ish vaqtida javob beramiz.`],
    ru: ['Доставка', `Texnoqurilma доставляет заказы во все регионы Узбекистана: от Ташкента до Каракалпакстана. Каждый заказ упаковывается, проверяется перед отправкой и передаётся курьеру.

## Стоимость доставки
- При заказе от {free_from} сум доставка бесплатна.
- Если сумма меньше, стоимость доставки ({delivery_fee} сум) видна в корзине и при подтверждении заказа.
- При покупке нескольких товаров в одном заказе доставка считается один раз от общей суммы.

## Сроки доставки
- Город Ташкент: обычно 1 рабочий день.
- Областные центры: 2-3 рабочих дня.
- Отдалённые районы: 3-5 рабочих дней.
Точный срок оператор называет при подтверждении заказа. В праздники и выходные срок может увеличиться на один день.

## Как проходит заказ
- Заказ принимается и оплата проверяется.
- Оператор подтверждает адрес по телефону.
- Товар упаковывается и передаётся курьеру.
- Курьер связывается с вами при прибытии.

## На что обратить внимание при получении
- Проверьте целостность упаковки и отсутствие следов вскрытия.
- Включите устройство при курьере и проверьте экран.
- Пересчитайте комплект (кабель, адаптер, документы).
- Если заметили дефект, сообщите курьеру и запишите номер заказа.

## Если возникла проблема
Напишите нам через страницу «Контакты», указав номер заказа. По результатам проверки товар заменяется или возвращаются деньги. На все вопросы по доставке отвечаем в рабочее время.`],
  },
  payment: {
    uz: ['To\'lov usullari', `Buyurtmani saytda onlayn to'lashingiz mumkin. To'lov Payme yoki Click orqali amalga oshiriladi va tasdiqlangach buyurtma yetkazishga o'tadi.

## To'lov usullari
- Payme: karta yoki Payme hamyon orqali.
- Click: karta yoki Click hamyon orqali.
- Barcha to'lovlar so'mda, QQS va boshqa yashirin to'lovlarsiz.

## To'lov qanday amalga oshadi
- Savatda mahsulot va manzilni tasdiqlaysiz.
- To'lov usulini tanlaysiz.
- To'lov tizimining xavfsiz sahifasiga o'tasiz.
- To'lov tasdiqlangach buyurtma holati yangilanadi.

## Xavfsizlik
To'lov to'lov tizimining o'z sahifasida amalga oshadi. Karta raqami, amal qilish muddati va CVV kodi bizning serverda saqlanmaydi. Sayt faqat tranzaksiya natijasini qabul qiladi.

## To'lov o'tmasa
Buyurtma {ttl} daqiqa ichida to'lanmasa bekor qilinadi va mahsulot qoldig'i qaytariladi. Bunday holatda savatdan qayta buyurtma bering yoki boshqa to'lov usulini tanlang. Hisobingizdan pul yechilgan bo'lsa, lekin buyurtma tasdiqlanmasa, buyurtma raqami bilan bog'laning.

## Promokod va chegirmalar
Promokod savatda qo'llanadi. Chegirma faqat mahsulot summasi uchun hisoblanadi, yetkazish narxi esa qolgan summaga qarab belgilanadi. Har bir promokodning amal qilish muddati va minimal summasi bo'lishi mumkin.

## Yuridik shaxslar uchun
Hisob-faktura va shartnoma bo'yicha xarid qilish uchun oldindan bog'laning. To'lovlar bank o'tkazmasi orqali ham amalga oshirilishi mumkin.`],
    ru: ['Способы оплаты', `Заказ можно оплатить онлайн на сайте. Оплата проходит через Payme или Click, после подтверждения заказ переходит в доставку.

## Способы оплаты
- Payme: картой или через кошелёк Payme.
- Click: картой или через кошелёк Click.
- Все платежи в сумах, без НДС и скрытых комиссий.

## Как проходит оплата
- В корзине подтверждаете товар и адрес.
- Выбираете способ оплаты.
- Переходите на защищённую страницу платёжной системы.
- После подтверждения статус заказа обновляется.

## Безопасность
Оплата проходит на странице платёжной системы. Номер карты, срок действия и CVV-код не хранятся на нашем сервере. Сайт получает только результат транзакции.

## Если оплата не прошла
Если заказ не оплачен в течение {ttl} минут, он отменяется, а товар возвращается в наличие. Оформите заказ из корзины ещё раз или выберите другой способ оплаты. Если деньги списались, а заказ не подтвердился, свяжитесь с нами, указав номер заказа.

## Промокоды и скидки
Промокод применяется в корзине. Скидка считается только от суммы товаров, а стоимость доставки зависит от оставшейся суммы. У каждого промокода может быть срок действия и минимальная сумма.

## Для юридических лиц
Для покупки по счёту и договору свяжитесь с нами заранее. Возможна оплата банковским переводом.`],
  },
  warranty: {
    uz: ['Kafolat va qaytarish', `Har bir qurilma ishlab chiqaruvchining kafolati bilan sotiladi. Kafolat muddati va shartlari qurilma turiga bog'liq; aniq ma'lumot mahsulot qutisidagi hujjatda va buyurtma tasdiqlanganda ko'rsatiladi.

## Kafolat nimani qoplaydi
- Zavod nuqsonlari va ishlab chiqarish xatolari.
- Qurilmaning hujjatlashtirilgan texnik nosozliklari.
- Rasmiy servis markazida tasdiqlangan nosozliklar.

## Kafolat nimani qoplamaydi
- Suv, chang yoki mexanik shikastlanish.
- Noto'g'ri kuchlanish yoki mos kelmaydigan adapter.
- Foydalanuvchi tomonidan ochilgan yoki ta'mirlangan qurilma.
- Tabiiy eskirish (batareya sig'imi, aksessuar yeyilishi).

## Qaytarish va almashtirish
Qurilma qabul qilingan kundan boshlab amaldagi qonunchilikda belgilangan muddatda qaytarilishi yoki almashtirilishi mumkin. Buning uchun buyurtma raqami, qadoq va komplekt saqlangan bo'lishi kerak. Har bir holat alohida ko'rib chiqiladi.

## Nosozlik bo'lsa qanday murojaat qilinadi
- Buyurtma raqamini tayyorlang.
- Nosozlikni qisqa yozib, rasm yoki video ilova qiling.
- Aloqa sahifasidagi kanal orqali murojaat qiling.
- Tekshiruv natijasiga ko'ra ta'mirlash, almashtirish yoki pul qaytarish taklif etiladi.

## Servis va ehtiyot qismlar
Rasmiy servis muddati va manzili mahsulot hujjatida ko'rsatiladi. Kafolat muddati tugagach ham servis xizmatlaridan foydalanishingiz mumkin.`],
    ru: ['Гарантия и возврат', `Каждое устройство продаётся с гарантией производителя. Срок и условия зависят от типа устройства; точная информация указана в документах в коробке и при подтверждении заказа.

## Что покрывает гарантия
- Заводские дефекты и производственные ошибки.
- Документированные технические неисправности устройства.
- Неисправности, подтверждённые официальным сервисным центром.

## Что не покрывает гарантия
- Повреждения водой, пылью или механические повреждения.
- Неправильное напряжение или неподходящий адаптер.
- Устройство, вскрытое или отремонтированное пользователем.
- Естественный износ (ёмкость батареи, износ аксессуаров).

## Возврат и обмен
Устройство можно вернуть или обменять в срок, установленный действующим законодательством, с момента получения. Для этого нужны номер заказа, упаковка и комплект. Каждый случай рассматривается отдельно.

## Как обратиться при неисправности
- Подготовьте номер заказа.
- Кратко опишите неисправность, приложите фото или видео.
- Напишите через страницу «Контакты».
- По результатам проверки предложим ремонт, замену или возврат денег.

## Сервис и запчасти
Срок и адрес официального сервиса указаны в документах товара. Сервисными услугами можно пользоваться и после окончания гарантии.`],
  },
  about: {
    uz: ['Biz haqimizda', `Texnoqurilma — smartfon, audio, aqlli soat, uy qurilmalari va kompyuter aksessuarlari uchun onlayn do'kon. Biz texnikani tanlashni osonlashtirish uchun kerakli qurilmalarni bir joyga yig'amiz.

## Bizning maqsadimiz
Har bir xaridor kerakli qurilmani ortiqcha ovoragarchiliksiz topsin. Buning uchun mahsulot tavsiflarini tushunarli tilda yozamiz, narxlarni yashirmaymiz va buyurtma holatini ochiq ko'rsatamiz.

## Nima taklif qilamiz
- Smartfonlar, planshetlar va aksessuarlar.
- Simsiz va simli audio, aqlli soatlar.
- Uy uchun kuzatuv va smart-home qurilmalari.
- Kompyuter va gaming aksessuarlari.
- O'zbek va rus tilida xizmat.

## Qanday ishlaymiz
- Mahsulotni katalogdan tanlaysiz.
- Savatda manzil va to'lov usulini kiritasiz.
- Buyurtma operator tomonidan tasdiqlanadi.
- Qurilma butun O'zbekiston bo'ylab yetkaziladi.

## Bizning tamoyillar
- Original mahsulot: faqat ishonchli ta'minotchilar bilan ishlaymiz.
- Ochiq narx: yakuniy summa savatda oldindan ko'rinadi.
- Xavfsiz to'lov: karta ma'lumotlari bizda saqlanmaydi.
- Javobgarlik: kafolat va qaytarish shartlari yozma ravishda ko'rsatilgan.

## Hamkorlik
Sotuvchi bo'lish yoki ulgurji xarid bo'yicha taklif bilan Aloqa sahifasi orqali yozing. Hamkorlik shartlari alohida kelishiladi.`],
    ru: ['О нас', `Texnoqurilma — интернет-магазин смартфонов, аудио, умных часов, устройств для дома и компьютерных аксессуаров. Мы собираем нужные устройства в одном месте, чтобы выбор техники был проще.

## Наша цель
Чтобы каждый покупатель находил нужное устройство без лишних сложностей. Поэтому мы пишем понятные описания, не скрываем цены и открыто показываем статус заказа.

## Что мы предлагаем
- Смартфоны, планшеты и аксессуары.
- Беспроводное и проводное аудио, умные часы.
- Камеры и устройства умного дома.
- Компьютерные и игровые аксессуары.
- Обслуживание на узбекском и русском языках.

## Как мы работаем
- Вы выбираете товар в каталоге.
- В корзине указываете адрес и способ оплаты.
- Оператор подтверждает заказ.
- Устройство доставляется по всему Узбекистану.

## Наши принципы
- Оригинальный товар: работаем только с надёжными поставщиками.
- Открытая цена: итоговая сумма видна в корзине заранее.
- Безопасная оплата: данные карты у нас не хранятся.
- Ответственность: условия гарантии и возврата указаны письменно.

## Сотрудничество
Если хотите стать продавцом или купить оптом, напишите через страницу «Контакты». Условия сотрудничества обсуждаются отдельно.`],
  },
  contacts: {
    uz: ['Aloqa', `Savolingiz bor yoki buyurtma holatini bilmoqchimisiz? Bizga qo'ng'iroq qiling yoki Telegramda yozing. Buyurtma bo'yicha murojaat qilganda buyurtma raqamini ayting — bu javobni tezlashtiradi.

## Qanday murojaat qilish mumkin
- Telefon: ish vaqtida qo'ng'iroq qiling.
- Telegram: yozma savol, rasm yoki video yuboring.
- Buyurtma holati: saytdagi buyurtma raqami orqali tekshiriladi.

## Qaysi savollar bilan yozishadi
- Mahsulot xususiyatlari va mosligi.
- Yetkazish muddati va manzili.
- To'lov, promokod va chek.
- Kafolat, almashtirish va qaytarish.
- Sotuvchi bo'lish va ulgurji xarid.

## Javob vaqti
Ish vaqtida odatda 15 daqiqa ichida javob beramiz. Dam olish kunlari va bayramlarda javob kechikishi mumkin. Shoshilinch buyurtma masalasida telefon orqali bog'laning.

## Manzil va ish vaqti
Aniq manzil, telefon va ish vaqti quyida ko'rsatilgan. Ma'lumotlar admin panelda yangilanadi. Agar biror maydon bo'sh bo'lsa, Telegram orqali yozing — javob beramiz.`],
    ru: ['Контакты', `У вас есть вопрос или хотите узнать статус заказа? Позвоните нам или напишите в Telegram. При обращении по заказу укажите его номер — это ускорит ответ.

## Как связаться
- Телефон: звоните в рабочее время.
- Telegram: отправьте вопрос, фото или видео.
- Статус заказа: проверяется по номеру заказа на сайте.

## С какими вопросами обращаются
- Характеристики и совместимость товара.
- Сроки и адрес доставки.
- Оплата, промокод и чек.
- Гарантия, обмен и возврат.
- Сотрудничество и оптовые покупки.

## Время ответа
В рабочее время обычно отвечаем в течение 15 минут. В выходные и праздники ответ может задержаться. По срочным вопросам заказа звоните по телефону.

## Адрес и часы работы
Точный адрес, телефон и часы работы указаны ниже. Данные обновляются в админ-панели. Если какое-то поле пустое, напишите в Telegram — ответим.`],
  },
};

// Sahifaga xos qisqa faktlar, kirish matni va FAQ (bitta joyda).
const DETAILS = {
  delivery: {
    uz: {
      lead: "Buyurtmangiz qayerda bo'lishidan qat'i nazar, qadoqlangan holda yetib boradi. Narx, muddat va qabul qilish qoidalari bir joyda.",
      facts: [['Toshkent', '1 ish kuni'], ['Viloyatlar', '2-5 ish kuni'], ['Bepul yetkazish', "{free_from} so'mdan"]],
      faq: [
        ['Yetkazish narxi qanday hisoblanadi?', "Mahsulotlar summasi {free_from} so'mdan oshsa yetkazish tekin. Aks holda {delivery_fee} so'm qo'shiladi."],
        ['Kuryer kelishidan oldin qo\'ng\'iroq qiladimi?', "Ha. Kuryer manzilga yaqinlashganda telefon orqali bog'lanadi. Telefon raqamingizni to'g'ri kiriting."],
        ['Boshqa shaharga yetkazib berasizmi?', "Ha, butun O'zbekiston bo'ylab yetkazamiz. Viloyat markazlari va chekka tumanlar uchun muddat farq qiladi."],
      ],
    },
    ru: {
      lead: 'Ваш заказ приедет в упаковке независимо от региона. Стоимость, сроки и правила получения — в одном месте.',
      facts: [['Ташкент', '1 рабочий день'], ['Области', '2-5 рабочих дней'], ['Бесплатно', 'от {free_from} сум']],
      faq: [
        ['Как считается стоимость доставки?', 'Если сумма товаров больше {free_from} сум, доставка бесплатна. Иначе добавляется {delivery_fee} сум.'],
        ['Курьер звонит перед приездом?', 'Да. Курьер связывается по телефону, когда приближается к адресу. Укажите номер правильно.'],
        ['Доставляете в другие города?', 'Да, по всему Узбекистану. Срок зависит от областного центра или отдалённого района.'],
      ],
    },
  },
  payment: {
    uz: {
      lead: "Payme yoki Click bilan xavfsiz to'lov. Karta ma'lumotlari bizda saqlanmaydi, summa esa savatda oldindan ko'rinadi.",
      facts: [['Payme', 'Onlayn to\'lov'], ['Click', 'Onlayn to\'lov'], ['Himoya', 'Karta ma\'lumotlari saqlanmaydi']],
      faq: [
        ["To'lov qancha vaqt ichida tasdiqlanadi?", "Odatda bir necha soniya. Tasdiqlangach buyurtma holati avtomatik yangilanadi."],
        ["To'lov o'tmasa nima bo'ladi?", "Buyurtma {ttl} daqiqa ichida bekor qilinadi va mahsulot qoldig'i qaytariladi. Savatdan qayta urinib ko'ring."],
        ['Chekni qayerdan olaman?', "To'lov tasdiqlangach buyurtma raqami bilan chek ma'lumotlarini so'rashingiz mumkin."],
      ],
    },
    ru: {
      lead: 'Безопасная оплата через Payme или Click. Данные карты у нас не хранятся, а итоговая сумма видна заранее.',
      facts: [['Payme', 'Онлайн-оплата'], ['Click', 'Онлайн-оплата'], ['Защита', 'Данные карты не хранятся']],
      faq: [
        ['Как быстро подтверждается оплата?', 'Обычно за несколько секунд. После подтверждения статус заказа обновляется автоматически.'],
        ['Что если оплата не прошла?', 'Заказ отменяется в течение {ttl} минут, товар возвращается в наличие. Попробуйте снова из корзины.'],
        ['Где получить чек?', 'После подтверждения оплаты чек можно запросить, указав номер заказа.'],
      ],
    },
  },
  warranty: {
    uz: {
      lead: "Kafolat shartlari, qaytarish tartibi va servisga murojaat qilish bo'yicha tushunarli qo'llanma.",
      facts: [['Kafolat', 'Ishlab chiqaruvchi bo\'yicha'], ['Almashtirish', 'Qonunchilikka muvofiq'], ['Servis', 'Rasmiy markazlar']],
      faq: [
        ['Kafolat muddati qancha?', "Qurilma turiga qarab farq qiladi. Aniq muddat qutidagi hujjatda va buyurtma tasdiqlanganda ko'rsatiladi."],
        ['Qadoq ochilgan bo\'lsa qaytarish mumkinmi?', "Qonunchilikda belgilangan shartlarga qarab ko'rib chiqiladi. Buyurtma raqami bilan bog'laning."],
        ['Nosozlikni qanday isbotlayman?', "Nosozlikni rasm yoki video bilan ko'rsating. Rasmiy servis tekshiruvi ham talab qilinishi mumkin."],
      ],
    },
    ru: {
      lead: 'Понятная инструкция по гарантии, возврату и обращению в сервис.',
      facts: [['Гарантия', 'По производителю'], ['Обмен', 'По законодательству'], ['Сервис', 'Официальные центры']],
      faq: [
        ['Каков срок гарантии?', 'Зависит от типа устройства. Точный срок указан в документах и при подтверждении заказа.'],
        ['Можно ли вернуть вскрытый товар?', 'Рассматривается по условиям законодательства. Свяжитесь с нами, указав номер заказа.'],
        ['Как подтвердить неисправность?', 'Покажите её на фото или видео. Может потребоваться проверка официального сервиса.'],
      ],
    },
  },
  about: {
    uz: {
      lead: "Texnoqurilma — texnikani tanlashni osonlashtiruvchi onlayn do'kon. Biz mahsulot, narx va yetkazish haqida ochiq gapiramiz.",
      facts: [['2026', 'Ishga tushgan'], ['7', 'Mahsulot kategoriyasi'], ['UZ / RU', 'Xizmat tili']],
      faq: [
        ['Mahsulotlar originalmi?', "Ha, ishonchli ta'minotchilardan olinadi. Kafolat shartlari mahsulot hujjatida ko'rsatilgan."],
        ['Sotuvchi bo\'lish mumkinmi?', "Ha. Aloqa sahifasi orqali yozing, admin hisob ochadi va shartlarni tushuntiradi."],
        ['Qaysi hududlarga yetkazasiz?', "Butun O'zbekiston bo'ylab yetkazamiz."],
      ],
    },
    ru: {
      lead: 'Texnoqurilma — интернет-магазин, который упрощает выбор техники. Мы открыто говорим о товаре, цене и доставке.',
      facts: [['2026', 'Запуск'], ['7', 'Категорий товаров'], ['UZ / RU', 'Языки сервиса']],
      faq: [
        ['Товары оригинальные?', 'Да, от надёжных поставщиков. Условия гарантии указаны в документах товара.'],
        ['Можно стать продавцом?', 'Да. Напишите через страницу «Контакты», администратор создаст аккаунт и объяснит условия.'],
        ['Куда доставляете?', 'По всему Узбекистану.'],
      ],
    },
  },
  contacts: {
    uz: {
      lead: "Buyurtma, mahsulot yoki hamkorlik bo'yicha savolingizga tez javob beramiz. Buyurtma raqamini yozsangiz, tezroq hal qilamiz.",
      facts: [['Javob vaqti', 'Odatda 15 daqiqa'], ['Telegram', 'Yozma murojaat'], ['Telefon', 'Ish vaqtida']],
      faq: [
        ['Buyurtma holatini qanday bilaman?', "Buyurtma raqamini yuboring. Operator holatni tekshirib, aniq ma'lumot beradi."],
        ['Qaytarish uchun nima kerak?', "Buyurtma raqami, qadoq va komplekt. Nosozlik bo'lsa rasm yoki video ham foydali."],
        ['Ulgurji xarid qilasizmi?', "Ha, hajmi va shartlari bo'yicha alohida kelishamiz. Telegram orqali yozing."],
      ],
    },
    ru: {
      lead: 'Быстро ответим на вопросы по заказу, товару или сотрудничеству. Укажите номер заказа — решим быстрее.',
      facts: [['Время ответа', 'Обычно 15 минут'], ['Telegram', 'Письменное обращение'], ['Телефон', 'В рабочее время']],
      faq: [
        ['Как узнать статус заказа?', 'Отправьте номер заказа. Оператор проверит статус и даст точную информацию.'],
        ['Что нужно для возврата?', 'Номер заказа, упаковка и комплект. При неисправности помогут фото или видео.'],
        ['Есть оптовые продажи?', 'Да, объём и условия обсуждаем отдельно. Напишите в Telegram.'],
      ],
    },
  },
};

function seedPages() {
  for (const slug of SLUGS) {
    const s = SEED[slug];
    const exists = db.prepare('SELECT 1 FROM pages WHERE slug=?').get(slug);
    if (!exists) {
      db.prepare('INSERT INTO pages(slug,title_uz,body_uz,title_ru,body_ru,reviewed,updated_at) VALUES(?,?,?,?,?,0,?)')
        .run(slug, s.uz[0], s.uz[1], s.ru[0], s.ru[1], Date.now());
      continue;
    }
    // Faqat admin tegmagan (reviewed=0) sahifalarni yangi uzun matn bilan yangilaymiz.
    db.prepare('UPDATE pages SET title_uz=?,body_uz=?,title_ru=?,body_ru=? WHERE slug=? AND reviewed=0')
      .run(s.uz[0], s.uz[1], s.ru[0], s.ru[1], slug);
  }
}

const shape = (r) => ({ slug: r.slug, title: { uz: r.title_uz, ru: r.title_ru }, body: { uz: r.body_uz, ru: r.body_ru }, reviewed: !!r.reviewed, updatedAt: r.updated_at });
const getPage = (slug) => { const r = db.prepare('SELECT * FROM pages WHERE slug=?').get(slug); return r ? shape(r) : null; };
const listPages = () => SLUGS.map(getPage).filter(Boolean);
const listPageSummaries = () => listPages().map((p) => ({ slug: p.slug, title: p.title, icon: (META[p.slug] || {}).icon || 'info' }));
const pageDetails = (slug, lang) => (DETAILS[slug] || {})[lang === 'ru' ? 'ru' : 'uz'] || null;

module.exports = { SLUGS, META, SEED, seedPages, getPage, listPages, listPageSummaries, pageDetails };
