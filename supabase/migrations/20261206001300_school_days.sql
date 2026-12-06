-- Rêga Bus · 0013 · school days (audit 2026-12-05: T-16 / F-18)
-- Each school has normal school days (0 = Sunday … 6 = Saturday). Default Sunday–Thursday
-- (Friday and Saturday off). On a day off, the admin "Today" dashboard does not show routes
-- as late. The school admin changes the days in Settings; the platform owner can too.

alter table public.schools
  add column school_days smallint[] not null default '{0,1,2,3,4}'
  constraint schools_school_days_valid check (
    school_days <@ '{0,1,2,3,4,5,6}'::smallint[]
    and cardinality(school_days) <= 7
  );

-- School admins may change ONLY the school days of THEIR OWN school (they cannot update other
-- school fields such as the bus limit).
create function public.admin_set_school_days(p_days smallint[]) returns smallint[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid;
  v_days smallint[];
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_school := public.auth_school_id();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into v_days from unnest(p_days) as d;
  if not (v_days <@ '{0,1,2,3,4,5,6}'::smallint[]) then
    raise exception 'bad_days' using errcode = '22023';
  end if;
  update public.schools set school_days = v_days where id = v_school;
  return v_days;
end $$;

revoke execute on function public.admin_set_school_days(smallint[]) from public, anon;
grant execute on function public.admin_set_school_days(smallint[]) to authenticated;
