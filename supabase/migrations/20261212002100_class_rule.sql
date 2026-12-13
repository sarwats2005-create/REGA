-- Migration 0021: the class rule (owner 2026-12-12).
--
-- A class is picked from buttons, never typed: 'KG' (kindergarten) or '1' … '12'.
--   KG = kindergarten (باخچەی ساوایان) · 1–6 primary (سەرەتایی) · 7–9 middle (دواناوەندی) · 10–12 secondary (ئامادەیی)
-- 1. read_grade(): 1–12 in any digits (also Kurdish/Arabic ٣ ۳) or a kindergarten word → the stored form.
-- 2. Old classes are converted once. Anything that is not a class is cleared ('') and the app shows "Class missing".
-- 3. The database refuses a wrong class ('grade_invalid') on a new student or a changed class. An old empty
--    class stays until an admin edits that student (like the name rule in 0020).
-- 4. Import: the same check, row by row.

-- ════════════════════════════════════════════════════════════════════
-- 1. helpers
-- ════════════════════════════════════════════════════════════════════
create function public.grade_ok(p_grade text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_grade in ('KG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'), false)
$$;

create function public.read_grade(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  v := lower(regexp_replace(btrim(translate(coalesce(p_text, ''),
         '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９',
         '012345678901234567890123456789')), '\s+', ' ', 'g'));
  if v in ('kg', 'kindergarten', 'باخچە', 'باخچەی ساوایان', 'ساوایان', 'روضة', 'الروضة', 'anaokulu') then
    return 'KG';
  end if;
  if v ~ '^[0-9]{1,2}$' and v::integer between 1 and 12 then
    return v::integer::text;
  end if;
  return null;
end $$;

-- ════════════════════════════════════════════════════════════════════
-- 2. old classes, converted once
-- ════════════════════════════════════════════════════════════════════
do $$
declare
  v_count integer;
begin
  update public.students s
     set grade = coalesce(public.read_grade(s.grade), '')
   where s.grade is distinct from coalesce(public.read_grade(s.grade), '');
  get diagnostics v_count = row_count;
  raise notice 'classes: % student classes converted or cleared', v_count;

  select count(*) into v_count from public.students s where not public.grade_ok(s.grade);
  raise notice 'classes: % students now show "Class missing" (admin picks the class)', v_count;

  -- Rows of an import not run yet: same conversion (a wrong cell is kept so the row fails with grade_invalid).
  update public.import_rows r
     set grade = public.read_grade(r.grade)
   where r.status = 'pending' and public.read_grade(r.grade) is not null and r.grade <> public.read_grade(r.grade);
end $$;

-- Run the waiting (deferred) duplicate checks now, inside this migration.
set constraints all immediate;

-- ════════════════════════════════════════════════════════════════════
-- 3. the database refuses a wrong class
-- ════════════════════════════════════════════════════════════════════
create function public.tg_students_grade() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.grade_ok(new.grade) and (tg_op = 'INSERT' or new.grade is distinct from old.grade) then
    raise exception 'grade_invalid' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger students_grade before insert or update of grade on public.students
  for each row execute function public.tg_students_grade();

-- ════════════════════════════════════════════════════════════════════
-- 4. import: the class is checked row by row (same as 0020, plus grade_invalid)
-- ════════════════════════════════════════════════════════════════════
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
      if not public.grade_ok(btrim(v_row.grade)) then
        raise exception 'grade_invalid' using errcode = '22023';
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
        when sqlerrm in ('parent_mismatch', 'name_missing', 'name_invalid', 'gender_missing', 'grade_invalid', 'student_duplicate')
          then sqlerrm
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
