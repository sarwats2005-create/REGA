-- Rêga Bus · 0011 · school admin "Today" dashboard
-- One row per active route of the caller's school with today's trip, progress and last bus position,
-- and the stop list of one route with each child's status today.
-- Only an active admin of an active school gets rows; everyone else gets none.

create function public.current_admin_school() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.school_id
  from public.profiles p
  join public.schools s on s.id = p.school_id and s.active
  where p.id = (select auth.uid()) and p.role = 'admin' and p.active
$$;

create function public.admin_today()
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
    r.type,
    r.start_time,
    b.plate,
    d.full_name,
    d.phone,
    t.id,
    t.status,
    t.started_at,
    t.ended_at,
    (select count(*) from public.route_stops rs
       join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id)::integer,
    coalesce(ev.picked_up, 0),
    coalesce(ev.absent, 0),
    coalesce(ev.dropped_off, 0),
    case when t.status = 'running' then extensions.st_y(pos.location::extensions.geometry) end,
    case when t.status = 'running' then extensions.st_x(pos.location::extensions.geometry) end,
    case when t.status = 'running' then pos.at end
  from public.routes r
  left join public.buses b on b.id = r.bus_id
  left join public.profiles d on d.id = r.driver_id
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad()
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
  order by (t.status = 'running') desc nulls last, r.start_time, r.name
$$;

create function public.admin_route_today(p_route_id uuid)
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
    rs.stop_order,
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
  order by rs.stop_order
$$;

revoke all on function public.current_admin_school() from public, anon;
revoke all on function public.admin_today() from public, anon;
revoke all on function public.admin_route_today(uuid) from public, anon;
grant execute on function public.current_admin_school() to authenticated;
grant execute on function public.admin_today() to authenticated;
grant execute on function public.admin_route_today(uuid) to authenticated;
