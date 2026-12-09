-- Rêga Bus · 0017 · import parents and students from a CSV file
-- (plan 2026-12-07 "accounts, import, invites", Phase D, task D2)
--
-- 1. import_batches: one uploaded file per school (same file twice = same batch, unique hash).
-- 2. import_rows: one row of the file. Phone + names are kept only while needed: the clean-up job
--    deletes batches (and their rows) after 30 days.
-- 3. admin_import_chunk(): adds up to 50 rows in one transaction. Security INVOKER, so the admin's
--    own RLS applies (own school only). Each row: student + parent link + optional route stop.
--    A row already done is never added again, and a child already linked to the same parent with
--    the same name is skipped, so double clicks, reloads and re-uploads add nothing twice.
-- Parent logins are created by the server (src/lib/accounts.ts) BEFORE a chunk runs; this function
-- only links a child to a parent of the same school whose phone matches the row.

-- ── 1. tables ───────────────────────────────────────────────────────
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  file_hash text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'ready' check (status in ('ready', 'running', 'done')),
  totals jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_batches_file_key unique (school_id, file_hash)
);
create index import_batches_created_idx on public.import_batches (created_at);

create table public.import_rows (
  batch_id uuid not null references public.import_batches (id) on delete cascade,
  row_no integer not null check (row_no between 1 and 100000),
  school_id uuid not null references public.schools (id) on delete cascade,
  parent_phone text check (parent_phone ~ '^\+[1-9][0-9]{6,14}$'),
  parent_name text not null default '' check (char_length(parent_name) <= 120),
  full_name text not null default '' check (char_length(full_name) <= 120),
  grade text not null default '' check (char_length(grade) <= 20),
  address_note text not null default '' check (char_length(address_note) <= 300),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  route_id uuid references public.routes (id) on delete set null,
  -- pending = waiting to be added; done = added; skipped = already there; failed = not added (see error)
  status text not null default 'pending' check (status in ('pending', 'done', 'skipped', 'failed')),
  error text check (char_length(error) <= 60),
  parent_id uuid references public.profiles (id) on delete set null,
  student_id uuid references public.students (id) on delete set null,
  primary key (batch_id, row_no),
  constraint import_rows_home check ((lat is null) = (lng is null))
);
create index import_rows_pending_idx on public.import_rows (batch_id, row_no) where status = 'pending';
create index import_rows_school_idx on public.import_rows (school_id);

-- ── 2. school comes from the batch / the admin, never from the client ──
create function public.tg_import_batches_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Service key (no login) may set the school itself; a logged-in admin always gets their own.
    if (select auth.uid()) is not null then
      new.school_id := public.current_admin_school();
      new.created_by := (select auth.uid());
    end if;
    if new.school_id is null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  elsif new.school_id is distinct from old.school_id or new.file_hash is distinct from old.file_hash then
    raise exception 'school_id cannot be changed' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger import_batches_school before insert or update on public.import_batches
  for each row execute function public.tg_import_batches_school();

create function public.tg_import_rows_school() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  select b.school_id into v_school from public.import_batches b where b.id = new.batch_id;
  if v_school is null then
    raise exception 'batch not found' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and (new.batch_id <> old.batch_id or new.row_no <> old.row_no) then
    raise exception 'school_id cannot be changed' using errcode = '23514';
  end if;
  new.school_id := v_school;
  -- A route must be of the same school.
  if new.route_id is not null and not exists (
    select 1 from public.routes r where r.id = new.route_id and r.school_id = v_school
  ) then
    raise exception 'route belongs to another school' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger import_rows_school before insert or update on public.import_rows
  for each row execute function public.tg_import_rows_school();

-- ── 3. who may see and change them: the school's admins only ───────
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;

create policy import_batches_admin_all on public.import_batches for all to authenticated
  using (public.is_school_admin(school_id))
  with check (public.is_school_admin(school_id));
create policy import_rows_admin_all on public.import_rows for all to authenticated
  using (public.is_school_admin(school_id))
  with check (public.is_school_admin(school_id));

