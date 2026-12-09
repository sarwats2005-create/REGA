-- Rêga Bus · 0018 · "invite opened" date (plan 2026-12-07, Phase E2)
--
-- When a school admin taps WhatsApp or Viber on an invite, the app records the time on the
-- parent's or driver's profile. It only means "the admin opened the invite", never "delivered".
-- Changed ONLY through admin_mark_invited(): same school, parents and drivers only.

alter table public.profiles add column if not exists invited_at timestamptz;

-- Nobody writes invited_at directly (a parent could otherwise change their own): only the function.
create function public.tg_profiles_invited_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.invited_at is distinct from old.invited_at
     and coalesce((select auth.role()), '') <> 'service_role'
     and (select auth.uid()) is not null
     and coalesce(current_setting('rega.mark_invited', true), '') <> 'on' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_invited_guard before update on public.profiles
  for each row execute function public.tg_profiles_invited_guard();
revoke all on function public.tg_profiles_invited_guard() from public, anon, authenticated;

create function public.admin_mark_invited(p_profile_id uuid)
returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_admin_school();
  v_at timestamptz := now();
begin
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform set_config('rega.mark_invited', 'on', true);
  update public.profiles p
     set invited_at = v_at
   where p.id = p_profile_id
     and p.school_id = v_school
     and p.role in ('parent', 'driver');
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform set_config('rega.mark_invited', '', true);
  return v_at;
end $$;

revoke all on function public.admin_mark_invited(uuid) from public, anon;
grant execute on function public.admin_mark_invited(uuid) to authenticated, service_role;
