-- Smoke test for migrations 0028/0029 (two trips a day). Runs INSIDE one transaction that is rolled back: nothing stays.
-- Run: psql "<Frankfurt session pooler>" -q -f scripts/sql/smoke-0028.sql   (every line must say PASS)
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
begin;

-- ── fake data (own fake schools, never real ones) ──
insert into public.schools (id, name, bus_limit) values
  ('11111111-0000-4000-a000-000000000001', 'ZZ Smoke School', 2),
  ('11111111-0000-4000-a000-000000000002', 'ZZ Smoke School B', 1);
insert into auth.users (id, aud, role, email) values
  ('22222222-0000-4000-a000-000000000001', 'authenticated', 'authenticated', 'smoke-admin@rega.test'),
  ('22222222-0000-4000-a000-000000000002', 'authenticated', 'authenticated', 'smoke-driver@rega.test'),
  ('22222222-0000-4000-a000-000000000003', 'authenticated', 'authenticated', 'smoke-pmdriver@rega.test'),
  ('22222222-0000-4000-a000-000000000004', 'authenticated', 'authenticated', 'smoke-parent@rega.test'),
  ('22222222-0000-4000-a000-000000000005', 'authenticated', 'authenticated', 'smoke-adminb@rega.test');
insert into public.profiles (id, school_id, full_name, phone, role, consent_at) values
  ('22222222-0000-4000-a000-000000000001', '11111111-0000-4000-a000-000000000001', 'Smoke Admin', null, 'admin', null),
  ('22222222-0000-4000-a000-000000000002', '11111111-0000-4000-a000-000000000001', 'Smoke Driver', '+9647500001001', 'driver', null),
  ('22222222-0000-4000-a000-000000000003', '11111111-0000-4000-a000-000000000001', 'Smoke Afternoon Driver', '+9647500001002', 'driver', null),
  ('22222222-0000-4000-a000-000000000004', '11111111-0000-4000-a000-000000000001', 'Smoke Parent', '+9647500001003', 'parent', now()),
  ('22222222-0000-4000-a000-000000000005', '11111111-0000-4000-a000-000000000002', 'Smoke Admin Bee', null, 'admin', null);
insert into public.students (id, school_id, full_name, grade, gender) values
  ('33333333-0000-4000-a000-000000000001', '11111111-0000-4000-a000-000000000001', 'Smoke Kid One', '1', 'boy'),
  ('33333333-0000-4000-a000-000000000002', '11111111-0000-4000-a000-000000000001', 'Smoke Kid Two', '1', 'girl'),
  ('33333333-0000-4000-a000-000000000003', '11111111-0000-4000-a000-000000000001', 'Smoke Kid Three', '1', 'boy');
insert into public.parent_links (parent_id, student_id, school_id)
select '22222222-0000-4000-a000-000000000004', s.id, s.school_id from public.students s where s.full_name ilike 'Smoke Kid %';
insert into public.routes (id, school_id, name, type, driver_id, start_time) values
  ('44444444-0000-4000-a000-000000000001', '11111111-0000-4000-a000-000000000001', 'Smoke Route', 'morning', '22222222-0000-4000-a000-000000000002', '07:00'),
  ('44444444-0000-4000-a000-000000000002', '11111111-0000-4000-a000-000000000001', 'Smoke Old Afternoon', 'afternoon', '22222222-0000-4000-a000-000000000002', '13:30');
insert into public.route_stops (route_id, student_id, school_id, stop_order) values
  ('44444444-0000-4000-a000-000000000001', '33333333-0000-4000-a000-000000000001', '11111111-0000-4000-a000-000000000001', 1),
  ('44444444-0000-4000-a000-000000000001', '33333333-0000-4000-a000-000000000002', '11111111-0000-4000-a000-000000000001', 2),
  ('44444444-0000-4000-a000-000000000001', '33333333-0000-4000-a000-000000000003', '11111111-0000-4000-a000-000000000001', 3),
  ('44444444-0000-4000-a000-000000000002', '33333333-0000-4000-a000-000000000001', '11111111-0000-4000-a000-000000000001', 1);

