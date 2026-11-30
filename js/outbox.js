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

  /* ---------- هل الخطأ انقطاع اتصال؟ ---------- */
  const isNet = (e) => !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout|timed out|aborted/i.test(String((e && (e.message || e.name)) || e));

  /* ---------- الإرسال الفعلي لعمل واحد: {ok,row} | {net} | {err} ---------- */
  async function send(j) {
    const sb = S.sb;
    const p = j.payload;
    const bad = (e) => (isNet(e) ? { net: true } : { err: e });
    try {
      if (j.kind === 'unit_check') {
        const r = await sb.from('unit_checks').update({ result: p.result }).eq('unit_id', p.unit_id).eq('checkpoint', p.checkpoint).select('result').maybeSingle();
        if (r.error) return bad(r.error);
        return r.data ? { ok: true } : { err: 'permission denied' };
      }
      const table = j.kind === 'stage_request' ? 'stage_requests' : 'task_requests';
      if (j.blob && p.photo_path) {
        const up = await sb.storage.from(BUCKET).upload(p.photo_path, j.blob, { contentType: 'image/jpeg', upsert: false });
        // رُفعت في محاولة سابقة وضاع الرد: نكمل
        if (up.error && !/already exists|duplicate/i.test(up.error.message || '')) return bad(up.error);
      }
      let r = await sb.from(table).insert(p).select().single();
      if (r.error && r.error.code === '23505') {            // أُدرج سابقاً (ضاع الرد): نجلب السطر
        const ex = await sb.from(table).select('*').eq('id', p.id).maybeSingle();
        if (ex.data) r = { data: ex.data, error: null };
      }
      if (r.error) {
        const out = bad(r.error);
        if (out.err && p.photo_path) await sb.storage.from(BUCKET).remove([p.photo_path]).catch(() => {});
        return out;
      }
      return { ok: true, row: r.data };
    } catch (e) { return bad(e); }
  }

  /* ---------- تطبيق النتيجة على الشاشة ---------- */
  function applied(j, res) {
    if (j.kind === 'stage_request' && res.row) S.requests.unshift(res.row);
    if (j.kind === 'task_request' && res.row) (S.taskReqs ||= []).unshift(res.row);
  }

  /* ---------- الواجهة العامة ---------- */
  // يحاول الإرسال الآن، وإن انقطع الاتصال يحفظه: يعيد {ok,row} أو {queued:true} أو {err}
  async function submit(job) {
    job.id ||= uuid();
    job.user = S.user.id;
    job.created = Date.now();
    if (job.kind === 'unit_check') await del(job.id).catch(() => {});   // الأحدث يحلّ محل المعلّق لنفس البند
    const res = await send(job);
    if (res.ok || res.err) { refresh(); return res; }
    try { await put(job); } catch (e) { return { err: 'تعذّر الاتصال ولا يمكن الحفظ على الجهاز' }; }
    refresh();
    return { queued: true };
  }

  let flushing = false;
  async function flush(manual) {
    if (flushing || !S.sb || !S.user) return;
    flushing = true;
    let sent = 0, left = 0;
    try {
      for (const j of await mine()) {
        const res = await send(j);
        if (res.net) { left++; break; }
        await del(j.id);
        if (res.ok) { sent++; applied(j, res); } else toast(`رفض الخادم عملاً محفوظاً (${j.kind === 'unit_check' ? 'نتيجة فحص' : 'تقرير'}): ${A.errText(res.err)}`, 'error');
      }
    } catch (e) { console.warn(e); } finally { flushing = false; }
    if (sent) { toast(`أُرسل ${num(sent)} عمل كان بانتظار الاتصال`); if (!S._dirty) A.render(); }
    else if (manual && left) toast('لا يزال الاتصال غير متاح', 'error');
    refresh();
  }

  /* ---------- الشارة ---------- */
  let pill = null;
  async function refresh() {
    let n = 0;
    try { n = (await mine()).length; } catch (e) { /* لا IndexedDB */ }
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

  window.Outbox = { submit, flush, uuid, count: async () => (await mine()).length };
})();
