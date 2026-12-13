-- Rêga Bus · 0022 · the parent sets the home (owner rule 2026-12-13)
--
-- School admins may only LOOK at a child's home now. The parent sets it with their own phone:
-- right after choosing their PIN (join link), and later only in Account → Settings → Change home
-- location (the app asks for the PIN again before it calls parent_set_home).
--
--  1. schools.service_center + service_radius_m: the area the school's buses serve (a circle).
--     Default: 15 km around Erbil centre. Admins change it only with admin_set_service_area().
--  2. Lock: an app login (admin, driver, parent) can never write students.home directly. Only
--     parent_set_home() (and server scripts with the service key) can.
--  3. admin_create_student() has no home any more.
--  4. parent_set_home(lat, lng): ONE pin for all the parent's active children, refused outside the
--     school's circle. school_service_area() / parent_home() read what the screens need.
--  5. The old one-time "send your location" links are retired.
--  6. A file import can no longer carry a home.
-- Homes admins placed before this rule stay as they are (admins only view them now).

-- ════════════════════════════════════════════════════════════════════
-- 1. the area a school serves
-- ════════════════════════════════════════════════════════════════════
alter table public.schools
  add column service_center extensions.geography (Point, 4326) not null
    default extensions.st_setsrid(extensions.st_makepoint(44.0092, 36.1911), 4326)::extensions.geography,
  add column service_radius_m integer not null default 15000
    constraint schools_service_radius_valid check (service_radius_m between 1000 and 60000);

-- School admins change ONLY the area of THEIR OWN school.
create function public.admin_set_service_area(p_lat double precision, p_lng double precision, p_radius_m integer)
returns void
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
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'area_invalid' using errcode = '22023';
  end if;
  if p_radius_m is null or p_radius_m not between 1000 and 60000 then
    raise exception 'area_invalid' using errcode = '22023';
  end if;
  update public.schools
     set service_center = extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
         service_radius_m = p_radius_m
   where id = v_school;
end $$;

-- The area of the caller's own school (admin, driver or parent). Never another school's.
create function public.school_service_area()
returns table (lat double precision, lng double precision, radius_m integer)
language sql stable security definer set search_path = '' as $$
  select
    extensions.st_y(s.service_center::extensions.geometry),
    extensions.st_x(s.service_center::extensions.geometry),
    s.service_radius_m
  from public.schools s
  where s.id = public.auth_school_id();
$$;

-- ════════════════════════════════════════════════════════════════════
-- 2. lock: only the parent writes the home
-- ════════════════════════════════════════════════════════════════════
-- App logins run as "authenticated". parent_set_home() is SECURITY DEFINER, so inside it the
-- database user is the owner and the lock lets it through; server scripts (service key) too.
create function public.tg_students_home_lock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.home is not null or new.home_set_at is not null or new.home_set_by is not null then
      raise exception 'home_parent_only' using errcode = '42501';
    end if;
  elsif extensions.st_asbinary(new.home) is distinct from extensions.st_asbinary(old.home)
     or new.home_set_at is distinct from old.home_set_at
     or new.home_set_by is distinct from old.home_set_by then
    raise exception 'home_parent_only' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger students_home_lock before insert or update of home, home_set_at, home_set_by on public.students
  for each row execute function public.tg_students_home_lock();

-- ════════════════════════════════════════════════════════════════════
-- 3. admin: create a student WITHOUT a home
-- ════════════════════════════════════════════════════════════════════
drop function public.admin_create_student(text, text, text, text, double precision, double precision, uuid);

