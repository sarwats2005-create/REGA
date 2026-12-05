-- Rêga Bus · 0005 · live bus position on private channels + function permissions

-- ── Realtime: only allowed people may LISTEN to "trip:<id>" ─────────
-- There is no INSERT policy, so no phone can broadcast fake positions.
-- Positions are broadcast by the database itself (trigger below).
create policy trip_channel_listen on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select public.can_listen_trip((select realtime.topic())))
  );

create function public.tg_broadcast_bus_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Old positions sent later from the offline queue are saved but not broadcast as "live".
  if new.at < now() - interval '60 seconds' then
    return null;
  end if;
  perform realtime.send(
    jsonb_build_object(
      'lat', extensions.st_y(new.location::extensions.geometry),
      'lng', extensions.st_x(new.location::extensions.geometry),
      'heading', new.heading,
      'speed', new.speed,
      'at', new.at
    ),
    'position',
    'trip:' || new.trip_id::text,
    true
  );
  return null;
end $$;

create trigger bus_positions_broadcast after insert on public.bus_positions
  for each row execute function public.tg_broadcast_bus_position();

-- ── Function permissions ────────────────────────────────────────────
-- Start from nothing, then allow logged-in users to call only the functions they need.
-- (Each function still checks WHO is calling.)
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

grant execute on function
  public.auth_role(),
  public.auth_school_id(),
  public.is_owner(),
  public.is_school_admin(uuid),
  public.today_baghdad(),
  public.current_driver_school(),
  public.current_parent_school(),
  public.driver_owns_running_trip(uuid),
  public.driver_today_routes(),
  public.driver_start_trip(uuid),
  public.driver_end_trip(uuid),
  public.driver_trip_stops(uuid),
  public.driver_post_position(uuid, double precision, double precision, real, real, real, timestamptz),
  public.driver_mark_stop(uuid, uuid, public.trip_event_type, double precision, double precision, timestamptz),
  public.parent_children(),
  public.parent_child_live(uuid),
  public.can_listen_trip(text)
to authenticated;

grant execute on all functions in schema public to service_role;
