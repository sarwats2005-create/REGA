-- Rêga Bus · 0012 · privacy hardening (audit 2026-12-05: T-07, T-09)

-- ── T-07: the live channel carries NO coordinates ───────────────────
-- Before: every new bus position was broadcast with lat/lng on "trip:<id>". The channel rule
-- (can_listen_trip) is checked only when a phone JOINS, so a modified app that stayed connected
-- could keep getting positions after its own child was dropped off.
-- Now: the broadcast is only a "new position" ping with a time. The phone then asks
-- parent_child_live, which checks consent, the child's status and the trip EVERY time.
create or replace function public.tg_broadcast_bus_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Old positions sent later from the offline queue are saved but not announced as "live".
  if new.at < now() - interval '60 seconds' then
    return null;
  end if;
  perform realtime.send(
    jsonb_build_object('at', new.at),
    'position',
    'trip:' || new.trip_id::text,
    true
  );
  return null;
end $$;

-- ── T-09: driver PIN lock in ONE database step ──────────────────────
-- Before: the server read the wrong-try counter, checked the PIN, then wrote the counter.
-- Many tries sent at the same moment all read "0", so the 5-try lock could be skipped.
-- Now every try is counted BEFORE the PIN is checked, in one locked row update.
-- A right PIN clears the row (the login route deletes it).
create function public.driver_login_try(p_phone text)
returns table (allowed boolean, tries integer, locked_minutes integer)
language plpgsql security definer set search_path = '' as $$
declare
  max_tries constant integer := 5;
  lock_for constant interval := interval '15 minutes';
  r public.login_attempts;
begin
  insert into public.login_attempts as a (phone, failed_count, locked_until, updated_at)
  values (p_phone, 1, null, now())
  on conflict (phone) do update set
    failed_count = case
      when a.locked_until > now() then a.failed_count        -- still locked: not counted
      when a.locked_until is not null then 1                  -- lock is over: start again
      else a.failed_count + 1
    end,
    locked_until = case when a.locked_until > now() then a.locked_until else null end,
    updated_at = now()
  returning * into r;

  if r.locked_until is not null or r.failed_count > max_tries then
    if r.locked_until is null then
      update public.login_attempts set locked_until = now() + lock_for where phone = p_phone
        returning * into r;
    end if;
    return query select false, r.failed_count,
      greatest(1, ceil(extract(epoch from (r.locked_until - now())) / 60))::integer;
    return;
  end if;

  -- The 5th try may still check its PIN, but every try after it waits.
  if r.failed_count = max_tries then
    update public.login_attempts set locked_until = now() + lock_for where phone = p_phone;
  end if;
  return query select true, r.failed_count, 0;
end $$;

revoke execute on function public.driver_login_try(text) from public, anon, authenticated;
grant execute on function public.driver_login_try(text) to service_role;