select case when afternoon_start = '13:30' and start_time = '07:15' then 'PASS' else 'FAIL' end
  || ' old-style afternoon route becomes two-trip (morning 07:15, afternoon 13:30)'
from public.routes where id = '44444444-0000-4000-a000-000000000002';

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ── as the driver: morning trip ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000002","role":"authenticated"}', true);
insert into ids select 'morning', public.driver_start_trip('44444444-0000-4000-a000-000000000001', 'morning');
select public.driver_mark_stop((select v from ids where k = 'morning'), s, 'absent')
from unnest(array['33333333-0000-4000-a000-000000000001','33333333-0000-4000-a000-000000000002','33333333-0000-4000-a000-000000000003']::uuid[]) s;
select public.driver_end_trip((select v from ids where k = 'morning'));
-- old app: start without a leg = the route's old type
insert into ids select 'oldpm', public.driver_start_trip('44444444-0000-4000-a000-000000000002');
reset role;
select case when leg = 'afternoon' then 'PASS' else 'FAIL' end || ' old app: start without a leg starts the old type'
from public.trips where id = (select v from ids where k = 'oldpm');

-- ── as the admin: not completed after the morning ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000001","role":"authenticated"}', true);
select case when morning_status = 'finished' and afternoon_status is null and completed = false then 'PASS' else 'FAIL ' || concat_ws('|', day_off, morning_needed, morning_status, afternoon_needed, afternoon_status, completed) end
  || ' after the morning trip only: NOT completed'
from public.route_day_status() where route_id = '44444444-0000-4000-a000-000000000001';
update public.route_stops set rides = 'morning'
 where route_id = '44444444-0000-4000-a000-000000000001' and student_id = '33333333-0000-4000-a000-000000000002';
reset role;
select case when rides = 'morning' then 'PASS' else 'FAIL' end || ' admin marks a child "morning only"'
from public.route_stops where route_id = '44444444-0000-4000-a000-000000000001' and student_id = '33333333-0000-4000-a000-000000000002';

-- ── as admin B: cannot touch school A ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000005","role":"authenticated"}', true);
with u as (update public.routes set pm_driver_id = null where id = '44444444-0000-4000-a000-000000000001' returning 1)
select case when (select count(*) from u) = 0 then 'PASS' else 'FAIL' end || ' school B admin cannot change a school A route';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' school B admin sees no school A route day'
from public.route_day_status() where route_id = '44444444-0000-4000-a000-000000000001';
reset role;

-- ── as the driver: afternoon trip ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000002","role":"authenticated"}', true);
insert into ids select 'afternoon', public.driver_start_trip('44444444-0000-4000-a000-000000000001', 'afternoon');
select case when string_agg(full_name, ',' order by stop_order) = 'SMOKE KID THREE,SMOKE KID ONE' then 'PASS' else 'FAIL: ' || string_agg(full_name, ',' order by stop_order) end
  || ' afternoon list: reverse order, without the "morning only" child'
from public.driver_trip_stops((select v from ids where k = 'afternoon'));
do $$ begin
  perform public.driver_mark_stop((select v from ids where k = 'afternoon'), '33333333-0000-4000-a000-000000000002', 'absent');
  raise notice 'FAIL driver marked a "morning only" child on the afternoon trip';
exception when others then raise notice 'PASS driver cannot mark a "morning only" child on the afternoon trip (%)', sqlerrm;
end $$;
reset role;

-- ── as the parent ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000004","role":"authenticated"}', true);
select public.parent_give_consent();
select case when trip_id is null then 'PASS' else 'FAIL' end || ' parent of a "morning only" child does not see the afternoon bus'
from public.parent_child_live('33333333-0000-4000-a000-000000000002');
select case when trip_id = (select v from ids where k = 'afternoon') and route_type = 'afternoon' then 'PASS' else 'FAIL' end
  || ' parent of a child riding home sees the afternoon trip'