create function public.admin_create_student(
  p_full_name text,
  p_grade text,
  p_gender text,
  p_address_note text,
  p_parent_id uuid
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_parent_name text;
  v_other uuid;
  v_id uuid;
begin
  -- The school comes from the caller's own admin profile, never from a parameter.
  v_school := public.current_admin_school();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_gender is null or p_gender not in ('boy', 'girl') then
    raise exception 'gender_missing' using errcode = '23514';
  end if;

  if p_parent_id is null then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  select p.full_name into v_parent_name
  from public.profiles p
  where p.id = p_parent_id and p.role = 'parent' and p.school_id = v_school;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  v_other := public.student_duplicate_of(v_school, p_full_name, p_grade, p_gender, v_parent_name, null);
  if v_other is not null then
    raise exception 'student_duplicate' using errcode = '23505', detail = v_other::text;
  end if;

  insert into public.students (school_id, full_name, grade, gender, address_note)
  values (v_school, p_full_name, coalesce(btrim(p_grade), ''), p_gender, coalesce(btrim(p_address_note), ''))
  returning id into v_id;

  insert into public.parent_links (parent_id, student_id, school_id) values (p_parent_id, v_id, v_school);
  return v_id;
end $$;

revoke execute on function public.admin_create_student(text, text, text, text, uuid) from public, anon;
grant execute on function public.admin_create_student(text, text, text, text, uuid) to authenticated;

-- ════════════════════════════════════════════════════════════════════
-- 4. parent: set the home (one pin for all their children)
-- ════════════════════════════════════════════════════════════════════
create function public.parent_set_home(p_lat double precision, p_lng double precision)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_parent uuid := auth.uid();
  v_point extensions.geography;
  v_outside boolean;
  v_count integer;
begin
  if v_parent is null or public.auth_role() is distinct from 'parent' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'home_invalid' using errcode = '22023';
  end if;
  v_point := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;

  -- Lock the parent's children so two saves at once cannot mix.
  perform 1
  from public.students s
  join public.parent_links pl on pl.student_id = s.id
  where pl.parent_id = v_parent and s.active
  for update of s;
  if not found then
    raise exception 'no_children' using errcode = '42501';
  end if;

  -- Every child's school must serve this place.
  select exists (
    select 1
    from public.students s
    join public.parent_links pl on pl.student_id = s.id
    join public.schools sc on sc.id = s.school_id
    where pl.parent_id = v_parent and s.active
      and not extensions.st_dwithin(v_point, sc.service_center, sc.service_radius_m)
  ) into v_outside;
  if v_outside then
    raise exception 'home_outside_area' using errcode = '22023';
  end if;

  update public.students s
     set home = v_point, home_set_at = now(), home_set_by = 'parent'
    from public.parent_links pl
   where pl.student_id = s.id and pl.parent_id = v_parent and s.active;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- What the parent's own screens show: their newest home pin (if any). No child names.
create function public.parent_home()
returns table (lat double precision, lng double precision, set_at timestamptz, set_by text)
language sql stable security definer set search_path = '' as $$
  select
    extensions.st_y(s.home::extensions.geometry),
    extensions.st_x(s.home::extensions.geometry),
    s.home_set_at,
    s.home_set_by
  from public.students s
  join public.parent_links pl on pl.student_id = s.id
  where pl.parent_id = auth.uid() and s.active and s.home is not null
    and public.auth_role() = 'parent'
  order by s.home_set_by = 'parent' desc, s.home_set_at desc nulls last
  limit 1;
$$;

revoke execute on function
  public.admin_set_service_area(double precision, double precision, integer),
  public.school_service_area(),
  public.parent_set_home(double precision, double precision),
  public.parent_home(),
  public.tg_students_home_lock()
from public, anon;
grant execute on function
  public.admin_set_service_area(double precision, double precision, integer),
  public.school_service_area(),
  public.parent_set_home(double precision, double precision),
  public.parent_home()
to authenticated;

-- ════════════════════════════════════════════════════════════════════
-- 5. the old one-time location links are retired
-- ════════════════════════════════════════════════════════════════════
-- The table stays (cleanup_old_data() still empties it); nobody can make or use a link.
drop function public.location_link_info(text);
drop function public.location_link_save(text, double precision, double precision);
drop policy location_tokens_admin_insert on public.location_tokens;
revoke insert on public.location_tokens from authenticated;
delete from public.location_tokens;

-- ════════════════════════════════════════════════════════════════════
-- 6. a file import carries no home
-- ════════════════════════════════════════════════════════════════════
alter table public.import_rows
  add constraint import_rows_no_home check (lat is null and lng is null) not valid;
