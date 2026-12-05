-- Rêga Bus · 0003 · row level security
-- Who can see what:
--   owner  → everything
--   admin  → only rows of their own school (and only while the school is active)
--   driver → their own routes and trips; homes ONLY through driver_* functions (0004)
--   parent → their own profile and links; everything else ONLY through parent_* functions (0004)
-- Nobody who is not logged in can read anything.

-- ── helper functions (SECURITY DEFINER so policies never loop on profiles) ──
create function public.auth_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and p.active
$$;

create function public.auth_school_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.school_id from public.profiles p where p.id = (select auth.uid()) and p.active
$$;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.role = 'owner' from public.profiles p where p.id = (select auth.uid()) and p.active),
    false
  )
$$;

create function public.is_school_admin(target_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.schools s on s.id = p.school_id and s.active
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.active
      and p.school_id = target_school
  )
$$;

-- ── turn RLS on everywhere ─────────────────────────────────────────
alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.parent_links enable row level security;
alter table public.buses enable row level security;
alter table public.routes enable row level security;
alter table public.route_stops enable row level security;
alter table public.trips enable row level security;
alter table public.trip_events enable row level security;
alter table public.bus_positions enable row level security;
alter table public.stop_etas enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_log enable row level security;
alter table public.login_attempts enable row level security;

-- ── schools ─────────────────────────────────────────────────────────
create policy schools_select on public.schools for select to authenticated
  using ((select public.is_owner()) or id = (select public.auth_school_id()));
create policy schools_owner_insert on public.schools for insert to authenticated
  with check ((select public.is_owner()));
create policy schools_owner_update on public.schools for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy schools_owner_delete on public.schools for delete to authenticated
  using ((select public.is_owner()));

-- ── profiles ────────────────────────────────────────────────────────
-- Profiles are created by the server (service key). Users may only change
-- a few columns, and a trigger blocks role / school / phone changes.
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_owner())
    or public.is_school_admin(school_id)
  );
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_owner())
    or public.is_school_admin(school_id)
  )
  with check (
    id = (select auth.uid())
    or (select public.is_owner())
    or public.is_school_admin(school_id)
  );

revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, locale, consent_at, active) on public.profiles to authenticated;

create function public.tg_profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- The server (service key) and database admins may change anything.
  if coalesce((select auth.role()), '') = 'service_role' or v_uid is null then
    return new;
  end if;
  if new.id <> old.id
     or new.role <> old.role
     or new.school_id is distinct from old.school_id
     or new.phone is distinct from old.phone then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Turning an account on/off: only the owner, or the school's admin for drivers and parents,
  -- and never your own account.
  if new.active <> old.active then
    if old.id = v_uid then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    if not (public.is_owner() or (public.is_school_admin(old.school_id) and old.role in ('driver', 'parent'))) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;
  -- Admins edit drivers and parents only, never other admins.
  if old.id <> v_uid and not public.is_owner() and old.role not in ('driver', 'parent') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.tg_profiles_guard();

-- ── students (admin and owner only; drivers/parents use functions) ──
create policy students_admin_all on public.students for all to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id))
  with check ((select public.is_owner()) or public.is_school_admin(school_id));

-- ── parent_links ────────────────────────────────────────────────────
create policy parent_links_select on public.parent_links for select to authenticated
  using (
    parent_id = (select auth.uid())
    or (select public.is_owner())
    or public.is_school_admin(school_id)
  );
create policy parent_links_admin_insert on public.parent_links for insert to authenticated
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy parent_links_admin_update on public.parent_links for update to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id))
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy parent_links_admin_delete on public.parent_links for delete to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));

-- ── buses ───────────────────────────────────────────────────────────
create policy buses_admin_all on public.buses for all to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id))
  with check ((select public.is_owner()) or public.is_school_admin(school_id));

-- ── routes ──────────────────────────────────────────────────────────
create policy routes_select on public.routes for select to authenticated
  using (
    (select public.is_owner())
    or public.is_school_admin(school_id)
    or (driver_id = (select auth.uid()) and school_id = (select public.auth_school_id()))
  );
create policy routes_admin_insert on public.routes for insert to authenticated
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy routes_admin_update on public.routes for update to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id))
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy routes_admin_delete on public.routes for delete to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));

-- ── route_stops (admin/owner; drivers read through driver_trip_stops) ──
create policy route_stops_admin_all on public.route_stops for all to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id))
  with check ((select public.is_owner()) or public.is_school_admin(school_id));

-- ── trips: read by admin/owner and by the route's driver; written through functions ──
create policy trips_select on public.trips for select to authenticated
  using (
    (select public.is_owner())
    or public.is_school_admin(school_id)
    or exists (
      select 1 from public.routes r
      where r.id = route_id and r.driver_id = (select auth.uid())
    )
  );

-- ── live data: admin/owner read only; written only by functions / the server ──
create policy trip_events_admin_select on public.trip_events for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
create policy bus_positions_admin_select on public.bus_positions for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
create policy stop_etas_admin_select on public.stop_etas for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));

revoke insert, update, delete on public.trips, public.trip_events, public.bus_positions, public.stop_etas
  from authenticated;

-- ── push subscriptions: each user manages only their own ────────────
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ── server-only tables: RLS on, no policies, no grants ──────────────
revoke all on public.push_log, public.login_attempts from authenticated, anon;

-- ── nobody who is logged out may touch any table ────────────────────
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
