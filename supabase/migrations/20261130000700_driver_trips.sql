-- Rêga Bus · 0007 · Phase 3: driver trips
-- driver_mark_stop takes an id made by the phone. When the phone was offline and sends the
-- same tap again later, it is saved only once.

drop function public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz);

create function public.driver_mark_stop(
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
  v_location extensions.geography;
  v_id uuid := coalesce(p_event_id, gen_random_uuid());
begin
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select r.type into v_route_type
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

  insert into public.trip_events (id, trip_id, student_id, school_id, type, at, location, created_by)
  select v_id, p_trip_id, p_student_id, t.school_id, p_type,
         greatest(least(coalesce(p_at, now()), now()), now() - interval '12 hours'),
         v_location, (select auth.uid())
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
