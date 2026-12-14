-- Rêga Bus · 0025 · School pin + when a trip may end (owner 2026-12-14)
--
--  1. schools.school_point: where the school building is. Only a school admin sets it, only for their own
--     school, and only INSIDE the school's service circle (0022). The circle can no longer be moved so
--     that the school pin falls outside it.
--  2. school_place(): the pin of the caller's OWN school (admin, driver, parent), never another school's.
--  3. A trip ends only when every child on the route is done:
--       morning   = picked up or absent
--       afternoon = dropped off or absent
--     driver_end_trip refuses otherwise ('stops_open', P0001 → the phone's "not saved" list).
--     trips.end_reason records how it ended: driver / school_arrival / school_auto / last_drop / admin
--     (null = older trips and the 4-hour clean-up).
--  4. Afternoon: the trip finishes by itself the moment the last child is dropped off (or absent).
--  5. admin_end_trip: a school admin closes a running trip of their OWN school (phone broke, no GPS).

-- ════════════════════════════════════════════════════════════════════
-- 1. the school pin
-- ════════════════════════════════════════════════════════════════════
alter table public.schools add column if not exists school_point extensions.geography (Point, 4326);

alter table public.trips
  add column if not exists end_reason text
    constraint trips_end_reason_valid check (end_reason in ('driver', 'school_arrival', 'school_auto', 'last_drop', 'admin'));

create or replace function public.admin_set_school_point(p_lat double precision, p_lng double precision)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_point extensions.geography;
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_school := public.auth_school_id();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'place_invalid' using errcode = '22023';
  end if;
  v_point := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
  if exists (
    select 1 from public.schools s
    where s.id = v_school and extensions.st_distance(v_point, s.service_center) > s.service_radius_m
  ) then
    raise exception 'outside_area' using errcode = 'P0001';
  end if;
  update public.schools set school_point = v_point where id = v_school;
end $$;

-- The circle may not be moved away from the school pin (same checks as 0022, plus that one).
create or replace function public.admin_set_service_area(p_lat double precision, p_lng double precision, p_radius_m integer)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_center extensions.geography;
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_school := public.auth_school_id();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'area_invalid' using errcode = '22023';
  end if;
  if p_radius_m is null or p_radius_m not between 1000 and 60000 then
    raise exception 'area_invalid' using errcode = '22023';
  end if;
  v_center := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
  if exists (
    select 1 from public.schools s
    where s.id = v_school and s.school_point is not null
      and extensions.st_distance(s.school_point, v_center) > p_radius_m
  ) then
    raise exception 'school_outside_area' using errcode = 'P0001';
  end if;
  update public.schools set service_center = v_center, service_radius_m = p_radius_m where id = v_school;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 2. reading the school pin (own school only; no row when not set)
-- ════════════════════════════════════════════════════════════════════
create or replace function public.school_place()
returns table (lat double precision, lng double precision)
language sql stable security definer set search_path = '' as $$
  select extensions.st_y(s.school_point::extensions.geometry), extensions.st_x(s.school_point::extensions.geometry)
  from public.schools s
  where s.id = public.auth_school_id() and s.school_point is not null;
$$;

-- ════════════════════════════════════════════════════════════════════
-- 3. how many children of a trip are not done yet (internal helper)
-- ════════════════════════════════════════════════════════════════════
create or replace function public.trip_open_stops(p_trip_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from public.trips t
  join public.routes r on r.id = t.route_id
  join public.route_stops rs on rs.route_id = r.id
  join public.students s on s.id = rs.student_id and s.active
  where t.id = p_trip_id
    and not exists (
      select 1 from public.trip_events e
      where e.trip_id = t.id and e.student_id = s.id
        and e.type in ('absent', case when r.type = 'morning' then 'picked_up' else 'dropped_off' end::public.trip_event_type)
    );
$$;

-- The driver ends their own trip. Sent again for a trip that already ended (offline retry, or the
-- afternoon trip finished itself): nothing to do, no error.
drop function if exists public.driver_end_trip(uuid);
create function public.driver_end_trip(p_trip_id uuid, p_reason text default 'driver') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_status public.trip_status;
begin
  select t.status into v_status
  from public.trips t
  join public.routes r on r.id = t.route_id and r.driver_id = (select auth.uid())
  where t.id = p_trip_id;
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

-- ════════════════════════════════════════════════════════════════════
-- 4. afternoon: the last drop-off finishes the trip (0023's driver_mark_stop + the last lines)
-- ════════════════════════════════════════════════════════════════════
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
  v_route_type public.route_type;
  v_home extensions.geography;
  v_location extensions.geography;
  v_where extensions.geography;
  v_at timestamptz := greatest(least(coalesce(p_at, now()), now()), now() - interval '12 hours');
  v_id uuid := coalesce(p_event_id, gen_random_uuid());
begin
  -- Already saved (the phone sends a tap again after being offline, maybe after the afternoon trip
  -- finished itself): same answer as the first time.
  if exists (select 1 from public.trip_events e where e.id = v_id and e.trip_id = p_trip_id and e.created_by = (select auth.uid())) then
    return v_id;
  end if;

  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select r.type, s.home into v_route_type, v_home
  from public.trips t
  join public.routes r on r.id = t.route_id
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
  join public.students s on s.id = rs.student_id and s.active
  where t.id = p_trip_id;

  if v_route_type is null then
    raise exception 'student_not_on_route' using errcode = '42501';
  end if;
  if (v_route_type = 'morning' and p_type = 'dropped_off')
     or (v_route_type = 'afternoon' and p_type = 'picked_up') then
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

  if v_route_type = 'afternoon' and public.trip_open_stops(p_trip_id) = 0 then
    update public.trips
       set status = 'finished', ended_at = now(), end_reason = 'last_drop'
     where id = p_trip_id and status = 'running';
  end if;

  return v_id;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 5. the school admin closes a running trip of their own school
-- ════════════════════════════════════════════════════════════════════
create or replace function public.admin_end_trip(p_trip_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if public.auth_role() is distinct from 'admin' or public.auth_school_id() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.trips
     set status = 'finished', ended_at = now(), end_reason = 'admin'
   where id = p_trip_id and school_id = public.auth_school_id() and status = 'running';
  if not found then
    raise exception 'trip_not_running' using errcode = 'P0001';
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- grants
-- ════════════════════════════════════════════════════════════════════
revoke all on function public.trip_open_stops(uuid) from public, anon, authenticated;
grant execute on function public.trip_open_stops(uuid) to service_role;

revoke all on function public.admin_set_school_point(double precision, double precision) from public, anon;
revoke all on function public.admin_set_service_area(double precision, double precision, integer) from public, anon;
revoke all on function public.school_place() from public, anon;
revoke all on function public.driver_end_trip(uuid, text) from public, anon;
revoke all on function public.admin_end_trip(uuid) from public, anon;
revoke all on function
  public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz, uuid)
from public, anon;

grant execute on function public.admin_set_school_point(double precision, double precision) to authenticated, service_role;
grant execute on function public.admin_set_service_area(double precision, double precision, integer) to authenticated, service_role;
grant execute on function public.school_place() to authenticated, service_role;
grant execute on function public.driver_end_trip(uuid, text) to authenticated, service_role;
grant execute on function public.admin_end_trip(uuid) to authenticated, service_role;
grant execute on function
  public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz, uuid)
to authenticated, service_role;
