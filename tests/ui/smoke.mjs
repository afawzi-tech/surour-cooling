// اختبار دخاني للواجهة: يفتح كل صفحة رئيسية ببيانات وهمية (بلا اتصال بالقاعدة الحقيقية)
// على الكمبيوتر والهاتف، ويفشل إذا ظهر أي خطأ JavaScript أو صفحة فارغة.
// التشغيل: node tests/ui/smoke.mjs   (يحتاج Playwright وChromium)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const REF = 'ecfxadnbeuvuuxoocyjn';

// ---- البيانات الوهمية ----
const ids = { admin: '00000000-0000-0000-0000-0000000000a1', tech: '00000000-0000-0000-0000-0000000000c3',
  p1: '10000000-0000-0000-0000-000000000001', p2: '10000000-0000-0000-0000-000000000002', crew: '20000000-0000-0000-0000-000000000001' };
const schema = readFileSync(join(ROOT, 'supabase/schema.sql'), 'utf8');
const cpBlock = schema.slice(schema.indexOf('insert into public.qc_checkpoints'));
const checkpoints = [...cpBlock.matchAll(/\('([a-z_]+)',\s*(\d+),\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'\)/g)].slice(0, 14)
  .map(([, key, position, name_ar, name_en, itp_ref]) => ({ key, position: +position, name_ar, name_en, itp_ref }));
if (checkpoints.length !== 14) throw new Error('لم أجد المراحل الـ14 في schema.sql');
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const lim = { lim_pressure_drop: 0.02, lim_vacuum_max: 500, lim_vacuum_hold: 60, lim_charge_tol: 0.05 };
const projects = [
  { id: ids.p1, client: 'بيت الاختبار', project_type: 'houses', unit_label: 'بيت', governorate: 'بغداد', city: 'الكرادة', brand: 'LG',
    customer_name: 'عميل', customer_phone: '07700000000', map_url: 'https://www.google.com/maps?q=33.31,44.36', start_date: day(-20), due_date: day(10), created_at: day(-20), ...lim },
  { id: ids.p2, client: 'مجمّع الاختبار', project_type: 'compound', unit_label: 'فيلا', governorate: 'البصرة', brand: 'Midea',
    start_date: day(-40), due_date: day(-1), created_at: day(-40), ...lim }
];
const stages = [
  { project_id: ids.p1, checkpoint: 'site_ready', status: 'done', start_date: day(-20), end_date: day(-15), crew_id: ids.crew, updated_at: day(-15) },
  { project_id: ids.p1, checkpoint: 'equipment_set', status: 'in_progress', start_date: day(-15), crew_id: ids.crew, updated_at: day(-2) }
];
const units = ['V-001', 'V-002', 'V-003'].map((code, i) => ({ id: `30000000-0000-0000-0000-00000000000${i}`, project_id: ids.p2, code, zone: 'A',
  crew_id: ids.crew, position: i, created_at: day(-30),
  results: i === 0 ? Object.fromEntries(checkpoints.map((c) => [c.key, 'pass'])) : i === 1 ? { site_ready: 'pass', pressure_test: 'fail' } : {} }));
const tests = [{ unit_id: units[1].id, start_mpa: 4.15, end_mpa: 4.1, vacuum_microns: 400, vacuum_hold_min: 60, vacuum_rise: 10,
  pressure_by: ids.tech, pressure_at: day(-3), units: { project_id: ids.p2 } }];
const ncrs = [{ id: '40000000-0000-0000-0000-000000000001', project_id: ids.p2, unit_id: units[1].id, ncr_no: 'NCR-001', checkpoint: 'pressure_test',
  status: 'open', date_raised: day(-3), due_date: day(-1), description: 'هبوط ضغط' }];
const people = [
  { id: ids.admin, full_name: 'مدير تجربة', role: 'admin', active: true, crew_id: null, created_at: day(-100) },
  { id: ids.tech, full_name: 'فني تجربة', role: 'technician', active: true, crew_id: ids.crew, created_at: day(-50) }];
const TABLES = {
  projects, qc_checkpoints: checkpoints, project_stages: stages, unit_overview: units, units, test_records: tests, ncrs,
  crews: [{ id: ids.crew, name: 'فني تجربة', kind: 'internal', profile_id: ids.tech, active: true, governorates: ['بغداد'], created_at: day(-60) },
    { id: '20000000-0000-0000-0000-000000000002', name: 'مقاول تجربة', kind: 'contractor', active: true, governorates: [], created_at: day(-60) }],
  crew_unit_stats: [{ crew_id: ids.crew, project_id: ids.p2, units: 3, done: 1, in_progress: 0, failing: 1 }],
  stage_requests: [{ id: '50000000-0000-0000-0000-000000000001', project_id: ids.p1, checkpoint: 'equipment_set', action: 'start', status: 'pending',
    requested_by: ids.tech, requested_at: day(-1) }],
  unit_checks: [], audit_log: [{ id: 1, at: day(-1), actor: ids.admin, table_name: 'projects', action: 'UPDATE', new_data: { client: 'بيت الاختبار' } }],
  backups: [{ id: 1, taken_at: day(0), kind: 'auto', counts: { projects: 2 }, size_bytes: 20480 }],
  project_tasks: [{ id: '60000000-0000-0000-0000-000000000001', project_id: ids.p1, title: 'جلب مواد', priority: 'urgent', status: 'todo',
    assignee: ids.tech, due_date: day(1), position: 1, created_at: day(-2), updated_at: day(-2) }],
  task_requests: [], comments: [{ id: '70000000-0000-0000-0000-000000000001', project_id: ids.p1, task_id: null, body: 'المواد ناقصة',
    mentions: [ids.admin], author: ids.tech, created_at: day(-1) }],
  notifications: [{ id: '80000000-0000-0000-0000-000000000001', user_id: ids.admin, kind: 'mention', title: 'فني تجربة ذكرك', body: 'المواد ناقصة',
    link: '#/project/' + ids.p1 + '/talk', read_at: null, created_at: day(-1) }],
  site_visits: [{ id: 'a1000000-0000-0000-0000-000000000001', project_id: ids.p1, kind: 'maintenance', status: 'scheduled', visit_date: day(-1), visit_time: '09:00:00', crew_id: ids.crew, notes: 'فحص' },
    { id: 'a1000000-0000-0000-0000-000000000002', project_id: ids.p2, kind: 'emergency', status: 'done', visit_date: day(-3), crew_id: null }],
  push_subscriptions: [], project_files: [{ id: '90000000-0000-0000-0000-000000000001', project_id: ids.p1, path: ids.p1 + '/a.pdf', name: 'العقد.pdf',
    kind: 'contract', size: 1000, staff_only: false, uploaded_by: ids.admin, created_at: day(-3) }]
};
const RPC = {
  tech_performance: people.map((p) => ({ user_id: p.id, full_name: p.full_name, role: p.role, active: true, crew_id: p.crew_id,
    readings: 3, pressure: 1, vacuum: 1, charge: 1, failed: 1, ncrs: 1, ncrs_open: 1, results: 2, reports: 1, reports_approved: 0,
    reports_rejected: 0, team_ncrs: 1, team_ncrs_open: 1, last_at: day(-1) })),
  take_backup: 2, backup_data: { app: 'surour', tables: {} }
};

// ---- خادم الملفات ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  try { res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(await readFile(join(ROOT, path))); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const patched = [];
let noVisits = false;   // القاعدة قبل ترحيل الزيارات
let down = false, serverErr = false;   // يحاكي انقطاع الشبكة
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function session(page, who) {
  const me = people.find((p) => p.id === ids[who]);
  const user = { id: me.id, email: who + '@x.iq', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
  const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: me.id, role: 'authenticated', exp: 4102444800 })}.x`;
  const tok = { access_token: jwt, refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user };
  await page.route(`https://${REF}.supabase.co/**`, (route) => {
    if (down) return route.abort('failed');
    if (serverErr) return route.fulfill({ status: 503, contentType: 'text/html', body: '<html>unavailable</html>' });
    const u = new URL(route.request().url());
    const json = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.pathname.startsWith('/auth/v1/')) return json(u.pathname.endsWith('/user') ? user : tok);
    if (u.pathname.startsWith('/storage/')) return route.fulfill({ status: 404, body: '{}' });
    const name = u.pathname.split('/').pop();
    if (noVisits && name === 'site_visits') return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: 'missing' }) });
    if (route.request().method() === 'PATCH' && name === 'unit_checks') { patched.push(route.request().postData()); return json((route.request().headers().accept || '').includes('vnd.pgrst.object') ? { result: 'pass' } : [{ result: 'pass' }]); }
    if (u.pathname.includes('/rpc/')) return json(RPC[name] ?? null);
    // تصفية بسيطة مثل PostgREST: ?عمود=eq.قيمة
    let rows = name === 'profiles' ? people : TABLES[name] ?? [];
    for (const [k, v] of u.searchParams) if (v.startsWith('eq.') && !k.includes('.')) rows = rows.filter((x) => String(x[k]) === v.slice(3));
    const single = (route.request().headers().accept || '').includes('vnd.pgrst.object');
    return json(single ? rows[0] ?? null : rows);
  });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(tok)]);
}

