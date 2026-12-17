-- Device enrollment is operator-only. Never trust a school or bus ID from the gateway.
create unique index fleet_bus_key on public.buses(school_id,id);
create table public.fleet_devices (
  imei text primary key check (imei ~ '^[0-9]{15}$'),
  school_id uuid not null,
  bus_id uuid unique not null,
  foreign key (school_id,bus_id) references public.buses(school_id,id) on delete cascade,
  enabled boolean not null default true,
  enrolled_at timestamptz not null default now(),
  speed_limit integer not null default 80 check(speed_limit between 5 and 160),
  auto_start boolean not null default false,
  morning_origin extensions.geography(Point,4326)
);
create table public.fleet_fixes (
  school_id uuid not null, bus_id uuid not null,
  foreign key (school_id,bus_id) references public.buses(school_id,id) on delete cascade,
  at timestamptz not null, lat float8 not null, lng float8 not null,
  speed real not null, heading real not null, ignition boolean, voltage real, signal real, satellites int,
  state_since timestamptz not null, off_since timestamptz, moving_seconds int not null, km float8 not null,
  primary key(bus_id,at)
);
create index fleet_expiry on public.fleet_fixes(at);
alter table public.fleet_devices enable row level security;
alter table public.fleet_fixes enable row level security;
revoke all on public.fleet_devices, public.fleet_fixes from public,anon,authenticated;
alter table public.bus_positions add column source text not null default 'phone';
alter table public.trips add column fleet_bus uuid references public.buses(id) on delete set null;

-- Freeze the actual vehicle at departure and serialize competing starts.
create function public.fleet_start_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='running' and (tg_op='INSERT' or old.status<>'running') then
   select public.leg_bus_id(new.leg,r.bus_id,r.pm_bus_id) into new.fleet_bus from public.routes r where r.id=new.route_id;
   if new.fleet_bus is not null then
     perform 1 from public.buses where id=new.fleet_bus and school_id=new.school_id for update;
     if not found then raise exception 'invalid bus'; end if;
   end if;
 end if;
 return new;
end $$;
create trigger zz_fleet_departure before insert or update of status on public.trips
 for each row execute function public.fleet_start_guard();
update public.trips t set fleet_bus=public.leg_bus_id(t.leg,r.bus_id,r.pm_bus_id)
from public.routes r where r.id=t.route_id and t.status='running';
create unique index fleet_one_trip on public.trips(fleet_bus) where status='running';

create function public.fleet_phone_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.source='phone' and exists(select 1 from public.bus_positions p where p.trip_id=new.trip_id
    and p.source='tracker' and p.at>=new.at-interval '30 seconds') then return null; end if;
 return new;
end $$;
create trigger fleet_phone before insert on public.bus_positions for each row execute function public.fleet_phone_guard();

