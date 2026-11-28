-- الفني يعمل وحده (بلا فرق)، والمراحل 14 بعد تقسيم التمديد واللحام إلى داخلي وخارجي.
\set ON_ERROR_STOP 1
\ir helpers.sql
\set A '00000000-0000-0000-0000-0000000000a1'
\set S '00000000-0000-0000-0000-0000000000b2'
\set T '00000000-0000-0000-0000-0000000000c3'

-- ---- المراحل ----
select pg_temp.ok((select count(*) = 14 and max(position) = 14 from public.qc_checkpoints), '14 مرحلة');
select pg_temp.ok((select position from public.qc_checkpoints where key = 'piping_ext') = 4, 'الخارجي بعد الداخلي');

-- ---- منفّذ الفني يُنشأ مع حسابه ----
select pg_temp.ok((select c.kind = 'internal' and c.active and p.crew_id = c.id
  from public.crews c join public.profiles p on p.id = c.profile_id where p.id = :'T'), 'للفني منفّذ مربوط بحسابه');
select pg_temp.ok(not exists (select 1 from public.crews where profile_id in (:'A', :'S')), 'المدير والمشرف بلا منفّذ');
update public.profiles set full_name = 'علي الفني' where id = :'T';
select pg_temp.ok((select name from public.crews where profile_id = :'T') = 'علي الفني', 'اسم المنفّذ يتبع اسم الحساب');

select pg_temp.login(:'S');
select pg_temp.expect_error($$insert into public.crews (name, kind) values ('فرقة', 'internal')$$, 'إضافة فني بلا حساب');
insert into public.crews (name) values ('مقاول جديد');
select pg_temp.ok((select kind from public.crews where name = 'مقاول جديد') = 'contractor', 'المنفّذ الجديد مقاول افتراضياً');
update public.crews set name = 'اسم آخر', active = false, phone = '07701234567' where profile_id = :'T';
select pg_temp.ok((select name = 'علي الفني' and active and phone = '07701234567' from public.crews where profile_id = :'T'),
  'المشرف يعدّل هاتف الفني فقط، لا اسمه ولا تفعيله');
select pg_temp.expect_error($$update public.crews set kind = 'internal' where name = 'مقاول جديد'$$, 'مقاول يتحوّل إلى فني');
reset role;

select pg_temp.login(:'A');
update public.profiles set crew_id = null where id = :'T';
select pg_temp.ok((select crew_id is not null from public.profiles where id = :'T'), 'منفّذ الفني لا يُغيَّر من الواجهة');
update public.profiles set active = false where id = :'T';
select pg_temp.ok((select not active from public.crews where profile_id = :'T'), 'إيقاف الحساب يوقف المنفّذ');
update public.profiles set active = true where id = :'T';
reset role;

-- ---- الفني يصير مشرفاً: منفّذه يُحذف إذا ما انسند له شيء ----
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e5', 'tech2@x.iq');
select pg_temp.ok(exists (select 1 from public.crews where profile_id = '00000000-0000-0000-0000-0000000000e5'), 'حساب جديد (فني افتراضياً) له منفّذ');
update public.profiles set role = 'supervisor' where id = '00000000-0000-0000-0000-0000000000e5';
select pg_temp.ok(not exists (select 1 from public.crews where profile_id = '00000000-0000-0000-0000-0000000000e5'), 'صار مشرفاً: حُذف منفّذه');

-- ---- اسم مكرر ----
insert into public.crews (name, kind) values ('سامي', 'contractor');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f6', 'tech3@x.iq');
update public.profiles set full_name = 'سامي' where id = '00000000-0000-0000-0000-0000000000f6';
select pg_temp.ok((select name from public.crews where profile_id = '00000000-0000-0000-0000-0000000000f6') = 'سامي (2)', 'الاسم المكرر يأخذ رقماً');

-- ---- وحدة جديدة تأخذ 14 بنداً ----
insert into public.projects (id, client) values ('66666666-6666-6666-6666-666666666666', 'مجمّع 14');
insert into public.units (id, project_id, code) values ('66666666-0000-0000-0000-000000000001', '66666666-6666-6666-6666-666666666666', 'V-1');
select pg_temp.ok((select count(*) from public.unit_checks where unit_id = '66666666-0000-0000-0000-000000000001') = 14, 'الوحدة الجديدة فيها 14 بنداً');
