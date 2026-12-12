-- Rêga Bus · 0020 · one parent per student, no duplicate students, UPPERCASE English names, gender
-- (plan docs/plan-2026-12-12-one-parent-per-student.md, Phase A; owner decisions 2026-12-12)
--
-- 1. Names (students, parents, drivers, staff): only A–Z and single spaces. The database cleans a name
--    when it is SAVED (UPPERCASE, - . ' _ → space, spaces squeezed) and refuses anything else
--    ('name_invalid'). Old rows are cleaned once here. A name that still breaks the rule (Kurdish/Arabic
--    letters, digits) is left as it is: it keeps working, the admin screens show "Fix name", and it is
--    only checked again when someone saves a new name. A CHECK constraint is NOT used on purpose: it would
--    also block saving anything else on that row (a parent's last_login_at, a home pin, consent).
-- 2. students.gender ('boy' / 'girl'): required for every new student; once set it cannot be cleared.
--    Old students start empty; the admin fills it in (screens show "Gender missing").
-- 3. One parent per student: parent_links.student_id is unique. Old data: each student keeps its OLDEST link.
-- 4. No duplicate student in a school: same name + same grade + same gender + same parent name.
--    Checked when the transaction commits (deferred), so a student and its parent link can be saved together.
--    Old duplicates: the OLDEST student is kept, the newer ones are deleted (with their stops and history).
-- 5. admin_create_student(): one parent (no list) and a gender. admin_change_student_parent(): moves a
--    student to another parent of the same school (the app checks the admin's password first).
-- 6. admin_import_chunk(): gender column, same name and duplicate rules, one bad row never stops the rest.

-- ════════════════════════════════════════════════════════════════════
-- 1. names
-- ════════════════════════════════════════════════════════════════════
create function public.clean_person_name(p_name text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(upper(coalesce(p_name, '')), '[-.''’_]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

create function public.person_name_ok(p_name text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(p_name, '') ~ '^[A-Z]+( [A-Z]+)*$'
$$;

-- ── old data, once ──────────────────────────────────────────────────
do $$
declare
  v_count bigint;
begin
  update public.students s set full_name = public.clean_person_name(s.full_name)
   where s.full_name is distinct from public.clean_person_name(s.full_name)
     and public.clean_person_name(s.full_name) <> '';
  get diagnostics v_count = row_count;
  raise notice 'names: % student names cleaned', v_count;

  update public.profiles p set full_name = public.clean_person_name(p.full_name)
   where p.full_name is distinct from public.clean_person_name(p.full_name);
  get diagnostics v_count = row_count;
  raise notice 'names: % account names cleaned', v_count;

  select count(*) into v_count from public.students s where not public.person_name_ok(s.full_name);
  raise notice 'names: % student names still need fixing by an admin (not English letters)', v_count;
  select count(*) into v_count from public.profiles p
   where p.full_name <> '' and not public.person_name_ok(p.full_name);
  raise notice 'names: % account names still need fixing by an admin (not English letters)', v_count;
end $$;

-- ── the rule for every new or changed name ──────────────────────────
create function public.tg_person_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.full_name is not distinct from old.full_name then
    return new;
  end if;
  new.full_name := public.clean_person_name(new.full_name);
  -- A student always has a name; an account may have none yet (a parent added by phone only).
  if (tg_table_name = 'students' or new.full_name <> '') and not public.person_name_ok(new.full_name) then
    raise exception 'name_invalid' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger students_name before insert or update of full_name on public.students
  for each row execute function public.tg_person_name();
create trigger profiles_name before insert or update of full_name on public.profiles
  for each row execute function public.tg_person_name();

-- ════════════════════════════════════════════════════════════════════
-- 2. one parent per student (old data: keep the OLDEST link)
-- ════════════════════════════════════════════════════════════════════
do $$
declare
  v_count bigint;
begin
  delete from public.parent_links pl
  using (
    select l.parent_id, l.student_id,
           row_number() over (partition by l.student_id order by l.created_at, l.parent_id) as n
    from public.parent_links l
  ) ranked
  where ranked.n > 1 and pl.parent_id = ranked.parent_id and pl.student_id = ranked.student_id;
  get diagnostics v_count = row_count;
  raise notice 'parents: % extra parent links removed (each student keeps its oldest parent)', v_count;
end $$;

-- Run the waiting (deferred) checks now: Postgres will not ALTER a table with checks still waiting.
set constraints all immediate;

drop index public.parent_links_student_idx;
alter table public.parent_links add constraint parent_links_one_parent unique (student_id);

-- ════════════════════════════════════════════════════════════════════
-- 3. old duplicate students: keep the oldest, delete the newer ones
--    (gender is unknown for old students, so: name + grade + parent name)
-- ════════════════════════════════════════════════════════════════════
do $$
declare
  v_count bigint;
begin
  delete from public.students s
  using (
    select st.id,
           row_number() over (
             partition by st.school_id, st.full_name, upper(btrim(st.grade)), p.full_name
             order by st.created_at, st.id
           ) as n
    from public.students st
    join public.parent_links pl on pl.student_id = st.id
    join public.profiles p on p.id = pl.parent_id
  ) ranked
  where ranked.n > 1 and s.id = ranked.id;
  get diagnostics v_count = row_count;
  raise notice 'duplicates: % newer duplicate students deleted (the oldest record of each child is kept)', v_count;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 4. gender
-- ════════════════════════════════════════════════════════════════════
alter table public.students add column gender text check (gender in ('boy', 'girl'));

create function public.tg_students_gender() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.gender is null and (tg_op = 'INSERT' or old.gender is not null) then
    raise exception 'gender_missing' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger students_gender before insert or update of gender on public.students
  for each row execute function public.tg_students_gender();

-- The admin view shows it too (column added at the end).
create or replace view public.students_admin with (security_invoker = true) as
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
  s.home_set_by,
  s.gender
from public.students s;

-- ════════════════════════════════════════════════════════════════════
-- 5. no duplicate students
-- ════════════════════════════════════════════════════════════════════
create index students_school_name_idx on public.students (school_id, full_name);

-- Another student of the same school that is the same child: same name, grade, gender (an empty gender
-- matches either) and a parent with the same name. Returns the OLDEST such student, or null.
-- Security INVOKER: an admin only ever finds students of their own school (RLS).
create function public.student_duplicate_of(
  p_school_id uuid,
  p_full_name text,
  p_grade text,
  p_gender text,
  p_parent_name text,
  p_except uuid
) returns uuid
language sql stable security invoker set search_path = '' as $$
  select s.id
  from public.students s
  join public.parent_links pl on pl.student_id = s.id
  join public.profiles p on p.id = pl.parent_id
  where s.school_id = p_school_id
    and s.id is distinct from p_except
    and s.full_name = public.clean_person_name(p_full_name)
    and upper(btrim(s.grade)) = upper(btrim(coalesce(p_grade, '')))
    and (s.gender is null or p_gender is null or s.gender = p_gender)
    and p.full_name = coalesce(p_parent_name, '')
  order by s.created_at, s.id
  limit 1
$$;

-- The check itself (security definer: it must see every student of the school, whoever saves).
create function public.check_student_not_duplicate(p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
  v_name text;
  v_grade text;
  v_gender text;
  v_parent_name text;
  v_other uuid;
begin
  select s.school_id, s.full_name, s.grade, s.gender, p.full_name
    into v_school, v_name, v_grade, v_gender, v_parent_name
  from public.students s
  join public.parent_links pl on pl.student_id = s.id
  join public.profiles p on p.id = pl.parent_id
  where s.id = p_student;
  if not found then
    return; -- deleted again, or no parent yet (students_need_parent handles that)
  end if;
  -- Two admins saving the same child at the same moment: the second one waits and then sees the first.
  perform pg_advisory_xact_lock(hashtextextended('rega_student_dup:' || v_school::text, 0));
  v_other := public.student_duplicate_of(v_school, v_name, v_grade, v_gender, v_parent_name, p_student);
  if v_other is not null then
    raise exception 'student_duplicate' using errcode = '23505', detail = v_other::text;
  end if;
end $$;

create function public.tg_parent_links_no_duplicate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_student_not_duplicate(new.student_id);
  return null;
end $$;
create constraint trigger parent_links_no_duplicate
  after insert or update on public.parent_links
  deferrable initially deferred
  for each row execute function public.tg_parent_links_no_duplicate();

create function public.tg_students_no_duplicate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_student_not_duplicate(new.id);
  return null;
end $$;
create constraint trigger students_no_duplicate
  after update of full_name, grade, gender on public.students
  deferrable initially deferred
  for each row execute function public.tg_students_no_duplicate();

-- A parent renamed to the same name as another parent can make two of their children "the same child".
create function public.tg_profiles_no_duplicate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid;
begin
  if new.role = 'parent' and new.full_name is distinct from old.full_name then
    for v_student in select pl.student_id from public.parent_links pl where pl.parent_id = new.id loop
      perform public.check_student_not_duplicate(v_student);
    end loop;
  end if;
  return null;
end $$;
create constraint trigger profiles_no_duplicate
  after update of full_name on public.profiles
  deferrable initially deferred
  for each row execute function public.tg_profiles_no_duplicate();

-- ════════════════════════════════════════════════════════════════════
-- 6. admin: create a student (one parent), change a student's parent
-- ════════════════════════════════════════════════════════════════════
drop function public.admin_create_student(text, text, text, double precision, double precision, uuid[]);

create function public.admin_create_student(
  p_full_name text,
  p_grade text,
  p_gender text,
  p_address_note text,
  p_lat double precision,
  p_lng double precision,
  p_parent_id uuid
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_school uuid;
  v_parent_name text;
  v_has_home boolean;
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
  if (p_lat is null) <> (p_lng is null)
     or (p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180)) then
    raise exception 'home_invalid' using errcode = '22023';
  end if;
  v_has_home := p_lat is not null;

  if p_parent_id is null then
    raise exception 'student_needs_parent' using errcode = '23514';
  end if;
  select p.full_name into v_parent_name
  from public.profiles p
  where p.id = p_parent_id and p.role = 'parent' and p.school_id = v_school;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- Say it straight away (with the existing child), not only at commit.
  v_other := public.student_duplicate_of(v_school, p_full_name, p_grade, p_gender, v_parent_name, null);
  if v_other is not null then
    raise exception 'student_duplicate' using errcode = '23505', detail = v_other::text;
  end if;

  insert into public.students (school_id, full_name, grade, gender, address_note, home, home_set_at, home_set_by)
  values (
    v_school,
    p_full_name,
    coalesce(btrim(p_grade), ''),
    p_gender,
    coalesce(btrim(p_address_note), ''),
    case when v_has_home
      then extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end,
    case when v_has_home then now() end,
    case when v_has_home then 'admin' end
  )
  returning id into v_id;

  insert into public.parent_links (parent_id, student_id, school_id) values (p_parent_id, v_id, v_school);
  return v_id;
end $$;

-- The app asks for the admin's own password before it calls this.
create function public.admin_change_student_parent(p_student_id uuid, p_parent_id uuid) returns void
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_school uuid;
begin
  v_school := public.current_admin_school();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.students s where s.id = p_student_id and s.school_id = v_school for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.profiles p where p.id = p_parent_id and p.role = 'parent' and p.school_id = v_school;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.parent_links pl set parent_id = p_parent_id where pl.student_id = p_student_id;
  if not found then
    insert into public.parent_links (parent_id, student_id, school_id) values (p_parent_id, p_student_id, v_school);
  end if;
end $$;

-- ── service key only: fake-data scripts with fixed ids ──────────────
drop function public.server_upsert_student(uuid, uuid, text, text, text, double precision, double precision, uuid[]);

create function public.server_upsert_student(
  p_id uuid,
  p_school_id uuid,
  p_full_name text,
  p_grade text,
  p_gender text,
  p_address_note text,
  p_lat double precision,
  p_lng double precision,
  p_parent_id uuid
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_has_home boolean := p_lat is not null and p_lng is not null;
begin
  insert into public.students (id, school_id, full_name, grade, gender, address_note, home, home_set_at, home_set_by, active)
  values (
    p_id,
    p_school_id,
    p_full_name,
    coalesce(p_grade, ''),
    p_gender,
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
        gender = excluded.gender,
        address_note = excluded.address_note,
        home = excluded.home,
        home_set_at = excluded.home_set_at,
        home_set_by = excluded.home_set_by,
        active = true;

  if p_parent_id is not null then
    insert into public.parent_links (parent_id, student_id, school_id)
    values (p_parent_id, p_id, p_school_id)
    on conflict (student_id) do update set parent_id = excluded.parent_id;
  end if;
  return p_id;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 7. import: gender column + the same rules, row by row
-- ════════════════════════════════════════════════════════════════════
alter table public.import_rows add column gender text check (gender in ('boy', 'girl'));

create or replace function public.admin_import_chunk(p_batch_id uuid, p_rows jsonb)
returns table (row_no integer, status text, student_id uuid, error text)
language plpgsql volatile security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_school uuid;
  v_item jsonb;
  v_row public.import_rows;
  v_parent uuid;
  v_parent_name text;
  v_existing uuid;
  v_existing_parent uuid;
  v_student uuid;
  v_order integer;
  v_error text;
begin
  v_school := public.current_admin_school();
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception 'chunk_invalid' using errcode = '22023';
  end if;

  -- One chunk at a time per file (a double click waits here, then finds the rows already done).
  perform 1 from public.import_batches b where b.id = p_batch_id and b.school_id = v_school for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.import_batches b set status = 'running' where b.id = p_batch_id and b.status = 'ready';

  for v_item in select * from jsonb_array_elements(p_rows) loop
    select * into v_row from public.import_rows r
     where r.batch_id = p_batch_id and r.row_no = (v_item ->> 'row_no')::integer
     for update;
    if not found then
      continue;
    end if;
    -- Already handled (an earlier click or a reload): report it again, change nothing.
    if v_row.status <> 'pending' then
      row_no := v_row.row_no; status := v_row.status; student_id := v_row.student_id; error := v_row.error;
      return next;
      continue;
    end if;

    begin
      v_parent := nullif(v_item ->> 'parent_id', '')::uuid;
      -- The parent must be a parent of this school with the row's phone number.
      select p.full_name into v_parent_name
      from public.profiles p
      where p.id = v_parent and p.role = 'parent' and p.school_id = v_school and p.phone = v_row.parent_phone;
      if v_parent is null or not found then
        raise exception 'parent_mismatch' using errcode = '22023';
      end if;
      if public.clean_person_name(v_row.full_name) = '' then
        raise exception 'name_missing' using errcode = '22023';
      end if;
      if not public.person_name_ok(public.clean_person_name(v_row.full_name)) then
        raise exception 'name_invalid' using errcode = '22023';
      end if;
      if v_row.gender is null then
        raise exception 'gender_missing' using errcode = '22023';
      end if;

      -- The same child is already here: from this parent = nothing to do (a file uploaded again);
      -- from another parent with the same name = a duplicate, refused.
      v_existing := public.student_duplicate_of(v_school, v_row.full_name, v_row.grade, v_row.gender, v_parent_name, null);
      if v_existing is not null then
        select pl.parent_id into v_existing_parent from public.parent_links pl where pl.student_id = v_existing;
        if v_existing_parent is distinct from v_parent then
          raise exception 'student_duplicate' using errcode = '22023';
        end if;
        update public.import_rows r
           set status = 'skipped', parent_id = v_parent, student_id = v_existing, error = null
         where r.batch_id = p_batch_id and r.row_no = v_row.row_no;
        row_no := v_row.row_no; status := 'skipped'; student_id := v_existing; error := null;
        return next;
        continue;
      end if;

      insert into public.students (school_id, full_name, grade, gender, address_note, home, home_set_at, home_set_by)
      values (
        v_school,
        v_row.full_name,
        btrim(v_row.grade),
        v_row.gender,
        btrim(v_row.address_note),
        case when v_row.lat is not null
          then extensions.st_setsrid(extensions.st_makepoint(v_row.lng, v_row.lat), 4326)::extensions.geography end,
        case when v_row.lat is not null then now() end,
        case when v_row.lat is not null then 'admin' end
      )
      returning id into v_student;

      insert into public.parent_links (parent_id, student_id, school_id) values (v_parent, v_student, v_school);

      -- Optional: put the child at the end of an active route of this school.
      if v_row.route_id is not null then
        perform 1 from public.routes r
         where r.id = v_row.route_id and r.school_id = v_school and r.active
         for update;
        if found then
          select coalesce(max(rs.stop_order), 0) + 1 into v_order
          from public.route_stops rs where rs.route_id = v_row.route_id;
          insert into public.route_stops (route_id, student_id, school_id, stop_order)
          values (v_row.route_id, v_student, v_school, v_order);
        end if;
      end if;

      update public.import_rows r
         set status = 'done', parent_id = v_parent, student_id = v_student, error = null
       where r.batch_id = p_batch_id and r.row_no = v_row.row_no;
      row_no := v_row.row_no; status := 'done'; student_id := v_student; error := null;
      return next;
    exception when others then
      -- Only this row is undone; the rest of the chunk goes on.
      v_error := case
        when sqlerrm in ('parent_mismatch', 'name_missing', 'name_invalid', 'gender_missing', 'student_duplicate') then sqlerrm
        else 'save_failed' end;
      update public.import_rows r
         set status = 'failed', error = v_error
       where r.batch_id = p_batch_id and r.row_no = v_row.row_no;
      row_no := v_row.row_no; status := 'failed'; student_id := null; error := v_error;
      return next;
    end;
  end loop;

  -- No rows left to add: the file is done.
  update public.import_batches b set status = 'done'
   where b.id = p_batch_id
     and not exists (select 1 from public.import_rows r where r.batch_id = p_batch_id and r.status = 'pending');
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 8. who may call what
-- ════════════════════════════════════════════════════════════════════
revoke all on function
  public.tg_person_name(),
  public.tg_students_gender(),
  public.check_student_not_duplicate(uuid),
  public.tg_parent_links_no_duplicate(),
  public.tg_students_no_duplicate(),
  public.tg_profiles_no_duplicate()
from public, anon, authenticated;

revoke all on function public.student_duplicate_of(uuid, text, text, text, text, uuid) from public, anon;
grant execute on function public.student_duplicate_of(uuid, text, text, text, text, uuid) to authenticated, service_role;

revoke all on function public.admin_create_student(text, text, text, text, double precision, double precision, uuid) from public, anon;
grant execute on function public.admin_create_student(text, text, text, text, double precision, double precision, uuid) to authenticated;

revoke all on function public.admin_change_student_parent(uuid, uuid) from public, anon;
grant execute on function public.admin_change_student_parent(uuid, uuid) to authenticated;

revoke all on function public.server_upsert_student(uuid, uuid, text, text, text, text, double precision, double precision, uuid)
  from public, anon, authenticated;
grant execute on function public.server_upsert_student(uuid, uuid, text, text, text, text, double precision, double precision, uuid)
  to service_role;

grant execute on function public.clean_person_name(text), public.person_name_ok(text) to authenticated, service_role;
