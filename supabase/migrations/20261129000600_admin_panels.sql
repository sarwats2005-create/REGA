-- Rêga Bus · 0006 · Phase 2: owner and school admin panels
--  * students: who set the home pin and when
--  * location_tokens: one-time "send your home location" links for parents
--    (only a hash of the link is stored; links expire and work once)
--  * students_admin view: students with lat/lng for the admin screens (RLS of students applies)
--  * school_overview view: each school with its bus / student / people counts
--  * admin_set_route_stops(): saves a route's stop order in one safe step
--  * location_link_info() / location_link_save(): the public page a parent opens from the link
--  * server_find_auth_user(): used only by the server when it creates accounts

-- ── students: where the home pin came from ─────────────────────────
alter table public.students
  add column home_set_at timestamptz,
  add column home_set_by text check (home_set_by in ('admin', 'parent'));

update public.students
   set home_set_at = created_at, home_set_by = 'admin'
 where home is not null and home_set_at is null;

-- ── one-time location links ─────────────────────────────────────────
create table public.location_tokens (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint location_tokens_expiry check (expires_at > created_at and expires_at <= created_at + interval '31 days')
);
create index location_tokens_student_idx on public.location_tokens (student_id);
create index location_tokens_school_idx on public.location_tokens (school_id);

-- School comes from the student; the creator is whoever is logged in.
create function public.tg_location_tokens_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select s.school_id into new.school_id from public.students s where s.id = new.student_id;
  if new.school_id is null then
    raise exception 'student not found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  end if;
  return new;
end $$;
create trigger location_tokens_school before insert or update on public.location_tokens
  for each row execute function public.tg_location_tokens_school();

alter table public.location_tokens enable row level security;
create policy location_tokens_admin_select on public.location_tokens for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
create policy location_tokens_admin_insert on public.location_tokens for insert to authenticated
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy location_tokens_admin_delete on public.location_tokens for delete to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
revoke all on public.location_tokens from anon;
revoke update on public.location_tokens from authenticated;

-- ── students with lat/lng, for admin screens ───────────────────────
-- security_invoker: the students RLS of the person asking applies, so drivers,
-- parents and other schools get no rows.
create view public.students_admin with (security_invoker = true) as
select
  s.id,
  s.school_id,
  s.full_name,
  s.grade,
  s.address_note,
  s.active,
  s.created_at,
  extensions.st_y(s.home::extensions.geometry) as home_lat,
  extensions.st_x(s.home::extensions.geometry) as home_lng,
  s.home_set_at,
  s.home_set_by
from public.students s;

revoke all on public.students_admin from public, anon, authenticated;
grant select on public.students_admin to authenticated;

-- ── schools with counts (owner: all schools; admin: their own) ──────
create view public.school_overview with (security_invoker = true) as
select
  s.id,
  s.name,
  s.city,
  s.plan,
  s.bus_limit,
  s.active,
  s.default_locale,
  s.created_at,
  (select count(*) from public.buses b where b.school_id = s.id)::integer as bus_count,
  (select count(*) from public.students st where st.school_id = s.id and st.active)::integer as student_count,
  (select count(*) from public.students st where st.school_id = s.id and st.active and st.home is null)::integer as students_without_home,
  (select count(*) from public.routes r where r.school_id = s.id and r.active)::integer as route_count,
  (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'driver' and p.active)::integer as driver_count,
  (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'parent' and p.active)::integer as parent_count,
  (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'admin' and p.active)::integer as admin_count
from public.schools s
where (select public.is_owner()) or public.is_school_admin(s.id);

revoke all on public.school_overview from public, anon, authenticated;
grant select on public.school_overview to authenticated;

-- ── save a route's stops in order (admin of that school or owner) ──
-- SECURITY INVOKER: the normal RLS rules of the caller still apply on top of these checks.
create function public.admin_set_route_stops(p_route_id uuid, p_student_ids uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_count integer := coalesce(array_length(p_student_ids, 1), 0);
begin
  -- FOR UPDATE: two admins saving the same route wait for each other.
  select r.school_id into v_school from public.routes r where r.id = p_route_id for update;
  if v_school is null or not ((select public.is_owner()) or public.is_school_admin(v_school)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_count > 300 then
    raise exception 'too_many_stops' using errcode = '22023';
  end if;
  if v_count <> (select count(distinct x) from unnest(p_student_ids) as x where x is not null) then
    raise exception 'duplicate_student' using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(p_student_ids) as x (id)
    left join public.students s on s.id = x.id and s.school_id = v_school and s.active
    where s.id is null
  ) then
    raise exception 'student_not_allowed' using errcode = '23514';
  end if;

  delete from public.route_stops rs where rs.route_id = p_route_id;
  insert into public.route_stops (route_id, student_id, school_id, stop_order)
  select p_route_id, x.id, v_school, x.ord::integer
  from unnest(p_student_ids) with ordinality as x (id, ord);
  return v_count;
end $$;

-- ── public location page (the link is the only key) ────────────────
-- Shows only the school and child name, never any location.
create function public.location_link_info(p_token text)
returns table (school_name text, student_name text, expires_at timestamptz, has_home boolean)
language sql stable security definer set search_path = '' as $$
  select sc.name, st.full_name, t.expires_at, st.home is not null
  from public.location_tokens t
  join public.students st on st.id = t.student_id and st.active
  join public.schools sc on sc.id = t.school_id and sc.active
  where p_token is not null
    and char_length(p_token) between 20 and 200
    and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and t.used_at is null
    and t.expires_at > now()
$$;

-- Saves the home pin once, then the link stops working.
create function public.location_link_save(p_token text, p_lat double precision, p_lng double precision)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_student uuid;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  select t.id, t.student_id into v_id, v_student
  from public.location_tokens t
  join public.schools sc on sc.id = t.school_id and sc.active
  where p_token is not null
    and char_length(p_token) between 20 and 200
    and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and t.used_at is null
    and t.expires_at > now()
  for update of t;
  if v_id is null then
    raise exception 'link_invalid' using errcode = 'P0002';
  end if;

  update public.students s
     set home = extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
         home_set_at = now(),
         home_set_by = 'parent'
   where s.id = v_student and s.active;
  if not found then
    raise exception 'link_invalid' using errcode = 'P0002';
  end if;

  update public.location_tokens t set used_at = now() where t.id = v_id;
  return true;
end $$;

-- ── server only: find a login by email or phone (when creating accounts) ──
create function public.server_find_auth_user(p_email text, p_phone text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id
  from auth.users u
  where (p_email is not null and lower(u.email) = lower(p_email))
     or (p_phone is not null and u.phone = ltrim(p_phone, '+'))
  order by u.created_at
  limit 1
$$;

-- ── who may call the new functions ──────────────────────────────────
revoke execute on function
  public.tg_location_tokens_school(),
  public.admin_set_route_stops(uuid, uuid[]),
  public.location_link_info(text),
  public.location_link_save(text, double precision, double precision),
  public.server_find_auth_user(text, text)
from public, anon, authenticated;

grant execute on function public.admin_set_route_stops(uuid, uuid[]) to authenticated;
grant execute on function
  public.location_link_info(text),
  public.location_link_save(text, double precision, double precision)
to anon, authenticated;

grant execute on all functions in schema public to service_role;
grant select on public.students_admin, public.school_overview to service_role;
grant all on public.location_tokens to service_role;
