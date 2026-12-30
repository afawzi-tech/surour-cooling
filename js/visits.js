/* ==========================================================
   الزيارات والصيانة: موعد لمشروع مع منفّذ.
   المدير والمشرف يضيفون ويعدّلون، والفني يرى الزيارات المسندة له فقط (الخادم يفرض ذلك).
   إذا لم يُطبَّق جدول site_visits بعد يبقى S.visits = null وتختفي الأقسام.
   ========================================================== */
(() => {
  'use strict';

  const { h, num, toast, confirmBox } = window.UI;
  const A = window.App;
  const S = A.state;

  const KIND = { maintenance: 'صيانة', inspection: 'كشف', installation: 'تركيب', emergency: 'طارئ' };
  const STATUS = { scheduled: 'مجدولة', done: 'تمت', cancelled: 'ملغاة' };
  const TABS = [['scheduled', 'القادمة'], ['done', 'المنجزة'], ['cancelled', 'الملغاة']];

  async function load(uid) {
    let data;
    try { data = await all(); }
    catch (e) {
      // خطأ مؤقت: تبقى البيانات السابقة وتظهر رسالة، ولا يُعامل كأن الجدول غير موجود
      data = missing(e) ? null : S.visits || [];
      if (data) A.fail(e);
    }
    if (S.user?.id !== uid) return;
    S.visits = data;
  }
  const missing = (e) => e?.code === 'PGRST205' || e?.code === '42P01';
  const all = () => A.fetchAll((a, b) => S.sb.from('site_visits').select('*').order('visit_date').order('id').range(a, b));
  // للنسخة الاحتياطية: من القاعدة مباشرة، ولا يُتسامح إلا مع عدم وجود الجدول
  const exportRows = () => all().catch((e) => { if (missing(e)) return []; throw e; });

  const sorted = (list) => list.slice().sort((a, b) => (a.visit_date + (a.visit_time || '')).localeCompare(b.visit_date + (b.visit_time || '')));
  const title = (v) => 'زيارة ' + KIND[v.kind];
  const projOf = (v) => S.projects.find((p) => p.id === v.project_id);

  async function save(v, patch) {
    const q = v ? S.sb.from('site_visits').update(patch).eq('id', v.id) : S.sb.from('site_visits').insert(patch);
    const r = await q.select().single();
    if (r.error) { A.fail(r.error); return false; }
    if (v) Object.assign(v, r.data); else S.visits.push(r.data);
    toast('تم الحفظ'); A.render();
    return true;
  }

  function form(v, projectId) {
    const opt = (cur) => ([k, l]) => h('option', { value: k, selected: cur === k }, l);
    const project = h('select', null, h('option', { value: '' }, 'اختر المشروع'),
      S.projects.slice().sort((a, b) => a.client.localeCompare(b.client, 'ar')).map((p) => h('option', { value: p.id, selected: (v?.project_id || projectId) === p.id }, p.client)));
    const kind = h('select', null, Object.entries(KIND).map(opt(v?.kind || 'maintenance')));
    const date = h('input', { type: 'date', dir: 'ltr', value: v?.visit_date || window.Core.todayStr() });
    const time = h('input', { type: 'time', dir: 'ltr', value: v?.visit_time?.slice(0, 5) || '' });
    const crew = h('select', null, h('option', { value: '' }, 'بدون منفّذ'),
      S.crews.filter((c) => c.active || c.id === v?.crew_id).map((c) => h('option', { value: c.id, selected: c.id === v?.crew_id }, c.name + (c.kind === 'contractor' ? ' (مقاول)' : ''))));
    const notes = h('textarea', { rows: 3, maxlength: 1000, value: v?.notes || '' });
    A.modal(v ? 'تعديل الزيارة' : 'زيارة جديدة', h('div', { class: 'form-grid' },
      A.field('المشروع', project, { wide: true }), A.field('النوع', kind), A.field('المنفّذ', crew),
      A.field('التاريخ', date), A.field('الوقت (اختياري)', time), A.field('ملاحظات', notes, { wide: true })),
    [{ label: 'حفظ', cls: 'primary', run: () => {
      if (!project.value) { toast('اختر المشروع', 'error'); return false; }
      if (!date.value) { toast('اختر التاريخ', 'error'); return false; }
      return save(v, { project_id: project.value, kind: kind.value, visit_date: date.value, visit_time: time.value || null,
        crew_id: crew.value || null, notes: notes.value.trim() || null });
    } }]);
  }

  async function remove(v) {
    if (!await confirmBox({ title: 'حذف الزيارة', body: `ستُحذف ${title(v)} بتاريخ ${v.visit_date} نهائياً.`, okText: 'حذف', danger: true })) return;
    const r = await S.sb.from('site_visits').delete().eq('id', v.id).select();
    if (r.error || !r.data?.length) return A.fail(r.error || 'permission denied');
    S.visits = S.visits.filter((x) => x.id !== v.id);
    toast('تم الحذف'); A.render();
  }

  function row(v, { showProject = true } = {}) {
    const p = projOf(v), crew = A.crewOf(v.crew_id), staff = A.isStaff();
    const late = v.status === 'scheduled' && v.visit_date < window.Core.todayStr();
    const safeMap = p?.map_url && A.MAP_URL.test(p.map_url) ? p.map_url : null;
    const btn = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn sm ' + cls, onClick: fn }, label);
    return h('li', { class: 'visit' + (late ? ' late' : '') + (v.kind === 'emergency' ? ' urgent' : '') },
      h('div', { class: 'visit-main' },
        h('b', null, title(v), showProject && p ? [' · ', h('a', { href: '#/project/' + p.id }, p.client)] : null),
        h('small', null, h('span', { dir: 'ltr' }, v.visit_date + (v.visit_time ? ' ' + v.visit_time.slice(0, 5) : '')),
          crew ? ' · ' + crew.name : '', late ? ' · فات موعدها' : v.status !== 'scheduled' ? ' · ' + STATUS[v.status] : ''),
        v.notes ? h('p', null, v.notes) : null),
      h('div', { class: 'visit-acts' },
        safeMap && v.status === 'scheduled' ? h('a', { class: 'btn sm', href: safeMap, target: '_blank', rel: 'noopener noreferrer' }, 'الموقع') : null,
        staff && v.status === 'scheduled' ? [btn('تمت', () => save(v, { status: 'done' }), 'primary'), btn('تعديل', () => form(v)), btn('إلغاء الزيارة', () => save(v, { status: 'cancelled' }), 'ghost')] : null,
        staff && v.status !== 'scheduled' ? [btn('إعادة جدولة', () => save(v, { status: 'scheduled' })), btn('حذف', () => remove(v), 'ghost')] : null));
  }

  let tab = 'scheduled';
  A.views.visits = {
    title: 'الزيارات والصيانة', allow: A.isStaff,
    render() {
      if (!S.visits) return A.empty('الزيارات غير مفعّلة بعد', 'تحتاج تطبيق تحديث قاعدة البيانات.');
      let list = sorted(S.visits.filter((v) => v.status === tab));
      if (tab !== 'scheduled') list = list.reverse();
      return h('div', { class: 'visits-page' },
        h('div', { class: 'tk-head' }, h('h1', null, 'الزيارات والصيانة'), h('button', { type: 'button', class: 'btn primary', onClick: () => form() }, '+ زيارة')),
        h('div', { class: 'sheet-tabs' }, TABS.map(([k, l]) => h('button', { type: 'button', class: 'sheet-tab' + (k === tab ? ' on' : ''),
          'aria-pressed': String(k === tab), onClick: () => { tab = k; A.render(); } }, `${l} ${num(S.visits.filter((v) => v.status === k).length)}`))),
        list.length ? h('ul', { class: 'visit-list' }, list.map((v) => row(v))) : h('p', { class: 'muted' }, 'لا زيارات هنا.'));
    }
  };

  // في صفحة المشروع: المجدولة كلها وآخر ثلاث منجزة
  function projectBox(p) {
    if (!S.visits) return null;
    const mine = sorted(S.visits.filter((v) => v.project_id === p.id));
    const list = [...mine.filter((v) => v.status === 'scheduled'), ...mine.filter((v) => v.status === 'done').reverse().slice(0, 3)];
    if (!list.length && !A.isStaff()) return null;
    return h('section', { class: 'card visits-box' },
      h('div', { class: 'row between' }, h('h2', null, 'الزيارات والصيانة'),
        A.isStaff() ? h('button', { type: 'button', class: 'btn sm', onClick: () => form(null, p.id) }, '+ زيارة') : null),
      list.length ? h('ul', { class: 'visit-list' }, list.map((v) => row(v, { showProject: false }))) : h('p', { class: 'muted small' }, 'لا زيارات لهذا المشروع بعد.'));
  }

  // عند الفني في "مهامي": زياراته القادمة
  function techBox() {
    const list = sorted((S.visits || []).filter((v) => v.status === 'scheduled'));
    return list.length ? h('section', { class: 'card visits-box' }, h('h2', null, `زياراتك القادمة (${num(list.length)})`), h('ul', { class: 'visit-list' }, list.map((v) => row(v)))) : null;
  }

  window.Visits = { load, exportRows, projectBox, techBox, title };
})();
