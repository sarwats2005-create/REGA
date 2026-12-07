-- Rêga Bus · 0016 · school hours (owner 2026-12-07)
-- Each school has a start and an end time (Iraq time, like routes.start_time). They are used only as hints:
-- new routes get a start time from them, and a route that does not fit gets a warning on the admin screens.
-- Parents and drivers do not see them. School admins change them only via admin_set_school_hours.

alter table public.schools
  add column school_start time not null default '08:00',
  add column school_end time not null default '13:30',
  add constraint schools_hours_order check (school_start < school_end);

create function public.admin_set_school_hours(p_start time, p_end time) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_school := public.auth_school_id();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_start >= p_end then
    raise exception 'hours_invalid' using errcode = '22023';
  end if;
  update public.schools set school_start = p_start, school_end = p_end where id = v_school;
end $$;

revoke execute on function public.admin_set_school_hours(time, time) from public, anon;
grant execute on function public.admin_set_school_hours(time, time) to authenticated;