from public.parent_child_live('33333333-0000-4000-a000-000000000001');
select case when public.can_listen_trip('trip:' || (select v from ids where k = 'afternoon')) then 'PASS' else 'FAIL' end
  || ' parent may listen to the afternoon channel (child riding home)';
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' parent sees no route day list' from public.route_day_status();
reset role;

-- ── admin picks another afternoon driver ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000001","role":"authenticated"}', true);
do $$ begin
  update public.routes set pm_driver_id = '22222222-0000-4000-a000-000000000004' where id = '44444444-0000-4000-a000-000000000001';
  raise notice 'FAIL a parent was accepted as afternoon driver';
exception when others then raise notice 'PASS only a driver can be the afternoon driver (%)', sqlerrm;
end $$;
update public.routes set pm_driver_id = '22222222-0000-4000-a000-000000000003' where id = '44444444-0000-4000-a000-000000000001';
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000002","role":"authenticated"}', true);
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' morning driver no longer sees the afternoon homes'
from public.driver_trip_stops((select v from ids where k = 'afternoon'));
select case when public.can_listen_trip('trip:' || (select v from ids where k = 'afternoon')) then 'FAIL' else 'PASS' end
  || ' morning driver may not listen to the afternoon channel';
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000003","role":"authenticated"}', true);
select case when count(*) = 0 then 'PASS' else 'FAIL' end || ' afternoon driver does not see the morning trip'
from public.driver_trip_stops((select v from ids where k = 'morning'));
select case when count(*) = 2 then 'PASS' else 'FAIL' end || ' afternoon driver sees the afternoon homes'
from public.driver_trip_stops((select v from ids where k = 'afternoon'));
select public.driver_mark_stop((select v from ids where k = 'afternoon'), s, 'absent')
from unnest(array['33333333-0000-4000-a000-000000000001','33333333-0000-4000-a000-000000000003']::uuid[]) s;
select case when completed then 'PASS' else 'FAIL' end || ' afternoon driver sees the route completed'
from public.route_day_status() where route_id = '44444444-0000-4000-a000-000000000001';
reset role;

select case when status = 'finished' and end_reason = 'last_drop' then 'PASS' else 'FAIL' end
  || ' last child marked finishes the afternoon trip'
from public.trips where id = (select v from ids where k = 'afternoon');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-a000-000000000001","role":"authenticated"}', true);
select case when completed then 'PASS' else 'FAIL' end || ' both trips finished: admin sees "Completed for today"'
from public.route_day_status() where route_id = '44444444-0000-4000-a000-000000000001';
select case when public.admin_set_afternoon_order('44444444-0000-4000-a000-000000000001',
  array['33333333-0000-4000-a000-000000000001','33333333-0000-4000-a000-000000000003']::uuid[]) = 2 then 'PASS' else 'FAIL' end
  || ' admin sets an afternoon order';
select case when public.admin_set_route_stops('44444444-0000-4000-a000-000000000001',
  array['33333333-0000-4000-a000-000000000001','33333333-0000-4000-a000-000000000002','33333333-0000-4000-a000-000000000003']::uuid[]) = 3
  then 'PASS' else 'FAIL' end || ' admin saves the morning order again';
reset role;
select case when count(*) filter (where rides = 'morning') = 1 and count(*) filter (where pm_order is not null) = 2 then 'PASS' else 'FAIL' end
  || ' saving the morning order keeps "morning only" and the afternoon order'
from public.route_stops where route_id = '44444444-0000-4000-a000-000000000001';

-- ── the 2-hour end ──
update public.trips set status = 'running', started_at = now() - interval '130 minutes', ended_at = null, end_reason = null
 where id = (select v from ids where k = 'morning');
update public.trips set started_at = now() - interval '30 minutes' where id = (select v from ids where k = 'oldpm');
select public.cleanup_old_data();
select case when status = 'finished' and end_reason = 'auto_2h' then 'PASS' else 'FAIL' end || ' a trip running > 2 hours ends by itself'
from public.trips where id = (select v from ids where k = 'morning');
select case when status = 'running' then 'PASS' else 'FAIL' end || ' a trip running 30 minutes keeps running'
from public.trips where id = (select v from ids where k = 'oldpm');

rollback;
