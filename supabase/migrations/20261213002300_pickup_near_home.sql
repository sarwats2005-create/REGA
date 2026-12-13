-- Rêga Bus · 0023 · "Picked up" / "Dropped off" only near the home, checked by the database
-- (audit 2026-12-13, docs/audit-navigation-2026-12-13.md §7).
-- Until now only the phone locked the button (src/lib/driver/geo.ts nearHome: 150 m + up to 50 m
-- GPS error). An old page or a direct call could mark a child from anywhere. Now driver_mark_stop
-- refuses the tap when the bus was more than 200 m (= 150 + 50, the phone's most forgiving case)
-- from the child's home. The phone's own rule stays as it is, so the database never refuses a tap
-- the phone allowed.
--
-- Where the bus was:
--   1. the place the phone sent with the tap (p_lat / p_lng), else
--   2. the bus position saved closest to the tap time, within 2 minutes.
-- No place at all is accepted only while the trip has no bus position whatsoever (owner rule
-- 2026-12-11: a phone with no GPS at all is not locked). "Absent" has no distance rule.
-- No home pin: nothing to check (as on the phone).
-- A tap sent again (offline retry, same id) returns at once without a new check.
-- Refusals use errcode P0001, so the phone moves the tap to its "not saved" list (queue.ts classify).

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

  -- Already saved (the phone sends a tap again after being offline): same answer as the first time.
  if exists (select 1 from public.trip_events e where e.id = v_id) then
    return v_id;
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

  return v_id;
end $$;

revoke execute on function
  public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz, uuid)
from public, anon;
grant execute on function
  public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz, uuid)
to authenticated, service_role;
