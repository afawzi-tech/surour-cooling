-- الزيارات والصيانة: الموظفون يكتبون، والفني يقرأ زياراته فقط.
\set ON_ERROR_STOP 1
\ir helpers.sql
\set S '00000000-0000-0000-0000-0000000000b2'
\set T '00000000-0000-0000-0000-0000000000c3'
\set X '00000000-0000-0000-0000-0000000000d4'

select pg_temp.login(:'S');
insert into public.projects (id, client) values ('10000000-0000-0000-0000-0000000000f1', 'مشروع الزيارات');
insert into public.site_visits (project_id, visit_date, crew_id, created_by)
  values ('10000000-0000-0000-0000-0000000000f1', current_date, (select id from public.crews where profile_id = :'T'), :'T');
insert into public.site_visits (project_id, visit_date, kind) values ('10000000-0000-0000-0000-0000000000f1', current_date + 1, 'emergency');
select pg_temp.ok((select count(*) = 2 and count(*) filter (where created_by = :'S') = 2 from public.site_visits), 'المنشئ يُضبط على الخادم');
update public.site_visits set status = 'done' where kind = 'maintenance';
select pg_temp.ok((select done_at is not null from public.site_visits where status = 'done'), 'تاريخ الإنجاز يُملأ');
reset role;

select pg_temp.login(:'T');
select pg_temp.ok((select count(*) = 1 from public.site_visits), 'الفني يرى زياراته فقط');
select pg_temp.expect_error($$insert into public.site_visits (project_id, visit_date) values ('10000000-0000-0000-0000-0000000000f1', current_date)$$, 'الفني يضيف زيارة');
update public.site_visits set status = 'cancelled';
delete from public.site_visits;
reset role;
select pg_temp.ok((select count(*) = 2 and count(*) filter (where status = 'cancelled') = 0 from public.site_visits), 'الفني لا يعدّل ولا يحذف');

select set_config('request.jwt.claim.sub', '', false);
update public.profiles set role = 'supervisor' where id = :'T';
select pg_temp.ok((select count(*) = 1 from public.site_visits where crew_id is not null), 'تغيير دور الفني لا يمسح منفّذ زياراته');
update public.profiles set role = 'technician' where id = :'T';

select pg_temp.login(:'X');
select pg_temp.ok((select count(*) = 0 from public.site_visits), 'الموقوف لا يرى شيئاً');
reset role;
