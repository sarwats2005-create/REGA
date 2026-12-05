-- Rêga Bus · 0010 · clean-up job (runs inside the database every 15 minutes with pg_cron)
--  * Privacy promise: bus location history is deleted after 30 days (also the place a stop was
--    marked). Attendance (picked up / absent / dropped off) is kept for the school.
--  * Trips a driver forgot to end are closed after 4 hours, so parents never see an old bus.
create extension if not exists pg_cron;

create function public.cleanup_old_data() returns void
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
end $$;

revoke execute on function public.cleanup_old_data() from public, anon, authenticated;
grant execute on function public.cleanup_old_data() to service_role;

select cron.schedule('rega-bus-cleanup', '*/15 * * * *', 'select public.cleanup_old_data()');
