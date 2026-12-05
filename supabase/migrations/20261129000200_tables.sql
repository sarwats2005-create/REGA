-- Rêga Bus · 0002 · tables
-- Rules:
--  * Every table carries school_id (except login_attempts, which only the server touches).
--  * Times are stored in UTC (timestamptz). routes.start_time is a local Asia/Baghdad time of day.
--  * Child rows copy school_id from their parent row in a trigger, so data can never be mixed
--    between schools, even by a bug in the app.

create type public.user_role as enum ('owner', 'admin', 'driver', 'parent');
create type public.route_type as enum ('morning', 'afternoon');
create type public.trip_status as enum ('scheduled', 'running', 'finished');
create type public.trip_event_type as enum ('picked_up', 'absent', 'dropped_off');
create type public.app_locale as enum ('ckb', 'ar', 'en', 'tr');

-- ── schools ─────────────────────────────────────────────────────────
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  city text not null default '' check (char_length(city) <= 80),
  plan text not null default 'trial' check (char_length(plan) <= 40),
  bus_limit integer not null default 1 check (bus_limit between 0 and 500),
  active boolean not null default true,
  default_locale public.app_locale not null default 'ckb',
  created_at timestamptz not null default now()
);

-- ── profiles (one per login) ────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  school_id uuid references public.schools (id) on delete restrict,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  role public.user_role not null,
  locale public.app_locale not null default 'ckb',
  consent_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint profiles_school_required check (role = 'owner' or school_id is not null)
);
create unique index profiles_phone_role_key on public.profiles (phone, role) where phone is not null;
create index profiles_school_idx on public.profiles (school_id);

-- ── students ────────────────────────────────────────────────────────
create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  grade text not null default '' check (char_length(grade) <= 20),
  home extensions.geography (Point, 4326),
  address_note text not null default '' check (char_length(address_note) <= 300),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index students_school_idx on public.students (school_id);

-- ── parent ↔ student ───────────────────────────────────────────────
create table public.parent_links (
  parent_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);
create index parent_links_student_idx on public.parent_links (student_id);
create index parent_links_school_idx on public.parent_links (school_id);

-- ── buses ───────────────────────────────────────────────────────────
create table public.buses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  plate text not null check (char_length(plate) between 1 and 20),
  seats integer not null default 0 check (seats between 0 and 120),
  created_at timestamptz not null default now(),
  unique (school_id, plate)
);

-- ── routes ──────────────────────────────────────────────────────────
create table public.routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type public.route_type not null,
  bus_id uuid references public.buses (id) on delete set null,
  driver_id uuid references public.profiles (id) on delete set null,
  start_time time not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index routes_school_idx on public.routes (school_id);
create index routes_driver_idx on public.routes (driver_id);

create table public.route_stops (
  route_id uuid not null references public.routes (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  stop_order integer not null check (stop_order >= 1),
  primary key (route_id, student_id),
  constraint route_stops_order_key unique (route_id, stop_order) deferrable initially deferred
);
create index route_stops_student_idx on public.route_stops (student_id);

-- ── trips and what happens on them ──────────────────────────────────
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  trip_date date not null,
  status public.trip_status not null default 'scheduled',
  started_at timestamptz,
  ended_at timestamptz,
  last_eta_at timestamptz,
  created_at timestamptz not null default now(),
  unique (route_id, trip_date)
);
create index trips_school_date_idx on public.trips (school_id, trip_date);
create index trips_running_idx on public.trips (route_id) where status = 'running';

create table public.trip_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  type public.trip_event_type not null,
  at timestamptz not null default now(),
  location extensions.geography (Point, 4326),
  created_by uuid references public.profiles (id) on delete set null
);
create index trip_events_trip_student_idx on public.trip_events (trip_id, student_id, at desc);

create table public.bus_positions (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  location extensions.geography (Point, 4326) not null,
  speed real,
  heading real,
  accuracy real,
  at timestamptz not null default now()
);
create index bus_positions_trip_at_idx on public.bus_positions (trip_id, at desc);
create index bus_positions_at_idx on public.bus_positions (at);

