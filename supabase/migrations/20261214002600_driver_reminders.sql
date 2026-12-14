-- Rêga Bus · 0026 · Driver reminder (owner 2026-12-14)
--  * A web app cannot keep a notification on screen by itself, so: while a trip runs and the driver's phone
--    has sent NO bus position for 5 minutes (app closed or in the back), the server pushes "Trip still
--    running: open Rêga Bus and finish the journey" to the driver's own phone, again every 5 minutes,
--    until the trip ends (every child marked, or the admin ends it, migration 0025).
--  * Drivers save their phone with driver_push_subscribe (own row only, like parents' push_subscribe).
--    Driver phones never get parent alerts: trip_alert_recipients only joins parents.
--  * pg_cron calls the app every 5 minutes (only while some trip runs) through pg_net. The call carries the
--    secret kept in Vault as 'rega_cron_secret' (set outside git; the app compares it with CRON_SECRET).

create extension if not exists pg_net with schema extensions;

alter table public.trips add column driver_reminded_at timestamptz;

-- ── driver: reminders on ────────────────────────────────────────────
create function public.driver_push_subscribe(p_endpoint text, p_subscription jsonb, p_locale public.app_locale)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_driver_school();
begin
  if v_school is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or jsonb_typeof(p_subscription -> 'keys') is distinct from 'object' then
    raise exception 'bad_subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, school_id, endpoint, subscription, locale)
  values ((select auth.uid()), v_school, p_endpoint, p_subscription, p_locale)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        school_id = excluded.school_id,
        subscription = excluded.subscription,
        locale = excluded.locale,
        created_at = now();
end $$;

-- ── server only: who needs a reminder now ───────────────────────────
-- Claims every running trip whose phone has been quiet for 5 minutes (last bus position, or the start when
-- there is none) and that was not reminded in the last ~5 minutes, then returns the driver's phones.
create function public.trip_driver_reminders()
returns table (trip_id uuid, route_name text, locale public.app_locale, subscription_id uuid, subscription jsonb)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with due as (
    update public.trips t
       set driver_reminded_at = now()
      from public.routes r
     where r.id = t.route_id
       and t.status = 'running'
       and r.driver_id is not null
       and coalesce((select max(bp.at) from public.bus_positions bp where bp.trip_id = t.id), t.started_at, t.created_at)
           < now() - interval '5 minutes'
       and (t.driver_reminded_at is null or t.driver_reminded_at < now() - interval '290 seconds')
    returning t.id as id, r.name as name, r.driver_id as driver_id, t.school_id as school_id
  )
  select d.id, d.name, p.locale, ps.id, ps.subscription
    from due d
    join public.profiles p on p.id = d.driver_id and p.role = 'driver' and p.active and p.school_id = d.school_id
    join public.push_subscriptions ps on ps.user_id = p.id;
end $$;

-- ── permissions ─────────────────────────────────────────────────────
revoke execute on function public.driver_push_subscribe(text, jsonb, public.app_locale), public.trip_driver_reminders()
  from public, anon, authenticated;
grant execute on function public.driver_push_subscribe(text, jsonb, public.app_locale) to authenticated, service_role;
grant execute on function public.trip_driver_reminders() to service_role;

-- ── the 5-minute timer ──────────────────────────────────────────────
select cron.schedule(
  'rega-bus-driver-reminders',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := 'https://rega-bus.vercel.app/api/cron/driver-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'rega_cron_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
  where exists (select 1 from public.trips where status = 'running')
  $job$
);
