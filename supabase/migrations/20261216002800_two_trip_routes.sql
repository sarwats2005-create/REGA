-- Rêga Bus · 0028 · Every route does two trips a day (owner 2026-12-16, docs/plan-2026-12-16-two-trip-routes.md)
--
--  1. A route has a MORNING trip (homes → school) and an AFTERNOON trip (school → homes) each school day.
--     trips.leg says which one a trip is; at most one trip per route, per leg, per day.
--     routes.start_time = morning start, routes.afternoon_start = afternoon start.
--  2. The afternoon trip may use another bus / driver: routes.pm_bus_id / pm_driver_id (null = same as morning).
--     Everything "the trip's driver" now means the driver of THAT leg (leg_driver_id).
--  3. route_stops.rides = both / morning / afternoon ("morning only": a parent fetches the child after school).
--     A child who does not ride a leg is not on that trip: not in the driver's list, no alerts, and their
--     parent does not see that trip's bus.
--  4. Afternoon order = reverse of the morning order, unless the admin set one (route_stops.pm_order,
--     admin_set_afternoon_order). The driver may still accept a quicker order (trips.stop_order, 0024).
--  5. Every trip ends by itself 2 hours after it started (end_reason 'auto_2h'); the clean-up runs every
--     5 minutes now (was: 4 hours, every 15 minutes).
--  6. route_day_status(): per route and day, morning done? afternoon done? → "Completed for today" when every
--     leg that has children is finished (for any reason: driver, last drop-off, admin, 2-hour end).
--  7. Old routes: every route becomes a two-trip route. Old afternoon routes keep their time as the
--     afternoon start and get a morning start of school start − 45 min.
--
-- The app of today keeps working unchanged until the Phase 2 screens: functions keep their columns, and
-- driver_start_trip without a leg starts the route's old type (routes.type, now only that default).

-- ════════════════════════════════════════════════════════════════════
-- 1. columns
-- ════════════════════════════════════════════════════════════════════
alter table public.routes
  add column if not exists afternoon_start time,
  add column if not exists pm_bus_id uuid references public.buses (id) on delete set null,
  add column if not exists pm_driver_id uuid references public.profiles (id) on delete set null;
create index if not exists routes_pm_driver_idx on public.routes (pm_driver_id);

comment on column public.routes.type is
  'Old: morning-only or afternoon-only route. Now only the default leg for an app that does not send one.';
comment on column public.routes.start_time is 'Morning trip start (Iraq time).';
comment on column public.routes.afternoon_start is 'Afternoon trip start (Iraq time).';
comment on column public.routes.pm_bus_id is 'Bus of the afternoon trip; null = the morning bus.';
comment on column public.routes.pm_driver_id is 'Driver of the afternoon trip; null = the morning driver.';

-- Old routes become two-trip routes.
update public.routes r
   set afternoon_start = sc.school_end
  from public.schools sc
 where sc.id = r.school_id and r.type = 'morning' and r.afternoon_start is null;
update public.routes r
   set afternoon_start = r.start_time,
       start_time = sc.school_start - interval '45 minutes'
  from public.schools sc
 where sc.id = r.school_id and r.type = 'afternoon' and r.afternoon_start is null;

alter table public.route_stops
  add column if not exists rides text not null default 'both',
  add column if not exists pm_order integer;
alter table public.route_stops drop constraint if exists route_stops_rides_valid;
alter table public.route_stops add constraint route_stops_rides_valid check (rides in ('both', 'morning', 'afternoon'));
alter table public.route_stops drop constraint if exists route_stops_pm_order_valid;
alter table public.route_stops add constraint route_stops_pm_order_valid check (pm_order is null or pm_order >= 1);

comment on column public.route_stops.rides is 'Which trips the child rides: both, morning (only), afternoon (only).';
comment on column public.route_stops.pm_order is 'Afternoon position set by the admin; null = reverse of the morning order.';

alter table public.trips add column if not exists leg public.route_type;
update public.trips t set leg = r.type from public.routes r where r.id = t.route_id and t.leg is null;
alter table public.trips alter column leg set not null;
alter table public.trips drop constraint if exists trips_route_id_trip_date_key;
alter table public.trips drop constraint if exists trips_route_date_leg_key;
alter table public.trips add constraint trips_route_date_leg_key unique (route_id, trip_date, leg);

comment on column public.trips.leg is 'morning = homes → school, afternoon = school → homes.';

alter table public.trips drop constraint if exists trips_end_reason_valid;
alter table public.trips add constraint trips_end_reason_valid
  check (end_reason in ('driver', 'school_arrival', 'school_auto', 'last_drop', 'admin', 'auto_2h'));

