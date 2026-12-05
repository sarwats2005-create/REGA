-- Rêga Bus · 0009 · Phase 5: arrival times (ETA) + push alerts
--  * Parents save their phone's push subscription through push_subscribe (own row only).
--  * The server (service key) reads a trip's state, claims the 30-second ETA slot and finds who
--    gets which alert through the trip_* functions below. Nobody else may call them.

-- ── parent: alerts on / off ─────────────────────────────────────────
-- One phone (endpoint) belongs to whoever turned alerts on last on it.
create function public.push_subscribe(p_endpoint text, p_subscription jsonb, p_locale public.app_locale)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_school uuid := public.current_parent_school();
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

create function public.push_unsubscribe(p_endpoint text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid())
$$;

-- ── server only: what the tick needs ────────────────────────────────
-- The trip, the latest bus position and every stop still on the route (with its last event).
create function public.trip_tick_state(p_trip_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', t.status,
    'school_id', t.school_id,
    'route_name', r.name,
    'route_type', r.type,
    'bus', (
      select jsonb_build_object(
        'lat', extensions.st_y(bp.location::extensions.geometry),
        'lng', extensions.st_x(bp.location::extensions.geometry),
        'at', bp.at)
      from public.bus_positions bp
      where bp.trip_id = t.id
      order by bp.at desc limit 1
    ),
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'student_id', s.id,
        'name', s.full_name,
        'stop_order', rs.stop_order,
        'lat', extensions.st_y(s.home::extensions.geometry),
        'lng', extensions.st_x(s.home::extensions.geometry),
        'last_event', ev.type,
        'last_event_at', ev.at
      ) order by rs.stop_order)
      from public.route_stops rs
      join public.students s on s.id = rs.student_id and s.active
      left join lateral (
        select e.type, e.at from public.trip_events e
        where e.trip_id = t.id and e.student_id = s.id
        order by e.at desc limit 1
      ) ev on true
      where rs.route_id = r.id
    ), '[]'::jsonb)
  )
  from public.trips t
  join public.routes r on r.id = t.route_id
  where t.id = p_trip_id
$$;

-- True at most once every p_every_seconds per trip (so the ETA service is not called too often).
create function public.trip_claim_eta(p_trip_id uuid, p_every_seconds integer) returns boolean
language sql volatile security definer set search_path = '' as $$
  with claimed as (
    update public.trips
       set last_eta_at = now()
     where id = p_trip_id
       and status = 'running'
       and (last_eta_at is null or last_eta_at < now() - make_interval(secs => p_every_seconds))
    returning id
  )
  select exists (select 1 from claimed)
$$;

-- Every phone that should get alerts about these children: their own parents only.
create function public.trip_alert_recipients(p_trip_id uuid, p_student_ids uuid[])
returns table (student_id uuid, parent_id uuid, locale public.app_locale, subscription_id uuid, subscription jsonb)
language sql stable security definer set search_path = '' as $$
  select pl.student_id, p.id, p.locale, ps.id, ps.subscription
  from public.trips t
  join public.route_stops rs on rs.route_id = t.route_id and rs.student_id = any (p_student_ids)
  join public.parent_links pl on pl.student_id = rs.student_id
  join public.profiles p on p.id = pl.parent_id and p.role = 'parent' and p.active and p.consent_at is not null
  join public.push_subscriptions ps on ps.user_id = p.id
  where t.id = p_trip_id
    and pl.school_id = t.school_id
    and p.school_id = t.school_id
$$;

-- ── permissions ─────────────────────────────────────────────────────
revoke execute on function
  public.push_subscribe(text, jsonb, public.app_locale),
  public.push_unsubscribe(text),
  public.trip_tick_state(uuid),
  public.trip_claim_eta(uuid, integer),
  public.trip_alert_recipients(uuid, uuid[])
from public, anon, authenticated;

grant execute on function public.push_subscribe(text, jsonb, public.app_locale), public.push_unsubscribe(text)
  to authenticated;
grant execute on function
  public.push_subscribe(text, jsonb, public.app_locale),
  public.push_unsubscribe(text),
  public.trip_tick_state(uuid),
  public.trip_claim_eta(uuid, integer),
  public.trip_alert_recipients(uuid, uuid[])
to service_role;
