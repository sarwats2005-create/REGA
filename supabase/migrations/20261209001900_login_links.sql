-- Rêga Bus · 0019 · parent login without SMS (plan 2026-12-09, Phase B)
--
-- 1. login_links: one-time links a school admin sends a parent on WhatsApp. Only the SHA-256 of
--    the token is stored. 7 days, one use, 5 wrong phone numbers kill the link.
-- 2. The public link page never reads the table: the server (service key) uses
--    server_login_link_info / _opened / _check / _release.
--    They show only the parent's own name and school, never a child.
-- 3. admin_parent_logins(): for the admin parent list: link opened · joined (PIN set) · last login day.
-- The PIN itself is never stored here: the server turns it into the parent's password
-- (HMAC with the server pepper, src/lib/auth/parent-credentials.ts).

-- ── 1. table ────────────────────────────────────────────────────────
create table public.login_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  opened_at timestamptz,
  used_at timestamptz,
  tries integer not null default 0 check (tries between 0 and 5),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint login_links_expiry check (expires_at > created_at and expires_at <= created_at + interval '31 days')
);
create index login_links_parent_idx on public.login_links (parent_id);
create index login_links_school_idx on public.login_links (school_id);

-- School comes from the parent (who must be a parent); the creator is whoever is logged in.
create function public.tg_login_links_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select p.school_id into new.school_id
  from public.profiles p
  where p.id = new.parent_id and p.role = 'parent';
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

-- ── 2. server only: the public link page ────────────────────────────
-- A link is alive when: not used, not expired, fewer than 5 wrong numbers, parent and school active.

-- What the page may show (parent's own name + school). Nothing else, never a child.
create function public.server_login_link_info(p_token text)
returns table (parent_name text, school_name text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.full_name, sc.name, l.expires_at
  from public.login_links l
  join public.profiles p on p.id = l.parent_id and p.role = 'parent' and p.active
  join public.schools sc on sc.id = l.school_id and sc.active
  where p_token is not null
    and char_length(p_token) between 20 and 200
    and l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and l.used_at is null
    and l.expires_at > now()
    and l.tries < 5
$$;

-- "Link opened": sent by the page's own script after it loads on the parent's phone, so a
-- WhatsApp link preview (which runs no script) does not count as opened.
create function public.server_login_link_opened(p_token text)
returns void
language sql volatile security definer set search_path = '' as $$
  update public.login_links l
     set opened_at = now()
   where p_token is not null
     and char_length(p_token) between 20 and 200
     and l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and l.opened_at is null
     and l.used_at is null
     and l.expires_at > now()
$$;

-- Checks the typed phone against the number the school saved. A wrong number counts a try
-- (5 = the link dies). With p_consume, a right number also uses the link up.
-- Never raises after counting, so the try is always saved.
-- result: 'ok' | 'wrong_phone' | 'dead'
create function public.server_login_link_check(p_token text, p_phone text, p_consume boolean)
returns table (result text, parent_id uuid, phone text, tries_left integer)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link public.login_links;
  v_phone text;
begin
  select l.* into v_link
  from public.login_links l
  where p_token is not null
    and char_length(p_token) between 20 and 200
    and l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if v_link.id is null or v_link.used_at is not null or v_link.expires_at <= now() or v_link.tries >= 5 then
    return query select 'dead'::text, null::uuid, null::text, 0;
    return;
  end if;

  select p.phone into v_phone
  from public.profiles p
  join public.schools sc on sc.id = p.school_id and sc.active
  where p.id = v_link.parent_id and p.role = 'parent' and p.active;
  if v_phone is null then
    return query select 'dead'::text, null::uuid, null::text, 0;
    return;
  end if;

  if p_phone is null or p_phone <> v_phone then
    update public.login_links l set tries = l.tries + 1 where l.id = v_link.id;
    if v_link.tries + 1 >= 5 then
      return query select 'dead'::text, null::uuid, null::text, 0;
    else
      return query select 'wrong_phone'::text, null::uuid, null::text, 5 - (v_link.tries + 1);
    end if;
    return;
  end if;

  if p_consume then
    update public.login_links l set used_at = now() where l.id = v_link.id;
    -- Other open links of this parent stop working too.
    delete from public.login_links l
     where l.parent_id = v_link.parent_id and l.id <> v_link.id and l.used_at is null;
  end if;
  return query select 'ok'::text, v_link.parent_id, v_phone, 5 - v_link.tries;
end $$;

-- Setting the PIN failed after the link was used up: give the link back (same hash, still in time).
create function public.server_login_link_release(p_token text)
returns void
language sql volatile security definer set search_path = '' as $$
  update public.login_links l
     set used_at = null
   where p_token is not null
     and l.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and l.used_at > now() - interval '5 minutes'
$$;

-- ── 3. admin: how far each parent of the school got ─────────────────
create function public.admin_parent_logins()
returns table (parent_id uuid, link_made_at timestamptz, link_opened_at timestamptz, joined_at timestamptz, last_login_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    p.id,
    (select max(l.created_at) from public.login_links l where l.parent_id = p.id),
    (select max(l.opened_at) from public.login_links l where l.parent_id = p.id),
    (select max(l.used_at) from public.login_links l where l.parent_id = p.id),
    u.last_sign_in_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.role = 'parent'
    and p.school_id = public.current_admin_school()
$$;

-- ── who may call what ───────────────────────────────────────────────
revoke execute on function
  public.tg_login_links_school(),
  public.server_login_link_info(text),
  public.server_login_link_opened(text),
  public.server_login_link_check(text, text, boolean),
  public.server_login_link_release(text),
  public.admin_parent_logins()
from public, anon, authenticated;

grant execute on function public.admin_parent_logins() to authenticated;
grant execute on function
  public.server_login_link_info(text),
  public.server_login_link_opened(text),
  public.server_login_link_check(text, text, boolean),
  public.server_login_link_release(text),
  public.admin_parent_logins()
to service_role;
grant all on public.login_links to service_role;

-- Old links: unused ones a day after they expire (used ones stay: they say when the parent joined).
create function public.cleanup_old_login_links() returns integer
language sql volatile security definer set search_path = '' as $$
  with gone as (
    delete from public.login_links l
     where l.used_at is null and l.expires_at < now() - interval '1 day'
    returning 1
  )
  select count(*)::integer from gone
$$;
revoke execute on function public.cleanup_old_login_links() from public, anon, authenticated;
grant execute on function public.cleanup_old_login_links() to service_role;

select cron.schedule('rega-bus-login-links', '17 2 * * *', 'select public.cleanup_old_login_links()');
