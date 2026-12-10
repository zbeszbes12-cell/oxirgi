'use strict';
/* 3D / 360° media boshqaruvi — admin va sotuvchi panellari uchun umumiy modul.
 *
 * Har bir mahsulot uchun:
 *   - mavjud model/rasm yozuvlarini ko'rsatish va o'chirish;
 *   - yangi rasm yoki GLB/GLTF model yuklash;
 *   - AI bilan boshqa tomondan olingan rasmlarni qidirish va faqat
 *     litsenziya + ruxsat tasdiqlangandan keyin saqlash.
 *
 * Modul hech qanday soxta 3D yasamaydi. Internetdan topilgan rasm faqat
 * foydalanuvchi huquqni tasdiqlagach serverga ko'chiriladi.
 */
(function () {
  const SLOT_ANGLE = { front: 0, right: 90, back: 180, left: 270, top: 315, bottom: 135, angle: 45 };
  const SLOT_LABEL = {
    front: 'Oldi', right: "O'ng", back: 'Orqa', left: 'Chap',
    top: 'Tepa', bottom: 'Past', angle: 'Burchak',
  };
  const MODE_LABEL = { product: 'Mahsulot', box: 'Qutisi' };
  const KIND_LABEL = { model: '3D model', image: 'Rasm' };
  const LICENSES = [
    ['own', "O'zimizniki (o'z suratimiz)"],
    ['permission', "Ruxsat olingan (brend/egasi)"],
    ['purchase', "Sotib olingan litsenziya"],
    ['cc0', 'CC0 (erkin)'],
    ['cc-by', 'CC BY'],
    ['cc-by-sa', 'CC BY-SA'],
    ['unknown', "Noma'lum — saqlanmaydi"],
  ];
  const ERR = {
    rights_required: 'Avval rasmga egalik huquqini tasdiqlang.',
    license_required: 'Litsenziyani tanlang (noma\'lum litsenziya saqlanmaydi).',
    discovery_expired: "Qidiruv eskirgan. Qaytadan qidiring.",
    bad_model_type: 'Faqat .glb yoki .gltf model yuklash mumkin.',
    bad_file_type: 'Faqat PNG, JPG, WEBP yoki AVIF rasm.',
    external_model_resource: "Model tashqi havolaga ega. Ichki data: URI'li fayl yuklang.",
    model_too_large: "Model hajmi ruxsat etilganidan katta (GLB 24 MB, GLTF 8 MB).",
    bad_model_json: "Model fayli buzilgan yoki noto'g'ri JSON.",
    bad_model_magic: "GLB fayl sarlavhasi noto'g'ri.",
    truncated_model: "Model fayli to'liq emas (yuklash uzilgan).",
    rate_limited: "Juda ko'p so'rov. Bir daqiqadan keyin qayta urinib ko'ring.",
    validation: "Maydonlarni tekshiring.",
    ai3d_not_configured: "AI 3D provayder sozlanmagan. Serverdagi .env fayliga MESHY_API_KEY qo'shing.",
    job_active: "Bu mahsulot uchun generatsiya allaqachon ketmoqda.",
    no_source_images: "Generatsiya uchun mos rasm tanlanmagan yoki fayl topilmadi.",
    confirm_match_required: "Rasmlarda aynan shu mahsulot ko'rsatilganini tasdiqlang.",
    confirm_single_required: "Bitta rasm tanlandi — taxminiy model ekanini tasdiqlang.",
    confirm_unboxed_required: "Faqat asosiy rasm bor — unda quti emas, mahsulotning o'zi ekanini tasdiqlang.",
    provider_credits: "Meshy hisobida kredit yetarli emas.",
    provider_unauthorized: "Meshy API kaliti noto'g'ri yoki muddati tugagan.",
    provider_forbidden: "Meshy so'rovni rad etdi (kontent tekshiruvi yoki reja cheklovi).",
    provider_rate_limited: "Meshy vaqtincha so'rovni chekladi. Birozdan keyin qayta urinib ko'ring.",
    provider_unreachable: "Meshy serveriga ulanib bo'lmadi. Internetni tekshiring.",
    provider_failed: "Meshy modelni yarata olmadi. Boshqa rasmlar bilan qayta urinib ko'ring.",
    provider_timeout: "Generatsiya vaqti tugadi. Qayta urinib ko'ring.",
    provider_bad_request: "Meshy so'rovni qabul qilmadi (rasm formati yoki parametrlar).",
    model_too_large: "Yaratilgan model hajmi ruxsat etilganidan katta. Pastroq sifat bilan urinib ko'ring.",
    missing_model_url: "Meshy model faylini qaytarmadi.",
    download_failed: "Tayyor modelni yuklab olishda xatolik.",
  };
  const msg = (code) => ERR[code] || 'Xatolik yuz berdi. Qayta urinib ko\'ring.';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function readBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        const i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      r.onerror = () => reject(new Error('read_failed'));
      r.readAsDataURL(file);
    });
  }

  const slotOptions = (selected) => Object.keys(SLOT_LABEL)
    .map((s) => `<option value="${s}"${s === selected ? ' selected' : ''}>${SLOT_LABEL[s]} (${SLOT_ANGLE[s]}°)</option>`)
    .join('');

  const licenseOptions = (selected) => `<option value=""${!selected ? ' selected' : ''} disabled>— Litsenziyani tanlang —</option>` + LICENSES
    .map(([v, label]) => `<option value="${v}"${v === (selected || '') ? ' selected' : ''}>${label}</option>`)
    .join('');

  function candidateSlot(view) {
    return ['front', 'back', 'left', 'right', 'top', 'bottom'].includes(view) ? view : 'angle';
  }

  function mount(opts) {
    const { root, productId, api, toast, role = 'admin' } = opts || {};
    if (!root || typeof api !== 'function') return;
    const old = root.querySelector('.mediaadmin');
    if (old) old.remove();

    const box = document.createElement('section');
    box.className = 'mediaadmin panel';
    box.id = 'mediaAdmin';
    box.dataset.pid = String(productId || '');
    root.appendChild(box);

    if (!productId) {
      box.innerHTML = `<h2>3D / 360° ko'rinish</h2>
        <p class="muted">Avval mahsulotni saqlang. So'ng uni qayta tahrirlab, 3D model yoki 360° rasmlarni qo'shishingiz mumkin.</p>`;
      return;
    }

    const base = role === 'seller'
      ? `/api/seller/products/${productId}`
      : `/api/admin/products/${productId}`;
    const uploadBase = role === 'seller' ? '/api/seller' : '/api/admin';
    const state = { list: [], discoveries: {}, busy: false };

    box.innerHTML = `<h2>3D / 360° ko'rinish</h2>
      <p class="muted ma-intro">Mahsulotni har tomondan ko'rsatish uchun haqiqiy GLB/GLTF model yoki turli tomondan olingan tasdiqlangan rasmlar kerak. Tizim bo'sh tomonni o'ylab topmaydi: media bo'lmasa, 360° ko'rinish ko'rsatilmaydi.</p>
      <div id="maSummary" class="ma-summary" aria-live="polite">Yuklanmoqda...</div>
      <div id="maItems" class="ma-items"></div>
      <div class="ma-grid">
        <div class="ma-card">
          <h3>Rasm qo'shish</h3>
          <label class="ma-field">Rejim<select data-ma="addMode"><option value="product">Mahsulot</option><option value="box">Qutisi</option></select></label>
          <label class="ma-field">Tomon<select data-ma="addSlot">${slotOptions('front')}</select></label>
          <label class="ma-field">Burchak, °<input data-ma="addAngle" type="number" min="0" max="359" value="0"></label>
          <label class="ma-field">Rasm fayli (PNG, JPG, WEBP; 4 MB gacha)<input data-ma="addFile" type="file" accept="image/png,image/jpeg,image/webp,image/avif" multiple></label>
          <button class="btn sm" type="button" data-ma-act="addImage">Rasm(lar)ni yuklash</button>
          <p class="muted ma-hint">Bir nechta rasm tanlasangiz, ular 360° bo'ylab teng taqsimlanadi (4 ta rasm: 0°, 90°, 180°, 270°). Bitta rasm uchun tanlangan tomon va burchak ishlatiladi.</p>
        </div>
        <div class="ma-card">
          <h3>3D model (GLB / GLTF)</h3>
          <label class="ma-field">Model fayli<input data-ma="modelFile" type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json"></label>
          <button class="btn sm" type="button" data-ma-act="addModel">Modelni yuklash</button>
          <p class="muted ma-hint">GLB 24 MB gacha, GLTF 8 MB gacha. GLTF ichidagi resurslar data: URI bo'lishi shart — tashqi havolali model xavfsizlik uchun rad etiladi.</p>
        </div>
      </div>
      <div class="ma-card ma-discover">
        <h3>AI bilan boshqa tomonlarni qidirish</h3>
        <p class="muted ma-hint">Mahsulot nomi, brendi va artikulidan foydalanib ochiq manbalardan mos rasmlar qidiriladi. Topilgan rasm <b>faqat ko'rib chiqish uchun</b>: litsenziya va egalik huquqini tasdiqlamaguningizcha serverga saqlanmaydi. Google Images'dan ruxsatsiz nusxa ko'chirilmaydi.</p>
        <div class="row ma-actions">
          <button class="btn ghost sm" type="button" data-ma-act="discover" data-mode="product">Mahsulot rasmlarini qidirish</button>
          <button class="btn ghost sm" type="button" data-ma-act="discover" data-mode="box">Qutisi rasmlarini qidirish</button>
        </div>
        <div id="maDiscoverOut" class="ma-discover-out" aria-live="polite"></div>
      </div>`;

    const q = (sel, r = box) => r.querySelector(sel);
    const summary = q('#maSummary');
    const items = q('#maItems');
    const discoverOut = q('#maDiscoverOut');

    function fail(e) {
      toast(msg(e && e.code), true);
    }

    function setBusy(btn, on, text) {
      if (!btn) return;
      if (on) {
        btn.dataset.label = btn.textContent;
        btn.textContent = text || 'Yuklanmoqda...';
        btn.disabled = true;
      } else {
        if (btn.dataset.label) btn.textContent = btn.dataset.label;
        btn.disabled = false;
      }
    }

    function renderSummary() {
      const models = state.list.filter((m) => m.kind === 'model');
      const images = state.list.filter((m) => m.kind === 'image' && m.verified);
      const productImgs = images.filter((m) => m.mode === 'product');
      const boxImgs = images.filter((m) => m.mode === 'box');
      const frames = productImgs.length + models.length;
      const warn = !models.length && productImgs.length < 2;
      summary.innerHTML = `<span class="pill ${models.length ? 'ok' : ''}">${models.length} model</span>
        <span class="pill ${productImgs.length >= 2 ? 'ok' : ''}">${productImgs.length} mahsulot rasmi</span>
        <span class="pill ${boxImgs.length ? 'ok' : ''}">${boxImgs.length} quti rasmi</span>
        ${warn ? '<span class="pill warn">360° uchun hali kamida 2 ta tomon rasmi yoki model kerak</span>' : '<span class="pill ok">Ko\'rish uchun media yetarli</span>'}
        <span class="muted ma-hint">Jami ${state.list.length} yozuv${frames ? '' : ' — hozircha bo\'sh'}.</span>`;
    }

    function renderItems() {
      if (!state.list.length) {
        items.innerHTML = '<p class="muted">Hali 3D model yoki 360° rasm qo\'shilmagan. Quyidagi bo\'limlardan foydalaning.</p>';
        return;
      }
      items.innerHTML = state.list.map((m) => {
        const isModel = m.kind === 'model';
        const thumb = isModel
          ? '<span class="ma-model">3D</span>'
          : `<img src="${esc(m.url)}" alt="" loading="lazy" decoding="async">`;
        return `<div class="ma-item">
          <div class="ma-thumb">${thumb}</div>
          <div class="ma-meta">
            <div class="ma-title"><b>${KIND_LABEL[m.kind] || m.kind}</b> · ${MODE_LABEL[m.mode] || m.mode}
              <span class="pill ${m.verified ? 'ok' : 'warn'}">${m.verified ? 'Tasdiqlangan' : 'Tasdiqlanmagan'}</span></div>
            <div class="muted ma-sub">${esc(SLOT_LABEL[m.slot] || m.slot)} · ${Number(m.angle) || 0}°${m.source ? ` · ${esc(m.source)}` : ''}${m.license ? ` · ${esc(m.license)}` : ''}</div>
            ${m.attribution ? `<div class="muted ma-sub">${esc(m.attribution)}</div>` : ''}
            <a class="ma-open" href="${esc(m.url)}" target="_blank" rel="noopener">Faylni yangi oynada ochish</a>
          </div>
          <button class="btn danger sm" type="button" data-ma-act="del" data-id="${Number(m.id)}">O'chirish</button>
        </div>`;
      }).join('');
    }

    async function load() {
      try {
        state.list = await api('GET', `${base}/media`);
        renderSummary();
        renderItems();
      } catch (e) {
        summary.textContent = 'Media ro\'yxatini olib bo\'lmadi.';
        fail(e);
      }
    }

    async function addImage(btn) {
      const input = q('[data-ma="addFile"]');
      const files = Array.from(input.files || []);
      if (!files.length) return toast('Rasm fayl(lar)ini tanlang.', true);
      if (files.some((f) => f.size > 4 * 1024 * 1024)) return toast('Har bir rasm 4 MB dan kichik bo\'lishi kerak.', true);
      const mode = q('[data-ma="addMode"]').value === 'box' ? 'box' : 'product';
      const baseSlot = SLOT_LABEL[q('[data-ma="addSlot"]').value] ? q('[data-ma="addSlot"]').value : 'front';
      const baseAngle = Math.max(0, Math.min(359, Number(q('[data-ma="addAngle"]').value) || 0));
      const n = files.length;
      // Bitta rasm — tanlangan tomon/burchak. Bir nechta rasm — 360° bo'ylab
      // teng taqsimlanadi; to'g'ri keladigan burchaklar tanish tomonga bog'lanadi.
      const slotForAngle = (angle) => {
        const hit = Object.keys(SLOT_ANGLE).find((s) => SLOT_ANGLE[s] === angle && s !== 'angle');
        return hit || 'angle';
      };
      const plan = files.map((file, i) => {
        const angle = n === 1 ? baseAngle : ((baseAngle + Math.round((360 * i) / n)) % 360);
        return { file, angle, slot: n === 1 ? baseSlot : slotForAngle(angle) };
      });
      setBusy(btn, true, n > 1 ? `Yuklanmoqda 0/${n}...` : 'Yuklanmoqda...');
      let done = 0;
      try {
        for (const item of plan) {
          const data = await readBase64(item.file);
          const up = await api('POST', `${uploadBase}/upload`, { data });
          await api('POST', `${base}/media`, {
            kind: 'image', mode, slot: item.slot, angle: item.angle, url: up.url,
            source: 'upload', license: 'own', verified: true,
          });
          done++;
          if (n > 1) btn.textContent = `Yuklanmoqda ${done}/${n}...`;
        }
        input.value = '';
        toast(done > 1 ? `${done} ta rasm qo'shildi — 360° ko'rinish tayyor bo'lishi mumkin` : 'Rasm qo\'shildi');
        await load();
      } catch (e) {
        fail(e);
        if (done) await load();
      } finally {
        setBusy(btn, false);
      }
    }

    async function addModel(btn) {
      const file = q('[data-ma="modelFile"]').files[0];
      if (!file) return toast('Model faylini tanlang.', true);
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (!['glb', 'gltf'].includes(ext)) return toast('Faqat .glb yoki .gltf model.', true);
      if (file.size > (ext === 'glb' ? 24 : 8) * 1024 * 1024) return toast('Model hajmi juda katta.', true);
      setBusy(btn, true, 'Tekshirilmoqda...');
      try {
        const data = await readBase64(file);
        const saved = await api('POST', `${uploadBase}/upload-model`, { data });
        await api('POST', `${base}/media`, {
          kind: 'model', mode: 'product', slot: 'front', angle: 0, url: saved.url,
          source: 'upload', license: 'own', verified: true,
        });
        q('[data-ma="modelFile"]').value = '';
        toast('3D model qo\'shildi');
        await load();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(btn, false);
      }
    }

    async function remove(btn) {
      const id = Number(btn.dataset.id);
      if (!id) return;
      if (!confirm('Bu media yozuvini o\'chirasizmi?')) return;
      setBusy(btn, true, '...');
      try {
        await api('DELETE', `${base}/media/${id}`);
        toast('O\'chirildi');
        await load();
      } catch (e) {
        fail(e);
        setBusy(btn, false);
      }
    }

    async function discover(btn) {
      const mode = btn.dataset.mode === 'box' ? 'box' : 'product';
      setBusy(btn, true, 'Qidirilmoqda...');
      discoverOut.innerHTML = '<p class="muted">Ochiq manbalar tekshirilmoqda. Bu bir necha soniya olishi mumkin...</p>';
      try {
        const out = await api('POST', `${base}/media/discover`, { mode, limit: 8 });
        state.discoveries[mode] = out;
        renderDiscovery(mode);
      } catch (e) {
        discoverOut.innerHTML = `<p class="err">${esc(msg(e && e.code))}</p>`;
      } finally {
        setBusy(btn, false);
      }
    }

    function renderDiscovery(mode) {
      const out = state.discoveries[mode];
      if (!out) return;
      const list = Array.isArray(out.candidates) ? out.candidates : [];
      if (!list.length) {
        discoverOut.innerHTML = `<p class="muted">${MODE_LABEL[mode]} uchun mos rasm topilmadi. <b>Hech narsa o'ylab topilmaydi</b> — boshqa nom/brend bilan urinib ko'ring yoki rasmni qo'lda yuklang.</p>`;
        return;
      }
      discoverOut.innerHTML = `<div class="row ma-found"><b>${MODE_LABEL[mode]} uchun ${list.length} nomzod</b><span class="muted">Har biri uchun litsenziya va huquqni belgilang.</span></div>
        <div class="ma-cands">${list.map((c, i) => {
          const slot = candidateSlot(c.view);
          const angle = SLOT_ANGLE[slot] ?? 45;
          return `<div class="ma-cand" data-i="${Number(c.index)}">
            <a href="${esc(c.preview)}" target="_blank" rel="noopener" class="ma-cand-img"><img src="${esc(c.preview)}" alt="" loading="lazy" decoding="async"></a>
            <div class="ma-cand-title" title="${esc(c.title || '')}">${esc(c.title || 'Rasm')}</div>
            <div class="muted ma-sub">${esc(c.source || '')}${c.w && c.h ? ` · ${Number(c.w)}×${Number(c.h)}` : ''}${c.view ? ` · ${esc(c.view)}` : ''}</div>
            ${c.page ? `<a href="${esc(c.page)}" target="_blank" rel="noopener" class="ma-open">Manba sahifasi</a>` : ''}
            <label class="ma-field">Tomon<select data-ma="candSlot">${slotOptions(slot)}</select></label>
            <label class="ma-field">Burchak, °<input data-ma="candAngle" type="number" min="0" max="359" value="${angle}"></label>
            <label class="ma-field">Litsenziya<select data-ma="candLicense">${licenseOptions('')}</select></label>
            <label class="chk ma-rights"><input type="checkbox" data-ma="candRights"> Ushbu rasmni ishlatish huquqim bor</label>
            <button class="btn sm" type="button" data-ma-act="candAdd" data-i="${Number(c.index)}" data-mode="${mode}" data-token="${esc(out.token)}">Qo'shish</button>
          </div>`;
        }).join('')}</div>`;
    }

    async function addCandidate(btn) {
      const card = btn.closest('.ma-cand');
      if (!card) return;
      const license = card.querySelector('[data-ma="candLicense"]').value;
      const rights = card.querySelector('[data-ma="candRights"]').checked;
      const slot = card.querySelector('[data-ma="candSlot"]').value;
      const angle = Math.max(0, Math.min(359, Number(card.querySelector('[data-ma="candAngle"]').value) || 0));
      if (!rights) return toast(ERR.rights_required, true);
      if (!license || license === 'unknown') return toast(ERR.license_required, true);
      setBusy(btn, true, 'Saqlanmoqda...');
      try {
        await api('POST', `${base}/media`, {
          kind: 'image', mode: btn.dataset.mode === 'box' ? 'box' : 'product',
          slot, angle, license, verified: true,
          discoverToken: btn.dataset.token, discoverIndex: Number(btn.dataset.i),
          confirmRights: true,
        });
        card.classList.add('ma-cand--added');
        btn.textContent = 'Qo\'shildi';
        btn.disabled = true;
        toast('Rasm tasdiqlandi va saqlandi');
        await load();
      } catch (e) {
        fail(e);
        setBusy(btn, false);
      }
    }

    box.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-ma-act]');
      if (!btn || !box.contains(btn)) return;
      const act = btn.dataset.maAct;
      if (act === 'addImage') return addImage(btn);
      if (act === 'addModel') return addModel(btn);
      if (act === 'del') return remove(btn);
      if (act === 'discover') return discover(btn);
      if (act === 'candAdd') return addCandidate(btn);
    });

    box.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.matches('[data-ma="addSlot"]')) {
        const input = q('[data-ma="addAngle"]');
        if (input) input.value = SLOT_ANGLE[t.value] ?? 0;
        return;
      }
      if (t.matches('[data-ma="candSlot"]')) {
        const card = t.closest('.ma-cand');
        const input = card && card.querySelector('[data-ma="candAngle"]');
        if (input) input.value = SLOT_ANGLE[t.value] ?? 45;
      }
    });

    load();
  }

  window.MediaAdmin = { mount };
})();