-- ════════════════════════════════════════════════════════════════════
-- 2. small helpers (pure, no data access)
-- ════════════════════════════════════════════════════════════════════
-- The driver (or bus) of a leg: the afternoon one when set, else the morning one.
create or replace function public.leg_driver_id(p_leg public.route_type, p_driver uuid, p_pm_driver uuid)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_leg = 'afternoon' then coalesce(p_pm_driver, p_driver) else p_driver end
$$;

create or replace function public.leg_bus_id(p_leg public.route_type, p_bus uuid, p_pm_bus uuid)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_leg = 'afternoon' then coalesce(p_pm_bus, p_bus) else p_bus end
$$;

-- Does a child with this "rides" value ride this leg?
create or replace function public.rides_on(p_rides text, p_leg public.route_type)
returns boolean language sql immutable set search_path = '' as $$
  select p_rides = 'both' or p_rides = p_leg::text
$$;

-- Planned place of a stop on a leg: morning = the route order; afternoon = the admin's afternoon order,
-- else the morning order reversed (first picked up = last dropped off). Used only for sorting.
create or replace function public.leg_stop_order(p_leg public.route_type, p_stop_order integer, p_pm_order integer)
returns integer language sql immutable set search_path = '' as $$
  select case when p_leg = 'afternoon' then coalesce(p_pm_order, 1000000 - p_stop_order) else p_stop_order end
$$;

-- ════════════════════════════════════════════════════════════════════
-- 3. triggers
-- ════════════════════════════════════════════════════════════════════
-- Buses and drivers (both legs) from the route's own school; a missing afternoon start is filled in.
create or replace function public.tg_routes_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_start time;
  v_end time;
begin
  if new.bus_id is not null and not exists (
    select 1 from public.buses b where b.id = new.bus_id and b.school_id = new.school_id
  ) then
    raise exception 'bus belongs to another school' using errcode = '23514';
  end if;
  if new.pm_bus_id is not null and not exists (
    select 1 from public.buses b where b.id = new.pm_bus_id and b.school_id = new.school_id
  ) then
    raise exception 'bus belongs to another school' using errcode = '23514';
  end if;
  if new.driver_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.driver_id and p.role = 'driver' and p.school_id = new.school_id
  ) then
    raise exception 'driver belongs to another school' using errcode = '23514';
  end if;
  if new.pm_driver_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.pm_driver_id and p.role = 'driver' and p.school_id = new.school_id
  ) then
    raise exception 'driver belongs to another school' using errcode = '23514';
  end if;

  if new.afternoon_start is null then
    select sc.school_start, sc.school_end into v_start, v_end from public.schools sc where sc.id = new.school_id;
    if tg_op = 'INSERT' and new.type = 'afternoon' then
      -- An app that still makes "afternoon routes": its time is the afternoon start.
      new.afternoon_start := new.start_time;
      new.start_time := coalesce(v_start, time '08:00') - interval '45 minutes';
    else
      new.afternoon_start := coalesce(v_end, time '13:30');
    end if;
  end if;
  return new;
end $$;

alter table public.routes alter column afternoon_start set not null;

-- school_id from the route; a trip made without a leg gets the route's old type.
create or replace function public.tg_trips_school() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_type public.route_type;
begin
  select r.school_id, r.type into new.school_id, v_type from public.routes r where r.id = new.route_id;
  if new.school_id is null then
    raise exception 'route not found' using errcode = '23503';
  end if;
  new.leg := coalesce(new.leg, v_type);
  return new;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 4. table access: a driver of either leg
-- ════════════════════════════════════════════════════════════════════
drop policy if exists routes_select on public.routes;
create policy routes_select on public.routes for select to authenticated
  using (
    (select public.is_owner())
    or public.is_school_admin(school_id)
    or ((select auth.uid()) in (driver_id, pm_driver_id) and school_id = (select public.auth_school_id()))
  );

drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips for select to authenticated
  using (
    (select public.is_owner())
    or public.is_school_admin(school_id)
    or exists (
      select 1 from public.routes r
      where r.id = route_id and public.leg_driver_id(leg, r.driver_id, r.pm_driver_id) = (select auth.uid())
    )
  );

-- ════════════════════════════════════════════════════════════════════
-- 5. the driver's trip
-- ════════════════════════════════════════════════════════════════════
create or replace function public.driver_owns_running_trip(p_trip_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.trips t
    join public.routes r on r.id = t.route_id
    where t.id = p_trip_id
      and t.status = 'running'
      and t.trip_date = public.today_baghdad()
      and public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) = (select auth.uid())
      and t.school_id = public.current_driver_school()
  )
$$;