create function public.fleet_receive(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 d public.fleet_devices; f public.fleet_fixes; prev public.fleet_fixes;
 sc public.schools; trip public.trips; gap float8; point extensions.geography; origin extensions.geography;
 candidate record; day date:=public.today_baghdad(); localtime_now timestamp:=now() at time zone 'Asia/Baghdad';
begin
 select * into d from public.fleet_devices where imei=p->>'imei' and enabled for update;
 if not found then return; end if;
 select * into sc from public.schools where id=d.school_id and active;
 if not found then return; end if;
 f:=jsonb_populate_record(null::public.fleet_fixes,p);
 if f.at<greatest(d.enrolled_at,now()-interval '30 days') or f.at>now()+interval '5 seconds' then return; end if;
 f.bus_id:=d.bus_id; f.school_id:=d.school_id;
 select * into prev from public.fleet_fixes where bus_id=d.bus_id and at<f.at order by at desc limit 1;
 gap:=extract(epoch from f.at-prev.at);
 point:=extensions.st_setsrid(extensions.st_makepoint(f.lng,f.lat),4326)::extensions.geography;
 f.state_since:=case when gap<=90 and (prev.speed>=3)=(f.speed>=3) and prev.ignition is not distinct from f.ignition then prev.state_since else f.at end;
 f.off_since:=case when f.ignition=false then coalesce(prev.off_since,f.at) end;
 f.moving_seconds:=0; f.km:=0;
 if gap<=90 and prev.speed>=3 then
   f.moving_seconds:=round(gap);
   f.km:=least(gap*0.06,extensions.st_distance(point,extensions.st_setsrid(extensions.st_makepoint(prev.lng,prev.lat),4326)::extensions.geography)/1000);
 end if;
 insert into public.fleet_fixes select f.* on conflict do nothing;
 if not found or f.at<now()-interval '30 seconds' or exists(select from public.fleet_fixes where bus_id=d.bus_id and at>f.at) then return; end if;
 select * into trip from public.trips where fleet_bus=d.bus_id and status='running' for update;
 if trip.id is null and d.auto_start and f.ignition and f.speed>=3 and gap<=90
    and extract(dow from day)::smallint=any(sc.school_days) then
   for candidate in
     select r.id,l.leg from public.routes r cross join unnest(enum_range(null::public.route_type)) l(leg)
     where r.school_id=d.school_id and r.active and public.leg_bus_id(l.leg,r.bus_id,r.pm_bus_id)=d.bus_id
       and public.leg_driver_id(l.leg,r.driver_id,r.pm_driver_id) is not null
       and localtime_now - (day+case when l.leg='morning' then r.start_time else r.afternoon_start end)
           between interval '-30 minutes' and interval '45 minutes'
       and exists(select from public.route_stops rs join public.students s on s.id=rs.student_id
          where rs.route_id=r.id and s.active and public.rides_on(rs.rides,l.leg))
       and not exists(select from public.trips t where t.route_id=r.id and t.leg=l.leg and t.trip_date=day and t.status<>'scheduled')
   loop
     if trip.route_id is not null then return; end if;
     trip.route_id:=candidate.id; trip.leg:=candidate.leg;
   end loop;
   origin:=case when trip.leg='morning' then d.morning_origin else sc.school_point end;
   if trip.route_id is not null and prev.ignition and extensions.st_dwithin(origin,extensions.st_setsrid(extensions.st_makepoint(prev.lng,prev.lat),4326)::extensions.geography,150)
      and not extensions.st_dwithin(origin,point,150) then
     begin
       insert into public.trips as t(route_id,school_id,trip_date,leg,status,started_at)
       values(trip.route_id,d.school_id,day,trip.leg,'running',f.at)
       on conflict(route_id,trip_date,leg) do update set status='running',started_at=f.at where t.status='scheduled'
       returning * into trip;
     exception when unique_violation then return;
     end;
   end if;
 end if;
 if trip.id is null or trip.school_id<>d.school_id or f.at<trip.started_at or trip.started_at<now()-interval '2 hours' then return; end if;
 if exists(select from public.bus_positions where trip_id=trip.id and at>=f.at) then return; end if;
 if (gap is null or gap>30) and exists(select from public.bus_positions where trip_id=trip.id and source='phone' and at>now()-interval '30 seconds') then return; end if;
 insert into public.bus_positions(trip_id,school_id,location,speed,heading,at,source)
 values(trip.id,d.school_id,point,f.speed/3.6,f.heading,f.at,'tracker');
end $$;
revoke all on function public.fleet_receive(jsonb) from public,anon,authenticated;
grant execute on function public.fleet_receive(jsonb) to service_role;

create function public.fleet_overview() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'plate',b.plate,'device',right(d.imei,4),
 'limit',d.speed_limit,'fix',to_jsonb(f),'trip',t.id,'source',bp.source,'last',coalesce(bp.at,t.started_at),
 'phoneLat',extensions.st_y(bp.location::extensions.geometry),'phoneLng',extensions.st_x(bp.location::extensions.geometry),
 'km',stats.distance,'seconds',stats.duration) order by b.plate),'[]'::jsonb)
 from public.buses b left join public.fleet_devices d on d.bus_id=b.id and d.enabled
 left join lateral(select * from public.fleet_fixes where bus_id=b.id and at>=d.enrolled_at order by at desc limit 1) f on true
 left join public.trips t on t.fleet_bus=b.id and t.status='running'
 left join lateral(select * from public.bus_positions where trip_id=t.id order by at desc limit 1) bp on true
 left join lateral(select sum(km) distance,sum(moving_seconds) duration from public.fleet_fixes where bus_id=b.id
 and at >= (public.today_baghdad()::timestamp at time zone 'Asia/Baghdad')) stats on true
 where b.school_id=public.current_admin_school()
$$;
create function public.fleet_history(p_bus uuid,p_day date) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('at',at,'lat',lat,'lng',lng,'speed',speed,'heading',heading,'ignition',ignition) order by at),'[]'::jsonb)
 from public.fleet_fixes where school_id=public.current_admin_school() and bus_id=p_bus
 and at >= (p_day::timestamp at time zone 'Asia/Baghdad') and at < ((p_day+1)::timestamp at time zone 'Asia/Baghdad')
