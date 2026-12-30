/* ==========================================================
   أوراق المشروع - مطابقة لملف VRF QC Tracker في المعادلات
   لوحة التحكم | متابعة الفلل | سجل الفحوصات | عدم المطابقة | طريقة الاستخدام
   + صفحة الفيلا (مناسبة للجوال في الموقع)
   + استيراد وتصدير Excel (التصدير بالإنجليزية ومعادلات حقيقية كالملف الأصلي)
   ========================================================== */
(() => {
  'use strict';

  const UI = window.UI;
  const { h, clear, toast, confirmBox, num } = UI;
  const A = window.App;
  const S = A.state;
  const X = window.XLSX_LITE;
  const F = A.F;
  const R = { nowCardPart: (...a) => window.Reports?.nowCardPart(...a) || null, stepBadge: (...a) => window.Reports?.stepBadge(...a) || null, stageHistory: (...a) => window.Reports?.stageHistory(...a) || null,
    pendingFor: (...a) => window.Reports?.pendingFor(...a) || null, lastFor: (...a) => window.Reports?.lastFor(...a) || null };
  let W = A.unitWords({});   // كلمات الوحدة (فيلا، شقة، طابق…) للمشروع المفتوح

  const SHEETS = [
    ['dashboard', 'لوحة التحكم', 'Dashboard'],
    ['tracker', 'متابعة الفلل', 'Villa Tracker'],
    ['tests', 'سجل الفحوصات', 'Test Records'],
    ['ncr', 'عدم المطابقة', 'NCR Register'],
    ['guide', 'طريقة الاستخدام', 'How to use']
  ];
  const RES_KEYS = ['pass', 'fail', 'pending', 'na'];
  const SYM = { pass: '✓', fail: '✗', pending: '·', na: '—' };
  const CHECK_AR = { OK: 'مقبول', CHECK: 'راجع' };
  const today = () => new Date().toLocaleDateString('en-CA');   // التاريخ المحلي (بغداد)
  // الرقم التالي = أكبر رقم موجود + 1، حتى لا يتكرر بعد حذف
  const nextNcrNo = (nos) => 'NCR-' + String(nos.reduce((m, x) => Math.max(m, Number(String(x || '').match(/(\d+)\s*$/)?.[1] || 0)), 0) + 1).padStart(3, '0');
  // أرقام ونصوص لاتينية داخل جملة عربية: تبقى بترتيبها ولا تنقلب رموزها (≤ ≥ % والتواريخ)
  const ltr = (t) => h('bdi', { dir: 'ltr' }, String(t));
  // أرقام من لوحة مفاتيح عربية: ٠-٩ و۰-۹ ← 0-9، والفاصلة العشرية ٫ أو , ← .
  // يرجع null للفارغ وNaN لغير الصالح (حتى لا تُحفظ قيمة مرفوضة كفراغ)
  const toNum = (v) => {
    const t = String(v ?? '').trim().replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6F0)
      .replace(/[٫,]/g, '.').replace(/\s+/g, '');
    return t === '' ? null : /^[-+]?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
  };
  const projectOf = (id) => S.projects.find((p) => p.id === id);
  const blank = (v) => v === null || v === undefined || v === '';
  const mobile = () => window.matchMedia('(max-width: 760px)').matches;
  const villaHref = (p, u) => `#/project/${p.id}/villa/${u.id}`;
  const pbar = (v) => h('span', { class: 'pbar' }, h('span', { style: { width: Math.round((v || 0) * 100) + '%' } }));
  const statusChip = (U) => h('span', { class: 'chip st-' + U.replace(/\s/g, '-').toLowerCase() }, A.STATUS_AR[U]);

  // إعادة الرسم عند التبديل بين الجوال والكمبيوتر
  // عند تدوير الهاتف أو تغيير العرض: نعيد الرسم فقط إذا لا توجد كتابة غير محفوظة ولا نافذة مفتوحة
  window.matchMedia('(max-width: 760px)').addEventListener('change', () => {
    if (location.hash.includes('/project/') && !S._dirty && !document.getElementById('dialog').open) A.render();
  });

  /* ---------- صفحة المشروع ---------- */
  A.views.project = {
    title: (r) => projectOf(r.id)?.client || 'المشروع',
    async render(r) {
      const p = projectOf(r.id);
      W = A.unitWords(p || {});
      if (!p) return A.empty('المشروع غير موجود', '', h('a', { href: '#/home', class: 'btn' }, 'المشاريع'));
      if (!A.isCompound(p)) return stagesProject(p, r);
      const d = await A.loadProject(p.id);
      if (r.tab === 'villa') {
        const u = d.units.find((x) => x.id === r.sub);
        return u ? h('div', null, villaPage(p, d, u), bottomNav(p, 'tracker')) : A.empty(`${W.the} غير موجودة`, '', h('a', { href: `#/project/${p.id}/tracker`, class: 'btn' }, `متابعة ${W.theMany}`));
      }
      const tab = SHEETS.some((s) => s[0] === r.tab) ? r.tab : 'dashboard';
      const body = { dashboard: sheetDashboard, tracker: sheetTracker, tests: sheetTests, ncr: sheetNcr, guide: sheetGuide }[tab](p, d);
      return h('div', { class: 'book' },
        h('div', { class: 'book-head' },
          h('div', null, h('a', { href: A.isCompound(p) ? '#/compounds' : '#/projects', class: 'link small back' }, A.isCompound(p) ? '→ المجمّعات السكنية' : '→ كل المشاريع'), h('h1', null, p.client)),
          projectActions(p, d)),
        h('nav', { class: 'sheet-tabs', 'aria-label': 'أوراق المشروع' }, SHEETS.map(([k, ar, en]) =>
          h('a', { href: `#/project/${p.id}/${k}`, class: 'sheet-tab' + (k === tab ? ' on' : ''), title: en, 'aria-current': k === tab ? 'page' : null }, k === 'tracker' ? 'متابعة ' + W.theMany : ar))),
        h('div', { class: 'sheet' }, body),
        tab === 'dashboard' && window.Visits ? window.Visits.projectBox(p) : null,
        bottomNav(p, tab));
    }
  };

  /* ==========================================================
     مراحل العمل: المشروع كله يمرّ بالمراحل الـ14 بالترتيب
     ابدأ ← أكملت ← تبدأ التالية وحدها. التواريخ تُملأ على الخادم.
     ========================================================== */
  const ST_CLS = { not_started: 'ns', in_progress: 'ip', done: 'dn', na: 'na' };
  const daysAgo = (d) => Math.max(0, Math.round((new Date(today()) - new Date(d)) / 86400000));
  const sinceText = (d) => { const n = daysAgo(d); return n === 0 ? 'اليوم' : n === 1 ? 'منذ يوم' : n === 2 ? 'منذ يومين' : n <= 10 ? `منذ ${num(n)} أيام` : `منذ ${num(n)} يوماً`; };

  // قائمة المنفّذين الفعّالين (مع الحالي حتى لو أصبح غير فعّال)
  function crewSelect(cur) {
    const list = S.crews.filter((c) => c.active || c.id === cur);
    const grp = (k, label) => { const xs = list.filter((c) => c.kind === k); return xs.length ? h('optgroup', { label }, xs.map((c) => h('option', { value: c.id, selected: c.id === cur }, c.name + (c.leader ? ` (${c.leader})` : '')))) : null; };
    return h('select', { class: 'crew-sel' }, h('option', { value: '' }, list.length ? 'بدون منفّذ' : 'لا يوجد فنيون أو مقاولون بعد'),
      grp('internal', 'الفنيون'), grp('contractor', 'المقاولون'));
  }

  // منفّذ الوحدة: مربوط بقائمة الفنيين والمقاولين (crew_id)
  const crewName = (u) => A.crewOf(u.crew_id)?.name || '';

  // بطاقة العميل والمواعيد
  function clientCard(p, sp) {
    const sc = A.schedule(p, sp.pct, sp.status);
    const safeMap = p.map_url && A.MAP_URL.test(p.map_url) ? p.map_url : null;
    const items = [
      p.customer_name ? ['العميل', p.customer_name] : null,
      p.tonnage != null ? ['الطنّية', h('span', null, h('span', { dir: 'ltr' }, String(p.tonnage)), ' طن')] : null,
      p.customer_phone ? ['الهاتف', h('a', { href: 'tel:' + p.customer_phone.replace(/[^0-9+]/g, ''), dir: 'ltr' }, p.customer_phone)] : null,
      p.site_address || safeMap ? ['الموقع', h('span', null, p.site_address || '', safeMap ? h('a', { href: safeMap, target: '_blank', rel: 'noopener noreferrer', class: 'map-link' }, 'فتح الخريطة ↗') : null)] : null,
      p.contract_date ? ['تاريخ العقد', h('span', { dir: 'ltr' }, p.contract_date)] : null,
      p.start_date ? ['البدء المخطط', h('span', { dir: 'ltr' }, p.start_date)] : null,
      p.due_date ? ['التسليم', h('span', null, h('span', { dir: 'ltr' }, p.due_date), ' ', h('b', { class: 'due-tag' + (sc.late ? ' late' : sc.behind ? ' behind' : '') }, A.dueText(sc, sp.status)))] : null
    ].filter(Boolean);
    if (!items.length) return A.isStaff() ? h('p', { class: 'client-empty muted small' }, 'لا توجد بيانات عميل أو مواعيد. ', h('a', { href: `#/project/${p.id}/settings` }, 'أضفها من "بيانات المشروع"')) : null;
    return h('details', { class: 'client-card fc' }, h('summary', null, 'تفاصيل العميل والعقد'),
      h('dl', null, items.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));
  }

  async function saveStage(p, key, patch) {
    const row = { project_id: p.id, checkpoint: key, ...patch };
    const r = await S.sb.from('project_stages').upsert(row, { onConflict: 'project_id,checkpoint' }).select().single();
    if (r.error) { A.fail(r.error); return null; }
    (S.stages[p.id] ||= {})[key] = r.data;
    return r.data;
  }

  // رأس المشروع مثل صفحة الحساب: حلقة الإنجاز، الاسم، وأزرار الاتصال والخريطة
  function projectHead(p, sp) {
    const sc = A.schedule(p, sp.pct, sp.status);
    const meta = [A.PTYPES[p.project_type], p.governorate, p.city, p.brand].filter(Boolean).join(' · ');
    const cur = sp.status !== 'done' ? sp.cur : null;
    const crew = cur?.s.crew_id ? A.crewOf(cur.s.crew_id) : null;
    const tel = (x) => 'tel:' + String(x).replace(/[^0-9+]/g, '');
    const safeMap = p.map_url && A.MAP_URL.test(p.map_url) ? p.map_url : null;
    const idle = sp.status === 'in_progress' && sp.last ? daysAgo(sp.last.slice(0, 10)) : 0;
    const fc = A.forecast(p, sp.pct, sp.status);
    const why = [sc.late ? `فات موعد التسليم بـ${A.daysAr(-sc.daysLeft)}` : '', !sc.late && sc.behind ? ['متأخر عن الجدول: أُنجز ', A.pctText(sp.pct), ' والمتوقع ', A.pctText(sc.expected)] : '',
      idle >= 14 && cur ? `المرحلة الحالية "${cur.c.name_ar}" لم تتحرك منذ ${A.daysAr(idle)}` : ''].filter((x) => x && x.length);
    return h('header', { class: 'phead' + (sc.late ? ' bad' : why.length ? ' warn' : '') },
      h('a', { href: '#/projects', class: 'phead-back', 'aria-label': 'رجوع إلى كل المشاريع' }, '→'),
      h('div', { class: 'phead-top' },
        h('span', { class: 'st-ring lg', style: A.ringStyle(sp.pct) }, h('span', { class: 'st-face' }, h('b', null, A.pctText(sp.pct)), h('small', null, `${num(sp.done)} من ${num(sp.total)}`))),
        h('div', { class: 'phead-t' }, h('h1', null, p.client), meta ? h('p', null, meta) : null,
          p.customer_name ? h('p', { class: 'phead-cust' }, 'العميل: ', p.customer_name) : null)),
      why.length ? h('div', { class: 'phead-why', role: 'status' }, why.map((w) => h('p', null, w))) : null,
      fc ? h('p', { class: 'fc-note' + (fc.diff !== null && fc.diff < 0 ? ' late' : fc.diff > 0 ? ' early' : '') },
        A.forecastText(fc) + '.', h('small', null, ` (${fc.actual ? 'من بدء العمل الفعلي' : 'من البدء المخطط'} ${fc.start}: ${A.daysAr(fc.elapsed)} لإنجاز ${A.pctText(sp.pct)})`)) : null,
      h('div', { class: 'phead-acts' },
        crew?.phone ? h('a', { href: tel(crew.phone), class: 'pill-btn' }, '📞 ', crew.name) : null,
        p.customer_phone ? h('a', { href: tel(p.customer_phone), class: 'pill-btn' }, '📞 العميل') : null,
        safeMap ? h('a', { href: safeMap, target: '_blank', rel: 'noopener noreferrer', class: 'pill-btn' }, '🗺️ الموقع') : null,
        p.due_date ? h('span', { class: 'pill-btn due ' + (sc.late ? 'bad' : sc.behind ? 'warn' : '') }, '📅 ', A.dueText(sc, sp.status)) : null));
  }

  function stagesProject(p, r) {
    const TABS = [['stages', 'المراحل'], window.Tasks ? ['tasks', 'المهام'] : null, window.Collab ? ['talk', 'النقاش'] : null,
      window.Collab ? ['files', 'الملفات'] : null, ['settings', 'البيانات']].filter(Boolean);
    const tab = TABS.some(([k]) => k === r.tab) ? r.tab : 'stages';
    const sp = A.stageProgress(p);
    return h('div', { class: 'book stages-book' },
      projectHead(p, sp),
      h('nav', { class: 'seg-tabs', 'aria-label': 'أقسام المشروع' },
        TABS.map(([k, l]) =>
          h('a', { href: `#/project/${p.id}/${k}`, class: k === tab ? 'on' : '', 'aria-current': k === tab ? 'page' : null }, l))),
      h('div', { class: 'sheet' }, tab === 'settings' ? settingsPanel(p, false) : tab === 'tasks' ? window.Tasks.projectPanel(p)
        : tab === 'talk' ? window.Collab.talkPanel(p) : tab === 'files' ? window.Collab.filesPanel(p) : stagesSheet(p)),
      // تفاصيل العميل والعقد مطوية تحت المراحل، حتى تبقى "المرحلة الحالية" أول ما يُرى
      tab === 'stages' && window.Visits ? window.Visits.projectBox(p) : null,
      tab === 'settings' ? null : clientCard(p, sp));
  }

  function stagesSheet(p) {
    const sp = A.stageProgress(p);
    const staff = A.isStaff();
    const total = S.checkpoints.length;
    // ما تغيّر للتوّ (لحركة التأكيد) ثم يُنسى
    const just = S._just && S._just.p === p.id ? S._just : null;
    S._just = null;
    const cur = sp.status === 'done' ? null : sp.cur;
    const nextAfter = (key) => sp.list.find((x) => x.c.position > S.checkpoints.find((c) => c.key === key).position && x.s.status === 'not_started');

    // تراجع: نعيد المراحل كما كانت قبل الضغط (الحالة والتواريخ والمنفّذ)
    const snap = (x) => ({ key: x.c.key, row: { status: x.s.status, start_date: x.s.start_date ?? null, end_date: x.s.end_date ?? null, crew: x.s.crew ?? null, crew_id: x.s.crew_id ?? null, notes: x.s.notes ?? null } });
    const undoWith = (snaps) => ({ label: 'تراجع', run: async () => {
      for (const x of snaps) await saveStage(p, x.key, x.row);
      toast('تم التراجع'); A.render();
    } });

    // إكمال المرحلة الحالية وبدء التالية
    const complete = async (btn) => {
      btn.disabled = true;
      const nx = nextAfter(cur.c.key);
      const before = [snap(cur), ...(nx ? [snap(nx)] : [])];
      const ok = await saveStage(p, cur.c.key, { status: 'done', crew: cur.s.crew ?? null, crew_id: cur.s.crew_id ?? null });
      // المرحلة التالية تحتفظ بمنفّذها إن كانت مسندة مسبقاً، وإلا تأخذ منفّذ الحالية
      if (ok && nx) await saveStage(p, nx.c.key, { status: 'in_progress', crew: nx.s.crew ?? cur.s.crew ?? null, crew_id: nx.s.crew_id ?? cur.s.crew_id ?? null });
      if (ok) {
        toast(nx ? `اكتملت "${cur.c.name_ar}" وبدأت "${nx.c.name_ar}"` : 'اكتملت كل المراحل', 'ok', undoWith(before));
        S._just = { p: p.id, done: cur.c.key, start: nx?.c.key || null, pct: sp.pct };
      }
      A.render();
    };
    const start = async (btn, crew, team) => {
      btn.disabled = true;
      const n = toNum(crew.value);
      if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 500)) { btn.disabled = false; return toast('عدد الكوادر من 0 إلى 500', 'error'); }
      const before = [snap(cur)];
      if (await saveStage(p, cur.c.key, { status: 'in_progress', crew: n, crew_id: team.value || null })) { toast(`بدأت مرحلة "${cur.c.name_ar}"`, 'ok', undoWith(before)); S._just = { p: p.id, done: null, start: cur.c.key, pct: sp.pct }; }
      A.render();
    };

    let panel;
    if (sp.status === 'done') {
      panel = h('section', { class: 'now-card done' }, h('span', { class: 'nc-tag' }, 'اكتمل المشروع'),
        h('h2', null, 'كل المراحل مكتملة'), h('p', null, `انتهت آخر مرحلة ${sp.list.map((x) => x.s.end_date).filter(Boolean).sort().pop() || ''}.`));
    } else if (cur) {
      const ip = cur.s.status === 'in_progress';
      const crew = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, dir: 'ltr', placeholder: '0', value: cur.s.crew ?? '', class: 'crew-in', autocomplete: 'off' });
      // اقتراح منفّذ المرحلة السابقة
      const prevCrew = [...sp.list].reverse().find((x) => x.s.status === 'done' && x.s.crew_id)?.s.crew_id;
      const team = crewSelect(cur.s.crew_id || prevCrew || '');
      const crewName = A.crewOf(cur.s.crew_id)?.name;
      panel = h('section', { class: 'now-card ' + (ip ? 'ip' : 'ns') + (just?.start === cur.c.key ? ' just-start' : '') },
        h('span', { class: 'nc-tag' }, ip ? `المرحلة الحالية · ${num(cur.c.position)} من ${num(total)}` : `المرحلة التالية · ${num(cur.c.position)} من ${num(total)}`),
        h('h2', null, cur.c.name_ar),
        ip ? h('p', null, cur.s.start_date ? ['بدأت ' + sinceText(cur.s.start_date) + ' (', ltr(cur.s.start_date), ')'] : 'جارية', (crewName ? ` · ${crewName}` : '') + (cur.s.crew ? ` · ${num(cur.s.crew)} كادر` : ''))
          : h('p', null, sp.done ? 'المرحلة السابقة اكتملت. ابدأ هذه عندما يبدأ العمل فعلاً.' : 'لم يبدأ العمل في المشروع بعد.'),
        staff ? (ip
          ? h('div', { class: 'nc-actions' },
              h('button', { type: 'button', class: 'btn primary big', onClick: (e) => complete(e.currentTarget) }, '✓ اكتملت هذه المرحلة'),
              h('button', { type: 'button', class: 'btn ghost', onClick: () => stageDialog(p, cur.c) }, 'تعديل التفاصيل'))
          : h('div', { class: 'nc-actions' },
              h('label', { class: 'crew-label' }, 'المنفّذ', team),
              h('label', { class: 'crew-label' }, 'عدد الكوادر', crew),
              h('button', { type: 'button', class: 'btn primary big', onClick: (e) => start(e.currentTarget, crew, team) }, '▶ ابدأ المرحلة'),
              h('button', { type: 'button', class: 'btn ghost', onClick: async () => {
                if (!await confirmBox({ title: 'لا تنطبق؟', body: `ستُستثنى مرحلة "${cur.c.name_ar}" من حساب إنجاز المشروع. يمكنك إرجاعها من قائمة المراحل.`, okText: 'نعم، لا تنطبق' })) return;
                const before = [snap(cur)];
                if (await saveStage(p, cur.c.key, { status: 'na' })) toast(`"${cur.c.name_ar}" لا تنطبق`, 'ok', undoWith(before));
                A.render();
              } }, 'لا تنطبق على هذا المشروع')))
          : (R.nowCardPart(p, cur.c.key, cur.s.status) || h('p', { class: 'muted small' },
              S.profile?.crew_id ? 'هذه المرحلة غير مسندة لك. تحديثها للمدير والمشرف.' : 'تحديث المراحل للمدير والمشرف.')),
        staff ? R.nowCardPart(p, cur.c.key, cur.s.status) : null,
        ip && nextAfter(cur.c.key) ? h('p', { class: 'nc-next' }, `بعدها: ${nextAfter(cur.c.key).c.name_ar}`) : null);
      // بعد بدء/إكمال مرحلة يُقفل الزر الجديد لحظة، حتى لا تُكمل الضغطة المزدوجة المرحلة التالية بالخطأ
      if (just) panel.querySelectorAll('.nc-actions .btn').forEach((b) => { b.disabled = true; setTimeout(() => { b.disabled = false; }, 900); });
    }

    const steps = h('ol', { class: 'steps' }, sp.list.map(({ c, s }) => {
      const isCur = cur && cur.c.key === c.key;
      const dates = s.status === 'done' ? [ltr(s.start_date || '…'), ' ← ', ltr(s.end_date)] : s.status === 'in_progress' ? ['منذ ', ltr(s.start_date)] : null;
      const inner = [
        h('span', { class: 'sp-dot' }, s.status === 'done' ? '✓' : s.status === 'na' ? '—' : num(c.position)),
        h('span', { class: 'sp-body' }, h('b', null, c.name_ar),
          h('small', null, (() => {
            const parts = [dates, A.crewOf(s.crew_id)?.name, s.crew ? `${num(s.crew)} كادر` : '', s.notes ? '📝 ' + s.notes : ''].filter((x) => x && (!Array.isArray(x) || x.length));
            return parts.length ? parts.flatMap((x, i) => (i ? [' · ', x] : [x])) : ' ';
          })())),
        h('span', { class: 'sp-tags' }, R.stepBadge(p, c.key), h('span', { class: 'chip sp-st ' + ST_CLS[s.status] }, A.STAGE_AR[s.status]))
      ];
      return h('li', { class: `step ${ST_CLS[s.status]}${isCur ? ' cur' : ''}${just?.done === c.key ? ' just-done' : ''}${just?.start === c.key ? ' just-start' : ''}` },
        staff ? h('button', { type: 'button', class: 'sp-row', onClick: () => stageDialog(p, c), 'aria-label': `${c.name_ar}: ${A.STAGE_AR[s.status]}. تعديل` }, inner) : h('div', { class: 'sp-row' }, inner));
    }));

    return h('div', { class: 'stages' },
      h('section', { class: 'prog-head' },
        h('div', { class: 'ph-pct' }, just && just.pct !== sp.pct ? slidePct(just.pct, sp.pct) : h('strong', null, A.pctText(sp.pct)), h('span', null, 'إنجاز المشروع')),
        h('div', { class: 'ph-bar' }, stageStrip(p, sp, just, staff),
          h('p', null, `${num(sp.done)} من ${num(sp.total)} مراحل مكتملة` + (sp.total < total ? ` (${num(total - sp.total)} لا تنطبق)` : '')))),
      panel || null,
      h('section', { class: 'steps-wrap' },
        h('div', { class: 'row between' }, h('h2', null, 'كل المراحل'),
          staff ? h('button', { type: 'button', class: 'btn sm', onClick: () => assignDialog(p) }, 'إسناد مراحل لمنفّذ') : null),
        staff ? h('p', { class: 'muted small' }, 'اضغط أي مرحلة لتعديل حالتها أو تواريخها أو المنفّذ أو عدد الكوادر أو الملاحظات.') : null, steps));
  }

  /* شريط المراحل: لكل مرحلة اسمها وحصتها من المشروع.
     برتقالي = تقرير فني بانتظار المراجعة. أحمر = آخر تقرير عليها مرفوض، أو جارية والمشروع فات موعد تسليمه. */
  function stageFlag(p, x) {
    const { c, s } = x;
    if (s.status === 'done' || s.status === 'na') return '';
    if (R.pendingFor(p, c.key)) return 'review';
    const last = R.lastFor(p, c.key);
    if (last && last.status === 'rejected') return 'problem';
    if (s.status === 'in_progress' && p.due_date && p.due_date < window.Core.todayStr()) return 'problem';
    return '';
  }
  function stageStrip(p, sp, just, staff) {
    const share = sp.total ? 1 / sp.total : 0;
    const FLAG_AR = { review: 'تحتاج مراجعة', problem: 'فيها مشكلة' };
    let any = false;
    const items = sp.list.map((x, i) => {
      const { c, s } = x;
      const flag = stageFlag(p, x);
      if (flag) any = true;
      const label = `${c.name_ar}: ${A.STAGE_AR[s.status]}` + (flag ? ` (${FLAG_AR[flag]})` : '');
      const inner = [h('i', { class: 'ss-fill', 'aria-hidden': 'true' }),
        h('span', { class: 'ss-name' }, c.name_ar),
        h('span', { class: 'ss-pct' }, s.status === 'na' ? 'لا تنطبق' : A.pctText(share))];
      const cls = `ss-seg ${ST_CLS[s.status]}${flag ? ' ' + flag : ''}${just?.done === c.key ? ' just' : ''}`;
      return h('li', { style: { '--i': String(i) } }, staff
        ? h('button', { type: 'button', class: cls, title: label, 'aria-label': label + '. تعديل', onClick: () => stageDialog(p, c) }, inner)
        : h('div', { class: cls, title: label, role: 'img', 'aria-label': label }, inner));
    });
    return h('div', { class: 'ss-wrap' },
      h('ol', { class: 'stage-strip', 'aria-label': 'مراحل المشروع' }, items),
      any ? h('p', { class: 'ss-legend' }, h('span', null, h('span', { class: 'ss-key review' }), ' تحتاج مراجعة'), h('span', null, h('span', { class: 'ss-key problem' }), ' فيها مشكلة (تقرير مرفوض أو فات موعد التسليم)')) : null);
  }

  // إسناد عدة مراحل (أو المشروع كله) لفني أو مقاول بضغطة
  function assignDialog(p) {
    const sp = A.stageProgress(p);
    const open = sp.list.filter(({ s }) => s.status !== 'done' && s.status !== 'na');
    if (!open.length) return toast('كل المراحل مكتملة أو لا تنطبق', 'error');
    // لا اختيار افتراضي: "إسناد" معطّل حتى يُختار منفّذ، فلا يُمسح الإسناد بالخطأ
    const team = crewSelect('');
    team.firstChild.textContent = 'اختر الفني أو المقاول…';
    team.firstChild.disabled = true; team.value = '';
    // افتراضياً تُحدَّد المراحل التي لا منفّذ لها فقط (وإن لم توجد، كلها)
    const unassigned = open.filter(({ s }) => !s.crew_id).length;
    const boxes = open.map(({ c, s }) => h('label', { class: 'check as-row' }, h('input', { type: 'checkbox', value: c.key, checked: unassigned ? !s.crew_id : true, onChange: () => sync() }),
      ` ${num(c.position)}. ${c.name_ar}`, h('small', { class: 'muted' }, s.crew_id ? ' (الحالي: ' + (A.crewOf(s.crew_id)?.name || '—') + ')' : ' (بدون منفّذ)')));
    const picked = () => boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    const all = (v) => { boxes.forEach((b) => { b.querySelector('input').checked = v; }); sync(); };
    const save = async (crewId) => {
      const keys = picked();
      if (!keys.length) { toast('اختر مرحلة واحدة على الأقل', 'error'); return false; }
      // نرسل الحالة الحالية مع المنفّذ حتى لا تتغيّر حالة أي مرحلة
      const rows = keys.map((k) => ({ project_id: p.id, checkpoint: k, status: A.stageOf(p, k).status, crew_id: crewId }));
      const r = await S.sb.from('project_stages').upsert(rows, { onConflict: 'project_id,checkpoint' }).select();
      if (r.error) { A.fail(r.error); return false; }
      r.data.forEach((x) => { (S.stages[p.id] ||= {})[x.checkpoint] = x; });
      toast(crewId ? `أُسندت ${A.cntAr(keys.length, 'مرحلة واحدة', 'مرحلتان', 'مراحل', 'مرحلة')} إلى ${A.crewOf(crewId)?.name}` : `أُزيل إسناد ${A.cntAr(keys.length, 'مرحلة واحدة', 'مرحلتين', 'مراحل', 'مرحلة')}`);
      A.render();
    };
    A.modal('إسناد المراحل لفني أو مقاول', h('div', { class: 'stack sm' },
      A.field('المنفّذ', team),
      h('div', { class: 'row' }, h('b', null, 'المراحل'), h('button', { type: 'button', class: 'btn sm', onClick: () => all(true) }, 'تحديد الكل'), h('button', { type: 'button', class: 'btn sm', onClick: () => all(false) }, 'بدون تحديد')),
      h('div', { class: 'as-list' }, boxes)),
    [{ label: 'إزالة الإسناد من المحدد', cls: 'ghost danger-text', run: async () => {
      if (!picked().length) { toast('اختر مرحلة واحدة على الأقل', 'error'); return false; }
      if (!await confirmBox({ title: 'إزالة الإسناد', body: `ستصبح ${A.cntAr(picked().length, 'مرحلة واحدة', 'مرحلتان', 'مراحل', 'مرحلة')} بدون منفّذ.`, okText: 'إزالة الإسناد', danger: true })) return false;
      return save(null);
    } },
    { label: 'إسناد', cls: 'primary', run: () => (team.value ? save(team.value) : (toast('اختر الفني أو المقاول أولاً', 'error'), false)) }]);
    const dlg = document.getElementById('dialog');
    const mainBtn = dlg.querySelector('.btn.primary');
    function sync() {
      const n = picked().length, c = A.crewOf(team.value);
      mainBtn.disabled = !c || !n;
      mainBtn.textContent = c && n ? `إسناد ${A.cntAr(n, 'مرحلة واحدة', 'مرحلتين', 'مراحل', 'مرحلة')} إلى ${c.name}` : 'إسناد';
    }
    team.addEventListener('change', sync);
    sync();
  }

  // نسبة الإنجاز تنتقل من قيمتها السابقة إلى الجديدة بعد إكمال مرحلة
  function slidePct(from, to) {
    const el = h('strong', null, A.pctText(to));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return el;
    el.textContent = A.pctText(from);
    const t0 = performance.now(), D = 450;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
      el.textContent = A.pctText(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return el;
  }

  // نافذة تعديل مرحلة
  function stageDialog(p, c) {
    const s = A.stageOf(p, c.key);
    let status = s.status;
    const seg = h('div', { class: 'seg4 st4', role: 'radiogroup', 'aria-label': 'الحالة' }, ['not_started', 'in_progress', 'done', 'na'].map((k) =>
      h('button', { type: 'button', role: 'radio', class: 'st-' + ST_CLS[k] + (k === status ? ' on' : ''), 'aria-checked': String(k === status), onClick: (e) => {
        status = k;
        seg.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); });
        e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true');
      } }, A.STAGE_AR[k])));
    const sd = h('input', { type: 'date', value: s.start_date || '', dir: 'ltr' });
    const ed = h('input', { type: 'date', value: s.end_date || '', dir: 'ltr' });
    const crew = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, dir: 'ltr', value: s.crew ?? '', autocomplete: 'off' });
    const team = crewSelect(s.crew_id || '');
    const notes = h('textarea', { rows: 3, maxlength: 2000 }, s.notes || '');
    A.modal(`${num(c.position)}. ${c.name_ar}`, h('div', { class: 'stack sm' }, seg,
      h('div', { class: 'form-grid' }, A.field('تاريخ البدء', sd, { hint: 'يُملأ تلقائياً عند "جارية"' }), A.field('تاريخ الانتهاء', ed, { hint: 'يُملأ تلقائياً عند "مكتملة"' }),
        A.field('المنفّذ (فني أو مقاول)', team), A.field('عدد الكوادر', crew), A.field('ملاحظات', notes, { wide: true }), R.stageHistory(p, c.key))),
    [{ label: 'حفظ', cls: 'primary', run: async () => {
      const n = toNum(crew.value);
      if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 500)) { toast('عدد الكوادر من 0 إلى 500', 'error'); return false; }
      if (sd.value && ed.value && ed.value < sd.value) { toast('تاريخ الانتهاء قبل تاريخ البدء', 'error'); return false; }
      const ok = await saveStage(p, c.key, { status, start_date: sd.value || null, end_date: ed.value || null, crew: n, crew_id: team.value || null, notes: notes.value.trim() || null });
      if (!ok) return false;
      toast('تم الحفظ'); A.render();
    } }]);
  }

  // بيانات المشروع وحذفه
  function settingsPanel(p) {
    if (!A.isStaff()) return h('p', { class: 'muted' }, 'تعديل بيانات المشروع للمدير والمشرف.');
    const pf = A.projectFields(p);
    const del = async () => {
      if (!await confirmBox({ title: 'حذف المشروع', body: `سيُحذف "${p.client}" مع كل مراحله وبياناته نهائياً.`, okText: 'حذف نهائي', danger: true })) return;
      const r = await S.sb.from('projects').delete().eq('id', p.id).select('id');
      if (r.error || !r.data?.length) return A.fail(r.error || 'permission denied');
      S.projects = S.projects.filter((x) => x.id !== p.id); delete S.data[p.id]; delete S.stages[p.id];
      S._stayHome = true; A.go('home');
    };
    return h('section', { class: 'panel stack sm' }, h('h3', null, 'بيانات المشروع'), pf.grid,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary sm', onClick: async () => {
        const v = pf.values();
        if (pf.invalid()) return toast(pf.invalid(), 'error');
        const r = await S.sb.from('projects').update(v).eq('id', p.id).select().maybeSingle();
        if (r.error || !r.data) return A.fail(r.error || 'permission denied');
        Object.assign(p, r.data); toast('تم حفظ بيانات المشروع'); A.render();
      } }, 'حفظ بيانات المشروع')),
      A.isAdmin() ? h('div', { class: 'danger-zone' }, h('b', null, 'منطقة الخطر'), h('p', { class: 'muted small' }, 'حذف المشروع يحذف مراحله وكل بياناته نهائياً، ولا يمكن التراجع.'), h('button', { type: 'button', class: 'btn danger-outline sm', onClick: del }, 'حذف المشروع')) : null);
  }

  // أزرار المشروع: صف على الكمبيوتر، وقائمة "المزيد" على الجوال
  function projectActions(p, d) {
    const items = [
      ['تقرير اليوم', () => dailyReport(p, d), A.isStaff()],
      [`+ ${W.many}`, () => addVillas(p, d), A.isStaff()],
      ['↻ تحديث', async () => { try { await A.loadProject(p.id, true); A.render(); toast('تم التحديث'); } catch (e) { A.fail(e); } }, true],
      ['استيراد Excel', () => importDialog(p), A.isStaff()],
      ['تصدير Excel', () => exportExcel(p, d), true]
    ].filter((x) => x[2]);
    if (!mobile()) return h('div', { class: 'row' }, items.map(([l, fn]) => h('button', { type: 'button', class: 'btn sm', onClick: fn }, l)));
    const menu = h('details', { class: 'more' }, h('summary', { 'aria-label': 'المزيد' }, '⋯'),
      h('div', { class: 'more-list' }, items.map(([l, fn]) => h('button', { type: 'button', onClick: () => { menu.open = false; fn(); } }, l))));
    return menu;
  }

  // شريط سفلي ثابت على الجوال
  function bottomNav(p, active) {
    // أيقونات مرسومة بخطوط بسيطة بنفس السماكة
    const P = {
      dashboard: ['M3 3h7v7H3z', 'M14 3h7v4h-7z', 'M14 11h7v10h-7z', 'M3 14h7v7H3z'],
      tracker: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
      tests: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 13l4-4', 'M12 2v3'],
      ncr: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18v.5'],
      guide: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7', 'M12 17v.5']
    };
    const icon = (k) => {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'bn-svg');
      P[k].forEach((d) => { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); svg.appendChild(path); });
      return svg;
    };
    const short = { dashboard: 'الملخّص', tracker: `${W.theMany}`, tests: 'الفحوصات', ncr: 'المخالفات', guide: 'المساعدة' };
    const d = S.data[p.id];
    const open = d ? d.ncrs.filter((n) => n.status === 'open').length : 0;
    return h('nav', { class: 'bottom-nav', 'aria-label': 'التنقل' }, SHEETS.map(([k, ar]) =>
      h('a', { href: `#/project/${p.id}/${k}`, class: k === active ? 'on' : '', 'aria-label': ar, 'aria-current': k === active ? 'page' : null },
        h('span', { class: 'bn-ico' }, icon(k), k === 'ncr' && open ? h('i', { class: 'bn-badge' }, String(open)) : null),
        h('span', null, short[k]))));
  }

  /* ==========================================================
     لوحة التحكم
     ========================================================== */
  function sheetDashboard(p, d) {
    const cps = S.checkpoints;
    const D = F.dashboard(d, cps);
    const rows = d.units.map((u) => ({ u, k: F.row(u, cps, A.openNcrsOf(d, u.id)) }));
    const problem = (k) => k.R > 0 || k.T > 0;
    const attn = rows.filter(({ k }) => problem(k) || k.W);

    // درجة لون الفيلا في المخطط حسب نسبة الإنجاز (نفس معادلة % complete)
    const band = (k) => (k.U === 'Complete' ? 'done' : k.S === 0 ? 'b0' : k.S < 0.25 ? 'b1' : k.S < 0.5 ? 'b2' : k.S < 0.75 ? 'b3' : 'b4');
    const BANDS = [['b0', 'لم تبدأ'], ['b1', 'أقل من ربع'], ['b2', 'حتى النصف'], ['b3', 'حتى ثلاثة أرباع'], ['b4', 'قاربت'], ['done', 'مكتملة']];
    const short = (code) => { const m = String(code).match(/(\d+)\s*$/); return m ? m[1] : String(code).slice(-3); };
    const why = (k) => [k.R ? `${k.R} بند فاشل` : '', k.W ? 'تنبيه تسلسل' : '', k.T ? `${k.T} NCR مفتوحة` : ''].filter(Boolean).join('، ');

    // جملة الحال بدل صف أرقام
    const started = D.B3 - D.B6;
    // العدد مع اسم الوحدة بقواعد العربية: 1 وحدة واحدة، 2 وحدتان، 3–10 جمع، 11+ مفرد
    const cnt = (n) => (n === 1 ? `${W.one} ${W.fem ? 'واحدة' : 'واحد'}` : n === 2 ? `${num(n)} ${W.one}` : n <= 10 ? `${num(n)} ${W.many}` : `${num(n)} ${W.one}`);
    const v = (fem, plural) => (plural ? 'تحتاج' : fem ? 'تحتاج' : 'يحتاج');
    const lead = D.B3 === 0 ? `لا توجد ${W.many} في هذا المشروع بعد.`
      : `بدأ الفحص في ${num(started)} من ${cnt(D.B3)}، ` + (D.B4 ? `واكتمل ${num(D.B4)}.` : `ولم ${W.fem ? 'تكتمل' : 'يكتمل'} أي ${W.one} بعد.`)
        + (attn.length ? ` ${cnt(attn.length)} ${v(W.fem, attn.length > 1)} انتباهك.` : ' لا شيء يحتاج انتباهك الآن.');

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animateOnce = !reduce && !S._mapAnimated;   // لحظة الحركة الوحيدة: أول فتح للصفحة فقط
    S._mapAnimated = true;
    const map = h('div', { class: 'site-map' + (animateOnce ? ' animate' : ''), role: 'list', 'aria-label': 'مخطط المجمّع' },
      rows.map(({ u, k }, i) => {
        const b = band(k);
        const flag = problem(k) ? ' flag-fail' : k.W ? ' flag-alert' : '';
        const label = `${u.code}: ${A.STATUS_AR[k.U]}، ${A.pctText(k.S)}` + (why(k) ? `، ${why(k)}` : '') + (k.V !== '-' ? `. التالي: ${k.V.name_ar}` : '');
        const tile = h('a', { href: villaHref(p, u), class: `tile ${b}${flag}`, role: 'listitem', title: label, 'aria-label': label },
          short(u.code));
        tile.style.setProperty('--i', String(i));
        return tile;
      }));

    const mix = [['done', D.B4, 'مكتملة'], ['run', D.B5, 'جارية'], ['idle', D.B6, 'لم تبدأ']];
    return h('div', { class: 'dash2' },
      // رأس المجمّع بأسلوب التطبيقات: حلقة الإنجاز والجملة، ثم شرائح الأرقام (كل شريحة تفتح المتابعة مصفّاة)
      h('header', { class: 'phead cdash-head' + (D.B7 || D.B9 ? ' bad' : D.B8 ? ' warn' : '') },
        h('div', { class: 'phead-top' },
          h('span', { class: 'st-ring lg', style: A.ringStyle(D.B10), 'aria-label': `نسبة إنجاز الفحص ${A.pctText(D.B10)}` },
            h('span', { class: 'st-face' }, h('b', null, A.pctText(D.B10)), h('small', null, 'من الفحوصات'))),
          h('p', { class: 'cd-lead' }, lead))),
      h('div', { class: 'stat-chips' }, [
        ['مكتملة', D.B4, 'ok', 'Complete'], ['جارية', D.B5, 'run', 'In progress'], ['لم تبدأ', D.B6, 'idle', 'Not started'],
        ['فيها فحص فاشل', D.B7, D.B7 ? 'bad' : 'zero', 'Has failure'], ['تنبيهات تسلسل', D.B8, D.B8 ? 'warn' : 'zero', 'alert'], ['عدم مطابقة مفتوحة', D.B9, D.B9 ? 'bad' : 'zero', 'ncr']
      ].map(([l, v, c, st]) => h('button', { type: 'button', class: 'stat-chip ' + c, title: st === 'ncr' ? 'عرض حالات عدم المطابقة المفتوحة' : `عرض ${W.theMany}: ${l}`, onClick: () => {
        if (st === 'ncr') { S._nf = { status: 'open' }; A.go(`project/${p.id}/ncr`); return; }
        (S._tfBy ||= {})[p.id] = { q: '', zone: '', crew: '', status: st, next: '', sort: 'code' };
        A.go(`project/${p.id}/tracker`);
      } }, h('b', null, num(v)), h('span', null, l)))),
      h('div', { class: 'd2-grid' },
        h('section', { class: 'd2-plan', 'aria-labelledby': 'plan-h' },
          h('div', { class: 'd2-plan-head' },
            h('h2', { id: 'plan-h' }, 'مخطط المجمّع'),
            h('span', { class: 'd2-note' }, `اضغط أي ${W.one} لفتحها`)),
          map,
          h('div', { class: 'd2-legend' },
            h('div', { class: 'ramp', 'aria-hidden': 'true' }, BANDS.map(([c]) => h('i', { class: 'tile ' + c }))),
            h('div', { class: 'ramp-labels' }, h('span', null, 'لم تبدأ'), h('span', null, 'مكتملة')),
            h('div', { class: 'flags' },
              h('span', null, h('i', { class: 'tile b1 flag-fail' }), 'فحص فاشل أو عدم مطابقة مفتوحة'),
              h('span', null, h('i', { class: 'tile b1 flag-alert' }), 'تنبيه تسلسل')))),
        h('aside', { class: 'd2-side' },
          h('section', { class: 'd2-attn' + (attn.length ? ' has' : '') },
            h('h2', null, 'تحتاج انتباهك'),
            attn.length
              ? h('ul', null, attn.slice(0, 30).map(({ u, k }) => h('li', null, h('a', { href: villaHref(p, u) },
                  h('b', null, u.code), h('span', { class: 'why' + (problem(k) ? '' : ' alert') }, why(k)), h('span', { class: 'nx' }, k.V === '-' ? '' : 'التالي: ' + k.V.name_ar)))))
              : h('p', { class: 'calm' }, '👌 كل شيء على ما يرام: لا فحص فاشل ولا تنبيهات ولا عدم مطابقة مفتوحة.')),
          h('section', { class: 'd2-mix' },
            h('h2', null, `حالة ${W.theMany}`),
            h('div', { class: 'mixbar', role: 'img', 'aria-label': mix.map(([, v, l]) => `${l} ${v}`).join('، ') },
              mix.filter(([, v]) => v > 0).map(([c, v]) => { const s2 = h('span', { class: c }); s2.style.flexGrow = String(v); return s2; })),
            h('ul', { class: 'mix-key' }, mix.map(([c, v, l]) => h('li', null, h('i', { class: c }), `${l}: ${num(v)}`)))))),
      h('div', { class: 'd2-groups' }, groupBlock(rows, 'zone', 'حسب البلوك / المنطقة'), groupBlock(rows, 'crew', 'حسب المنفّذ', crewName)),
      h('section', { class: 'd2-today' }, h('h2', null, 'نشاط اليوم'), A.todayActivity([p.id])),
      h('section', { class: 'd2-route', 'aria-labelledby': 'route-h' },
        h('h2', { id: 'route-h' }, 'مسار الفحص'),
        h('p', { class: 'd2-note' }, `عدد ${W.theMany} التي نجحت في كل مرحلة، بالترتيب. المرحلة الفاشلة أو المعلّقة توقف ما بعدها.`),
        h('ol', null, D.per.map((x) => h('li', { class: x.Fail ? 'has-fail' : '' },
          h('span', { class: 'st-n' }, String(x.c.position)),
          h('span', { class: 'st-name' }, x.c.name_ar, h('small', { dir: 'ltr' }, x.c.itp_ref)),
          h('span', { class: 'st-bar', 'aria-hidden': 'true' }, h('span', { style: { width: (x.pct * 100).toFixed(1) + '%' } })),
          h('span', { class: 'st-count' }, h('b', null, num(x.Pass)), x.Fail ? h('em', null, `${x.Fail} فاشل`) : null))))));
  }

  // تقدّم الوحدات مجمّعة حسب المنطقة أو المنفّذ
  function groupBlock(rows, key, title, get = (u) => u[key]) {
    const m = new Map();
    rows.forEach(({ u, k }) => { const g = get(u) || ''; if (!m.has(g)) m.set(g, []); m.get(g).push(k); });
    const named = [...m.entries()].filter(([g]) => g);
    if (!named.length) {
      return h('section', { class: 'd2-group' }, h('h2', null, title),
        h('p', { class: 'calm muted' }, key === 'zone' ? `لم تُحدَّد المناطق بعد. اكتب البلوك أو المنطقة لكل ${W.one} من صفحتها أو من ملف Excel.` : `لم يُحدَّد المنفّذ بعد. اختر الفني أو المقاول لكل ${W.one} من صفحتها أو من ملف Excel.`));
    }
    const list = [...m.entries()].map(([g, ks]) => ({ g: g || 'غير محددة', n: ks.length, done: ks.filter((k) => k.U === 'Complete').length,
      fail: ks.filter((k) => k.R).length, alert: ks.filter((k) => k.W).length, pct: ks.reduce((a, k) => a + k.S, 0) / ks.length }))
      .sort((a, b) => (a.g === 'غير محددة') - (b.g === 'غير محددة') || String(a.g).localeCompare(String(b.g), 'ar', { numeric: true }));
    return h('section', { class: 'd2-group' }, h('h2', null, title),
      h('ul', { class: 'brand-list grp-list' }, list.map((x) => h('li', null, h('div', { class: 'grp-row' },
        h('b', { dir: 'auto' }, x.g), h('small', null, `${A.unitCount(W, x.n)}، المكتمل ${num(x.done)}`),
        h('span', { class: 'st-bar' }, h('span', { style: { width: (x.pct * 100).toFixed(1) + '%' } })), h('span', { class: 'bp' }, A.pctText(x.pct)),
        x.fail || x.alert ? h('span', { class: 'grp-flags' }, x.fail ? h('span', { class: 'chip st-has-failure' }, `${x.fail} فيها فشل`) : null, x.alert ? h('span', { class: 'chip alert' }, `${x.alert} تنبيه`) : null) : null)))));
  }

  /* ==========================================================
     متابعة الفلل
     ========================================================== */
  function sheetTracker(p, d) {
    const cps = S.checkpoints;
    // التصفية لكل مجمّع على حدة (لا تنتقل من مجمّع لآخر)
    const f = (S._tfBy ||= {})[p.id] || (S._tfBy[p.id] = { q: '', zone: '', crew: '', status: '', next: '', sort: mobile() ? 'priority' : 'code' });
    // الأولوية: مشكلة ← جارية ← لم تبدأ ← مكتملة
    const rank = (k) => (k.R || k.W || k.T ? 0 : k.U === 'In progress' ? 1 : k.U === 'Not started' ? 2 : 3);
    const zones = [...new Set(d.units.map((u) => u.zone).filter(Boolean))].sort();
    const crews = [...new Set(d.units.map((u) => u.crew_id).filter(Boolean))].map((id) => [id, A.crewOf(id)?.name || '—'])
      .sort((a, b) => a[1].localeCompare(b[1], 'ar'));
    const box = h('div');
    const count = h('span', { class: 'muted small' });
    const isMobile = mobile();

    const visible = (u, k) => (!f.q || u.code.toLowerCase().includes(f.q.toLowerCase()))
      && (!f.zone || u.zone === f.zone) && (!f.crew || u.crew_id === f.crew)
      && (!f.status || (f.status === 'alert' ? k.W : k.U === f.status))
      && (!f.next || (f.next === '-' ? k.V === '-' : k.V !== '-' && k.V.key === f.next));

    const draw = () => {
      let list = d.units.map((u) => ({ u, k: F.row(u, cps, A.openNcrsOf(d, u.id)) })).filter(({ u, k }) => visible(u, k));
      if (f.sort === 'priority') list = list.map((x, i) => ({ ...x, i })).sort((a, b) => rank(a.k) - rank(b.k) || b.k.S - a.k.S || a.i - b.i);
      count.textContent = `${num(list.length)} من ${num(d.units.length)} ${W.one}`;
      clear(box).appendChild(!list.length ? A.empty(`لا توجد ${W.many} مطابقة`)
        : isMobile ? villaCards(p, list) : trackerTable(p, d, list));
    };
    const sel = (key, label, opts) => h('select', { 'aria-label': label, onChange: (e) => { f[key] = e.target.value; draw(); } },
      h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v, selected: f[key] === v }, l)));
    const filters = [
      h('input', { type: 'search', placeholder: `بحث برقم ${W.the}`, value: f.q, 'aria-label': 'بحث', onInput: (e) => { f.q = e.target.value; draw(); } }),
      zones.length ? sel('zone', 'كل المناطق', zones.map((z) => [z, z])) : null,
      crews.length ? sel('crew', 'كل المنفّذين', crews) : null,
      sel('status', 'كل الحالات', [['Has failure', 'فيها فشل'], ['alert', 'تنبيه تسلسل'], ['In progress', 'جارية'], ['Not started', 'لم تبدأ'], ['Complete', 'مكتملة']]),
      sel('next', 'كل الخطوات التالية', cps.map((c) => [c.key, c.name_ar]).concat([['-', 'لا شيء (مكتملة)']]))
    ];
    filters.push(h('select', { 'aria-label': 'الترتيب', onChange: (e) => { f.sort = e.target.value; draw(); } },
      h('option', { value: 'priority', selected: f.sort === 'priority' }, 'الترتيب: الأولوية'),
      h('option', { value: 'code', selected: f.sort === 'code' }, `الترتيب: رقم ${W.the}`)));
    const active = ['q', 'zone', 'crew', 'status', 'next'].filter((k) => f[k]).length;

    draw();
    return h('div', { class: 'stack' },
      isMobile
        ? h('details', { class: 'filters-m', open: active > 0 }, h('summary', null, 'بحث وتصفية', active ? ` (${active})` : ''), h('div', { class: 'filters' }, filters))
        : h('div', { class: 'filters' }, filters),
      h('div', { class: 'row between' }, count,
        isMobile ? null : h('div', { class: 'legend' }, RES_KEYS.map((k) => h('span', null, h('i', { class: 'sym r-' + k }, SYM[k]), A.RES_AR[k])))),
      box,
      !isMobile && A.isStaff() ? h('p', { class: 'muted small' }, `اضغط أي خانة لتغيير نتيجتها، أو اضغط رقم ${W.the} لفتح صفحتها.`) : null);
  }

  function trackerTable(p, d, list) {
    const cps = S.checkpoints;
    const staff = A.isStaff();
    return h('div', { class: 'xl-wrap' }, h('table', { class: 'xl tracker' },
      // أسماء المراحل عمودية وأعمدتها ضيقة حتى تظهر المراحل الـ14 كلها بلا تمرير أفقي؛ رقم ITP في التلميح
      h('thead', null,
        h('tr', null,
          h('th', { class: 'stk' }, `${W.the}`), h('th', null, 'المنطقة'), h('th', null, 'المنفّذ'),
          cps.map((c) => h('th', { class: 'cp', title: `${c.name_ar} · ${c.name_en} · ${c.itp_ref}`, scope: 'col' }, h('span', { class: 'cp-v' }, c.name_ar))),
          h('th', { class: 'f' }, 'ناجح'), h('th', { class: 'f' }, 'فاشل'), h('th', { class: 'f' }, 'الإنجاز'), h('th', { class: 'f' }, 'NCR'),
          h('th', { class: 'f' }, 'الحالة'), h('th', { class: 'f' }, 'الخطوة التالية'), h('th', { class: 'f' }, 'تنبيه'), h('th', null, 'ملاحظات'))),
      h('tbody', null, list.map(({ u, k }) => {
        const tr = h('tr', { class: k.W ? 'alert-row' : '' },
          h('td', { class: 'stk' }, h('a', { href: villaHref(p, u), class: 'vlink' }, u.code)),
          h('td', null, u.zone || ''), h('td', null, crewName(u)),
          cps.map((c) => {
            const r = u.results?.[c.key] || 'pending';
            const label = `${u.code} · ${c.name_ar}: ${A.RES_AR[r]}`;
            return h('td', { class: 'res' }, staff
              ? h('button', { type: 'button', class: 'cell r-' + r, title: label, 'aria-label': label, onClick: () => pickResult(p, d, u, c) }, SYM[r])
              : h('span', { class: 'cell r-' + r, title: label }, SYM[r]));
          }),
          h('td', { class: 'calc num' }, String(k.Q)),
          h('td', { class: 'calc num' + (k.R ? ' c-fail' : '') }, String(k.R)),
          h('td', { class: 'calc num' }, A.pctText(k.S)),
          h('td', { class: 'calc num' + (k.T ? ' c-fail' : '') }, k.T ? String(k.T) : ''),
          h('td', { class: 'calc' }, statusChip(k.U)),
          h('td', { class: 'calc' }, k.V === '-' ? '—' : k.V.name_ar),
          h('td', { class: 'calc' }, k.W ? h('span', { class: 'chip alert' }, 'تنبيه') : ''),
          h('td', { class: 'rem', title: u.remarks || '' }, u.remarks || ''));
        return tr;
      }))));
  }

  function villaCards(p, list) {
    let lastGroup = null;
    const groupName = (k) => (k.R || k.W || k.T ? 'تحتاج انتباهاً' : k.U === 'In progress' ? 'جارية' : k.U === 'Not started' ? 'لم تبدأ' : 'مكتملة');
    const sorted = ((S._tfBy || {})[p.id] || {}).sort === 'priority';
    const out = [];
    list.forEach(({ u, k }) => {
      const g = groupName(k);
      if (sorted && g !== lastGroup) { out.push(h('li', { class: 'vgroup' }, g)); lastGroup = g; }
      out.push(h('li', null, h('a', { href: villaHref(p, u), class: 'vcard' + (k.W || k.R ? ' warn' : '') },
        h('b', { class: 'vc-code' }, u.code),
        h('span', { class: 'vc-mid' },
          h('span', { class: 'vc-next' }, k.V === '-' ? 'مكتملة' : k.V.name_ar),
          h('span', { class: 'vc-tags' }, k.W ? h('span', { class: 'chip alert' }, 'تنبيه') : null, k.R ? h('span', { class: 'chip st-has-failure' }, `${k.R} فاشل`) : null,
            k.T ? h('span', { class: 'chip' }, `${k.T} NCR`) : null)),
        h('span', { class: 'vc-pct' }, A.pctText(k.S), pbar(k.S)))));
    });
    return h('ul', { class: 'vcards' }, out);
  }

  // اختيار نتيجة بأزرار كبيرة
  function pickResult(p, d, u, c) {
    const cur = u.results?.[c.key] || 'pending';
    const set = async (v) => {
      const ok = await saveResult(u, c, v);
      if (ok) { document.getElementById('dialog').close(); A.render(); }
    };
    A.modal(`${u.code} · ${c.name_ar}`, h('div', { class: 'stack sm' },
      h('p', { class: 'muted small', dir: 'ltr' }, c.itp_ref + ' · ' + c.name_en),
      h('div', { class: 'pick4' }, RES_KEYS.map((v) => h('button', { type: 'button', class: 'pick r-' + v + (v === cur ? ' on' : ''), 'aria-pressed': String(v === cur), onClick: () => set(v) },
        h('span', { class: 'sym' }, SYM[v]), A.RES_AR[v])))), []);
  }

  async function saveResult(u, c, v) {
    const res = await window.Outbox.submit({ kind: 'unit_check', id: `uc:${u.id}:${c.key}`, payload: { unit_id: u.id, checkpoint: c.key, result: v, prev: u.results?.[c.key] || 'pending' } });
    if (res.err) { A.fail(res.err); return false; }
    if (res.queued) toast('لا يوجد اتصال: حُفظت النتيجة على الجهاز وستُرسل تلقائياً');
    u.results = { ...u.results, [c.key]: v };
    return true;
  }

  /* ==========================================================
     صفحة الفيلا
     ========================================================== */
  function villaPage(p, d, u) {
    const cps = S.checkpoints;
    const staff = A.isStaff();
    const k = F.row(u, cps, A.openNcrsOf(d, u.id));
    const i = d.units.indexOf(u);
    const prev = d.units[i - 1], next = d.units[i + 1];
    const t = d.tests.get(u.id) || {};
    const c = F.test(t, p);
    const ncrs = d.ncrs.filter((n) => n.unit_id === u.id);

    // شرح تنبيه التسلسل بنفس شروط معادلة الملف
    const r = (key) => u.results?.[key] || 'pending';
    const alerts = [];
    if (r('insulation') === 'pass' && (r('pressure_test') !== 'pass' || r('vacuum') !== 'pass')) alerts.push('العزل ناجح قبل نجاح فحص الضغط والفاكيوم');
    if (r('charging') === 'pass' && (r('pressure_test') !== 'pass' || r('vacuum') !== 'pass' || r('megger') !== 'pass')) alerts.push('شحن الفريون ناجح قبل نجاح الضغط والفاكيوم والميغر');
    if (r('commissioning') === 'pass' && r('charging') !== 'pass') alerts.push('التشغيل التجريبي ناجح قبل نجاح شحن الفريون');

    const info = staff ? (() => {
      const f = { code: h('input', { value: u.code, maxlength: 40, dir: 'ltr' }), zone: h('input', { value: u.zone || '', maxlength: 60 }),
        crew: crewSelect(u.crew_id || ''), remarks: h('textarea', { rows: 2, maxlength: 2000, value: u.remarks || '' }) };
      const save = async () => {
        if (!f.code.value.trim()) return toast(`رقم ${W.the} مطلوب`, 'error');
        const patch = { code: f.code.value.trim(), zone: f.zone.value.trim() || null, crew_id: f.crew.value || null, remarks: f.remarks.value.trim() || null };
        const res = await S.sb.from('units').update(patch).eq('id', u.id).select().maybeSingle();
        if (res.error || !res.data) return A.fail(res.error || 'permission denied');
        Object.assign(u, patch); A.loadCrewUnits(); toast('تم الحفظ'); A.render();
      };
      return h('details', { class: 'panel' }, h('summary', null, `بيانات ${W.the}: `, [u.zone, crewName(u)].filter(Boolean).join(' · ') || 'بدون منطقة ومنفّذ'),
        h('div', { class: 'form-grid' }, A.field(`رقم ${W.the}`, f.code), A.field('المنطقة', f.zone), A.field('الفني أو المقاول', f.crew), A.field('ملاحظات', f.remarks, { wide: true })),
        h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn primary', onClick: save }, 'حفظ')));
    })() : (u.zone || u.crew_id || u.remarks ? h('p', { class: 'muted' }, [u.zone, crewName(u), u.remarks].filter(Boolean).join(' · ')) : null);

    const reading = (label, val, chk) => h('div', { class: 'rd' }, h('span', { class: 'muted small' }, label), h('b', null, blank(val) ? '—' : String(val)),
      chk ? h('span', { class: 'chip ' + (chk === 'OK' ? 'st-complete' : 'st-has-failure') }, CHECK_AR[chk]) : null);

    return h('div', { class: 'stack villa' },
      h('div', { class: 'row between' },
        h('a', { href: `#/project/${p.id}/tracker`, class: 'link' }, `→ متابعة ${W.theMany}`),
        h('div', { class: 'row' },
          prev ? h('a', { href: villaHref(p, prev), class: 'btn sm', 'aria-label': `${W.the} السابقة` }, '→ ' + prev.code) : null,
          next ? h('a', { href: villaHref(p, next), class: 'btn sm', 'aria-label': `${W.the} التالية` }, next.code + ' ←') : null)),
      h('section', { class: 'panel vhead' },
        h('div', { class: 'row between' }, h('h1', null, u.code), statusChip(k.U)),
        h('div', { class: 'vc-bar' }, pbar(k.S), h('b', null, A.pctText(k.S)), h('span', { class: 'muted small' }, `${k.Q} ناجح · ${k.R} فاشل`)),
        h('p', null, 'الخطوة التالية: ', h('b', null, k.V === '-' ? '—' : k.V.name_ar)),
        alerts.length ? h('div', { class: 'alert-box' }, h('b', null, 'تنبيه تسلسل: '), alerts.join('. ')) : null),
      info,
      staff && k.V !== '-' ? h('section', { class: 'panel quick' },
        h('span', { class: 'muted small' }, 'الخطوة التالية'),
        h('b', { class: 'quick-name' }, k.V.name_ar, ' ', h('small', { class: 'muted', dir: 'ltr' }, k.V.itp_ref)),
        h('div', { class: 'quick-btns' },
          h('button', { type: 'button', class: 'btn big pass', onClick: async () => { if (await saveResult(u, k.V, 'pass')) { toast(`${u.code} · ${k.V.name_ar}: ناجح`); A.render(); } } }, '✓ ناجح'),
          h('button', { type: 'button', class: 'btn big fail', onClick: async () => { if (await saveResult(u, k.V, 'fail')) { toast(`${u.code} · ${k.V.name_ar}: فاشل. أضف NCR`, 'error'); A.render(); } } }, '✗ فاشل'))) : null,
      // الفني: القراءات أولاً (هي عمله)، ونقاط الفحص مطوية؛ المشرف: نقاط الفحص أولاً
      ...(() => {
        const cpsSec = h('section', { class: 'panel' }, h('h2', null, 'نقاط الفحص'),
        (() => {
          const row = (cp) => {
            const v = r(cp.key);
            return h('li', { class: 'cp-row v-' + v },
              h('div', { class: 'cp-name' }, h('span', { class: 'cp-n' }, String(cp.position)), h('div', null, h('b', null, cp.name_ar), h('small', { class: 'muted', dir: 'ltr' }, cp.itp_ref))),
              staff
                ? h('div', { class: 'seg4', role: 'group', 'aria-label': cp.name_ar }, RES_KEYS.map((x) => h('button', {
                    type: 'button', class: 'r-' + x + (x === v ? ' on' : ''), 'aria-pressed': String(x === v),
                    onClick: async () => { if (x !== v && await saveResult(u, cp, x)) A.render(); }
                  }, A.RES_AR[x])))
                : h('span', { class: 'chip r-' + v }, A.RES_AR[v]));
          };
          const done = cps.filter((cp) => ['pass', 'na'].includes(r(cp.key)) && !(alerts.length && ['insulation', 'charging', 'commissioning'].includes(cp.key)));
          const rest = cps.filter((cp) => !done.includes(cp));
          return [
            done.length ? h('details', { class: 'done-group' },
              h('summary', null, `✓ ${A.cntAr(done.length, 'مرحلة واحدة', 'مرحلتان', 'مراحل', 'مرحلة')} ناجحة أو لا تنطبق`, h('span', { class: 'muted small' }, ' (عرض وتعديل)')),
              h('ol', { class: 'cp-list' }, done.map(row))) : null,
            h('ol', { class: 'cp-list' }, rest.map(row))
          ];
        })());
        const rdSec = h('section', { class: 'panel' },
        h('div', { class: 'row between' }, h('h2', null, 'القراءات'), h('button', { type: 'button', class: 'btn sm primary', onClick: () => testForm(p, d, u) }, blank(t.unit_id) ? 'تسجيل قراءات' : 'تعديل القراءات')),
        blank(t.unit_id) ? h('p', { class: 'muted' }, 'لا توجد قراءات بعد.') : h('div', { class: 'rds' },
          reading('هبوط الضغط MPa', c.H, c.I), reading('الفاكيوم (مايكرون)', t.vacuum_microns, c.N),
          reading('فرق الشحن', c.R === '' ? '' : A.pctText(c.R), c.S), reading('الفاحص', t.inspector)));
        if (staff) return [cpsSec, rdSec];
        const passN = cps.filter((cp) => r(cp.key) === 'pass').length, openN = cps.filter((cp) => r(cp.key) === 'pending').length;
        return [rdSec, h('p', { class: 'muted small tech-note' }, 'اعتماد النتائج للمشرف. سجّل القراءات وسيراجعها.'),
          h('details', { class: 'panel tech-cps' }, h('summary', null, `نقاط الفحص: ${num(passN)} ناجحة، ${num(openN)} لم تُفحص`), cpsSec)];
      })(),
      h('section', { class: 'panel' },
        h('div', { class: 'row between' }, h('h2', null, `عدم المطابقة (${ncrs.length})`),
          staff ? h('button', { type: 'button', class: 'btn sm', onClick: () => ncrForm(p, d, null, u, k.V === '-' ? null : k.V.key) }, '+ عدم مطابقة') : null),
        ncrs.length ? h('ul', { class: 'ncr-mini' }, ncrs.map((n) => h('li', null,
          h('span', { class: 'chip ' + (n.status === 'open' ? 'st-has-failure' : 'st-complete') }, n.status === 'open' ? 'مفتوحة' : 'مغلقة'),
          h('b', null, n.ncr_no), ' ', S.checkpoints.find((x) => x.key === n.checkpoint)?.name_ar, ': ', n.description,
          staff ? h('button', { type: 'button', class: 'btn ghost sm', onClick: () => ncrForm(p, d, n) }, 'تعديل') : null)))
          : h('p', { class: 'muted' }, 'لا توجد.')));
  }

  /* ---------- تقرير اليوم ---------- */
  async function dailyReport(p, d) {
    const day = today();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const res = await A.fetchAll((a, b) => S.sb.from('unit_checks').select('unit_id, checkpoint, result, inspected_at, units!inner(project_id)')
      .eq('units.project_id', p.id).gte('inspected_at', start.toISOString()).order('inspected_at').range(a, b)).catch((e) => { A.fail(e); return null; });
    if (!res) return;
    const code = Object.fromEntries(d.units.map((u) => [u.id, u.code]));
    const cpName = Object.fromEntries(S.checkpoints.map((c) => [c.key, c.name_ar]));
    const D = F.dashboard(d, S.checkpoints);
    const cnt = { pass: 0, fail: 0, na: 0, pending: 0 };
    res.forEach((x) => { cnt[x.result]++; });
    const byVilla = new Map();
    res.forEach((x) => { const k = code[x.unit_id]; if (!byVilla.has(k)) byVilla.set(k, []); byVilla.get(k).push(`${cpName[x.checkpoint]} ${({ pass: '✓', fail: '✗', na: '—', pending: '↺' })[x.result]}`); });
    const fails = res.filter((x) => x.result === 'fail').map((x) => `${code[x.unit_id]}: ${cpName[x.checkpoint]}`);
    const openN = d.ncrs.filter((n) => n.status === 'open');
    const late = openN.filter((n) => n.due_date && n.due_date < day);
    const newN = d.ncrs.filter((n) => n.date_raised === day);
    const alerts = d.units.filter((u) => F.row(u, S.checkpoints, 0).W).map((u) => u.code);
    const lines = [
      `تقرير فحص الجودة - ${p.client}`,
      `التاريخ: ${day}`,
      '',
      `فحوصات اليوم: ${res.length} (ناجح ${cnt.pass}، فاشل ${cnt.fail}، لا ينطبق ${cnt.na}${cnt.pending ? `، أُعيد لمعلّق ${cnt.pending}` : ''})`,
      ...[...byVilla.entries()].map(([v, items]) => `• ${v}: ${items.join('، ')}`),
      '',
      fails.length ? `الفشل اليوم:\n${fails.map((x) => '• ' + x).join('\n')}` : 'لا فشل اليوم.',
      `NCR جديدة اليوم: ${newN.length} · مفتوحة: ${openN.length}${late.length ? ` (متأخرة ${late.length}: ${late.map((n) => n.ncr_no).join('، ')})` : ''}`,
      alerts.length ? `تنبيهات التسلسل: ${alerts.join('، ')}` : 'لا تنبيهات تسلسل.',
      '',
      `الإنجاز الكلي: ${A.pctText(D.B10)} · مكتملة ${D.B4} من ${D.B3} · جارية ${D.B5}`
    ];
    const text = lines.join('\n');
    const area = h('textarea', { rows: 14, readonly: true, value: text, class: 'report-text' });
    const actions = [
      { label: 'نسخ', run: async () => { try { await navigator.clipboard.writeText(text); toast('تم النسخ'); } catch (e) { area.select(); document.execCommand('copy'); toast('تم النسخ'); } return false; } }
    ];
    if (navigator.share) actions.push({ label: 'مشاركة', run: async () => { try { await navigator.share({ text }); } catch (e) { /* أُلغيت */ } return false; } });
    A.modal('تقرير اليوم', h('div', { class: 'stack sm' }, area,
      h('a', { class: 'btn wa', href: 'https://wa.me/?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener noreferrer' }, 'إرسال عبر واتساب'),
      h('p', { class: 'muted small' }, 'التقرير يشمل آخر تغيير على كل خانة اليوم.')), actions);
  }

  function addVillas(p, d) {
    const last = d.units.length;
    const prefix = h('input', { dir: 'ltr', value: 'V-' });
    const from = h('input', { type: 'number', min: 1, dir: 'ltr', value: last + 1 });
    const to = h('input', { type: 'number', min: 1, dir: 'ltr', value: last + 1 });
    const zone = h('input', { maxlength: 60 }), crew = crewSelect('');
    A.modal(`إضافة ${W.many}`, h('div', { class: 'form-grid' }, A.field('البادئة', prefix), A.field('من رقم', from), A.field('إلى رقم', to), A.field('المنطقة', zone), A.field('الفني أو المقاول', crew)),
      [{ label: 'إضافة', cls: 'primary', run: async () => {
        const a = Number(from.value), b = Number(to.value);
        if (!(a >= 1 && b >= a && b - a < 2000)) { toast('تحقق من الأرقام', 'error'); return false; }
        const digits = Math.max(3, String(b).length);
        const pos = Math.max(0, ...d.units.map((u) => u.position || 0));
        const rows = [];
        for (let i = a; i <= b; i++) rows.push({ project_id: p.id, code: prefix.value.trim() + String(i).padStart(digits, '0'), position: pos + i - a + 1, zone: zone.value.trim() || null, crew_id: crew.value || null });
        for (let i = 0; i < rows.length; i += 500) {
          const r = await S.sb.from('units').upsert(rows.slice(i, i + 500), { onConflict: 'project_id,code', ignoreDuplicates: true });
          if (r.error) { A.fail(r.error); return false; }
        }
        await A.loadProject(p.id, true); A.loadCrewUnits();
        toast('تمت الإضافة'); A.render();
      } }]);
  }

  /* ==========================================================
     سجل الفحوصات
     ========================================================== */
  const T_FIELDS = {
    system_id: ['الوحدة الخارجية / النظام', 'text'], pressure_date: ['تاريخ فحص الضغط', 'date'], test_pressure: ['ضغط الفحص (MPa)', 'num'],
    hold_hours: ['مدة الثبات (ساعة)', 'num'], start_mpa: ['ضغط البداية (MPa)', 'num'], end_mpa: ['ضغط النهاية (MPa)', 'num'],
    vacuum_date: ['تاريخ الفاكيوم', 'date'], vacuum_microns: ['الفاكيوم الواصل (مايكرون)', 'num'], vacuum_hold_min: ['ثبات الفاكيوم (دقيقة)', 'num'],
    vacuum_rise: ['ارتفاع الفاكيوم (مايكرون)', 'num'], charge_calc_kg: ['الشحن المحسوب (كغ)', 'num'], charge_actual_kg: ['الشحن الفعلي (كغ)', 'num'],
    cylinder_no: ['رقم الأسطوانة', 'text'], inspector: ['الفاحص', 'text']
  };

  function testForm(p, d, u) {
    const t = d.tests.get(u.id) || {};
    const el = {};
    for (const [k, [, kind]] of Object.entries(T_FIELDS)) {
      // نص بلوحة أرقام بدل type=number: حتى تُقبل الأرقام العربية والفاصلة ولا تُرفض بصمت
      el[k] = h('input', { type: kind === 'date' ? 'date' : 'text', dir: 'ltr', inputmode: kind === 'num' ? 'decimal' : null, autocomplete: 'off', value: t[k] ?? '', maxlength: kind === 'text' ? 120 : kind === 'num' ? 20 : null });
    }
    if (!t.unit_id && !el.inspector.value) el.inspector.value = S.profile.full_name || '';
    const grp = (title, keys) => h('fieldset', { class: 'grp' }, h('legend', null, title), h('div', { class: 'form-grid' }, keys.map((k) => A.field(T_FIELDS[k][0], el[k]))));
    A.modal(`قراءات ${u.code}`, h('div', { class: 'stack sm' },
      grp('فحص الضغط', ['system_id', 'pressure_date', 'test_pressure', 'hold_hours', 'start_mpa', 'end_mpa']),
      grp('الفاكيوم', ['vacuum_date', 'vacuum_microns', 'vacuum_hold_min', 'vacuum_rise']),
      grp('شحن الفريون', ['charge_calc_kg', 'charge_actual_kg', 'cylinder_no']),
      A.field('الفاحص', el.inspector)),
    [{ label: 'حفظ', cls: 'primary', run: async () => {
      const row = { unit_id: u.id };
      for (const [k, [, kind]] of Object.entries(T_FIELDS)) {
        const v = el[k].value.trim();
        if (kind === 'num') {
          const n = toNum(v);
          if (Number.isNaN(n)) { toast(`قيمة غير صحيحة: ${T_FIELDS[k][0]} (اكتب رقماً مثل 3.99)`, 'error'); el[k].focus(); return false; }
          row[k] = n;
        } else row[k] = v || null;
      }
      const r = await S.sb.from('test_records').upsert(row, { onConflict: 'unit_id' }).select().single();
      if (r.error) { A.fail(r.error); return false; }
      d.tests.set(u.id, r.data);
      const c = F.test(r.data, p);
      const bad = [c.I === 'CHECK' && 'الضغط', c.N === 'CHECK' && 'الفاكيوم', c.S === 'CHECK' && 'الشحن'].filter(Boolean);
      toast(bad.length ? `تم الحفظ. راجع: ${bad.join('، ')} (خارج الحدود)` : 'تم حفظ القراءات', bad.length ? 'error' : 'ok');
      A.render();
    } }]);
  }

  function sheetTests(p, d) {
    const staff = A.isStaff();
    const f = S._tt || (S._tt = { q: '' });
    const tbody = h('tbody');
    const withData = () => d.units.filter((u) => d.tests.has(u.id));
    const cards = mobile() ? h('ul', { class: 'tcards' }) : null;
    const draw = () => {
      clear(tbody);
      const list = (f.q ? d.units.filter((u) => u.code.toLowerCase().includes(f.q.toLowerCase())) : withData());
      if (cards) { clear(cards); list.forEach((u) => cards.appendChild(testCard(p, d, u))); }
      list.forEach((u) => tbody.appendChild(testRow(p, d, u)));
      if (!list.length) {
        const msg = f.q ? `لا توجد ${W.one} بهذا الرقم` : `لا توجد قراءات بعد. ابحث عن ${W.one} لتسجيل قراءاتها.`;
        tbody.appendChild(h('tr', null, h('td', { colspan: 15, class: 'muted center' }, msg)));
        if (cards) cards.appendChild(h('li', { class: 'muted center' }, msg));
      }
    };
    const lim = (key, label, step) => A.field(label, h('input', { type: 'number', step, min: 0, dir: 'ltr', value: p[key], disabled: !staff, onChange: async (e) => {
      const v = Number(e.target.value);
      if (!(v >= 0) || e.target.value === '') { e.target.value = p[key]; return toast('قيمة غير صحيحة', 'error'); }
      const r = await S.sb.from('projects').update({ [key]: v }).eq('id', p.id).select().maybeSingle();
      if (r.error || !r.data) { e.target.value = p[key]; return A.fail(r.error || 'permission denied'); }
      Object.assign(p, r.data); draw(); UI.append(clear(summary), limText()); toast('تم تحديث الحد');
    } }));
    // بالكلمات بدل ≤ و≥ لأنها تنقلب في النص العربي فيُفهم الحد بالعكس
    const limText = () => ['حدود القبول: هبوط الضغط لا يزيد على ', ltr(p.lim_pressure_drop + ' MPa'), ' · الفاكيوم لا يزيد على ', ltr(p.lim_vacuum_max), ' مايكرون · الثبات لا يقل عن ',
      ltr(p.lim_vacuum_hold), ' دقيقة · ارتفاع الفاكيوم لا يزيد على ', ltr(50), ' · الشحن ضمن ', ltr('±' + Math.round(p.lim_charge_tol * 1000) / 10 + '%')];
    const summary = h('span', null, limText());
    draw();
    return h('div', { class: 'stack' },
      h('details', { class: 'limits' }, h('summary', null, summary, staff ? h('span', { class: 'link small' }, ' تعديل') : null),
        h('div', { class: 'form-grid compact' },
          lim('lim_pressure_drop', 'الهبوط المسموح (MPa)', 0.001), lim('lim_vacuum_max', 'الفاكيوم الأعلى (مايكرون)', 1),
          lim('lim_vacuum_hold', 'أقل ثبات (دقيقة)', 1), lim('lim_charge_tol', 'سماحية الشحن (0.05 = 5%)', 0.005)),
        h('p', { class: 'muted small' }, 'قيم نموذجية من الملف وليست قواعد البراند: راجعها مع كتالوج الشركة ونوع الفريون. حد هبوط الضغط يتأثر بتغيّر الحرارة أثناء الفحص.')),
      h('div', { class: 'filters' },
        h('input', { type: 'search', placeholder: `ابحث عن ${W.one} لتسجيل قراءاتها`, value: f.q, 'aria-label': 'بحث', onInput: (e) => { f.q = e.target.value; draw(); } }),
        h('span', { class: 'muted small' }, `${withData().length} ${W.one} لها قراءات`)),
      cards || h('div', { class: 'xl-wrap' }, h('table', { class: 'xl tests' },
        h('thead', null,
          h('tr', { class: 'grp' }, h('th', { class: 'stk' }), h('th', { colspan: 5 }, 'فحص الضغط'), h('th', { colspan: 4 }, 'الفاكيوم'), h('th', { colspan: 4 }, 'شحن الفريون'), h('th')),
          h('tr', null, h('th', { class: 'stk' }, `${W.the}`),
            h('th', null, 'التاريخ'), h('th', null, 'البداية'), h('th', null, 'النهاية'), h('th', { class: 'f' }, 'الهبوط'), h('th', { class: 'f' }, 'النتيجة'),
            h('th', null, 'التاريخ'), h('th', null, 'مايكرون'), h('th', null, 'ثبات (د)'), h('th', { class: 'f' }, 'النتيجة'),
            h('th', null, 'محسوب'), h('th', null, 'فعلي'), h('th', { class: 'f' }, 'الفرق'), h('th', { class: 'f' }, 'النتيجة'),
            h('th', null, 'الفاحص'))),
        tbody)));
  }

  function testCard(p, d, u) {
    const t = d.tests.get(u.id) || {};
    const c = F.test(t, p);
    const item = (label, val, chk) => h('div', { class: 'tc-item ' + (chk === 'CHECK' ? 'bad' : chk === 'OK' ? 'good' : '') },
      h('span', { class: 'muted small' }, label), h('b', null, blank(val) ? '—' : String(val)), chk ? h('span', { class: 'small' }, CHECK_AR[chk]) : null);
    return h('li', null, h('button', { type: 'button', class: 'tcard', onClick: () => testForm(p, d, u) },
      h('div', { class: 'row between' }, h('b', null, u.code), h('span', { class: 'muted small' }, t.inspector || '')),
      h('div', { class: 'tc-grid' },
        item('هبوط الضغط', c.H, c.I), item('الفاكيوم', t.vacuum_microns, c.N), item('فرق الشحن', c.R === '' ? '' : A.pctText(c.R), c.S))));
  }

  function testRow(p, d, u) {
    const t = d.tests.get(u.id) || {};
    const c = F.test(t, p);
    const chk = (v) => h('td', { class: 'calc ' + (v === 'CHECK' ? 'check' : v === 'OK' ? 'ok' : '') }, v ? CHECK_AR[v] : '');
    const v = (x) => h('td', { class: 'num' }, blank(x) ? '' : String(x));
    return h('tr', { class: 'clickable', title: 'اضغط لتسجيل أو تعديل القراءات', onClick: () => testForm(p, d, u) },
      h('td', { class: 'stk' }, h('a', { href: villaHref(p, u), class: 'vlink', onClick: (e) => e.stopPropagation() }, u.code)),
      v(t.pressure_date), v(t.start_mpa), v(t.end_mpa), h('td', { class: 'calc num' }, c.H === '' ? '' : String(c.H)), chk(c.I),
      v(t.vacuum_date), v(t.vacuum_microns), v(t.vacuum_hold_min), chk(c.N),
      v(t.charge_calc_kg), v(t.charge_actual_kg), h('td', { class: 'calc num' }, c.R === '' ? '' : A.pctText(c.R)), chk(c.S),
      h('td', null, t.inspector || ''));
  }

  /* ==========================================================
     عدم المطابقة (NCR)
     ========================================================== */
  function ncrForm(p, d, n, presetUnit, presetCp) {
    const cps = S.checkpoints;
    const el = {
      no: h('input', { value: n?.ncr_no || nextNcrNo(d.ncrs.map((x) => x.ncr_no)), maxlength: 40, dir: 'ltr' }),
      date: h('input', { type: 'date', dir: 'ltr', value: n?.date_raised || today() }),
      villa: h('select', null, d.units.map((u) => h('option', { value: u.id, selected: u.id === (n?.unit_id || presetUnit?.id) }, u.code))),
      cp: h('select', null, cps.map((c) => h('option', { value: c.key, selected: c.key === (n?.checkpoint || presetCp) }, c.name_ar))),
      desc: h('textarea', { rows: 3, maxlength: 2000, value: n?.description || '', placeholder: 'مثال: هبوط الضغط 0.15 MPa خلال 24 ساعة، تسريب في الفلير' }),
      resp: h('input', { maxlength: 120, value: n?.responsible || '' }),
      due: h('input', { type: 'date', dir: 'ltr', value: n?.due_date || '' }),
      status: h('select', null, h('option', { value: 'open', selected: (n?.status || 'open') === 'open' }, 'مفتوحة'), h('option', { value: 'closed', selected: n?.status === 'closed' }, 'مغلقة')),
      closed: h('input', { type: 'date', dir: 'ltr', value: n?.date_closed || '' })
    };
    const actions = [{ label: n ? 'حفظ' : 'إضافة', cls: 'primary', run: async () => {
      if (!el.desc.value.trim()) { toast('الوصف مطلوب', 'error'); return false; }
      const row = { ncr_no: el.no.value.trim() || 'NCR', date_raised: el.date.value || today(), unit_id: el.villa.value, checkpoint: el.cp.value,
        description: el.desc.value.trim(), responsible: el.resp.value.trim() || null, due_date: el.due.value || null,
        status: el.status.value, date_closed: el.status.value === 'closed' ? (el.closed.value || today()) : null };
      const r = n ? await S.sb.from('ncrs').update(row).eq('id', n.id).select().maybeSingle()
        : await S.sb.from('ncrs').insert({ ...row, project_id: p.id }).select().single();
      if (r.error || !r.data) { A.fail(r.error || 'permission denied'); return false; }
      if (n) Object.assign(n, r.data); else d.ncrs.push(r.data);
      toast(n ? 'تم الحفظ' : `تمت إضافة ${r.data.ncr_no}. اجعل البند "فاشل" في متابعة ${W.theMany} إن لم يكن كذلك.`);
      A.render();
    } }];
    if (n && A.isAdmin()) actions.unshift({ label: 'حذف', cls: 'danger', run: async () => {
      if (!await confirmBox({ title: 'حذف NCR', body: `حذف ${n.ncr_no} نهائياً؟`, okText: 'حذف', danger: true })) return false;
      const r = await S.sb.from('ncrs').delete().eq('id', n.id).select('id');
      if (r.error || !r.data?.length) { A.fail(r.error || 'permission denied'); return false; }
      d.ncrs.splice(d.ncrs.indexOf(n), 1); A.render();
    } });
    A.modal(n ? `تعديل ${n.ncr_no}` : 'حالة عدم مطابقة جديدة', h('div', { class: 'form-grid' },
      A.field('رقم NCR', el.no), A.field('تاريخ الفتح', el.date), A.field(`${W.the}`, el.villa), A.field('نقطة الفحص', el.cp),
      A.field('الوصف', el.desc, { wide: true }), A.field('المسؤول عن الإصلاح', el.resp), A.field('موعد الإصلاح', el.due),
      A.field('الحالة', el.status, { hint: 'أغلقها فقط بعد إعادة الفحص والتأكد من الإصلاح' }), A.field('تاريخ الإغلاق', el.closed)), actions);
  }

  function sheetNcr(p, d) {
    const staff = A.isStaff();
    const code = Object.fromEntries(d.units.map((u) => [u.id, u]));
    const f = S._nf || (S._nf = { status: 'open' });
    const tbody = h('tbody');
    const draw = () => {
      clear(tbody);
      const list = d.ncrs.filter((n) => !f.status || n.status === f.status);
      list.forEach((n) => {
        const overdue = n.status === 'open' && n.due_date && n.due_date < today();
        const u = code[n.unit_id];
        tbody.appendChild(h('tr', { class: (overdue ? 'overdue ' : '') + (staff ? 'clickable' : ''), onClick: staff ? () => ncrForm(p, d, n) : null },
          h('td', { class: 'strong', dir: 'ltr' }, n.ncr_no), h('td', { dir: 'ltr' }, n.date_raised),
          h('td', null, u ? h('a', { href: villaHref(p, u), class: 'vlink', onClick: (e) => e.stopPropagation() }, u.code) : '—'),
          h('td', null, S.checkpoints.find((c) => c.key === n.checkpoint)?.name_ar), h('td', { class: 'desc' }, n.description),
          h('td', null, n.responsible || ''), h('td', { dir: 'ltr', class: overdue ? 'c-fail' : '' }, (n.due_date || '') + (overdue ? ' ⚠' : '')),
          h('td', null, h('span', { class: 'chip ' + (n.status === 'open' ? 'st-has-failure' : 'st-complete') }, n.status === 'open' ? 'مفتوحة' : 'مغلقة')),
          h('td', { dir: 'ltr' }, n.date_closed || '')));
      });
      if (!list.length) tbody.appendChild(h('tr', null, h('td', { colspan: 9, class: 'muted center' }, f.status === 'open' ? 'لا توجد حالات مفتوحة' : 'لا توجد حالات')));
    };
    const open = d.ncrs.filter((n) => n.status === 'open').length;
    const overdue = d.ncrs.filter((n) => n.status === 'open' && n.due_date && n.due_date < today()).length;
    draw();
    return h('div', { class: 'stack' },
      h('div', { class: 'filters' },
        h('select', { 'aria-label': 'الحالة', onChange: (e) => { f.status = e.target.value; draw(); } },
          h('option', { value: 'open', selected: f.status === 'open' }, `المفتوحة (${open})`),
          h('option', { value: 'closed', selected: f.status === 'closed' }, `المغلقة (${d.ncrs.length - open})`),
          h('option', { value: '', selected: !f.status }, `الكل (${d.ncrs.length})`)),
        overdue ? h('span', { class: 'chip st-has-failure' }, `${overdue} متأخرة عن موعدها`) : null,
        staff && d.units.length ? h('button', { type: 'button', class: 'btn primary sm', onClick: () => ncrForm(p, d, null) }, '+ حالة عدم مطابقة') : null),
      h('p', { class: 'muted small' }, `سطر لكل فشل. "مفتوحة" تُحسب على ${W.the} في متابعة ${W.theMany}. أغلقها فقط بعد إعادة الفحص والتأكد من الإصلاح.` + (staff ? ' اضغط أي سطر لتعديله.' : '')),
      h('div', { class: 'xl-wrap' }, h('table', { class: 'xl ncr' },
        h('thead', null, h('tr', null, ['الرقم', 'تاريخ الفتح', `${W.the}`, 'نقطة الفحص', 'الوصف', 'المسؤول', 'الموعد', 'الحالة', 'تاريخ الإغلاق'].map((x) => h('th', null, x)))),
        tbody)));
  }

  /* ==========================================================
     طريقة الاستخدام
     ========================================================== */
  function sheetGuide(p) {
    const del = async () => {
      if (!await confirmBox({ title: 'حذف المشروع', body: `سيُحذف "${p.client}" مع كل ${W.theMany} والنتائج والقراءات وNCR نهائياً.`, okText: 'حذف نهائي', danger: true })) return;
      const r = await S.sb.from('projects').delete().eq('id', p.id).select('id');
      if (r.error || !r.data?.length) return A.fail(r.error || 'permission denied');
      S.projects = S.projects.filter((x) => x.id !== p.id); delete S.data[p.id];
      S._stayHome = true; A.go('home');
    };
    return h('div', { class: 'stack guide' },
      h('p', null, `سطر واحد لكل ${W.one}. تحدّثه بعد كل فحص، ولوحة التحكم والتنبيهات تتحدث وحدها.`),
      h('h3', null, 'كيف يعمل'),
      h('ol', null,
        h('li', null, `المقاول يطلب فحصاً (RFI) ل${W.one} ونقطة فحص، مثلاً: V-014 فحص الضغط.`),
        h('li', null, `تفحص حسب قائمة ITP لذلك البند (رقم البند فوق كل عمود في متابعة ${W.theMany}).`),
        h('li', null, 'افتح ', h('b', null, `متابعة ${W.theMany}`), ` واضغط الخانة، أو افتح صفحة ${W.the} من الجوال، واختر: ناجح، فاشل، لا ينطبق، أو معلّق.`),
        h('li', null, 'سجّل قراءات الضغط والفاكيوم والشحن في ', h('b', null, 'سجل الفحوصات'), '. يظهر "راجع" إذا كانت القراءة خارج الحدود.'),
        h('li', null, 'إذا فشل أي بند، اجعله فاشلاً وأضف سطراً في ', h('b', null, 'عدم المطابقة'), '. أغلقه فقط بعد إعادة الفحص والتأكد من الإصلاح.'),
        h('li', null, h('b', null, 'لوحة التحكم'), ` تعرض التقدم لكل نقطة فحص، و${W.theMany} التي تحتاج انتباهك، وتنبيهات التسلسل (مثل عزل ناجح قبل فحص الضغط والفاكيوم).`)),
      h('h3', null, 'الرموز'),
      h('p', null, RES_KEYS.map((k) => h('span', { class: 'legend-item' }, h('i', { class: 'sym r-' + k }, SYM[k]), ' ' + A.RES_AR[k] + '  '))),
      h('h3', null, 'إعداد لمرة واحدة'),
      h('ol', { type: 'A' },
        h('li', null, `غيّر أرقام ${W.theMany} إلى أرقامكم الحقيقية من صفحة كل ${W.one}، واملأ المنطقة والمنفّذ حتى تستطيع التصفية.`),
        h('li', null, 'راجع حدود القبول في سجل الفحوصات مع كتالوج البراند ونوع الفريون.'),
        h('li', null, `إذا عندكم ${W.many} أكثر، اضغط "+ ${W.many}".`),
        h('li', null, `استخدم التصفية: حسب المنفّذ لرؤية فني أو مقاول واحد، أو الحالة لرؤية ${W.theMany} التي فيها فشل، أو الخطوة التالية لتخطيط فحوصات الغد.`)),
      h('h3', null, 'مثال'),
      h('p', null, 'شهدت فحص الضغط في V-014: اجعله "ناجح" وسجّل 4.00 بداية / 3.99 نهاية في سجل الفحوصات. الفاكيوم ما زال معلّقاً، فتظهر الخطوة التالية = الفاكيوم. لا تسمح بالعزل حتى ينجح الفاكيوم.'),
      h('p', { class: 'muted small' }, 'ملف Excel المُصدَّر بالإنجليزية وبنفس معادلات وأوراق الملف الأصلي.'),
      A.isStaff() ? h('section', { class: 'panel' }, h('h3', null, 'إعدادات المشروع'),
        (() => {
          const pf = A.projectFields(p);
          return h('div', { class: 'stack sm' }, pf.grid, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary sm', onClick: async () => {
            const v = pf.values();
            if (pf.invalid()) return toast(pf.invalid(), 'error');
            const r = await S.sb.from('projects').update(v).eq('id', p.id).select().maybeSingle();
            if (r.error || !r.data) return A.fail(r.error || 'permission denied');
            Object.assign(p, r.data); toast('تم حفظ بيانات المشروع'); A.render();
          } }, 'حفظ بيانات المشروع')));
        })(),
        A.isAdmin() ? h('div', { class: 'danger-zone' }, h('b', null, 'منطقة الخطر'), h('p', { class: 'muted small' }, 'حذف المشروع يحذف مراحله وكل بياناته نهائياً، ولا يمكن التراجع.'), h('button', { type: 'button', class: 'btn danger-outline sm', onClick: del }, 'حذف المشروع')) : null) : null);
  }

  /* ==========================================================
     تصدير Excel بنفس الملف (معادلات حقيقية + قوائم + تلوين)
     ========================================================== */
  function exportExcel(p, d) {
    try {
      const cps = S.checkpoints;
      const n = d.units.length;
      const L = 4 + Math.max(n, 1);                  // آخر صف في Villa Tracker
      const NL = Math.max(505, 5 + d.ncrs.length);    // آخر صف في NCR Register
      const col = (i) => X.colName(i);
      const H = (arr) => arr.map((v) => ({ v, s: 'header' }));
      const D = F.dashboard(d, cps);
      const VT = "'Villa Tracker'", NR = "'NCR Register'";

      // Dashboard
      const dash = [];
      dash[0] = [{ v: 'Dashboard - VRF villa installation QC', s: 'title' }];
      const dl = [['Villas in tracker', `COUNTA(${VT}!A5:A${L})`, D.B3], ['Fully complete', `COUNTIF(${VT}!U5:U${L},"Complete")`, D.B4],
        ['In progress', `COUNTIF(${VT}!U5:U${L},"In progress")`, D.B5], ['Not started', `COUNTIF(${VT}!U5:U${L},"Not started")`, D.B6],
        ['Villas with a failed item', `COUNTIF(${VT}!U5:U${L},"Has failure")`, D.B7], ['Sequence alerts', `COUNTIF(${VT}!W5:W${L},"SEQUENCE ALERT")`, D.B8],
        ['Open NCRs', `COUNTIF(${NR}!H6:H${NL},"Open")`, D.B9]];
      dl.forEach(([l, f, v], i) => { dash[2 + i] = [l, { f, v, s: 'calc' }]; });
      // أعمدة Villa Tracker تُحسب من عدد المراحل (14 منذ تقسيم التمديد واللحام): D..Q للنتائج ثم المعادلات
      const NC = cps.length, cA = col(3), cZ = col(2 + NC);
      const [cQ, cR, , , cU, , cW] = [0, 1, 2, 3, 4, 5, 6].map((j) => col(3 + NC + j));
      const kc = (key) => col(3 + cps.findIndex((c) => c.key === key));
      const [G, Hc, I, K, M, Nn] = ['pressure_test', 'vacuum', 'insulation', 'megger', 'charging', 'commissioning'].map(kc);
      dash[9] = ['Overall inspection progress', { f: `IFERROR(SUM(B15:B${14 + NC})/(B3*${NC}-SUM(E15:E${14 + NC})),0)`, v: D.B10, s: 'calcPct' }];
      dash[11] = [{ v: 'Progress by checkpoint', s: 'title' }];
      dash[12] = ['Counts update from the Villa Tracker. A failed or pending checkpoint blocks the next stage.'];
      dash[13] = H(['Checkpoint', 'Pass', 'Fail', 'Pending', 'N/A', '% pass (excl. N/A)']);
      D.per.forEach((x, i) => {
        const c = col(3 + i), r = 15 + i;
        const cnt = (w) => `COUNTIF(${VT}!${c}$5:${c}$${L},"${w}")`;
        dash[14 + i] = [x.c.name_en, { f: cnt('Pass'), v: x.Pass, s: 'calc' }, { f: cnt('Fail'), v: x.Fail, s: 'calc' }, { f: cnt('Pending'), v: x.Pending, s: 'calc' },
          { f: cnt('N/A'), v: x['N/A'], s: 'calc' }, { f: `IFERROR(B${r}/($B$3-E${r}),0)`, v: x.pct, s: 'calcPct' }];
      });

      // Villa Tracker
      const vt = [[{ v: 'Villa Tracker - one row per villa', s: 'title' }], ['Pick Pass / Fail / N/A / Pending in each checkpoint column. Row 3 shows the ITP item number.']];
      vt[2] = [null, null, null, ...cps.map((c) => ({ v: c.itp_ref, s: 'header' }))];
      vt[3] = H(['Villa', 'Zone', 'Crew', ...cps.map((c) => c.name_en), 'Passed', 'Failed', '% complete', 'Open NCRs', 'Status', 'Next step', 'Sequence alert', 'Remarks']);
      d.units.forEach((u, i) => {
        const r = 5 + i, k = F.row(u, cps, A.openNcrsOf(d, u.id));
        vt.push([u.code, u.zone || '', crewName(u), ...cps.map((c) => A.RES[u.results?.[c.key] || 'pending']),
          { f: `COUNTIF(${cA}${r}:${cZ}${r},"Pass")`, v: k.Q, s: 'calc' },
          { f: `COUNTIF(${cA}${r}:${cZ}${r},"Fail")`, v: k.R, s: 'calc' },
          { f: `IFERROR(${cQ}${r}/(${NC}-COUNTIF(${cA}${r}:${cZ}${r},"N/A")),0)`, v: k.S, s: 'calcPct' },
          { f: `COUNTIFS(${NR}!$C$6:$C$${NL},A${r},${NR}!$H$6:$H$${NL},"Open")`, v: k.T, s: 'calc' },
          { f: `IF(${cR}${r}>0,"Has failure",IF(${cQ}${r}+COUNTIF(${cA}${r}:${cZ}${r},"N/A")=${NC},"Complete",IF(${cQ}${r}=0,"Not started","In progress")))`, v: k.U, s: 'calc' },
          { f: `IF(${cU}${r}="Complete","-",INDEX($${cA}$4:$${cZ}$4,MATCH(1,INDEX(--((${cA}${r}:${cZ}${r}="Pending")+(${cA}${r}:${cZ}${r}="Fail")>0),0),0)))`, v: k.V === '-' ? '-' : k.V.name_en, s: 'calc' },
          { f: `IF(OR(AND(${I}${r}="Pass",OR(${G}${r}<>"Pass",${Hc}${r}<>"Pass")),AND(${M}${r}="Pass",OR(${G}${r}<>"Pass",${Hc}${r}<>"Pass",${K}${r}<>"Pass")),AND(${Nn}${r}="Pass",${M}${r}<>"Pass")),"SEQUENCE ALERT","")`, v: k.W ? 'SEQUENCE ALERT' : '', s: 'calc' },
          u.remarks || '']);
      });

      // Test Records
      const tr = [[{ v: 'Test Records - pressure, vacuum and refrigerant charge per villa', s: 'title' }],
        ['Allowed pressure drop (MPa)', { v: Number(p.lim_pressure_drop), s: 'input' }, null, null, 'Vacuum target (microns, max)', { v: Number(p.lim_vacuum_max), s: 'input' }, null, null,
          'Vacuum hold (min, min)', { v: Number(p.lim_vacuum_hold), s: 'input' }, null, null, 'Charge tolerance (%)', { v: Number(p.lim_charge_tol), s: 'input' }],
        ["Yellow limits are typical or assumed figures, not your brand's rules: confirm each against the manufacturer manual. Pressure drop limit must be adjusted for temperature change during the test."]];
      tr[3] = H(['Villa', 'Outdoor unit / system ID', 'Pressure test date', 'Test pressure (MPa)', 'Hold (hours)', 'Start (MPa)', 'End (MPa)', 'Drop (MPa)', 'Pressure check',
        'Vacuum date', 'Vacuum reached (microns)', 'Vacuum hold (min)', 'Vacuum rise (microns)', 'Vacuum check', 'Calculated charge (kg)', 'Actual charge (kg)',
        'Variance (kg)', 'Variance (%)', 'Charge check', 'Cylinder no.', 'Inspector']);
      tr[4] = [];
      d.units.forEach((u, i) => {
        const r = 6 + i, t = d.tests.get(u.id) || {}, c = F.test(t, p);
        const nv = (x) => (blank(x) ? '' : Number(x));
        tr.push([{ f: `${VT}!A${5 + i}`, v: u.code, s: 'calc' }, t.system_id || '', t.pressure_date || '', nv(t.test_pressure), nv(t.hold_hours), nv(t.start_mpa), nv(t.end_mpa),
          { f: `IF(OR(F${r}="",G${r}=""),"",F${r}-G${r})`, v: c.H, s: 'calc' },
          { f: `IF(H${r}="","",IF(H${r}<=$B$2,"OK","CHECK"))`, v: c.I, s: 'calc' },
          t.vacuum_date || '', nv(t.vacuum_microns), nv(t.vacuum_hold_min), nv(t.vacuum_rise),
          { f: `IF(K${r}="","",IF(AND(K${r}<=$F$2,L${r}>=$J$2,M${r}<=50),"OK","CHECK"))`, v: c.N, s: 'calc' },
          nv(t.charge_calc_kg), nv(t.charge_actual_kg),
          { f: `IF(OR(O${r}="",P${r}=""),"",P${r}-O${r})`, v: c.Q, s: 'calc' },
          { f: `IF(Q${r}="","",IFERROR(Q${r}/O${r},""))`, v: c.R, s: 'calcPct' },
          { f: `IF(R${r}="","",IF(ABS(R${r})<=$N$2,"OK","CHECK"))`, v: c.S, s: 'calc' },
          t.cylinder_no || '', t.inspector || '']);
      });
      const TL = 5 + Math.max(n, 1);

      // NCR Register
      const codeOf = Object.fromEntries(d.units.map((u) => [u.id, u.code]));
      const nr = [[{ v: 'NCR Register - every failed inspection item', s: 'title' }],
        ['Add one row per failure. Status Open counts against the villa in Villa Tracker. Set Closed only after you re-inspect.']];
      nr[4] = H(['NCR no.', 'Date raised', 'Villa', 'Checkpoint', 'Description', 'Responsible', 'Due date', 'Status', 'Date closed']);
      d.ncrs.forEach((x) => nr.push([x.ncr_no, x.date_raised || '', codeOf[x.unit_id] || '', S.checkpoints.find((c) => c.key === x.checkpoint)?.name_en || '',
        x.description, x.responsible || '', x.due_date || '', x.status === 'open' ? 'Open' : 'Closed', x.date_closed || '']));

      const resCf = (sqref) => ({ sqref, rules: [{ formula: '"Pass"', dxf: 0 }, { formula: '"Fail"', dxf: 1 }, { formula: '"Pending"', dxf: 2 }, { formula: '"N/A"', dxf: 3 }] });
      const okCf = (sqref) => ({ sqref, rules: [{ formula: '"OK"', dxf: 0 }, { formula: '"CHECK"', dxf: 5 }] });
      const blob = X.writeWorkbook([
        { name: 'How to use', rows: guideRows(), opts: { widths: [3, 120] } },
        { name: 'Dashboard', rows: dash, opts: { widths: [34, 10, 10, 10, 10, 18] } },
        { name: 'Villa Tracker', rows: vt, opts: {
          widths: [12, 10, 10, ...cps.map(() => 13), 8, 8, 11, 10, 13, 26, 16, 30], freezeRow: 4, freezeCol: 1, autoFilter: `A4:${col(10 + NC)}${L}`,
          validations: [{ sqref: `${cA}5:${cZ}${L}`, list: '"Pending,Pass,Fail,N/A"' }],
          cf: [resCf(`${cA}5:${cZ}${L}`), { sqref: `${cU}5:${cU}${L}`, rules: [{ formula: '"Has failure"', dxf: 5 }, { formula: '"Complete"', dxf: 0 }] }, { sqref: `${cW}5:${cW}${L}`, rules: [{ formula: '"SEQUENCE ALERT"', dxf: 4 }] }] } },
        { name: 'Test Records', rows: tr, opts: { widths: [14, 14, 12, 10, 9, 9, 9, 10, 11, 12, 12, 11, 12, 11, 12, 12, 10, 10, 11, 14, 16], freezeRow: 4, freezeCol: 1,
          cf: [okCf(`I6:I${TL}`), okCf(`N6:N${TL}`), okCf(`S6:S${TL}`)] } },
        { name: 'NCR Register', rows: nr, opts: { widths: [12, 12, 10, 24, 55, 18, 12, 9, 12], freezeRow: 5,
          validations: [{ sqref: `H6:H${NL}`, list: '"Open,Closed"' }, { sqref: `C6:C${NL}`, list: `${VT}!$A$5:$A$${L}` }, { sqref: `D6:D${NL}`, list: `${VT}!$${cA}$4:$${cZ}$4` }],
          cf: [{ sqref: `H6:H${NL}`, rules: [{ formula: '"Open"', dxf: 1 }, { formula: '"Closed"', dxf: 0 }] }] } }
      ]);
      // اسم إنجليزي: بعض المتصفحات تتجاهل الأسماء العربية فينزل الملف باسم "download" بلا امتداد
      A.download(blob, `VRF_QC_Tracker-${today()}.xlsx`);
      toast('تم تنزيل ملف Excel');
    } catch (e) { A.fail(e); }
  }

  function guideRows() {
    const t = [
      'VRF villa QC tracker', 'One row per villa. You update it after each inspection; the dashboard and alerts update by themselves.', '', 'How it works',
      '1. Contractor requests an inspection (RFI) for a villa and a checkpoint, e.g. V-014 pressure test.',
      '2. You inspect using the ITP checklist for that item (item numbers are in the tracker headers, row 3).',
      "3. Open 'Villa Tracker', find the villa, and pick Pass, Fail, N/A or Pending from the dropdown in that checkpoint column.",
      "4. Pressure, vacuum and refrigerant charge values go in 'Test Records' (same villa row order). The sheet flags readings outside the limits in the yellow cells.",
      "5. If anything fails, set the checkpoint to Fail and add a line in 'NCR Register'. Close it there only after you re-inspect and the fix is verified.",
      "6. 'Dashboard' shows progress by checkpoint, the villas with failures, and sequence alerts (e.g. insulation marked Pass before pressure test and vacuum).",
      '', 'Exported from the Surour app. The app is the master copy: enter results in the app.'];
    return [[], ...t.map((x, i) => [null, i === 0 || x === 'How it works' ? { v: x, s: 'title' } : x])];
  }

  /* ==========================================================
     استيراد ملف VRF QC Tracker
     ========================================================== */
  const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const isEx = (v) => /example/i.test(String(v ?? ''));
  const numOr = (v) => (blank(v) || !Number.isFinite(Number(v)) ? null : Number(v));
  const RES_FROM = { pass: 'pass', fail: 'fail', 'n/a': 'na', pending: 'pending' };

  function importDialog(p) {
    const file = h('input', { type: 'file', accept: '.xlsx' });
    const out = h('div', { class: 'stack sm' });
    A.modal('استيراد ملف VRF QC Tracker', h('div', { class: 'stack sm' },
      h('p', { class: 'muted small' }, `يقرأ ${W.theMany} (Villa, Zone, Crew, Remarks) ونتائج المراحل من Villa Tracker، والقراءات والحدود الصفراء من Test Records، والحالات من NCR Register. ${W.theMany} الجديدة تُضاف، والقيم في الملف تحلّ محل الحالية.`),
      A.field('ملف Excel', file), out),
    [{ label: 'استيراد', cls: 'primary', run: async () => {
      if (!file.files[0]) { toast('اختر الملف', 'error'); return false; }
      await runImport(p, file.files[0], out);
      return false;   // تبقى النافذة مفتوحة لعرض النتيجة
    } }]);
  }

  async function runImport(p, fileObj, out) {
    const say = (t, cls = 'muted') => { clear(out).appendChild(h('p', { class: cls }, t)); };
    let wb;
    try { wb = await X.readWorkbook(await fileObj.arrayBuffer()); } catch (e) { return say('تعذّرت قراءة الملف: ' + (e.message || ''), 'err'); }
    const cps = S.checkpoints;
    const sheet = (re) => Object.entries(wb).find(([k]) => re.test(k))?.[1];
    const vt = sheet(/villa tracker/i);
    if (!vt) return say('لم أجد ورقة Villa Tracker', 'err');
    const hr = vt.findIndex((r) => r && norm(r[0]) === 'villa');
    if (hr < 0) return say('لم أجد صف العناوين في Villa Tracker', 'err');
    const head = vt[hr].map(norm);
    const ci = (name) => head.indexOf(norm(name));
    const LEGACY = { piping: 'Piping and brazing', piping_ext: 'Piping and brazing' };
    const cpCol = (c) => (ci(c.name_en) >= 0 ? ci(c.name_en) : LEGACY[c.key] ? ci(LEGACY[c.key]) : -1);
    const units = [];
    for (let r = hr + 1; r < vt.length; r++) {
      const row = vt[r];
      if (!row || blank(row[0]) || isEx(row[0])) continue;
      const results = {};
      cps.forEach((c) => { const i = cpCol(c); const v = i >= 0 ? RES_FROM[norm(row[i])] : null; if (v) results[c.key] = v; });
      const s = (i, m) => (i >= 0 && !blank(row[i]) ? String(row[i]).trim().slice(0, m) : null);
      units.push({ code: String(row[0]).trim().slice(0, 40), zone: s(ci('zone'), 60), crew: s(ci('crew'), 60), remarks: s(ci('remarks'), 2000), results, position: units.length + 1 });
    }

    // Test Records
    const tests = [];
    let limits = null;
    const ts = sheet(/test records/i);
    if (ts) {
      const l = ts[1] || [];
      if ([l[1], l[5], l[9], l[13]].every((x) => typeof x === 'number')) limits = { lim_pressure_drop: l[1], lim_vacuum_max: l[5], lim_vacuum_hold: l[9], lim_charge_tol: l[13] };
      const th = ts.findIndex((r) => r && norm(r[0]) === 'villa');
      if (th >= 0) {
        const hh = ts[th].map(norm);
        const tc = (n) => hh.indexOf(norm(n));
        const map = { system_id: 'Outdoor unit / system ID', pressure_date: 'Pressure test date', test_pressure: 'Test pressure (MPa)', hold_hours: 'Hold (hours)',
          start_mpa: 'Start (MPa)', end_mpa: 'End (MPa)', vacuum_date: 'Vacuum date', vacuum_microns: 'Vacuum reached (microns)', vacuum_hold_min: 'Vacuum hold (min)',
          vacuum_rise: 'Vacuum rise (microns)', charge_calc_kg: 'Calculated charge (kg)', charge_actual_kg: 'Actual charge (kg)', cylinder_no: 'Cylinder no.', inspector: 'Inspector' };
        for (let r = th + 1; r < ts.length; r++) {
          const row = ts[r];
          if (!row || blank(row[0]) || isEx(row[0])) continue;
          const t = { code: String(row[0]).trim() };
          let any = false;
          for (const [k, name] of Object.entries(map)) {
            const v = tc(name) >= 0 ? row[tc(name)] : null;
            if (blank(v)) continue;
            any = true;
            t[k] = /date/.test(k) ? X.excelDate(v) : ['system_id', 'cylinder_no', 'inspector'].includes(k) ? String(v).slice(0, 120) : numOr(v);
          }
          if (any) tests.push(t);
        }
      }
    }

    // NCR Register
    const ncrs = [];
    const ns = sheet(/ncr/i);
    if (ns) {
      const nh = ns.findIndex((r) => r && norm(r[0]) === 'ncr no.');
      if (nh >= 0) {
        const hh = ns[nh].map(norm);
        const g = (row, n) => row[hh.indexOf(norm(n))];
        for (let r = nh + 1; r < ns.length; r++) {
          const row = ns[r];
          if (!row || isEx(row[0]) || blank(g(row, 'Villa')) || blank(g(row, 'Description'))) continue;
          const cp = cps.find((c) => norm(c.name_en) === norm(g(row, 'Checkpoint')))
            || (norm(g(row, 'Checkpoint')) === norm('Piping and brazing') ? cps.find((c) => c.key === 'piping') : null);
          if (!cp) continue;
          ncrs.push({ ncr_no: String(g(row, 'NCR no.') || '').slice(0, 40), date_raised: X.excelDate(g(row, 'Date raised')) || today(), code: String(g(row, 'Villa')).trim(),
            checkpoint: cp.key, description: String(g(row, 'Description')).slice(0, 2000), responsible: blank(g(row, 'Responsible')) ? null : String(g(row, 'Responsible')).slice(0, 120),
            due_date: X.excelDate(g(row, 'Due date')), status: /closed/i.test(String(g(row, 'Status') || '')) ? 'closed' : 'open', date_closed: X.excelDate(g(row, 'Date closed')) });
        }
      }
    }

    // المنفّذ: اسم Crew يُطابَق مع الفنيين والمقاولين (أ/ا، ة/ه…)، والاسم غير الموجود يُضاف مقاولاً (الفني يُضاف بحساب)
    const known = new Map(S.crews.map((c) => [A.nameKey(c.name), c.id]));
    const newCrews = [...new Map(units.filter((u) => u.crew && !known.has(A.nameKey(u.crew)))
      .map((u) => [A.nameKey(u.crew), u.crew.replace(/\s+/g, ' ')])).values()];

    const d = await A.loadProject(p.id, true);
    const existing = new Map(d.units.map((u) => [u.code, u]));
    const changes = units.reduce((s, u) => s + Object.entries(u.results).filter(([k, v]) => v !== (existing.get(u.code)?.results?.[k] || 'pending')).length, 0);
    if (!await confirmBox({ title: 'تأكيد الاستيراد', okText: 'استيراد',
      body: `في الملف ${units.length} ${W.one} (${units.filter((u) => !existing.has(u.code)).length} جديدة)، و${changes} نتيجة ستتغير، و${tests.length} سطر قراءات، و${ncrs.length} NCR${newCrews.length ? `، وسيُضاف ${newCrews.length} مقاول جديد لقائمة الفنيين والمقاولين (${newCrews.join('، ')})` : ''}. هل تتابع؟` })) return say('أُلغي الاستيراد');
    A.modal('جارٍ الاستيراد…', out, []);

    const errors = [];
    try {
      if (newCrews.length) {
        say('المقاولون…');
        const c = await S.sb.from('crews').insert(newCrews.map((name) => ({ name, kind: 'contractor' }))).select();
        if (c.error) throw c.error;
        c.data.forEach((x) => { S.crews.push(x); known.set(A.nameKey(x.name), x.id); });
        S.crews.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      }
      say(`${W.theMany}…`);
      const rows = units.map((u) => ({ project_id: p.id, code: u.code, zone: u.zone, crew_id: u.crew ? known.get(A.nameKey(u.crew)) || null : null, remarks: u.remarks, position: u.position }));
      const fresh = rows.filter((r) => !existing.has(r.code));
      for (let i = 0; i < fresh.length; i += 500) {
        const r = await S.sb.from('units').insert(fresh.slice(i, i + 500));
        if (r.error) throw r.error;
      }
      // تعديل الوحدات الموجودة: 10 طلبات بالتوازي بدل واحد بعد واحد
      const edits = rows.filter((r) => { const e = existing.get(r.code); return e && (e.zone !== r.zone || (e.crew_id || null) !== r.crew_id || e.remarks !== r.remarks || e.position !== r.position); });
      for (let i = 0; i < edits.length; i += 10) {
        await Promise.all(edits.slice(i, i + 10).map(async (r) => {
          const x = await S.sb.from('units').update({ zone: r.zone, crew_id: r.crew_id, remarks: r.remarks, position: r.position }).eq('id', existing.get(r.code).id);
          if (x.error) errors.push(r.code + ': ' + A.errText(x.error));
        }));
      }
      const d2 = await A.loadProject(p.id, true);
      const byCode = new Map(d2.units.map((u) => [u.code, u]));

      // النتائج المتغيّرة فقط، بدفعات من 500 عبر دالة set_unit_checks (طلب واحد لكل دفعة بدل طلب لكل خانة)
      let done = 0;
      const delta = [];
      for (const u of units) {
        const cur = byCode.get(u.code);
        for (const [k, v] of Object.entries(u.results)) if (v !== (cur.results?.[k] || 'pending')) delta.push({ unit_id: cur.id, checkpoint: k, result: v, code: u.code });
      }
      let rpc = true;
      for (let i = 0; i < delta.length; i += 500) {
        const part = delta.slice(i, i + 500);
        if (rpc) {
          const r = await S.sb.rpc('set_unit_checks', { p_rows: part.map(({ unit_id, checkpoint, result }) => ({ unit_id, checkpoint, result })) });
          if (!r.error) { done += part.length; say(`النتائج: ${done} من ${changes}…`); continue; }
          if (!/set_unit_checks|PGRST202|function/i.test(r.error.message || '')) { errors.push(A.errText(r.error)); continue; }
          rpc = false;   // القاعدة بلا الدالة بعد: نرجع للطريقة القديمة
        }
        for (const x of part) {
          const r = await S.sb.from('unit_checks').update({ result: x.result }).eq('unit_id', x.unit_id).eq('checkpoint', x.checkpoint);
          if (r.error) errors.push(`${x.code} ${x.checkpoint}: ${A.errText(r.error)}`); else done++;
          if (done % 10 === 0) say(`النتائج: ${done} من ${changes}…`);
        }
      }
      say('القراءات…');
      // القراءات بدفعات من 500 في طلب واحد لكل دفعة
      let tDone = 0;
      const tRows = [];
      for (const t of tests) {
        const u = byCode.get(t.code);
        if (!u) { errors.push(t.code + `: ${W.the} غير موجودة (Test Records)`); continue; }
        const { code: _code, ...row } = t;
        tRows.push({ ...row, unit_id: u.id });
      }
      for (let i = 0; i < tRows.length; i += 500) {
        const part = tRows.slice(i, i + 500);
        const r = await S.sb.from('test_records').upsert(part, { onConflict: 'unit_id' });
        if (r.error) errors.push(A.errText(r.error)); else tDone += part.length;
      }
      if (limits) {
        const r = await S.sb.from('projects').update(limits).eq('id', p.id).select().maybeSingle();
        if (!r.error && r.data) Object.assign(p, r.data);
      }
      let nDone = 0;
      // NCR الموجودة برقمها تُحدَّث بدل تكرارها عند إعادة استيراد نفس الملف
      const curNcrs = (await S.sb.from('ncrs').select('id, ncr_no').eq('project_id', p.id)).data || [];
      const byNo = new Map(curNcrs.map((n) => [n.ncr_no, n.id]));
      for (const x of ncrs) {
        const u = byCode.get(x.code);
        if (!u) { errors.push(x.code + `: ${W.the} غير موجودة (NCR)`); continue; }
        const { code: _code, ...row } = x;
        const no = row.ncr_no || nextNcrNo([...byNo.keys()]);
        const r = byNo.has(no)
          ? await S.sb.from('ncrs').update({ ...row, ncr_no: no, unit_id: u.id }).eq('id', byNo.get(no))
          : await S.sb.from('ncrs').insert({ ...row, ncr_no: no, project_id: p.id, unit_id: u.id }).select('id').single();
        if (!r.error && !byNo.has(no)) byNo.set(no, r.data?.id);
        if (r.error) errors.push((x.ncr_no || x.code) + ': ' + A.errText(r.error)); else nDone++;
      }
      await A.loadProject(p.id, true); A.loadCrewUnits();
      UI.append(clear(out), [h('p', { class: 'ok-text' }, `✓ تم: ${A.unitCount(p, units.length)}، ونتائج ${num(done)}، وقراءات ${num(tDone)}، وحالات عدم مطابقة ${num(nDone)}.`),
        errors.length ? h('div', { class: 'err' }, h('b', null, `${errors.length} خطأ:`), h('ul', null, errors.slice(0, 30).map((e) => h('li', null, e)))) : null]);
      A.modal('اكتمل الاستيراد', out, [{ label: 'عرض Villa Tracker', cls: 'primary', run: () => { A.go(`project/${p.id}/tracker`); A.render(); } }]);
    } catch (e) {
      A.fail(e);
      A.modal('توقف الاستيراد', h('p', { class: 'err' }, A.errText(e)), []);
    }
  }
})();