-- Start the morning or afternoon trip. Without a leg: the route's old type (the app of today).
drop function if exists public.driver_start_trip(uuid);
create function public.driver_start_trip(p_route_id uuid, p_leg public.route_type default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_driver_school();
  v_leg public.route_type;
  v_trip uuid;
begin
  select coalesce(p_leg, r.type) into v_leg
  from public.routes r
  where r.id = p_route_id
    and r.active
    and r.school_id = v_school
    and public.leg_driver_id(coalesce(p_leg, r.type), r.driver_id, r.pm_driver_id) = (select auth.uid());
  if v_school is null or v_leg is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  insert into public.trips as t (route_id, school_id, trip_date, leg, status, started_at)
  values (p_route_id, v_school, public.today_baghdad(), v_leg, 'running', now())
  on conflict (route_id, trip_date, leg) do update
    set status = 'running',
        started_at = coalesce(t.started_at, excluded.started_at)
    where t.status <> 'finished'
  returning t.id into v_trip;

  if v_trip is null then
    raise exception 'trip_already_finished' using errcode = 'P0001';
  end if;
  return v_trip;
end $$;

-- How many children of a trip are not done yet: only the children who ride this leg.
create or replace function public.trip_open_stops(p_trip_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from public.trips t
  join public.route_stops rs on rs.route_id = t.route_id and public.rides_on(rs.rides, t.leg)
  join public.students s on s.id = rs.student_id and s.active
  where t.id = p_trip_id
    and not exists (
      select 1 from public.trip_events e
      where e.trip_id = t.id and e.student_id = s.id
        and e.type in ('absent', case when t.leg = 'morning' then 'picked_up' else 'dropped_off' end::public.trip_event_type)
    );
$$;

create or replace function public.driver_end_trip(p_trip_id uuid, p_reason text default 'driver') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_status public.trip_status;
begin
  select t.status into v_status
  from public.trips t
  join public.routes r on r.id = t.route_id
  where t.id = p_trip_id
    and public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) = (select auth.uid());
  if v_status is null or public.auth_role() is distinct from 'driver' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_status = 'finished' then
    return;
  end if;
  if v_status <> 'running' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_reason, 'driver') not in ('driver', 'school_arrival', 'school_auto') then
    raise exception 'reason_invalid' using errcode = '22023';
  end if;
  if public.trip_open_stops(p_trip_id) > 0 then
    raise exception 'stops_open' using errcode = 'P0001';
  end if;
  update public.trips
     set status = 'finished', ended_at = now(), end_reason = coalesce(p_reason, 'driver')
   where id = p_trip_id and status = 'running';
end $$;

-- The driver's stop list: children who ride this leg, in this leg's order (stop_order = 1, 2, 3 …).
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
  select x.sid, x.sname, x.note, (row_number() over (order by x.pos, x.sid))::integer,
         x.lat, x.lng, x.ev_type, x.ev_at
  from (
    select
      s.id as sid,
      s.full_name as sname,
      s.address_note as note,
      public.trip_stop_position(t.stop_order, s.id, public.leg_stop_order(t.leg, rs.stop_order, rs.pm_order)) as pos,
      extensions.st_y(s.home::extensions.geometry) as lat,
      extensions.st_x(s.home::extensions.geometry) as lng,
      ev.type as ev_type,
      ev.at as ev_at
    from public.trips t
    join public.routes r on r.id = t.route_id
      and public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) = (select auth.uid())
    join public.route_stops rs on rs.route_id = r.id and public.rides_on(rs.rides, t.leg)
    join public.students s on s.id = rs.student_id and s.active
    left join lateral (
      select e.type, e.at from public.trip_events e
      where e.trip_id = t.id and e.student_id = s.id
      order by e.at desc limit 1
    ) ev on true
    where t.id = p_trip_id
      and t.trip_date = public.today_baghdad()
      and t.school_id = public.current_driver_school()
  ) x
  order by x.pos, x.sid
$$;

-- The driver accepts a quicker order: exactly the children who ride this leg, each once.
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
    join public.route_stops rs on rs.route_id = t.route_id and public.rides_on(rs.rides, t.leg)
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

