-- Rêga Bus · 0004 · driver and parent functions
-- Drivers and parents have NO direct read access to students, homes, positions, ETAs or events.
-- They get exactly what they need through these functions, which check who is asking.

create function public.today_baghdad() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Baghdad')::date
$$;

-- School of the caller if they are an active driver in an active school, else null.
create function public.current_driver_school() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.school_id
  from public.profiles p
  join public.schools s on s.id = p.school_id and s.active
  where p.id = (select auth.uid()) and p.role = 'driver' and p.active
$$;

-- School of the caller if they are an active parent in an active school, else null.
create function public.current_parent_school() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.school_id
  from public.profiles p
  join public.schools s on s.id = p.school_id and s.active
  where p.id = (select auth.uid()) and p.role = 'parent' and p.active
$$;

-- ════════════════════════════ DRIVER ════════════════════════════════

create function public.driver_today_routes()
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
    r.start_time,
    b.plate,
    (
      select count(*)::integer
      from public.route_stops rs
      join public.students s on s.id = rs.student_id and s.active
      where rs.route_id = r.id
    ),
    t.id,
    t.status
  from public.routes r
  left join public.buses b on b.id = r.bus_id
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad()
  where r.driver_id = (select auth.uid())
    and r.active
    and r.school_id = public.current_driver_school()
  order by r.start_time, r.name
$$;

-- True if the caller is the driver of this trip, the trip is running, and it is today.
create function public.driver_owns_running_trip(p_trip_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.trips t
    join public.routes r on r.id = t.route_id
    where t.id = p_trip_id
      and t.status = 'running'
      and t.trip_date = public.today_baghdad()
      and r.driver_id = (select auth.uid())
      and t.school_id = public.current_driver_school()
  )
$$;

create function public.driver_start_trip(p_route_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_driver_school();
  v_trip uuid;
begin
  if v_school is null or not exists (
    select 1 from public.routes r
    where r.id = p_route_id and r.driver_id = (select auth.uid()) and r.active and r.school_id = v_school
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  insert into public.trips as t (route_id, school_id, trip_date, status, started_at)
  values (p_route_id, v_school, public.today_baghdad(), 'running', now())
  on conflict (route_id, trip_date) do update
    set status = 'running',
        started_at = coalesce(t.started_at, excluded.started_at)
    where t.status <> 'finished'
  returning t.id into v_trip;

  if v_trip is null then
    raise exception 'trip_already_finished' using errcode = 'P0001';
  end if;
  return v_trip;
end $$;

create function public.driver_end_trip(p_trip_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.trips set status = 'finished', ended_at = now() where id = p_trip_id;
end $$;

-- Stops of a trip, in order, with each home. Only for the trip's driver, only on the trip day.
create function public.driver_trip_stops(p_trip_id uuid)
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
    rs.stop_order,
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
  order by rs.stop_order
$$;

-- The driver's phone sends its position here (at most once every 4 seconds is kept).
create function public.driver_post_position(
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
      and bp.at > v_at - interval '4 seconds'
      and bp.at < v_at + interval '4 seconds'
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

-- Picked up / absent (morning) or dropped off / absent (afternoon).
create function public.driver_mark_stop(
  p_trip_id uuid,
  p_student_id uuid,
  p_type public.trip_event_type,
  p_lat double precision default null,
  p_lng double precision default null,
  p_at timestamptz default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_route_type public.route_type;
  v_location extensions.geography;
  v_id uuid;
begin
  if not public.driver_owns_running_trip(p_trip_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select r.type into v_route_type
  from public.trips t
  join public.routes r on r.id = t.route_id
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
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

  insert into public.trip_events (trip_id, student_id, school_id, type, at, location, created_by)
  select p_trip_id, p_student_id, t.school_id, p_type, least(coalesce(p_at, now()), now()), v_location, (select auth.uid())
  from public.trips t
  where t.id = p_trip_id
  returning id into v_id;

  return v_id;
end $$;

-- ════════════════════════════ PARENT ════════════════════════════════

-- The caller's own children only, one row per child and route, with today's status.
create function public.parent_children()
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
    r.type,
    r.start_time,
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
  left join public.trips t on t.route_id = r.id and t.trip_date = public.today_baghdad()
  left join lateral (
    select e.type, e.at from public.trip_events e
    where e.trip_id = t.id and e.student_id = s.id
    order by e.at desc limit 1
  ) ev on true
  where pl.parent_id = (select auth.uid())
    and s.school_id = public.current_parent_school()
  order by s.full_name, r.start_time nulls last
$$;

-- Live view for ONE of the caller's children: own home pin, and the bus position, ETA and
-- last event only while a trip is running on that child's route. Errors for anyone else's child.
create function public.parent_child_live(p_student_id uuid)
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
  v_route_type public.route_type;
begin
  if not exists (
    select 1
    from public.parent_links pl
    join public.students s on s.id = pl.student_id and s.active
    where pl.parent_id = (select auth.uid())
      and pl.student_id = p_student_id
      and s.school_id = public.current_parent_school()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select t.id, r.type into v_trip, v_route_type
  from public.trips t
  join public.routes r on r.id = t.route_id and r.active
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
  where t.status = 'running' and t.trip_date = public.today_baghdad()
  order by t.started_at desc nulls last
  limit 1;

  return query
  select
    s.id,
    extensions.st_y(s.home::extensions.geometry),
    extensions.st_x(s.home::extensions.geometry),
    v_trip,
    v_route_type,
    extensions.st_y(pos.location::extensions.geometry),
    extensions.st_x(pos.location::extensions.geometry),
    pos.heading,
    pos.speed,
    pos.at,
    eta.eta_at,
    eta.approximate,
    ev.type,
    ev.at
  from public.students s
  left join lateral (
    select bp.location, bp.heading, bp.speed, bp.at
    from public.bus_positions bp
    where v_trip is not null and bp.trip_id = v_trip
    order by bp.at desc limit 1
  ) pos on true
  left join public.stop_etas eta on eta.trip_id = v_trip and eta.student_id = s.id
  left join lateral (
    select e.type, e.at from public.trip_events e
    where e.trip_id = v_trip and e.student_id = s.id
    order by e.at desc limit 1
  ) ev on true
  where s.id = p_student_id;
end $$;

-- ════════════════════════ REALTIME ACCESS ═══════════════════════════
-- Who may listen on the private channel "trip:<id>": the trip's driver, the school's admin,
-- and parents of a child on that route, only while the trip is running.
create function public.can_listen_trip(p_topic text) returns boolean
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
        (r.driver_id = (select auth.uid()) and t.school_id = public.current_driver_school())
        or public.is_school_admin(t.school_id)
        or exists (
          select 1
          from public.route_stops rs
          join public.parent_links pl on pl.student_id = rs.student_id
          join public.students s on s.id = rs.student_id and s.active
          where rs.route_id = r.id
            and pl.parent_id = (select auth.uid())
            and s.school_id = public.current_parent_school()
        )
      )
  );
end $$;
