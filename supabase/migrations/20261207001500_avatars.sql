-- Rêga Bus · 0015 · drawn avatars (owner decisions 2026-12-07)
--
-- Everyone shows a drawn avatar (style "Notionists", CC0). No photo uploads, ever.
-- 1. profiles.avatar: a person picks their own (parents p01–p12, drivers d01–d12, staff s01–s12).
--    Empty = a default picked from the id (avatar_default, the same maths as src/lib/avatars.ts).
-- 2. students.avatar: a kid avatar (k01–k12) the school admin picks. Never a photo of a child.
-- 3. parent_bus_driver_avatar(): a parent sees ONLY the avatar key of the driver of the bus that
--    is coming for their own child, while that trip runs (same checks as parent_child_live).
--    No name, no phone, no other data.

-- ── 1. profiles ─────────────────────────────────────────────────────
alter table public.profiles add column avatar text;
alter table public.profiles add constraint profiles_avatar_set check (
  avatar is null
  or avatar ~ ('^' || case role when 'parent' then 'p' when 'driver' then 'd' else 's' end || '(0[1-9]|1[0-2])$')
);
-- RLS (profiles_update) already limits who may change a row: yourself, your school's admin
-- (drivers and parents only, see tg_profiles_guard) or the owner.
grant update (avatar) on public.profiles to authenticated;

-- ── 2. students ─────────────────────────────────────────────────────
alter table public.students add column avatar text;
alter table public.students add constraint students_avatar_set check (avatar is null or avatar ~ '^k(0[1-9]|1[0-2])$');

-- ── 3. defaults + the parent's view of the driver ───────────────────
-- Default avatar: last 8 hex digits of the id, mod 12, as "<set>01" … "<set>12".
create function public.avatar_default(p_set text, p_id uuid) returns text
language sql immutable set search_path = '' as $$
  select p_set || lpad(
    (((('x' || lpad(right(replace(p_id::text, '-', ''), 8), 16, '0'))::bit(64)::bigint) % 12) + 1)::text,
    2, '0')
$$;

create function public.parent_bus_driver_avatar(p_student_id uuid) returns text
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

  select t.id, r.driver_id into v_trip, v_driver
  from public.trips t
  join public.routes r on r.id = t.route_id and r.active
  join public.route_stops rs on rs.route_id = r.id and rs.student_id = p_student_id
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

revoke execute on function public.parent_bus_driver_avatar(uuid) from public, anon;
grant execute on function public.parent_bus_driver_avatar(uuid) to authenticated;