$$;
revoke all on function public.fleet_overview(),public.fleet_history(uuid,date) from public,anon;
grant execute on function public.fleet_overview(),public.fleet_history(uuid,date) to authenticated;
select cron.schedule('rega-fleet-expire','*/15 * * * *',$job$delete from public.fleet_fixes where at<now()-interval '30 days'$job$);

create or replace function public.driver_today_routes()
returns table (
  route_id uuid,
  route_name text,
  route_type public.route_type,
  start_time time,
  bus_plate text,
  stop_count integer,
  trip_id uuid,
  trip_status public.trip_status
)
language sql stable security definer set search_path = '' as $$
  select
    r.id,
    r.name,
    l.leg,
    case when l.leg = 'afternoon' then r.afternoon_start else r.start_time end,
    b.plate,
    (
      select count(*)::integer
      from public.route_stops rs
      join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id and public.rides_on(rs.rides, l.leg)
    ),
    t.id,
    t.status
  from public.routes r cross join unnest(enum_range(null::public.route_type)) l(leg)
  left join public.buses b on b.id = public.leg_bus_id(l.leg, r.bus_id, r.pm_bus_id)
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad() and t.leg = l.leg
  where public.leg_driver_id(l.leg, r.driver_id, r.pm_driver_id) = (select auth.uid())
    and r.active
    and r.school_id = public.current_driver_school()
  order by 4, r.name
$$;
alter table public.trips add column admin_silent_alerted_at timestamptz;
-- 7. silent-trip alert to the school's admins (D3.3)
-- ════════════════════════════════════════════════════════════════════
create or replace function public.admin_push_subscribe(p_endpoint text, p_subscription jsonb, p_locale public.app_locale)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_admin_school();
begin
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or jsonb_typeof(p_subscription -> 'keys') is distinct from 'object' then
    raise exception 'bad_subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, school_id, endpoint, subscription, locale)
  values ((select auth.uid()), v_school, p_endpoint, p_subscription, p_locale)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        school_id = excluded.school_id,
        subscription = excluded.subscription,
        locale = excluded.locale,
        created_at = now();
end $$;

-- Server only. Claims every running trip that has been silent for 3 minutes (newest point of ANY source,
-- or the start when there is none) and was not alerted since its newest point, then returns the school
-- admins' phones. One update claims the row: a second run at the same moment finds it already stamped.
create or replace function public.trip_silent_alerts()
returns table (
  trip_id uuid,
  route_id uuid,
  route_name text,
  silent_since timestamptz,
  locale public.app_locale,
  subscription_id uuid,
  subscription jsonb
)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with last_seen as (
    select t.id,
           coalesce((select max(bp.at) from public.bus_positions bp where bp.trip_id = t.id), t.started_at, t.created_at) as at
    from public.trips t
    where t.status = 'running'
  ),
  due as (
    update public.trips t
       set admin_silent_alerted_at = now()
      from last_seen ls, public.routes r
     where ls.id = t.id
       and r.id = t.route_id
       and t.status = 'running'
       and ls.at < now() - interval '3 minutes'
       and (t.admin_silent_alerted_at is null or t.admin_silent_alerted_at < ls.at)
    returning t.id as id, r.id as rid, r.name as name, ls.at as since, t.school_id as school_id
  )
  select d.id, d.rid, d.name, d.since, p.locale, ps.id, ps.subscription
    from due d
    join public.profiles p on p.school_id = d.school_id and p.role = 'admin' and p.active
    join public.push_subscriptions ps on ps.user_id = p.id;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- permissions
-- ════════════════════════════════════════════════════════════════════

revoke all on function public.admin_push_subscribe(text, jsonb, public.app_locale) from public, anon;
revoke all on function public.trip_silent_alerts() from public, anon, authenticated;

grant execute on function public.admin_push_subscribe(text, jsonb, public.app_locale) to authenticated, service_role;
grant execute on function public.trip_silent_alerts() to service_role;

-- ════════════════════════════════════════════════════════════════════
-- 8. the 20-second server tick (ETAs, parent alerts, silent alert), only while a trip runs
-- ════════════════════════════════════════════════════════════════════
select cron.schedule(
  'rega-bus-trips-tick',
  '20 seconds',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='rega_base_url') || '/api/cron/trips-tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'rega_cron_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
  where exists (select 1 from public.trips where status = 'running')
    and exists (select 1 from vault.decrypted_secrets where name='rega_base_url')
  $job$
);
