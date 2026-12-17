-- One isolated, short-lived bench or vehicle test per owner. No school data in this table.
create table public.tracker_trials (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 imei text not null unique check (imei ~ '^[0-9]{15}$'),
 started_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 received_at timestamptz,
 last_report jsonb,
 last_fix jsonb,
 off_since timestamptz,
 packets bigint not null default 0
);
alter table public.tracker_trials enable row level security;
revoke all on public.tracker_trials from public, anon, authenticated;
select cron.schedule('rega-tracker-trial-expire','*/5 * * * *',
  'delete from public.tracker_trials where expires_at <= now()');

-- Enforce mutual exclusion even for direct operator enrollment.
create function public.fleet_check_device() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.imei,0));
 if exists(select from public.tracker_trials where imei=new.imei and expires_at>now()) then
   raise exception 'device_in_test' using errcode='23505';
 end if;
 if tg_op='UPDATE' and (new.imei<>old.imei or new.bus_id<>old.bus_id or (new.enabled and not old.enabled)) then
   new.enrolled_at:=now();
   new.auto_start:=false;
 end if;
 return new;
end $$;
create trigger fleet_device_identity before insert or update on public.fleet_devices
for each row execute function public.fleet_check_device();

create function public.owner_tracker_trial(p_command text,p_imei text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); trial public.tracker_trials;
begin
 if not public.is_owner() then raise exception 'not_allowed' using errcode='42501'; end if;
 if p_command='start' then
   if p_imei is null or p_imei !~ '^[0-9]{15}$' then raise exception 'invalid_imei'; end if;
   perform pg_advisory_xact_lock(hashtextextended(p_imei,0));
   delete from public.tracker_trials where expires_at<=now() and (owner_id=uid or imei=p_imei);
   if exists(select from public.fleet_devices where imei=p_imei) then
     raise exception 'already_paired' using errcode='23505';
   end if;
   insert into public.tracker_trials(owner_id,imei) values(uid,p_imei);
 elsif p_command='stop' then
   delete from public.tracker_trials where owner_id=uid;
 elsif p_command<>'read' then raise exception 'invalid_command';
 end if;
 select * into trial from public.tracker_trials where owner_id=uid and expires_at>now();
 if not found then return null; end if;
 return (to_jsonb(trial)-'imei'-'owner_id') || jsonb_build_object('suffix',right(trial.imei,4));
end $$;
revoke all on function public.owner_tracker_trial(text,text) from public,anon;
grant execute on function public.owner_tracker_trial(text,text) to authenticated;

-- No raw upstream payload, coordinates from invalid reports, or device identifiers in diagnostics.
alter table public.fleet_fixes add column battery real, add column motion boolean, add column hdop real;
create function public.fleet_ingest(p jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
 trial public.tracker_trials;
 dev public.fleet_devices;
 stamp timestamptz:=(p->>'at')::timestamptz;
 sample jsonb:=p-'imei';
 reason text:=p->>'quality';
begin
 if stamp is null or stamp>now()+interval '5 seconds' then return 'clock'; end if;
 if reason is null or reason not in ('fix','no_fix') then return 'invalid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p->>'imei',0));
 select * into trial from public.tracker_trials where imei=p->>'imei' and expires_at>now() for update;
 if found then
   if stamp<trial.started_at then return 'old'; end if;
   if stamp<= (trial.last_report->>'at')::timestamptz then return 'replayed'; end if;
   update public.tracker_trials set received_at=now(), packets=packets+1,
    last_report=sample-'lat'-'lng',
    last_fix=case when reason='fix' then sample else last_fix end,
    off_since=case when (sample->>'ignition')::boolean=false then coalesce(off_since,stamp) end
   where owner_id=trial.owner_id;
   return 'trial';
 end if;
 select * into dev from public.fleet_devices where imei=p->>'imei' and enabled;
 if not found then return 'unpaired'; end if;
 if stamp<greatest(dev.enrolled_at,now()-interval '30 days') then return 'old'; end if;
 if reason='no_fix' then return 'no_fix'; end if;
 perform public.fleet_receive(p);
 return 'fleet';
end $$;
revoke all on function public.fleet_ingest(jsonb) from public,anon,authenticated;
grant execute on function public.fleet_ingest(jsonb) to service_role;

-- Owner provisions an unpaired bus. Never transfer an existing assignment implicitly.
create function public.owner_fleet_devices(p_school uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'plate',b.plate,'suffix',right(d.imei,4),
 'enabled',d.enabled,'limit',d.speed_limit,'enrolled',d.enrolled_at) order by b.plate),'[]'::jsonb)
 from public.buses b left join public.fleet_devices d on d.bus_id=b.id
 where b.school_id=p_school and public.is_owner()
$$;
create function public.owner_fleet_pair(p_school uuid,p_bus uuid,p_imei text,p_limit integer,p_command text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() then raise exception 'not_allowed' using errcode='42501'; end if;
 if p_imei is null or p_imei !~ '^[0-9]{15}$' then raise exception 'invalid_imei'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_imei,0));
 perform 1 from public.buses where id=p_bus and school_id=p_school for update;
 if not found then raise exception 'wrong_bus'; end if;
 if exists(select from public.trips where fleet_bus=p_bus and status='running') then raise exception 'active_trip'; end if;
 if p_command='pair' then
   insert into public.fleet_devices(imei,school_id,bus_id,speed_limit) values(p_imei,p_school,p_bus,p_limit);
 elsif p_command='remove' then
   delete from public.fleet_devices where bus_id=p_bus and school_id=p_school and imei=p_imei;
   if not found then raise exception 'wrong_device'; end if;
 else raise exception 'invalid_command';
 end if;
end $$;
revoke all on function public.owner_fleet_devices(uuid),public.owner_fleet_pair(uuid,uuid,text,integer,text) from public,anon;
grant execute on function public.owner_fleet_devices(uuid),public.owner_fleet_pair(uuid,uuid,text,integer,text) to authenticated;
