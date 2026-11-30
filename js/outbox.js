/* ==========================================================
   طابور الإرسال بلا إنترنت (IndexedDB)
   إذا انقطع الاتصال أثناء حفظ نتيجة فحص أو إرسال تقرير بصورة، يُحفظ العمل في الجهاز
   ويُرسل تلقائياً عند رجوع الاتصال (وكل 30 ثانية ما دام فيه شيء معلّق).
   - كل عمل له معرّف يولّده الجهاز، فإعادة الإرسال لا تكرر السطر.
   - رفض الخادم (صلاحية أو تحقق) ليس انقطاعاً: يُبلَّغ المستخدم ولا يُحفظ بالطابور.
   ========================================================== */
(() => {
  'use strict';

  const { h, toast, num } = window.UI;
  const A = window.App;
  const S = A.state;
  const BUCKET = 'stage-photos';
  const DB = 'sorror-outbox', ST = 'jobs';

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  /* ---------- التخزين ---------- */
  let dbp = null;
  const open = () => (dbp ||= new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no indexedDB'));
    const q = window.indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(ST, { keyPath: 'id' });
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  }));
  async function tx(mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(ST, mode);
      const r = fn(t.objectStore(ST));
      t.oncomplete = () => res(r && r.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  }
  const put = (job) => tx('readwrite', (s) => s.put(job));
  const del = (id) => tx('readwrite', (s) => s.delete(id));
  const all = () => tx('readonly', (s) => s.getAll()).then((x) => (x || []).sort((a, b) => a.created - b.created));
  const mine = async () => (S.user ? (await all()).filter((j) => j.user === S.user.id) : []);

  /* ---------- تصنيف الخطأ ----------
     رفض نهائي = خطأ من PostgreSQL أو PostgREST (له رمز) بحالة 4xx غير 408/429. أي شيء آخر (انقطاع، 5xx، حدّ الطلبات،
     مشروع متوقف، صفحة بوابة) يُبقي العمل في الطابور ليُعاد لاحقاً، ولا يُحذف أبداً بسبب خطأ مؤقت. */
  const NETRE = /failed to fetch|networkerror|load failed|network request failed|fetch failed/i;
  function isNet(e, status) {
    if (!navigator.onLine) return true;
    const st = Number(status ?? e?.status ?? e?.statusCode) || 0;
    if (NETRE.test(String((e && (e.message || e.name)) || e))) return true;
    if (st === 0 || st === 408 || st === 429 || st >= 500) return true;
    const definite = e && typeof e === 'object' && (/^[0-9A-Z]{5}$/.test(e.code || '') || /^PGRST/.test(e.code || '') || (st >= 400 && st < 500 && e.message));
    return !definite;
  }

  /* ---------- الإرسال الفعلي لعمل واحد: {ok,row} | {net} | {err} ---------- */
  async function send(j) {
    const sb = S.sb;
    const p = j.payload;
    const bad = (e, st) => (isNet(e, st) ? { net: true } : { err: e });
    try {
      if (j.kind === 'unit_check') {
        let q = sb.from('unit_checks').update({ result: p.result }).eq('unit_id', p.unit_id).eq('checkpoint', p.checkpoint);
        if (j.queued && p.prev) q = q.eq('result', p.prev);     // لا نطغى على تعديل أحدث جرى أثناء الانقطاع
        const r = await q.select('result').maybeSingle();
        if (r.error) return bad(r.error, r.status);
        if (r.data) return { ok: true };
        return { err: j.queued && p.prev ? 'تغيّرت هذه النتيجة من جهة أخرى أثناء انقطاع الاتصال، حدّث الصفحة وسجّلها من جديد' : 'permission denied' };
      }
      const table = j.kind === 'stage_request' ? 'stage_requests' : 'task_requests';
      const existing = async () => (await sb.from(table).select('*').eq('id', p.id).maybeSingle()).data;
      const done = await existing().catch(() => null);          // أُدرج في محاولة سابقة ضاع ردّها (وربما اعتُمد)
      if (done) return { ok: true, row: done };
      if (j.blob && p.photo_path) {
        const up = await sb.storage.from(BUCKET).upload(p.photo_path, j.blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error && !/already exists|duplicate/i.test(up.error.message || '')) return bad(up.error, up.error.statusCode);
      }
      const r = await sb.from(table).insert(p).select().single();
      if (!r.error) return { ok: true, row: r.data };
      const again = await existing().catch(() => null);          // الإدراج نجح سابقاً ثم رُفض هنا بسبب حالة المرحلة: لا نحذف صورته
      if (again) return { ok: true, row: again };
      const out = bad(r.error, r.status);
      if (out.err && p.photo_path) await sb.storage.from(BUCKET).remove([p.photo_path]).catch(() => {});
      return out;
    } catch (e) { return bad(e); }
  }

  /* ---------- تطبيق النتيجة على الشاشة ---------- */
  function applied(j, res) {
    const add = (list) => { if (res.row && !list.some((x) => x.id === res.row.id)) list.unshift(res.row); };
    if (j.kind === 'stage_request') add(S.requests);
    if (j.kind === 'task_request') add(S.taskReqs ||= []);
  }

  /* ---------- قفل واحد: الإرسال والتفريغ لا يتداخلان ---------- */
  let chain = Promise.resolve();
  const locked = (fn) => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; };

  /* ---------- الواجهة العامة ---------- */
  // يحاول الإرسال الآن، وإن انقطع الاتصال يحفظه: يعيد {ok,row} أو {queued:true} أو {err}
  function submit(job) {
    return locked(async () => {
      job.id ||= uuid();
      job.user = S.user.id;
      job.created = Date.now();
      if (job.kind === 'unit_check') {                       // الأحدث يحلّ محل المعلّق لنفس البند، ويبقى 'prev' الأصلي (قيمة الخادم قبل الانقطاع)
        const old = await tx('readonly', (st) => st.get(job.id)).catch(() => null);
        if (old?.payload?.prev) job.payload.prev = old.payload.prev;
        await del(job.id).catch(() => {});
      }
      const res = await send(job);
      if (res.ok || res.err) { refresh(); return res; }
      job.queued = true;
      try { await put(job); } catch (e) { return { err: 'تعذّر الاتصال ولا يمكن الحفظ على الجهاز' }; }
      refresh();
      return { queued: true };
    });
  }

  let flushing = false;
  function flush(manual) {
    if (flushing || !S.sb || !S.user) return Promise.resolve();
    flushing = true;
    return locked(async () => {
      let sent = 0, left = 0;
      const uid = S.user?.id;
      try {
        for (const j0 of await mine()) {
          if (S.user?.id !== uid) break;                         // خرج المستخدم أو تبدّل أثناء التفريغ
          const j = await tx('readonly', (st) => st.get(j0.id));   // أحدث نسخة (قد يكون استُبدل)
          if (!j || j.user !== uid) continue;
          const res = await send(j);
          if (res.net) { left++; break; }
          if (S.user?.id !== uid) break;
          const cur = await tx('readonly', (st) => st.get(j.id));
          if (cur && cur.created === j.created) await del(j.id);  // لا نحذف إن جاء بعده عمل أحدث لنفس البند
          if (res.ok) { sent++; applied(j, res); } else toast(`رفض الخادم عملاً محفوظاً (${j.kind === 'unit_check' ? 'نتيجة فحص' : 'تقرير'}): ${A.errText(res.err)}`, 'error');
        }
      } catch (e) { console.warn(e); }
      if (sent) { toast(`أُرسل ${num(sent)} عمل كان بانتظار الاتصال`); if (!S._dirty) A.render(); }
      else if (manual && left) toast('لا يزال الاتصال غير متاح', 'error');
      refresh();
    }).finally(() => { flushing = false; });
  }

  /* ---------- الشارة ---------- */
  let pill = null;
  const queuedKeys = new Set();
  async function refresh() {
    let n = 0;
    queuedKeys.clear();
    try { const js = await mine(); n = js.length; js.forEach((j) => j.key && queuedKeys.add(j.key)); } catch (e) { /* لا IndexedDB */ }
    const off = !navigator.onLine;
    if (!n && !off) { pill?.remove(); pill = null; return; }
    const text = n ? `⏳ بانتظار الإرسال: ${num(n)}${off ? ' · بلا اتصال' : ''}` : 'بلا اتصال بالإنترنت';
    if (!pill) { pill = h('button', { type: 'button', class: 'ob-pill', 'aria-live': 'polite', onClick: () => flush(true) }); document.body.appendChild(pill); }
    pill.textContent = text;
    pill.classList.toggle('off', off);
  }

  window.addEventListener('online', () => { refresh(); flush(); });
  window.addEventListener('offline', refresh);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  setInterval(() => { if (navigator.onLine) mine().then((j) => { if (j.length) flush(); }, () => {}); }, 30000);
  setTimeout(() => { refresh(); flush(); }, 4000);

  window.Outbox = { submit, flush, uuid, refresh, queued: (k) => queuedKeys.has(k), count: async () => (await mine()).length };
})();
