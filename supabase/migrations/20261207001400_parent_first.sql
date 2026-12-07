-- Rêga Bus · 0014 · parent first: every student has at least one parent
-- (plan 2026-12-07 "accounts, import, invites", Phase A, task A2)
--
-- 1. Guard (owner decision 2026-12-07): this migration refuses to apply while any student has
--    no parent. Add the missing parent in the app first, then apply again.
-- 2. admin_create_student(): a school admin creates a student AND its parent link(s) in ONE
--    transaction. Security INVOKER, so the admin's own RLS applies (own school only).
-- 3. Two deferred constraint triggers check the rule at COMMIT:
--    - students_need_parent: a new student must have a parent link when the transaction ends;
--    - parent_links_keep_one: removing the last parent link of a student is refused
--      (deleting the student itself, which cascades to its links, is allowed).
-- 4. server_upsert_student(): service key only, for the fake-data scripts (seed / demo), which need
--    fixed student ids. The same rule applies (the triggers run for it too).

-- ── 1. guard ────────────────────────────────────────────────────────
do $$
declare
  v_count bigint;
begin
  select count(*) into v_count
  from public.students s
  where not exists (select 1 from public.parent_links pl where pl.student_id = s.id);
  if v_count > 0 then
    raise exception 'students_without_parent: %', v_count
      using hint = 'Give every student a parent in the app, then apply this migration again.';
  end if;
end $$;

-- ── 2. the rule, checked when the transaction commits ───────────────
create function public.tg_students_need_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The student may have been deleted again in the same transaction: then there is nothing to check.
  if exists (select 1 from public.students s where s.id = new.id)
     and not exists (select 1 from public.parent_links pl where pl.student_id = new.id) then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger students_need_parent
  after insert on public.students
  deferrable initially deferred
  for each row execute function public.tg_students_need_parent();

create function public.tg_parent_links_keep_one() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- If the student itself is gone (deleted, links removed by the cascade), that is allowed.
  if exists (select 1 from public.students s where s.id = old.student_id)
     and not exists (select 1 from public.parent_links pl where pl.student_id = old.student_id) then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  return null;
end $$;

-- UPDATE of student_id is included: moving a link to another child must not leave the old child alone.
create constraint trigger parent_links_keep_one
  after delete or update of student_id on public.parent_links
  deferrable initially deferred
  for each row execute function public.tg_parent_links_keep_one();

-- ── 3. admin: create a student with its parent(s) in one step ───────
create function public.admin_create_student(
  p_full_name text,
  p_grade text,
  p_address_note text,
  p_lat double precision,
  p_lng double precision,
  p_parent_ids uuid[]
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_parents uuid[];
  v_found integer;
  v_has_home boolean;
  v_id uuid;
begin
  -- The school comes from the caller's own admin profile, never from a parameter.
  v_school := public.current_admin_school();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- Home: both empty, or both inside the world.
  if (p_lat is null) <> (p_lng is null)
     or (p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180)) then
    raise exception 'home_invalid' using errcode = '22023';
  end if;
  v_has_home := p_lat is not null;

  -- Parents: 1 to 4, all parents of this school (doubles removed).
  if p_parent_ids is null or coalesce(array_length(p_parent_ids, 1), 0) < 1 then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  if array_length(p_parent_ids, 1) > 4 then
    raise exception 'too_many_parents' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_parents
  from unnest(p_parent_ids) as x
  where x is not null;
  if cardinality(v_parents) < 1 then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  select count(*) into v_found
  from public.profiles p
  where p.id = any (v_parents) and p.role = 'parent' and p.school_id = v_school;
  if v_found <> cardinality(v_parents) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  insert into public.students (school_id, full_name, grade, address_note, home, home_set_at, home_set_by)
  values (
    v_school,
    btrim(p_full_name),
    coalesce(btrim(p_grade), ''),
    coalesce(btrim(p_address_note), ''),
    case when v_has_home
      then extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end,
    case when v_has_home then now() end,
    case when v_has_home then 'admin' end
  )
  returning id into v_id;

  insert into public.parent_links (parent_id, student_id, school_id)
  select x, v_id, v_school from unnest(v_parents) as x;

  return v_id;
end $$;

-- ── 4. service key only: fake-data scripts with fixed ids ───────────
create function public.server_upsert_student(
  p_id uuid,
  p_school_id uuid,
  p_full_name text,
  p_grade text,
  p_address_note text,
  p_lat double precision,
  p_lng double precision,
  p_parent_ids uuid[]
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_has_home boolean := p_lat is not null and p_lng is not null;
begin
  insert into public.students (id, school_id, full_name, grade, address_note, home, home_set_at, home_set_by, active)
  values (
    p_id,
    p_school_id,
    p_full_name,
    coalesce(p_grade, ''),
    coalesce(p_address_note, ''),
    case when v_has_home
      then extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end,
    case when v_has_home then now() end,
    case when v_has_home then 'admin' end,
    true
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        grade = excluded.grade,
        address_note = excluded.address_note,
        home = excluded.home,
        home_set_at = excluded.home_set_at,
        home_set_by = excluded.home_set_by,
        active = true;

  insert into public.parent_links (parent_id, student_id, school_id)
  select x, p_id, p_school_id from unnest(coalesce(p_parent_ids, '{}')) as x
  on conflict do nothing;

  return p_id;
end $$;

-- ── who may call the new functions ──────────────────────────────────
revoke all on function
  public.tg_students_need_parent(),
  public.tg_parent_links_keep_one(),
  public.server_upsert_student(uuid, uuid, text, text, text, double precision, double precision, uuid[])
from public, anon, authenticated;

revoke all on function
  public.admin_create_student(text, text, text, double precision, double precision, uuid[])
from public, anon;
grant execute on function
  public.admin_create_student(text, text, text, double precision, double precision, uuid[])
to authenticated, service_role;

grant execute on function
  public.server_upsert_student(uuid, uuid, text, text, text, double precision, double precision, uuid[])
to service_role;