const ROUTES = ['home', 'projects', 'compounds', 'crews', 'techs', `techs/${ids.tech}`, 'reports', 'users', 'audit', 'backup',
  `project/${ids.p1}`, `project/${ids.p1}/settings`, `project/${ids.p2}`, `project/${ids.p2}/tracker`, `project/${ids.p2}/tests`,
  `project/${ids.p2}/ncr`, `project/${ids.p2}/guide`, `project/${ids.p2}/villa/${units[1].id}`,
  'calendar', 'map', 'visits', 'tasks', 'notifications', `project/${ids.p1}/tasks`, `project/${ids.p1}/talk`, `project/${ids.p1}/files`];

const browser = await chromium.launch();
const problems = [];
try {
  for (const [who, vp] of [['admin', { width: 1280, height: 900 }], ['admin', { width: 390, height: 844 }], ['tech', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await session(page, who);
    await page.goto(base + '#/home');
    try { await page.waitForSelector('#root .side', { state: 'attached', timeout: 10000 }); }
    catch (e) { throw new Error('لم يفتح التطبيق: ' + errs.join(' / ') + ' / ' + (await page.locator('body').innerText()).slice(0, 300)); }
    for (const r of ROUTES) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + r);
      await page.waitForTimeout(250);
      const text = (await page.locator('#root').innerText()).trim();
      const label = `${who} ${vp.width}px #/${r}`;
      if (text.length < 20) problems.push(`${label}: الصفحة فارغة`);
      if (/حدث خطأ غير متوقع/.test(text)) problems.push(`${label}: ظهرت رسالة خطأ`);
      errs.splice(0).forEach((e) => problems.push(`${label}: ${e}`));
    }
    await page.close();
  }

  // الخريطة: العلامة تظهر، واختيار نقطة من نموذج المشروع يكتب الرابط
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 404 }));
    await session(page, 'admin');
    await page.goto(base + '#/map');
    await page.waitForSelector('.map-pin', { timeout: 10000 }).catch(() => problems.push('الخريطة: لم تظهر علامة المشروع'));
    await page.evaluate((h) => { location.hash = h; }, `#/project/${ids.p1}/settings`);
    await page.getByRole('button', { name: 'حدّد على الخريطة' }).click();
    await page.waitForSelector('.map-box.pick .leaflet-tile-pane', { state: 'attached', timeout: 10000 });
    await page.locator('.map-box.pick').click({ position: { x: 60, y: 60 } });
    const url = await page.locator('.map-picker').locator('xpath=preceding-sibling::div[1]//input').inputValue();
    if (!/^https:\/\/www\.google\.com\/maps\?q=-?[\d.]+,-?[\d.]+$/.test(url)) problems.push('الخريطة: الرابط لم يُكتب ' + url);
    errs.forEach((e) => problems.push('الخريطة: ' + e));
    await page.close();
  }

  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    noVisits = true;
    await session(page, 'admin');
    await page.goto(base + '#/visits');
    await page.getByText('الزيارات غير مفعّلة بعد').waitFor({ timeout: 10000 }).catch(() => problems.push('الزيارات بلا جدول: لم تظهر رسالة عدم التفعيل'));
    errs.forEach((e) => problems.push('الزيارات بلا جدول: ' + e));
    noVisits = false;
    await page.close();
  }

  // طابور الإرسال: بلا اتصال يُحفظ، وعند رجوع الاتصال يُرسل مرة واحدة ويختفي
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await session(page, 'admin');
    await page.goto(base + '#/home');
    await page.waitForSelector('#root .side', { state: 'attached', timeout: 10000 });
    down = true;
    const r1 = await page.evaluate((u) => window.Outbox.submit({ kind: 'unit_check', id: 'uc:' + u + ':pressure_test', payload: { unit_id: u, checkpoint: 'pressure_test', result: 'pass' } }), units[1].id);
    if (!r1.queued) problems.push('الطابور: النتيجة لم تُحفظ بلا اتصال ' + JSON.stringify(r1));
    if ((await page.evaluate(() => window.Outbox.count())) !== 1) problems.push('الطابور: العدد المعلّق ليس 1');
    await page.waitForSelector('.ob-pill', { timeout: 3000 }).catch(() => problems.push('الطابور: الشارة لم تظهر'));
    down = false;
    patched.length = 0;
    await page.evaluate(() => window.Outbox.flush(true));
    if ((await page.evaluate(() => window.Outbox.count())) !== 0) problems.push('الطابور: بقي عمل معلّق بعد رجوع الاتصال');
    if (patched.length !== 1) problems.push(`الطابور: عدد الإرسالات ${patched.length} بدل 1`);
    await page.waitForSelector('.ob-pill', { state: 'detached', timeout: 3000 }).catch(() => problems.push('الطابور: الشارة لم تختفِ'));
    // خطأ خادم مؤقت (503) لا يحذف العمل المعلّق، وتعديلان متتاليان يبقيان prev الأصلي
    down = true;
    await page.evaluate((u) => window.Outbox.submit({ kind: 'unit_check', id: 'uc:' + u + ':site_ready', payload: { unit_id: u, checkpoint: 'site_ready', result: 'fail', prev: 'pending' } }), units[1].id);
    await page.evaluate((u) => window.Outbox.submit({ kind: 'unit_check', id: 'uc:' + u + ':site_ready', payload: { unit_id: u, checkpoint: 'site_ready', result: 'pass', prev: 'fail' } }), units[1].id);
    down = false; serverErr = true;
    await page.evaluate(() => window.Outbox.flush(true));
    if ((await page.evaluate(() => window.Outbox.count())) !== 1) problems.push('الطابور: خطأ 503 المؤقت حذف العمل المعلّق');
    serverErr = false; patched.length = 0;
    await page.evaluate(() => window.Outbox.flush(true));
    if ((await page.evaluate(() => window.Outbox.count())) !== 0 || patched.length !== 1) problems.push('الطابور: لم يُرسل العمل المعلّق بعد زوال الخطأ');
    errs.forEach((e) => problems.push('الطابور: ' + e));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }

if (problems.length) { console.error('مشاكل في الواجهة:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`الاختبار الدخاني نجح: ${ROUTES.length} صفحة × 3 (مدير على الكمبيوتر والهاتف، وفني على الهاتف) وطابور الإرسال بلا اتصال`);