-- Picked up / absent (morning) or dropped off / absent (afternoon); the leg decides, not the route.
create or replace function public.driver_mark_stop(
  p_trip_id uuid,
  p_student_id uuid,
  p_type public.trip_event_type,
  p_lat double precision default null,
  p_lng double precision default null,
  p_at timestamptz default null,
  p_event_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_leg public.route_type;
  v_home extensions.geography;
  v_location extensions.geography;
  v_where extensions.geography;
  v_at timestamptz := greatest(least(coalesce(p_at, now()), now()), now() - interval '12 hours');
  v_id uuid := coalesce(p_event_id, gen_random_uuid());
begin
  -- Already saved (the phone sends a tap again after being offline): same answer as the first time.
  if exists (select 1 from public.trip_events e where e.id = v_id and e.trip_id = p_trip_id and e.created_by = (select auth.uid())) then
    return v_id;
  end if;

  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select t.leg, s.home into v_leg, v_home
  from public.trips t
  join public.route_stops rs on rs.route_id = t.route_id and rs.student_id = p_student_id
    and public.rides_on(rs.rides, t.leg)
  join public.students s on s.id = rs.student_id and s.active
  where t.id = p_trip_id;

  if v_leg is null then
    raise exception 'student_not_on_route' using errcode = '42501';
  end if;
  if (v_leg = 'morning' and p_type = 'dropped_off')
     or (v_leg = 'afternoon' and p_type = 'picked_up') then
    raise exception 'wrong_event_type' using errcode = '22023';
  end if;

  if p_lat is not null and p_lng is not null
     and p_lat between -90 and 90 and p_lng between -180 and 180 then
    v_location := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
  end if;

  if p_type in ('picked_up', 'dropped_off') and v_home is not null then
    v_where := v_location;
    if v_where is null then
      select bp.location into v_where
      from public.bus_positions bp
      where bp.trip_id = p_trip_id
        and bp.at between v_at - interval '2 minutes' and v_at + interval '2 minutes'
      order by abs(extract(epoch from bp.at - v_at))
      limit 1;
    end if;
    if v_where is null then
      if exists (select 1 from public.bus_positions bp where bp.trip_id = p_trip_id) then
        raise exception 'no_location' using errcode = 'P0001';
      end if;
    elsif extensions.st_distance(v_where, v_home) > 200 then
      raise exception 'not_near_home' using errcode = 'P0001';
    end if;
  end if;

  insert into public.trip_events (id, trip_id, student_id, school_id, type, at, location, created_by)
  select v_id, p_trip_id, p_student_id, t.school_id, p_type, v_at, v_location, (select auth.uid())
  from public.trips t
  where t.id = p_trip_id
  on conflict (id) do nothing;

  if v_leg = 'afternoon' and public.trip_open_stops(p_trip_id) = 0 then
    update public.trips
       set status = 'finished', ended_at = now(), end_reason = 'last_drop'
     where id = p_trip_id and status = 'running';
  end if;

  return v_id;
end $$;

-- ETAs and alerts: the leg's children, in the leg's order; route_type = the leg.
create or replace function public.trip_tick_state(p_trip_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', t.status,
    'school_id', t.school_id,
    'route_name', r.name,
    'route_type', t.leg,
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
        'student_id', y.sid,
        'name', y.sname,
        'stop_order', y.n,
        'lat', y.lat,
        'lng', y.lng,
        'last_event', y.ev_type,
        'last_event_at', y.ev_at
      ) order by y.n)
      from (
        select
          s.id as sid,
          s.full_name as sname,
          extensions.st_y(s.home::extensions.geometry) as lat,
          extensions.st_x(s.home::extensions.geometry) as lng,
          ev.type as ev_type,
          ev.at as ev_at,
          row_number() over (
            order by public.trip_stop_position(t.stop_order, s.id, public.leg_stop_order(t.leg, rs.stop_order, rs.pm_order)), s.id
          ) as n
        from public.route_stops rs
        join public.students s on s.id = rs.student_id and s.active
        left join lateral (
          select e.type, e.at from public.trip_events e
          where e.trip_id = t.id and e.student_id = s.id
          order by e.at desc limit 1
        ) ev on true
        where rs.route_id = r.id and public.rides_on(rs.rides, t.leg)
      ) y
    ), '[]'::jsonb)
  )
  from public.trips t
  join public.routes r on r.id = t.route_id
  where t.id = p_trip_id
$$;

-- "Trip still running" push: to the driver of that leg.
create or replace function public.trip_driver_reminders()
returns table (trip_id uuid, route_name text, locale public.app_locale, subscription_id uuid, subscription jsonb)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with due as (
    update public.trips t
       set driver_reminded_at = now()
      from public.routes r
     where r.id = t.route_id
       and t.status = 'running'
       and public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) is not null
       and coalesce((select max(bp.at) from public.bus_positions bp where bp.trip_id = t.id), t.started_at, t.created_at)
           < now() - interval '5 minutes'
       and (t.driver_reminded_at is null or t.driver_reminded_at < now() - interval '290 seconds')
    returning t.id as id, r.name as name, public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) as driver_id,
              t.school_id as school_id
  )
  select d.id, d.name, p.locale, ps.id, ps.subscription
    from due d
    join public.profiles p on p.id = d.driver_id and p.role = 'driver' and p.active and p.school_id = d.school_id
    join public.push_subscriptions ps on ps.user_id = p.id;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 6. parents: only trips their child rides
