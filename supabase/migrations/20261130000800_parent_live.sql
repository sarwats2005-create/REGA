-- Rêga Bus · 0008 · Phase 4: parent consent + live map
--  * A parent must accept the privacy notice before they see their child's home pin or the bus.
--    Only the parent can accept (parent_give_consent); nobody can tick it for them.
--  * A parent stops seeing the bus once their own child is dropped off or marked absent on that
--    trip, so they cannot watch the bus stop at other children's homes.

-- ── consent ─────────────────────────────────────────────────────────
revoke update (consent_at) on public.profiles from authenticated;

create function public.parent_has_consent() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'parent' and p.active and p.consent_at is not null
  )
$$;

create function public.parent_give_consent() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  if public.current_parent_school() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.profiles
     set consent_at = coalesce(consent_at, now())
   where id = (select auth.uid())
  returning consent_at into v_at;
  return v_at;
end $$;

-- ── live view for one child ─────────────────────────────────────────
-- Same columns as before. Now: consent needed, and no bus / ETA once the child's own stop is done.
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
  v_route_type public.route_type;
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

  select t.id, r.type into v_trip, v_route_type
  from public.trips t
  join public.routes r on r.id = t.route_id and r.active
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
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
    v_route_type,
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

-- ── who may listen on "trip:<id>" ───────────────────────────────────
-- Parents: only with consent, and only while at least one of their children on this route
-- is still waiting (not dropped off, not absent).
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
        (r.driver_id = (select auth.uid()) and t.school_id = public.current_driver_school())
        or public.is_school_admin(t.school_id)
        or (
          public.parent_has_consent()
          and exists (
            select 1
            from public.route_stops rs
            join public.parent_links pl on pl.student_id = rs.student_id
            join public.students s on s.id = rs.student_id and s.active
            where rs.route_id = r.id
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

-- ── permissions ─────────────────────────────────────────────────────
revoke execute on function public.parent_has_consent(), public.parent_give_consent() from public, anon;
grant execute on function public.parent_has_consent(), public.parent_give_consent() to authenticated, service_role;
