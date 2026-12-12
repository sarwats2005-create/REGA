-- Rêga Bus · 0019 · parent login without SMS (plan 2026-12-09, Phase B)
--
-- First time: the school sends a one-time login link on WhatsApp (7 days, one use). The parent opens it,
-- types the phone number the school saved, and picks a 4-digit PIN. After that: phone + PIN.
--  * login_links: only the SHA-256 of the token is kept. Admins of the school make and see them.
--  * server_login_link_info / _check / _use: SERVER ONLY (service key). The public join page calls them
--    from server code, so nobody can call them straight from a browser.
--  * 5 wrong phone numbers kill a link.
--  * profiles.pin_set_at / last_login_at: shown to admins (joined · last login). Only the server writes
--    them: logged-in users have no update grant on these columns.

alter table public.profiles add column if not exists pin_set_at timestamptz;
alter table public.profiles add column if not exists last_login_at timestamptz;

create table public.login_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  opened_at timestamptz,
  used_at timestamptz,
  tries smallint not null default 0 check (tries between 0 and 5),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint login_links_expiry check (expires_at > created_at and expires_at <= created_at + interval '8 days')
);
create index login_links_parent_idx on public.login_links (parent_id);
create index login_links_school_idx on public.login_links (school_id);

-- The school comes from the parent (who must be a parent); the creator is whoever is logged in.
create function public.tg_login_links_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select p.school_id into new.school_id from public.profiles p where p.id = new.parent_id and p.role = 'parent';
  if new.school_id is null then
    raise exception 'parent not found' using errcode = '23503';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  end if;
  return new;
end $$;
create trigger login_links_school before insert or update on public.login_links
  for each row execute function public.tg_login_links_school();

alter table public.login_links enable row level security;
create policy login_links_admin_select on public.login_links for select to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
create policy login_links_admin_insert on public.login_links for insert to authenticated
  with check ((select public.is_owner()) or public.is_school_admin(school_id));
create policy login_links_admin_delete on public.login_links for delete to authenticated
  using ((select public.is_owner()) or public.is_school_admin(school_id));
revoke all on public.login_links from anon;
revoke update on public.login_links from authenticated;

-- ── a usable link (not used, not expired, < 5 wrong tries, active parent of an active school) ──
create function public.login_link_row(p_token text)
returns public.login_links
language sql stable security definer set search_path = '' as $$
  select l.*
  from public.login_links l
  join public.profiles p on p.id = l.parent_id and p.role = 'parent' and p.active
  join public.schools sc on sc.id = l.school_id and sc.active
  where p_token is not null
    and char_length(p_token) between 20 and 200
    and l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and l.used_at is null
    and l.tries < 5
    and l.expires_at > now()
$$;

-- The join page: "Hello {parent name}". No child names.
-- p_mark = true records the first time the link was opened. The page sends it from the phone's browser
-- (not while the server draws the page), so a WhatsApp link preview does not count as "opened".
create function public.server_login_link_info(p_token text, p_mark boolean)
returns table (parent_name text, school_name text, expires_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link public.login_links;
begin
  v_link := public.login_link_row(p_token);
  if v_link.id is null then
    return;
  end if;
  if p_mark then
    update public.login_links l set opened_at = coalesce(l.opened_at, now()) where l.id = v_link.id;
  end if;
  return query
    select p.full_name, sc.name, v_link.expires_at
    from public.profiles p
    join public.schools sc on sc.id = v_link.school_id
    where p.id = v_link.parent_id;
end $$;

-- Is this the phone the school saved? A wrong phone counts as a try; the 5th wrong try kills the link.
-- Returns the tries left (5 = right phone), or raises link_invalid when the link cannot be used.
create function public.server_login_link_check(p_token text, p_phone text)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link public.login_links;
  v_phone text;
begin
  v_link := public.login_link_row(p_token);
  if v_link.id is null then
    raise exception 'link_invalid' using errcode = 'P0002';
  end if;
  -- Lock the row, so wrong tries sent at the same moment are all counted.
  select l.* into v_link from public.login_links l where l.id = v_link.id for update;
  if v_link.used_at is not null or v_link.tries >= 5 then
    raise exception 'link_invalid' using errcode = 'P0002';
  end if;
  select p.phone into v_phone from public.profiles p where p.id = v_link.parent_id;
  if v_phone is not null and p_phone is not null and v_phone = p_phone then
    return 5;
  end if;
  update public.login_links l set tries = l.tries + 1 where l.id = v_link.id;
  return 4 - v_link.tries;
end $$;

-- Uses the link once: right phone → marks it used and returns the parent id (the server then sets the PIN).
-- Wrong phone → counts a try and returns null.
create function public.server_login_link_use(p_token text, p_phone text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_left integer;
  v_link public.login_links;
begin
  v_left := public.server_login_link_check(p_token, p_phone);
  if v_left < 5 then
    return null;
  end if;
  v_link := public.login_link_row(p_token);
  update public.login_links l set used_at = now() where l.id = v_link.id and l.used_at is null;
  if not found then
    raise exception 'link_invalid' using errcode = 'P0002';
  end if;
  -- Older unused links of this parent stop working too.
  delete from public.login_links l where l.parent_id = v_link.parent_id and l.used_at is null;
  return v_link.parent_id;
end $$;

-- ── clean-up: old login links go one day after they expire ──────────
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
  delete from public.login_links where expires_at < now() - interval '1 day';

  delete from public.import_batches where created_at < now() - interval '30 days';
end $$;

-- ── who may call what ───────────────────────────────────────────────
revoke execute on function
  public.tg_login_links_school(),
  public.login_link_row(text),
  public.server_login_link_info(text, boolean),
  public.server_login_link_check(text, text),
  public.server_login_link_use(text, text),
  public.cleanup_old_data()
from public, anon, authenticated;

grant execute on function
  public.server_login_link_info(text, boolean),
  public.server_login_link_check(text, text),
  public.server_login_link_use(text, text),
  public.cleanup_old_data()
to service_role;
grant all on public.login_links to service_role;