-- ════════════════════════════════════════════════════════════════════
create or replace function public.parent_child_live(p_student_id uuid)
returns table (
  student_id uuid,
  home_lat double precision,
  home_lng double precision,
  trip_id uuid,
  route_type public.route_type,
  bus_lat double precision,
  bus_lng double precision,
  bus_heading real,
  bus_speed real,
  bus_at timestamptz,
  eta_at timestamptz,
  eta_approximate boolean,
  last_event public.trip_event_type,
  last_event_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_trip uuid;
  v_leg public.route_type;
  v_last public.trip_event_type;
  v_last_at timestamptz;
  v_show_bus boolean;
begin
  if not public.parent_has_consent() or not exists (
    select 1
    from public.parent_links pl
    join public.students s on s.id = pl.student_id and s.active
    where pl.parent_id = (select auth.uid())
      and pl.student_id = p_student_id
      and s.school_id = public.current_parent_school()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select t.id, t.leg into v_trip, v_leg
  from public.trips t
  join public.routes r on r.id = t.route_id and r.active
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
    and public.rides_on(rs.rides, t.leg)
  where t.status = 'running' and t.trip_date = public.today_baghdad()
  order by t.started_at desc nulls last
  limit 1;

  if v_trip is not null then
    select e.type, e.at into v_last, v_last_at
    from public.trip_events e
    where e.trip_id = v_trip and e.student_id = p_student_id
    order by e.at desc limit 1;
  end if;
  v_show_bus := v_trip is not null and v_last is distinct from 'dropped_off' and v_last is distinct from 'absent';

  return query
  select
    s.id,
    extensions.st_y(s.home::extensions.geometry),
    extensions.st_x(s.home::extensions.geometry),
    v_trip,
    v_leg,
    extensions.st_y(pos.location::extensions.geometry),
    extensions.st_x(pos.location::extensions.geometry),
    pos.heading,
    pos.speed,
    pos.at,
    eta.eta_at,
    eta.approximate,
    v_last,
    v_last_at
  from public.students s
  left join lateral (
    select bp.location, bp.heading, bp.speed, bp.at
    from public.bus_positions bp
    where v_show_bus and bp.trip_id = v_trip
    order by bp.at desc limit 1
  ) pos on true
  left join public.stop_etas eta on v_show_bus and eta.trip_id = v_trip and eta.student_id = s.id
  where s.id = p_student_id;
end $$;

create or replace function public.can_listen_trip(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_trip uuid;
begin
  if p_topic is null
     or p_topic !~ '^trip:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_trip := substring(p_topic from 6)::uuid;

  return exists (
    select 1
    from public.trips t
    join public.routes r on r.id = t.route_id
    where t.id = v_trip
      and t.status = 'running'
      and (
        (public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) = (select auth.uid())
          and t.school_id = public.current_driver_school())
        or public.is_school_admin(t.school_id)
        or (
          public.parent_has_consent()
          and exists (
            select 1
            from public.route_stops rs
            join public.parent_links pl on pl.student_id = rs.student_id
            join public.students s on s.id = rs.student_id and s.active
            where rs.route_id = r.id
              and public.rides_on(rs.rides, t.leg)
              and pl.parent_id = (select auth.uid())
              and s.school_id = public.current_parent_school()
              and not exists (
                select 1 from public.trip_events e
                where e.trip_id = t.id
                  and e.student_id = s.id
                  and e.type in ('dropped_off', 'absent')
              )
          )
        )
      )
  );
end $$;

create or replace function public.parent_bus_driver_avatar(p_student_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_trip uuid;
  v_driver uuid;
  v_last public.trip_event_type;
begin
  if not public.parent_has_consent() or not exists (
    select 1
    from public.parent_links pl
    join public.students s on s.id = pl.student_id and s.active
    where pl.parent_id = (select auth.uid())
      and pl.student_id = p_student_id
      and s.school_id = public.current_parent_school()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select t.id, public.leg_driver_id(t.leg, r.driver_id, r.pm_driver_id) into v_trip, v_driver
  from public.trips t
  join public.routes r on r.id = t.route_id and r.active
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
    and public.rides_on(rs.rides, t.leg)
  where t.status = 'running' and t.trip_date = public.today_baghdad()
  order by t.started_at desc nulls last
  limit 1;
  if v_trip is null or v_driver is null then
    return null;
  end if;

  -- Same rule as the bus itself: hidden once the child is dropped off or absent on this trip.
  select e.type into v_last
  from public.trip_events e
  where e.trip_id = v_trip and e.student_id = p_student_id
  order by e.at desc limit 1;
  if v_last in ('dropped_off', 'absent') then
    return null;
  end if;

  return (select coalesce(p.avatar, public.avatar_default('d', p.id)) from public.profiles p where p.id = v_driver and p.active);
end $$;

create or replace function public.trip_alert_recipients(p_trip_id uuid, p_student_ids uuid[])
returns table (student_id uuid, parent_id uuid, locale public.app_locale, subscription_id uuid, subscription jsonb)
language sql stable security definer set search_path = '' as $$
  select pl.student_id, p.id, p.locale, ps.id, ps.subscription
  from public.trips t
  join public.route_stops rs on rs.route_id = t.route_id and rs.student_id = any (p_student_ids)
    and public.rides_on(rs.rides, t.leg)
  join public.parent_links pl on pl.student_id = rs.student_id
  join public.profiles p on p.id = pl.parent_id and p.role = 'parent' and p.active and p.consent_at is not null
  join public.push_subscriptions ps on ps.user_id = p.id
  where t.id = p_trip_id
    and pl.school_id = t.school_id
    and p.school_id = t.school_id
$$;

-- One row per child and route (same columns as before); the trip shown is today's running one, else the
-- latest one the child rides; route_type = that trip's leg.
create or replace function public.parent_children()
returns table (
  student_id uuid,
  full_name text,
  grade text,
  school_name text,
  route_id uuid,
  route_name text,
  route_type public.route_type,
  start_time time,
  trip_id uuid,
  trip_status public.trip_status,
  last_event public.trip_event_type,
  last_event_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    s.id,
    s.full_name,
    s.grade,
    sc.name,
    r.id,
    r.name,
    coalesce(t.leg, r.type),
    case when t.leg = 'afternoon' then r.afternoon_start else r.start_time end,
    t.id,
    t.status,
    ev.type,
    ev.at
  from public.parent_links pl
  join public.students s on s.id = pl.student_id and s.active
  join public.schools sc on sc.id = s.school_id
  left join (
    public.route_stops rs
    join public.routes r on r.id = rs.route_id and r.active
  ) on rs.student_id = s.id
  left join lateral (
    select t.id, t.status, t.leg
    from public.trips t
    where t.route_id = r.id
      and t.trip_date = public.today_baghdad()
      and public.rides_on(rs.rides, t.leg)
    order by (t.status = 'running') desc, t.started_at desc nulls last
    limit 1
  ) t on true
  left join lateral (
    select e.type, e.at from public.trip_events e
    where e.trip_id = t.id and e.student_id = s.id
    order by e.at desc limit 1
  ) ev on true
  where pl.parent_id = (select auth.uid())
    and s.school_id = public.current_parent_school()
  order by s.full_name, r.start_time nulls last
$$;

-- ════════════════════════════════════════════════════════════════════
-- 7. lists of today (same columns as before; Phase 2 screens get leg-aware versions)
-- ════════════════════════════════════════════════════════════════════
-- The driver's routes: one row per route, the trip of the route's old type (the app of today).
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
    r.type,
    case when r.type = 'afternoon' then r.afternoon_start else r.start_time end,
    b.plate,
    (
      select count(*)::integer
      from public.route_stops rs
      join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id and public.rides_on(rs.rides, r.type)
    ),
    t.id,
    t.status
  from public.routes r
  left join public.buses b on b.id = public.leg_bus_id(r.type, r.bus_id, r.pm_bus_id)
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad() and t.leg = r.type
  where public.leg_driver_id(r.type, r.driver_id, r.pm_driver_id) = (select auth.uid())
    and r.active
    and r.school_id = public.current_driver_school()
  order by 4, r.name
$$;

-- Admin Today: one row per route; the trip shown is today's running one, else the latest one.
create or replace function public.admin_today()
returns table (
  route_id uuid,
  route_name text,
  route_type public.route_type,
  start_time time,
  bus_plate text,
  driver_name text,
  driver_phone text,
  trip_id uuid,
  trip_status public.trip_status,
  started_at timestamptz,
  ended_at timestamptz,
  stops_total integer,
  picked_up integer,
  absent integer,
  dropped_off integer,
  bus_lat double precision,
  bus_lng double precision,
  bus_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    r.id,
    r.name,
    l.leg,
    case when l.leg = 'afternoon' then r.afternoon_start else r.start_time end,
    b.plate,
    d.full_name,
    d.phone,
    t.id,
    t.status,
    t.started_at,
    t.ended_at,
    (select count(*) from public.route_stops rs
       join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id and public.rides_on(rs.rides, l.leg))::integer,
    coalesce(ev.picked_up, 0),
    coalesce(ev.absent, 0),
    coalesce(ev.dropped_off, 0),
    case when t.status = 'running' then extensions.st_y(pos.location::extensions.geometry) end,
    case when t.status = 'running' then extensions.st_x(pos.location::extensions.geometry) end,
    case when t.status = 'running' then pos.at end
  from public.routes r
  left join lateral (
    select t.id, t.status, t.started_at, t.ended_at, t.leg
    from public.trips t
    where t.route_id = r.id and t.trip_date = public.today_baghdad()
    order by (t.status = 'running') desc, t.started_at desc nulls last
    limit 1
  ) t on true
  cross join lateral (select coalesce(t.leg, r.type) as leg) l
  left join public.buses b on b.id = public.leg_bus_id(l.leg, r.bus_id, r.pm_bus_id)
  left join public.profiles d on d.id = public.leg_driver_id(l.leg, r.driver_id, r.pm_driver_id)
  -- Each child counts once, by their latest event on this trip.
  left join lateral (
    select
      count(*) filter (where last.type = 'picked_up')::integer as picked_up,
      count(*) filter (where last.type = 'absent')::integer as absent,
      count(*) filter (where last.type = 'dropped_off')::integer as dropped_off
    from (
      select distinct on (e.student_id) e.type
      from public.trip_events e
      where e.trip_id = t.id
      order by e.student_id, e.at desc
    ) last
  ) ev on true
  left join lateral (
    select p.location, p.at from public.bus_positions p
    where p.trip_id = t.id
    order by p.at desc limit 1
  ) pos on true
  where r.active
    and r.school_id = public.current_admin_school()
  order by (t.status = 'running') desc nulls last, 4, r.name
$$;

-- One route today: the children of the shown trip's leg, in that leg's order (stop_order = 1, 2, 3 …).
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
  select x.sid, x.sname, x.sgrade, (row_number() over (order by x.pos, x.sid))::integer,
         x.has_home, x.ev_type, x.ev_at, x.eta_at, x.eta_approx
  from (
    select
      s.id as sid,
      s.full_name as sname,
      s.grade as sgrade,
      public.trip_stop_position(t.stop_order, s.id, public.leg_stop_order(l.leg, rs.stop_order, rs.pm_order)) as pos,
      s.home is not null as has_home,
      ev.type as ev_type,
      ev.at as ev_at,
      case when t.status = 'running' and ev.type is null then eta.eta_at end as eta_at,
      case when t.status = 'running' and ev.type is null then eta.approximate end as eta_approx
    from public.routes r
    left join lateral (
      select t.id, t.status, t.leg, t.stop_order
      from public.trips t
      where t.route_id = r.id and t.trip_date = public.today_baghdad()
      order by (t.status = 'running') desc, t.started_at desc nulls last
      limit 1
    ) t on true
    cross join lateral (select coalesce(t.leg, r.type) as leg) l
    join public.route_stops rs on rs.route_id = r.id and public.rides_on(rs.rides, l.leg)
    join public.students s on s.id = rs.student_id and s.active
    left join lateral (
      select e.type, e.at from public.trip_events e
      where e.trip_id = t.id and e.student_id = s.id
      order by e.at desc limit 1
    ) ev on true
    left join public.stop_etas eta on eta.trip_id = t.id and eta.student_id = s.id
    where r.id = p_route_id
      and r.school_id = public.current_admin_school()
  ) x
  order by x.pos, x.sid
$$;

-- ════════════════════════════════════════════════════════════════════
-- 8. "Completed for today"
-- ════════════════════════════════════════════════════════════════════
-- Per route and day: each leg that has children must be finished (for any reason). A leg with no children
-- (everyone "morning only") is not needed. Rows: the owner all schools, an admin their own school, a driver
-- (either leg) their own routes and only today.
create or replace function public.route_day_status(p_date date default null)
returns table (
  route_id uuid,
  school_id uuid,
  route_name text,
  trip_date date,
  day_off boolean,
  morning_needed boolean,
  morning_trip_id uuid,
  morning_status public.trip_status,
  morning_end_reason text,
  afternoon_needed boolean,
  afternoon_trip_id uuid,
  afternoon_status public.trip_status,
  afternoon_end_reason text,
  completed boolean
)
language sql stable security definer set search_path = '' as $$
  select
    r.id,
    r.school_id,
    r.name,
    d.day,
    not (extract(dow from d.day)::smallint = any (sc.school_days)),
    m.needed,
    mt.id,
    mt.status,
    mt.end_reason,
    a.needed,
    pt.id,
    pt.status,
    pt.end_reason,
    (m.needed or a.needed)
      and (not m.needed or mt.status = 'finished')
      and (not a.needed or pt.status = 'finished')
  from public.routes r
  cross join (select coalesce(p_date, public.today_baghdad()) as day) d
  join public.schools sc on sc.id = r.school_id
  cross join lateral (
    select exists (
      select 1 from public.route_stops rs join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id and public.rides_on(rs.rides, 'morning')
    ) as needed
  ) m
  cross join lateral (
    select exists (
      select 1 from public.route_stops rs join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id and public.rides_on(rs.rides, 'afternoon')
    ) as needed
  ) a
  left join public.trips mt on mt.route_id = r.id and mt.trip_date = d.day and mt.leg = 'morning'
  left join public.trips pt on pt.route_id = r.id and pt.trip_date = d.day and pt.leg = 'afternoon'
  where r.active
    and (
      (select public.is_owner())
      or public.is_school_admin(r.school_id)
      or (
        d.day = public.today_baghdad()
        and r.school_id = public.current_driver_school()
        and (select auth.uid()) in (r.driver_id, coalesce(r.pm_driver_id, r.driver_id))
      )
    )
  order by r.school_id, r.start_time, r.name
$$;

-- ════════════════════════════════════════════════════════════════════
-- 9. admin saves: route stops keep "rides"; the afternoon order
-- ════════════════════════════════════════════════════════════════════
create or replace function public.admin_set_route_stops(p_route_id uuid, p_student_ids uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_count integer := coalesce(array_length(p_student_ids, 1), 0);
  v_old jsonb;
begin
  -- FOR UPDATE: two admins saving the same route wait for each other.
  select r.school_id into v_school from public.routes r where r.id = p_route_id for update;
  if v_school is null or not ((select public.is_owner()) or public.is_school_admin(v_school)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_count > 300 then
    raise exception 'too_many_stops' using errcode = '22023';
  end if;
  if v_count <> (select count(distinct x) from unnest(p_student_ids) as x where x is not null) then
    raise exception 'duplicate_student' using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(p_student_ids) as x (id)
    left join public.students s on s.id = x.id and s.school_id = v_school and s.active
    where s.id is null
  ) then
    raise exception 'student_not_allowed' using errcode = '23514';
  end if;

  -- Children who stay on the route keep their "rides" and afternoon place.
  select coalesce(jsonb_object_agg(rs.student_id::text, jsonb_build_object('rides', rs.rides, 'pm', rs.pm_order)), '{}'::jsonb)
    into v_old
    from public.route_stops rs
   where rs.route_id = p_route_id;

  delete from public.route_stops rs where rs.route_id = p_route_id;
  insert into public.route_stops (route_id, student_id, school_id, stop_order, rides, pm_order)
  select p_route_id, x.id, v_school, x.ord::integer,
         coalesce(v_old -> x.id::text ->> 'rides', 'both'),
         (v_old -> x.id::text ->> 'pm')::integer
  from unnest(p_student_ids) with ordinality as x (id, ord);
  return v_count;
end $$;

-- The admin drags an afternoon order (exactly the children who ride in the afternoon, each once), or
-- goes back to "reverse of the morning" (null).
create or replace function public.admin_set_afternoon_order(p_route_id uuid, p_student_ids uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_planned uuid[];
  v_given uuid[];
begin
  select r.school_id into v_school from public.routes r where r.id = p_route_id for update;
  if v_school is null or not ((select public.is_owner()) or public.is_school_admin(v_school)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_student_ids is null then
    update public.route_stops rs set pm_order = null where rs.route_id = p_route_id;
    return 0;
  end if;
  select array_agg(rs.student_id order by rs.student_id) into v_planned
    from public.route_stops rs
    join public.students s on s.id = rs.student_id and s.active
   where rs.route_id = p_route_id and public.rides_on(rs.rides, 'afternoon');
  select array_agg(x order by x) into v_given from (select distinct unnest(p_student_ids) as x) d;
  if v_planned is null or cardinality(p_student_ids) <> cardinality(v_planned) or v_given is distinct from v_planned then
    raise exception 'bad_order' using errcode = '22023';
  end if;
  update public.route_stops rs
     set pm_order = x.ord::integer
    from unnest(p_student_ids) with ordinality as x (id, ord)
   where rs.route_id = p_route_id and rs.student_id = x.id;
  return cardinality(p_student_ids);
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 10. clean-up: a trip ends 2 hours after it started; runs every 5 minutes
-- ════════════════════════════════════════════════════════════════════
create or replace function public.cleanup_old_data() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.trips
     set status = 'finished', ended_at = coalesce(ended_at, now()), end_reason = coalesce(end_reason, 'auto_2h')
   where status = 'running'
     and (coalesce(started_at, created_at) < now() - interval '2 hours' or trip_date < public.today_baghdad());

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

select cron.schedule('rega-bus-cleanup', '*/5 * * * *', 'select public.cleanup_old_data()');

-- ════════════════════════════════════════════════════════════════════
-- grants
-- ════════════════════════════════════════════════════════════════════
revoke all on function public.leg_driver_id(public.route_type, uuid, uuid) from public, anon;
revoke all on function public.leg_bus_id(public.route_type, uuid, uuid) from public, anon;
revoke all on function public.rides_on(text, public.route_type) from public, anon;
revoke all on function public.leg_stop_order(public.route_type, integer, integer) from public, anon;
grant execute on function public.leg_driver_id(public.route_type, uuid, uuid) to authenticated, service_role;
grant execute on function public.leg_bus_id(public.route_type, uuid, uuid) to authenticated, service_role;
grant execute on function public.rides_on(text, public.route_type) to authenticated, service_role;
grant execute on function public.leg_stop_order(public.route_type, integer, integer) to authenticated, service_role;

revoke all on function public.driver_start_trip(uuid, public.route_type) from public, anon;
grant execute on function public.driver_start_trip(uuid, public.route_type) to authenticated, service_role;

revoke all on function public.route_day_status(date) from public, anon;
grant execute on function public.route_day_status(date) to authenticated, service_role;

revoke all on function public.admin_set_afternoon_order(uuid, uuid[]) from public, anon;
grant execute on function public.admin_set_afternoon_order(uuid, uuid[]) to authenticated, service_role;
