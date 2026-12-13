-- Driver navigation (owner 2026-12-13, navigation master prompt phases B, D, E):
-- 1. Positions every 3 s: driver_post_position keeps one point per 1.5 s (was one per 4 s).
-- 2. Stop order: the phone SUGGESTS a quicker order from road times; only when the driver accepts it is it
--    saved on the trip (trips.stop_order). Never silent: the admin's Today screen shows that the driver
--    changed it, when, and the time it saves. The driver, the ETA tick and the admin all follow it.
-- 3. Blocked roads: the driver reports one with a tap; later routes on the same route avoid it for 3 hours.
--    Only the school's admins (and the owner) read the reports; drivers and parents have no table access.

-- ── 1. Positions every 3 seconds ─────────────────────────────────────────
create or replace function public.driver_post_position(
  p_trip_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_speed real default null,
  p_heading real default null,
  p_accuracy real default null,
  p_at timestamptz default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_at timestamptz := least(coalesce(p_at, now()), now());
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'bad_location' using errcode = '22023';
  end if;
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_at < now() - interval '6 hours' then
    return;
  end if;
  if exists (
    select 1 from public.bus_positions bp
    where bp.trip_id = p_trip_id
      and bp.at > v_at - interval '1500 milliseconds'
      and bp.at < v_at + interval '1500 milliseconds'
  ) then
    return;
  end if;

  insert into public.bus_positions (trip_id, school_id, location, speed, heading, accuracy, at)
  select
    p_trip_id,
    t.school_id,
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
    p_speed,
    p_heading,
    p_accuracy,
    v_at
  from public.trips t
  where t.id = p_trip_id;
end $$;

-- ── 2. Stop order the driver accepted ─────────────────────────────────────
alter table public.trips
  add column if not exists stop_order uuid[],
  add column if not exists stop_order_at timestamptz,
  add column if not exists stop_order_saved_s integer;

comment on column public.trips.stop_order is
  'Student ids in the order the driver accepted for this trip (null = the route''s planned order).';

-- A stop's number on this trip: its place in the accepted order, else the planned number after them.
create or replace function public.trip_stop_position(p_order uuid[], p_student uuid, p_planned integer)
returns integer
language sql immutable set search_path = '' as $$
  select case
    when p_order is null then p_planned
    else coalesce(array_position(p_order, p_student), cardinality(p_order) + p_planned)
  end
$$;

-- The driver accepts a suggested order (all the route's children, each once) or goes back to the plan (null).
create or replace function public.driver_set_stop_order(p_trip_id uuid, p_order uuid[], p_saved_s integer default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_planned uuid[];
  v_given uuid[];
begin
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_order is null then
    update public.trips set stop_order = null, stop_order_at = now(), stop_order_saved_s = null where id = p_trip_id;
    return;
  end if;
  select array_agg(rs.student_id order by rs.student_id) into v_planned
    from public.trips t
    join public.route_stops rs on rs.route_id = t.route_id
    join public.students s on s.id = rs.student_id and s.active
   where t.id = p_trip_id;
  select array_agg(x order by x) into v_given from (select distinct unnest(p_order) as x) d;
  if v_planned is null or cardinality(p_order) <> cardinality(v_planned) or v_given is distinct from v_planned then
    raise exception 'bad_order' using errcode = '22023';
  end if;
  update public.trips
     set stop_order = p_order,
         stop_order_at = now(),
         stop_order_saved_s = greatest(0, least(coalesce(p_saved_s, 0), 36000))
   where id = p_trip_id;
end $$;

-- The driver's stop list follows the accepted order (same columns as before).
create or replace function public.driver_trip_stops(p_trip_id uuid)
returns table (
  student_id uuid,
  full_name text,
  address_note text,
  stop_order integer,
  lat double precision,
  lng double precision,
  last_event public.trip_event_type,
  last_event_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    s.id,
    s.full_name,
    s.address_note,
    public.trip_stop_position(t.stop_order, s.id, rs.stop_order),
    extensions.st_y(s.home::extensions.geometry),
    extensions.st_x(s.home::extensions.geometry),
    ev.type,
    ev.at
  from public.trips t
  join public.routes r on r.id = t.route_id and r.driver_id = (select auth.uid())
  join public.route_stops rs on rs.route_id = r.id
  join public.students s on s.id = rs.student_id and s.active
  left join lateral (
    select e.type, e.at from public.trip_events e
    where e.trip_id = t.id and e.student_id = s.id
    order by e.at desc limit 1
  ) ev on true
  where t.id = p_trip_id
    and t.trip_date = public.today_baghdad()
    and t.school_id = public.current_driver_school()
  order by public.trip_stop_position(t.stop_order, s.id, rs.stop_order)
$$;

-- Arrival times and alerts follow the accepted order too.
create or replace function public.trip_tick_state(p_trip_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', t.status,
    'school_id', t.school_id,
    'route_name', r.name,
    'route_type', r.type,
    'bus', (
      select jsonb_build_object(
        'lat', extensions.st_y(bp.location::extensions.geometry),
        'lng', extensions.st_x(bp.location::extensions.geometry),
        'at', bp.at)
      from public.bus_positions bp
      where bp.trip_id = t.id
      order by bp.at desc limit 1
    ),
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'student_id', s.id,
        'name', s.full_name,
        'stop_order', public.trip_stop_position(t.stop_order, s.id, rs.stop_order),
        'lat', extensions.st_y(s.home::extensions.geometry),
        'lng', extensions.st_x(s.home::extensions.geometry),
        'last_event', ev.type,
        'last_event_at', ev.at
      ) order by public.trip_stop_position(t.stop_order, s.id, rs.stop_order))
      from public.route_stops rs
      join public.students s on s.id = rs.student_id and s.active
      left join lateral (
        select e.type, e.at from public.trip_events e
        where e.trip_id = t.id and e.student_id = s.id
        order by e.at desc limit 1
      ) ev on true
      where rs.route_id = r.id
    ), '[]'::jsonb)
  )
  from public.trips t
  join public.routes r on r.id = t.route_id
  where t.id = p_trip_id
