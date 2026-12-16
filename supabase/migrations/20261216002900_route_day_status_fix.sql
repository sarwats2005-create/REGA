-- Rêga Bus · 0029 · route_day_status: "completed" is always true or false (owner 2026-12-16)
-- 0028 gave NULL instead of false while a needed trip had not started yet (no trip row = NULL status).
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
      and (not m.needed or mt.status is not distinct from 'finished')
      and (not a.needed or pt.status is not distinct from 'finished')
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