revoke all on public.import_batches, public.import_rows from public, anon;
grant select, insert, update, delete on public.import_batches, public.import_rows to authenticated;
grant all on public.import_batches, public.import_rows to service_role;

-- ── 4. add up to 50 rows in one go ──────────────────────────────────
-- p_rows: [{"row_no": 3, "parent_id": "…"}, …]. Everything else is read from import_rows.
create function public.admin_import_chunk(p_batch_id uuid, p_rows jsonb)
returns table (row_no integer, status text, student_id uuid, error text)
language plpgsql volatile security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_school uuid;
  v_item jsonb;
  v_row public.import_rows;
  v_parent uuid;
  v_existing uuid;
  v_student uuid;
  v_order integer;
  v_key text;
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
      if v_parent is null or not exists (
        select 1 from public.profiles p
        where p.id = v_parent and p.role = 'parent' and p.school_id = v_school and p.phone = v_row.parent_phone
      ) then
        raise exception 'parent_mismatch' using errcode = '22023';
      end if;
      if btrim(v_row.full_name) = '' then
        raise exception 'name_missing' using errcode = '22023';
      end if;

      -- Same parent + same name (case and spaces ignored) = this child is already here.
      v_key := lower(regexp_replace(btrim(v_row.full_name), '\s+', ' ', 'g'));
      select s.id into v_existing
      from public.students s
      join public.parent_links pl on pl.student_id = s.id and pl.parent_id = v_parent
      where s.school_id = v_school and lower(regexp_replace(btrim(s.full_name), '\s+', ' ', 'g')) = v_key
      limit 1;

      if v_existing is not null then
        update public.import_rows r
           set status = 'skipped', parent_id = v_parent, student_id = v_existing, error = null
         where r.batch_id = p_batch_id and r.row_no = v_row.row_no;
        row_no := v_row.row_no; status := 'skipped'; student_id := v_existing; error := null;
        return next;
        continue;
      end if;

      insert into public.students (school_id, full_name, grade, address_note, home, home_set_at, home_set_by)
      values (
        v_school,
        btrim(v_row.full_name),
        btrim(v_row.grade),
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
      update public.import_rows r
         set status = 'failed',
             error = case when sqlerrm in ('parent_mismatch', 'name_missing') then sqlerrm else 'save_failed' end
       where r.batch_id = p_batch_id and r.row_no = v_row.row_no;
      row_no := v_row.row_no; status := 'failed'; student_id := null;
      error := case when sqlerrm in ('parent_mismatch', 'name_missing') then sqlerrm else 'save_failed' end;
      return next;
    end;
  end loop;

  -- No rows left to add: the file is done.
  update public.import_batches b set status = 'done'
   where b.id = p_batch_id
     and not exists (select 1 from public.import_rows r where r.batch_id = p_batch_id and r.status = 'pending');
end $$;

revoke all on function public.admin_import_chunk(uuid, jsonb) from public, anon;
grant execute on function public.admin_import_chunk(uuid, jsonb) to authenticated, service_role;
revoke all on function public.tg_import_batches_school(), public.tg_import_rows_school() from public, anon, authenticated;

-- ── 5. clean-up: import records (names, phones) go after 30 days ────
create or replace function public.cleanup_old_data() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.trips
     set status = 'finished', ended_at = coalesce(ended_at, now())
   where status = 'running'
     and (started_at < now() - interval '4 hours' or trip_date < public.today_baghdad());

  delete from public.bus_positions where at < now() - interval '30 days';
  update public.trip_events set location = null
   where location is not null and at < now() - interval '30 days';

  delete from public.stop_etas where updated_at < now() - interval '1 day';
  delete from public.login_attempts
   where updated_at < now() - interval '1 day' and (locked_until is null or locked_until < now());
  delete from public.location_tokens where expires_at < now() - interval '1 day';

  delete from public.import_batches where created_at < now() - interval '30 days';
end $$;

revoke execute on function public.cleanup_old_data() from public, anon, authenticated;
grant execute on function public.cleanup_old_data() to service_role;