$$;

-- The admin's route list today follows the order the driver accepted.
create or replace function public.admin_route_today(p_route_id uuid)
returns table (
  student_id uuid,
  full_name text,
  grade text,
  stop_order integer,
  has_home boolean,
  last_event public.trip_event_type,
  last_event_at timestamptz,
  eta_at timestamptz,
  eta_approximate boolean
)
language sql stable security definer set search_path = '' as $$
  select
    s.id,
    s.full_name,
    s.grade,
    public.trip_stop_position(t.stop_order, s.id, rs.stop_order),
    s.home is not null,
    ev.type,
    ev.at,
    case when t.status = 'running' and ev.type is null then eta.eta_at end,
    case when t.status = 'running' and ev.type is null then eta.approximate end
  from public.route_stops rs
  join public.routes r on r.id = rs.route_id
  join public.students s on s.id = rs.student_id and s.active
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad()
  left join lateral (
    select e.type, e.at from public.trip_events e
    where e.trip_id = t.id and e.student_id = s.id
    order by e.at desc limit 1
  ) ev on true
  left join public.stop_etas eta on eta.trip_id = t.id and eta.student_id = s.id
  where rs.route_id = p_route_id
    and r.school_id = public.current_admin_school()
  order by public.trip_stop_position(t.stop_order, s.id, rs.stop_order)
$$;

-- ── 3. Blocked-road reports ──────────────────────────────────────────────
create table if not exists public.road_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  reported_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('blocked', 'traffic', 'works')),
  location extensions.geography (Point, 4326) not null,
  created_at timestamptz not null default now()
);
create index if not exists road_reports_trip_idx on public.road_reports (trip_id, created_at desc);
create index if not exists road_reports_school_idx on public.road_reports (school_id, created_at desc);

-- school_id always comes from the trip (same rule as bus_positions).
drop trigger if exists road_reports_school on public.road_reports;
create trigger road_reports_school before insert or update on public.road_reports
  for each row execute function public.tg_bus_positions_school();

alter table public.road_reports enable row level security;
drop policy if exists road_reports_admin_select on public.road_reports;
create policy road_reports_admin_select on public.road_reports for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
revoke all on public.road_reports from anon;
revoke insert, update, delete on public.road_reports from authenticated;

-- The driver reports a blocked road where the bus is (at most 20 reports per trip).
create or replace function public.driver_report_road(p_trip_id uuid, p_lat double precision, p_lng double precision, p_kind text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'bad_location' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('blocked', 'traffic', 'works') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.road_reports rr where rr.trip_id = p_trip_id) >= 20 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.road_reports (trip_id, reported_by, kind, location)
  values (
    p_trip_id,
    (select auth.uid()),
    p_kind,
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography
  )
  returning id into v_id;
  return v_id;
end $$;

-- Places to avoid on this trip: blocked-road reports on the SAME route in the last 3 hours (no homes,
-- no names, nothing from other routes). Only the trip's own driver while it runs.
create or replace function public.driver_road_reports(p_trip_id uuid)
returns table (lat double precision, lng double precision, kind text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select
      extensions.st_y(rr.location::extensions.geometry),
      extensions.st_x(rr.location::extensions.geometry),
      rr.kind,
      rr.created_at
    from public.road_reports rr
    join public.trips other on other.id = rr.trip_id
    join public.trips mine on mine.id = p_trip_id and mine.route_id = other.route_id
    where rr.created_at > now() - interval '3 hours'
      and rr.kind in ('blocked', 'works')
    order by rr.created_at desc
    limit 20;
end $$;

revoke all on function public.trip_stop_position(uuid[], uuid, integer) from public, anon;
revoke all on function public.driver_set_stop_order(uuid, uuid[], integer) from public, anon;
revoke all on function public.driver_report_road(uuid, double precision, double precision, text) from public, anon;
revoke all on function public.driver_road_reports(uuid) from public, anon;
grant execute on function public.trip_stop_position(uuid[], uuid, integer) to authenticated, service_role;
grant execute on function public.driver_set_stop_order(uuid, uuid[], integer) to authenticated, service_role;
grant execute on function public.driver_report_road(uuid, double precision, double precision, text) to authenticated, service_role;
grant execute on function public.driver_road_reports(uuid) to authenticated, service_role;

-- ── Clean-up: road reports go after 30 days, like bus positions ─────────────
create or replace function public.cleanup_old_data() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.trips
     set status = 'finished', ended_at = coalesce(ended_at, now())
   where status = 'running'
     and (started_at < now() - interval '4 hours' or trip_date < public.today_baghdad());

  delete from public.bus_positions where at < now() - interval '30 days';
  update public.trip_events set location = null
   where location is not null and at < now() - interval '30 days';
  delete from public.road_reports where created_at < now() - interval '30 days';

  delete from public.stop_etas where updated_at < now() - interval '1 day';
  delete from public.login_attempts
   where updated_at < now() - interval '1 day' and (locked_until is null or locked_until < now());
  delete from public.location_tokens where expires_at < now() - interval '1 day';
  delete from public.login_links where expires_at < now() - interval '1 day';

  delete from public.import_batches where created_at < now() - interval '30 days';
end $$;
