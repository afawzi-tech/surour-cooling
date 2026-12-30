/* ==========================================================
   خريطة المشاريع واختيار موقع المشروع
   - البلاطات من OpenStreetMap (مجانية بلا مفتاح)، ومكتبة Leaflet محفوظة في vendor/ وتُحمَّل عند الحاجة فقط.
   - لا عمود جديد في القاعدة: الإحداثيات تُقرأ من رابط الخريطة map_url (core.js: latLng).
   - لا تُمرَّر نصوص إلى Leaflet: العناصر تُبنى بـ h() حتى لا يُستعمل innerHTML مع بيانات المستخدم.
   ========================================================== */
(() => {
  'use strict';

  const { h, num, toast } = window.UI;
  const A = window.App;
  const S = A.state;
  const C = window.Core;

  const IRAQ = [33.0, 44.0];
  const KINDS = [['all', 'الكل'], ['active', 'جارية'], ['late', 'متأخرة'], ['new', 'لم تبدأ'], ['done', 'مكتملة']];
  let loading = null, current = null, filter = 'all';

  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (loading) return loading;
    const v = (document.querySelector('script[src^="js/map.js"]')?.getAttribute('src').split('?')[1]) || '';
    const add = (el) => new Promise((resolve, reject) => {
      el.onload = resolve;
      el.onerror = () => { loading = null; el.remove(); reject(new Error('تعذّر تحميل الخريطة')); };
      document.head.appendChild(el);
    });
    // التنسيق قبل بناء الخريطة، وإلا حُسب مقاسها خطأ
    loading = Promise.all([add(Object.assign(h('link', { rel: 'stylesheet' }), { href: 'vendor/leaflet.css?' + v })), add(h('script', { src: 'vendor/leaflet.js?' + v }))]).then(() => window.L);
    return loading;
  }

  // يبني خريطة داخل el بعد أن يصير في الصفحة
  async function make(el, center, zoom) {
    const L = await leaflet();
    if (!el.isConnected) return null;
    const map = L.map(el, { center, zoom });
    // OSM يرفض الطلبات بلا Referer، والصفحة تمنعه افتراضياً: نرسل اسم الموقع فقط
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '© OpenStreetMap' }).addTo(map);
    return { L, map };
  }

  const pin = (L, kind) => L.divIcon({ className: 'map-pin ' + kind, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] });

  const kindOf = (r) => (r.status === 'done' ? 'done' : r.sc.late ? 'late' : r.status === 'not_started' ? 'new' : 'active');

  function popup(r) {
    const p = r.p;
    return h('div', { class: 'map-pop', dir: 'rtl' },
      h('a', { href: '#/project/' + p.id }, h('b', null, p.client)),
      h('span', null, [p.governorate, p.city].filter(Boolean).join(' · ')),
      h('span', null, `الإنجاز ${A.pctText(r.pct)}`),
      h('a', { href: p.map_url, target: '_blank', rel: 'noopener noreferrer' }, 'الاتجاهات في خرائط Google ↗'));
  }

  A.views.map = {
    title: 'خريطة المشاريع', allow: A.isStaff,
    async render() {
      await Promise.all(S.projects.filter(A.isCompound).map((p) => A.loadProject(p.id)));
      const rows = S.projects.map(A.projInfo);
      const placed = [], missing = [];
      rows.forEach((r) => {
        const at = r.p.map_url && C.MAP_URL.test(r.p.map_url) ? C.latLng(r.p.map_url) : null;
        if (at) placed.push({ r, at, kind: kindOf(r) }); else missing.push(r);
      });
      const shown = placed.filter((x) => filter === 'all' || x.kind === filter);
      const box = h('div', { class: 'map-box', role: 'region', 'aria-label': 'خريطة المشاريع' });
      setTimeout(async () => {
        try {
          if (current) { current.remove(); current = null; }
          const m = await make(box, IRAQ, 6);
          if (!m) return;
          current = m.map;
          const marks = shown.map((x) => m.L.marker(x.at, { icon: pin(m.L, x.kind), title: x.r.p.client, alt: x.r.p.client }).bindPopup(popup(x.r)).addTo(m.map));
          if (marks.length) m.map.fitBounds(m.L.featureGroup(marks).getBounds().pad(0.2), { maxZoom: 14 });
        } catch (e) { A.fail(e); }
      }, 0);
      const count = (k) => (k === 'all' ? placed.length : placed.filter((x) => x.kind === k).length);
      return h('div', { class: 'map-page' },
        h('h1', null, 'خريطة المشاريع'),
        h('div', { class: 'sheet-tabs' }, KINDS.map(([k, l]) => h('button', { type: 'button', class: 'sheet-tab' + (k === filter ? ' on' : ''),
          'aria-pressed': String(k === filter), onClick: () => { filter = k; A.render(); } }, h('i', { class: 'map-dot ' + k }), `${l} ${num(count(k))}`))),
        box,
        missing.length ? h('section', { class: 'card' },
          h('h2', null, `مشاريع بلا موقع على الخريطة (${num(missing.length)})`),
          h('p', { class: 'muted small' }, 'افتح "البيانات" وحدّد النقطة على الخريطة. الروابط المختصرة (maps.app.goo.gl) لا تحمل إحداثيات.'),
          h('ul', { class: 'map-missing' }, missing.map((r) => h('li', null, h('a', { href: `#/project/${r.p.id}/settings` }, r.p.client))))) : null);
    }
  };

  // زر "حدّد على الخريطة" داخل نموذج المشروع: الضغط على النقطة يكتب رابطها في الحقل
  function picker(input) {
    const box = h('div', { class: 'map-box pick' });
    const note = h('small', { class: 'muted' });
    let m = null, mark = null;
    const show = (at) => {
      if (!m) return;
      if (mark) mark.setLatLng(at); else mark = m.L.marker(at, { icon: pin(m.L, 'active') }).addTo(m.map);
    };
    const set = (lat, lng) => {
      input.value = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      note.textContent = 'تم تحديد النقطة. احفظ المشروع.';
      show([lat, lng]);
    };
    const open = async () => {
      wrap.classList.remove('is-hidden'); btn.classList.add('is-hidden');
      const at = C.latLng(input.value);
      note.textContent = input.value && !at ? 'الرابط الحالي لا يحمل إحداثيات. اضغط على الخريطة لتحديد النقطة.' : 'اضغط على الخريطة لتحديد الموقع.';
      try {
        m = await make(box, at || IRAQ, at ? 15 : 6);
        if (!m) return;
        if (at) show(at);
        m.map.on('click', (e) => { const p = e.latlng.wrap(); set(p.lat, p.lng); });
      } catch (e) { A.fail(e); }
    };
    const here = () => {
      if (!navigator.geolocation) return toast('المتصفح لا يدعم تحديد الموقع', 'error');
      navigator.geolocation.getCurrentPosition((g) => { set(g.coords.latitude, g.coords.longitude); m?.map.setView([g.coords.latitude, g.coords.longitude], 16); },
        () => toast('لم أستطع معرفة موقعك. اسمح للمتصفح باستعمال الموقع.', 'error'), { enableHighAccuracy: true, timeout: 10000 });
    };
    const btn = h('button', { type: 'button', class: 'btn sm', onClick: open }, '🗺️ حدّد على الخريطة');
    const wrap = h('div', { class: 'stack sm is-hidden' }, box,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onClick: here }, '📍 موقعي الحالي'), note));
    return h('div', { class: 'wide map-picker' }, btn, wrap);
  }

  window.MapView = { picker };
})();