create table public.stop_etas (
  trip_id uuid not null references public.trips (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  eta_at timestamptz not null,
  approximate boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (trip_id, student_id)
);

-- ── push alerts (used in Phase 5) ───────────────────────────────────
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid references public.schools (id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  locale public.app_locale not null default 'ckb',
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- One row per alert sent, so each alert goes out only once.
create table public.push_log (
  trip_id uuid not null references public.trips (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  kind text not null check (kind in ('trip_started', 'five_min', 'picked_up', 'absent', 'dropped_off')),
  sent_at timestamptz not null default now(),
  primary key (trip_id, student_id, kind)
);

-- Driver PIN lockout (server only, no school data in it).
create table public.login_attempts (
  phone text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════
-- Consistency triggers: copy school_id from the parent row and refuse
-- anything that mixes two schools.
-- ════════════════════════════════════════════════════════════════════

create function public.tg_school_id_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.school_id is distinct from old.school_id then
    raise exception 'school_id cannot be changed' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger students_school_immutable before update on public.students
  for each row execute function public.tg_school_id_immutable();
create trigger buses_school_immutable before update on public.buses
  for each row execute function public.tg_school_id_immutable();
create trigger routes_school_immutable before update on public.routes
  for each row execute function public.tg_school_id_immutable();

create function public.tg_parent_links_school() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_student_school uuid;
  v_parent_school uuid;
  v_parent_role public.user_role;
begin
  select s.school_id into v_student_school from public.students s where s.id = new.student_id;
  select p.school_id, p.role into v_parent_school, v_parent_role from public.profiles p where p.id = new.parent_id;
  if v_student_school is null
     or v_parent_role is distinct from 'parent'
     or v_parent_school is distinct from v_student_school then
    raise exception 'parent and student must belong to the same school' using errcode = '23514';
  end if;
  new.school_id := v_student_school;
  return new;
end $$;
create trigger parent_links_school before insert or update on public.parent_links
  for each row execute function public.tg_parent_links_school();

create function public.tg_routes_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.bus_id is not null and not exists (
    select 1 from public.buses b where b.id = new.bus_id and b.school_id = new.school_id
  ) then
    raise exception 'bus belongs to another school' using errcode = '23514';
  end if;
  if new.driver_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.driver_id and p.role = 'driver' and p.school_id = new.school_id
  ) then
    raise exception 'driver belongs to another school' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger routes_check before insert or update on public.routes
  for each row execute function public.tg_routes_check();

create function public.tg_route_stops_school() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_route_school uuid;
begin
  select r.school_id into v_route_school from public.routes r where r.id = new.route_id;
  if v_route_school is null or not exists (
    select 1 from public.students s where s.id = new.student_id and s.school_id = v_route_school
  ) then
    raise exception 'student belongs to another school' using errcode = '23514';
  end if;
  new.school_id := v_route_school;
  return new;
end $$;
create trigger route_stops_school before insert or update on public.route_stops
  for each row execute function public.tg_route_stops_school();

create function public.tg_trips_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select r.school_id into new.school_id from public.routes r where r.id = new.route_id;
  if new.school_id is null then
    raise exception 'route not found' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger trips_school before insert or update on public.trips
  for each row execute function public.tg_trips_school();

-- trip_events, stop_etas, push_log: school from the trip, student must be in that school.
create function public.tg_trip_student_school() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  select t.school_id into v_school from public.trips t where t.id = new.trip_id;
  if v_school is null or not exists (
    select 1 from public.students s where s.id = new.student_id and s.school_id = v_school
  ) then
    raise exception 'trip and student must belong to the same school' using errcode = '23514';
  end if;
  new.school_id := v_school;
  return new;
end $$;
create trigger trip_events_school before insert or update on public.trip_events
  for each row execute function public.tg_trip_student_school();
create trigger stop_etas_school before insert or update on public.stop_etas
  for each row execute function public.tg_trip_student_school();
create trigger push_log_school before insert or update on public.push_log
  for each row execute function public.tg_trip_student_school();

create function public.tg_bus_positions_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select t.school_id into new.school_id from public.trips t where t.id = new.trip_id;
  if new.school_id is null then
    raise exception 'trip not found' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger bus_positions_school before insert on public.bus_positions
  for each row execute function public.tg_bus_positions_school();

-- A school can never have more buses than its plan allows.
create function public.tg_buses_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
  v_count integer;
begin
  select s.bus_limit into v_limit from public.schools s where s.id = new.school_id for update;
  select count(*) into v_count from public.buses b where b.school_id = new.school_id;
  if v_count >= coalesce(v_limit, 0) then
    raise exception 'bus_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger buses_limit before insert on public.buses
  for each row execute function public.tg_buses_limit();
