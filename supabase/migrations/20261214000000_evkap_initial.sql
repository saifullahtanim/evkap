create extension if not exists pgcrypto;

create table public.societies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tenant_type text not null check (tenant_type in ('RESIDENTIAL', 'CAMPUS')),
  zone_color_code text,
  center_lat double precision,
  center_lng double precision,
  boundary_geojson jsonb,
  svg_layout_config jsonb not null default '{}'::jsonb,
  invite_code_hash text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((center_lat is null) = (center_lng is null)),
  check (center_lat is null or center_lat between -90 and 90),
  check (center_lng is null or center_lng between -180 and 180)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  society_id uuid not null references public.societies(id),
  role text not null check (role in ('PASSENGER', 'DRIVER', 'COMMUNITY_ADMIN', 'SUPER_ADMIN')),
  full_name text not null,
  phone text,
  email text,
  preferred_lang text not null default 'EN' check (preferred_lang in ('EN', 'BN')),
  residence_unit_or_id text,
  driver_qr_code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, society_id)
);

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  name_en text not null,
  name_bn text,
  zone_type text not null default 'BLOCK',
  center_lat double precision,
  center_lng double precision,
  polygon_geojson jsonb,
  svg_grid_x integer not null default 0,
  svg_grid_y integer not null default 0,
  is_active boolean not null default true,
  check ((center_lat is null) = (center_lng is null)),
  check (center_lat is null or center_lat between -90 and 90),
  check (center_lng is null or center_lng between -180 and 180),
  unique (society_id, name_en),
  unique (id, society_id)
);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  origin_zone_id uuid not null,
  destination_zone_id uuid not null,
  via_zone_ids uuid[] not null default '{}',
  route_polyline_geojson jsonb,
  fixed_fare_bdt numeric(8, 2) not null check (fixed_fare_bdt >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, society_id),
  foreign key (origin_zone_id, society_id) references public.zones(id, society_id),
  foreign key (destination_zone_id, society_id) references public.zones(id, society_id),
  check (origin_zone_id <> destination_zone_id)
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  assigned_driver_id uuid references public.profiles(id),
  current_zone_id uuid,
  registration_no text not null,
  chassis_no text not null,
  motor_no text not null,
  operational_status text not null default 'OFFLINE'
    check (operational_status in ('ONLINE', 'CHARGING', 'DAMAGED', 'OFFLINE')),
  last_lat double precision,
  last_lng double precision,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (society_id, registration_no),
  unique (society_id, chassis_no),
  unique (society_id, motor_no),
  unique (id, society_id),
  check ((last_lat is null) = (last_lng is null)),
  check (last_lat is null or last_lat between -90 and 90),
  check (last_lng is null or last_lng between -180 and 180),
  foreign key (current_zone_id, society_id) references public.zones(id, society_id),
  foreign key (assigned_driver_id, society_id) references public.profiles(id, society_id)
);

create table public.batteries (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  bound_vehicle_id uuid,
  battery_serial_no text not null,
  chemistry text,
  last_soc_percent numeric(5, 2) check (last_soc_percent between 0 and 100),
  charging_state text not null default 'UNKNOWN'
    check (charging_state in ('CHARGING', 'DISCHARGING', 'IDLE', 'UNKNOWN')),
  updated_at timestamptz not null default now(),
  unique (society_id, battery_serial_no),
  foreign key (bound_vehicle_id, society_id) references public.vehicles(id, society_id)
);

create table public.rides (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  passenger_id uuid not null,
  driver_id uuid,
  vehicle_id uuid,
  route_id uuid not null,
  pickup_zone_id uuid not null,
  dropoff_zone_id uuid not null,
  status text not null default 'REQUESTED'
    check (status in ('REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  fixed_fare_bdt numeric(8, 2) not null check (fixed_fare_bdt >= 0),
  via_zone_check_ins uuid[] not null default '{}',
  receipt_code text unique,
  cash_collected_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, society_id),
  foreign key (passenger_id, society_id) references public.profiles(id, society_id),
  foreign key (driver_id, society_id) references public.profiles(id, society_id),
  foreign key (vehicle_id, society_id) references public.vehicles(id, society_id),
  foreign key (route_id, society_id) references public.routes(id, society_id),
  foreign key (pickup_zone_id, society_id) references public.zones(id, society_id),
  foreign key (dropoff_zone_id, society_id) references public.zones(id, society_id)
);

create table public.recurring_schedules (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  passenger_id uuid not null,
  pickup_zone_id uuid not null,
  dropoff_zone_id uuid not null,
  days_of_week integer[] not null check (cardinality(days_of_week) > 0),
  departure_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (days_of_week <@ array[0, 1, 2, 3, 4, 5, 6]),
  foreign key (passenger_id, society_id) references public.profiles(id, society_id),
  foreign key (pickup_zone_id, society_id) references public.zones(id, society_id),
  foreign key (dropoff_zone_id, society_id) references public.zones(id, society_id),
  check (pickup_zone_id <> dropoff_zone_id)
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  passenger_id uuid not null,
  monthly_fee_bdt numeric(8, 2) not null default 0 check (monthly_fee_bdt >= 0),
  billing_month date not null,
  payment_status text not null default 'PENDING'
    check (payment_status in ('PENDING', 'PAID', 'WAIVED', 'FAILED')),
  created_at timestamptz not null default now(),
  foreign key (passenger_id, society_id) references public.profiles(id, society_id),
  unique (passenger_id, billing_month)
);

create table public.garage_shift_logs (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  vehicle_id uuid not null,
  driver_id uuid not null,
  shift_started_at timestamptz not null default now(),
  shift_ended_at timestamptz,
  active_minutes integer not null default 0 check (active_minutes >= 0),
  idle_minutes integer not null default 0 check (idle_minutes >= 0),
  daily_joma_bdt numeric(8, 2) not null default 0 check (daily_joma_bdt >= 0),
  settled_at timestamptz,
  foreign key (vehicle_id, society_id) references public.vehicles(id, society_id),
  foreign key (driver_id, society_id) references public.profiles(id, society_id)
);

create table public.sos_alerts (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  ride_id uuid,
  triggered_by uuid not null,
  zone_id uuid not null,
  latitude double precision,
  longitude double precision,
  status text not null default 'OPEN' check (status in ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (ride_id, society_id) references public.rides(id, society_id),
  foreign key (triggered_by, society_id) references public.profiles(id, society_id),
  foreign key (zone_id, society_id) references public.zones(id, society_id),
  foreign key (resolved_by, society_id) references public.profiles(id, society_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references public.societies(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index profiles_society_role_idx on public.profiles(society_id, role);
create index zones_society_idx on public.zones(society_id);
create index routes_society_idx on public.routes(society_id, is_active);
create index vehicles_society_status_idx on public.vehicles(society_id, operational_status);
create index rides_society_status_created_idx on public.rides(society_id, status, created_at desc);
create index sos_alerts_society_status_idx on public.sos_alerts(society_id, status, created_at desc);
create index audit_logs_society_created_idx on public.audit_logs(society_id, created_at desc);

create or replace function public.current_society_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.society_id
  from public.profiles as p
  where p.id = (select auth.uid())
    and p.is_active = true
  limit 1
$$;

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles as p
  where p.id = (select auth.uid())
    and p.is_active = true
  limit 1
$$;

create or replace function public.is_community_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_role() in ('COMMUNITY_ADMIN', 'SUPER_ADMIN'), false)
$$;

revoke all on function public.current_society_id() from public;
revoke all on function public.current_role() from public;
revoke all on function public.is_community_admin() from public;
grant execute on function public.current_society_id() to authenticated;
grant execute on function public.current_role() to authenticated;
grant execute on function public.is_community_admin() to authenticated;

create or replace function public.set_tenant_from_zone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  zone_society uuid;
begin
  select z.society_id into zone_society from public.zones as z where z.id = new.zone_id;
  if zone_society is null then
    raise exception 'Zone does not exist';
  end if;
  new.society_id := zone_society;
  if (new.latitude is null) <> (new.longitude is null)
     or (new.latitude is not null and new.latitude not between -90 and 90)
     or (new.longitude is not null and new.longitude not between -180 and 180) then
    raise exception 'SOS coordinates are invalid';
  end if;
  if new.ride_id is not null and not exists (
    select 1 from public.rides as r
    where r.id = new.ride_id
      and r.society_id = zone_society
      and (r.passenger_id = new.triggered_by or r.driver_id = new.triggered_by)
  ) then
    raise exception 'Ride is not available to the alert reporter';
  end if;
  new.status := 'OPEN';
  new.resolved_by := null;
  new.resolved_at := null;
  return new;
end
$$;

create trigger set_sos_tenant_from_zone
before insert on public.sos_alerts
for each row execute function public.set_tenant_from_zone();

create or replace function public.validate_ride_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  approved_route public.routes;
begin
  select route.* into approved_route
  from public.routes as route
  where route.id = new.route_id
    and route.society_id = new.society_id
    and route.is_active = true;
  if approved_route.id is null then
    raise exception 'An active community route is required';
  end if;
  if new.pickup_zone_id <> approved_route.origin_zone_id
     or new.dropoff_zone_id <> approved_route.destination_zone_id then
    raise exception 'Pickup and drop-off must match the approved route';
  end if;

  new.fixed_fare_bdt := approved_route.fixed_fare_bdt;
  new.status := 'REQUESTED';
  new.driver_id := null;
  new.vehicle_id := null;
  new.via_zone_check_ins := '{}';
  new.receipt_code := null;
  new.cash_collected_at := null;
  new.completed_at := null;
  new.created_at := now();
  return new;
end
$$;

create trigger validate_ride_request_before_insert
before insert on public.rides
for each row execute function public.validate_ride_request();

create or replace function public.validate_route_via_zones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from unnest(new.via_zone_ids) as via_zone(zone_id)
    where not exists (
      select 1 from public.zones as zone
      where zone.id = via_zone.zone_id
        and zone.society_id = new.society_id
        and zone.is_active = true
    )
  ) then
    raise exception 'Every via stop must be an active zone in this community';
  end if;
  if cardinality(new.via_zone_ids) <> (
    select count(distinct via_zone.zone_id)::integer
    from unnest(new.via_zone_ids) as via_zone(zone_id)
  ) then
    raise exception 'A route cannot contain duplicate via stops';
  end if;
  return new;
end
$$;

create trigger validate_route_via_zones_before_write
before insert or update on public.routes
for each row execute function public.validate_route_via_zones();

create or replace function public.guard_vehicle_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
begin
  if (select auth.role()) = 'service_role' then
    return new;
  end if;
  actor_role := public.current_role();
  if actor_role = 'DRIVER'
     and old.assigned_driver_id = (select auth.uid()) then
    if new.society_id is distinct from old.society_id
       or new.assigned_driver_id is distinct from old.assigned_driver_id
       or new.registration_no is distinct from old.registration_no
       or new.chassis_no is distinct from old.chassis_no
       or new.motor_no is distinct from old.motor_no
       or new.created_at is distinct from old.created_at
       or new.operational_status not in ('ONLINE', 'OFFLINE') then
      raise exception 'Drivers may only update their own presence and zone';
    end if;
    return new;
  end if;
  if actor_role is distinct from 'COMMUNITY_ADMIN'
     and actor_role is distinct from 'SUPER_ADMIN' then
    raise exception 'An administrator profile is required to edit this vehicle';
  end if;
  return new;
end
$$;

create trigger guard_vehicle_update_before_update
before update on public.vehicles
for each row execute function public.guard_vehicle_update();

create or replace function public.log_audit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  tenant uuid;
  object_id uuid;
begin
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  tenant := nullif(row_data ->> 'society_id', '')::uuid;
  object_id := nullif(row_data ->> 'id', '')::uuid;

  insert into public.audit_logs (society_id, actor_id, action, entity_type, entity_id, details)
  values (
    tenant,
    (select auth.uid()),
    tg_op,
    tg_table_name,
    object_id,
    jsonb_build_object('after', case when tg_op = 'DELETE' then null else row_data end,
                       'before', case when tg_op = 'INSERT' then null else to_jsonb(old) end)
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create trigger audit_route_changes after insert or update or delete on public.routes
for each row execute function public.log_audit_change();
create trigger audit_vehicle_changes after insert or update or delete on public.vehicles
for each row execute function public.log_audit_change();
create trigger audit_battery_changes after insert or update or delete on public.batteries
for each row execute function public.log_audit_change();
create trigger audit_sos_changes after insert or update or delete on public.sos_alerts
for each row execute function public.log_audit_change();
create trigger audit_ride_changes after insert or update or delete on public.rides
for each row execute function public.log_audit_change();

alter table public.societies enable row level security;
alter table public.profiles enable row level security;
alter table public.zones enable row level security;
alter table public.routes enable row level security;
alter table public.vehicles enable row level security;
alter table public.batteries enable row level security;
alter table public.rides enable row level security;
alter table public.recurring_schedules enable row level security;
alter table public.subscriptions enable row level security;
alter table public.garage_shift_logs enable row level security;
alter table public.sos_alerts enable row level security;
alter table public.audit_logs enable row level security;

create policy "society members can read their society" on public.societies
for select to authenticated using (id = (select public.current_society_id()));
create policy "profiles are tenant scoped" on public.profiles
for select to authenticated using (
  id = (select auth.uid())
  or (society_id = (select public.current_society_id()) and (select public.is_community_admin()))
);
create policy "zones are tenant scoped" on public.zones
for select to authenticated using (society_id = (select public.current_society_id()));
create policy "admins manage zones" on public.zones
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create policy "routes are tenant scoped" on public.routes
for select to authenticated using (society_id = (select public.current_society_id()));
create policy "admins manage routes and fixed fares" on public.routes
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create policy "vehicles are tenant scoped" on public.vehicles
for select to authenticated using (society_id = (select public.current_society_id()));
create policy "admins manage vehicles" on public.vehicles
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);
create policy "assigned driver updates own vehicle presence" on public.vehicles
for update to authenticated using (
  society_id = (select public.current_society_id()) and assigned_driver_id = (select auth.uid())
) with check (
  society_id = (select public.current_society_id()) and assigned_driver_id = (select auth.uid())
);

create policy "batteries are tenant scoped" on public.batteries
for select to authenticated using (society_id = (select public.current_society_id()));
create policy "admins manage batteries" on public.batteries
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create policy "rides are tenant scoped" on public.rides
for select to authenticated using (
  society_id = (select public.current_society_id())
  and (passenger_id = (select auth.uid()) or driver_id = (select auth.uid()) or (select public.is_community_admin()))
);
create policy "passengers request rides for themselves" on public.rides
for insert to authenticated with check (
  society_id = (select public.current_society_id())
  and passenger_id = (select auth.uid())
  and (select public.current_role()) = 'PASSENGER'
);
create policy "passengers manage their schedules" on public.recurring_schedules
for all to authenticated using (
  society_id = (select public.current_society_id())
  and (passenger_id = (select auth.uid()) or (select public.is_community_admin()))
) with check (
  society_id = (select public.current_society_id())
  and (passenger_id = (select auth.uid()) or (select public.is_community_admin()))
);
create policy "subscription ledger is tenant scoped" on public.subscriptions
for select to authenticated using (
  society_id = (select public.current_society_id())
  and (passenger_id = (select auth.uid()) or (select public.is_community_admin()))
);
create policy "admins manage subscription ledger" on public.subscriptions
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create policy "shift logs are tenant scoped" on public.garage_shift_logs
for select to authenticated using (
  society_id = (select public.current_society_id())
  and (driver_id = (select auth.uid()) or (select public.is_community_admin()))
);
create policy "admins manage shift logs" on public.garage_shift_logs
for all to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
) with check (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create policy "users read own SOS and admins read tenant alerts" on public.sos_alerts
for select to authenticated using (
  society_id = (select public.current_society_id())
  and (triggered_by = (select auth.uid()) or (select public.is_community_admin()))
);
create policy "members can trigger SOS for themselves" on public.sos_alerts
for insert to authenticated with check (
  society_id = (select public.current_society_id()) and triggered_by = (select auth.uid())
);
create policy "admins read tenant audit logs" on public.audit_logs
for select to authenticated using (
  society_id = (select public.current_society_id()) and (select public.is_community_admin())
);

create or replace function public.accept_ride(p_ride_id uuid, p_vehicle_id uuid)
returns public.rides
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_society uuid;
  actor_role text;
  accepted_ride public.rides;
begin
  select p.society_id, p.role into actor_society, actor_role
  from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true;

  if actor_role is distinct from 'DRIVER' then
    raise exception 'Only an active driver can accept a ride';
  end if;

  if not exists (
    select 1 from public.vehicles as v
    where v.id = p_vehicle_id
      and v.society_id = actor_society
      and v.assigned_driver_id = (select auth.uid())
      and v.operational_status = 'ONLINE'
  ) then
    raise exception 'An online vehicle assigned to this driver is required';
  end if;

  update public.rides as r
  set driver_id = (select auth.uid()), vehicle_id = p_vehicle_id, status = 'ACCEPTED'
  where r.id = p_ride_id
    and r.society_id = actor_society
    and r.status = 'REQUESTED'
    and r.driver_id is null
  returning r.* into accepted_ride;

  if accepted_ride.id is null then
    raise exception 'Ride is no longer available';
  end if;
  return accepted_ride;
end
$$;

create or replace function public.transition_ride(p_ride_id uuid, p_next_status text)
returns public.rides
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_society uuid;
  actor_role text;
  target_ride public.rides;
  next_status text := upper(p_next_status);
begin
  select p.society_id, p.role into actor_society, actor_role
  from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true;

  if actor_society is null then
    raise exception 'An active community profile is required';
  end if;

  select r.* into target_ride
  from public.rides as r
  where r.id = p_ride_id and r.society_id = actor_society
  for update;

  if target_ride.id is null then
    raise exception 'Ride not found';
  end if;
  if actor_role not in ('COMMUNITY_ADMIN', 'SUPER_ADMIN')
     and (actor_role <> 'DRIVER' or target_ride.driver_id <> (select auth.uid())) then
    raise exception 'You cannot update this ride';
  end if;
  if not (
    (target_ride.status = 'ACCEPTED' and next_status = 'IN_PROGRESS')
    or (target_ride.status = 'IN_PROGRESS' and next_status = 'COMPLETED')
  ) then
    raise exception 'Invalid ride status transition';
  end if;
  if next_status = 'COMPLETED' and exists (
    select 1
    from public.routes as route
    where route.id = target_ride.route_id
      and route.society_id = actor_society
      and not (route.via_zone_ids <@ target_ride.via_zone_check_ins)
  ) then
    raise exception 'Complete all approved via stops before finishing the ride';
  end if;

  update public.rides as r
  set status = next_status,
      cash_collected_at = case when next_status = 'COMPLETED' then now() else r.cash_collected_at end,
      completed_at = case when next_status = 'COMPLETED' then now() else r.completed_at end,
      receipt_code = case
        when next_status = 'COMPLETED' then 'EV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
        else r.receipt_code
      end
  where r.id = p_ride_id and r.society_id = actor_society
  returning r.* into target_ride;

  return target_ride;
end
$$;

create or replace function public.check_ride_via_stop(p_ride_id uuid, p_zone_id uuid)
returns public.rides
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_society uuid;
  actor_role text;
  target_ride public.rides;
  updated_ride public.rides;
begin
  select p.society_id, p.role into actor_society, actor_role
  from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true;

  if actor_role is distinct from 'DRIVER' then
    raise exception 'Only an active driver can check in at a via stop';
  end if;
  select r.* into target_ride
  from public.rides as r
  where r.id = p_ride_id and r.society_id = actor_society
  for update;
  if target_ride.id is null
     or target_ride.driver_id <> (select auth.uid())
     or target_ride.status <> 'IN_PROGRESS' then
    raise exception 'An active ride assigned to this driver is required';
  end if;
  if not exists (
    select 1 from public.routes as route
    where route.id = target_ride.route_id
      and route.society_id = actor_society
      and p_zone_id = any(route.via_zone_ids)
  ) or not exists (
    select 1 from public.zones as zone
    where zone.id = p_zone_id and zone.society_id = actor_society and zone.is_active = true
  ) then
    raise exception 'The selected zone is not an approved via stop';
  end if;

  update public.rides as r
  set via_zone_check_ins = case
    when p_zone_id = any(r.via_zone_check_ins) then r.via_zone_check_ins
    else array_append(r.via_zone_check_ins, p_zone_id)
  end
  where r.id = p_ride_id and r.society_id = actor_society
  returning r.* into updated_ride;
  return updated_ride;
end
$$;

create or replace function public.resolve_sos_alert(p_alert_id uuid)
returns public.sos_alerts
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_society uuid;
  actor_role text;
  resolved_alert public.sos_alerts;
begin
  select p.society_id, p.role into actor_society, actor_role
  from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true;
  if actor_role not in ('COMMUNITY_ADMIN', 'SUPER_ADMIN') then
    raise exception 'An administrator profile is required to resolve SOS';
  end if;

  update public.sos_alerts as s
  set status = 'RESOLVED',
      resolved_by = (select auth.uid()),
      resolved_at = now()
  where s.id = p_alert_id
    and s.society_id = actor_society
    and s.status in ('OPEN', 'ACKNOWLEDGED')
  returning s.* into resolved_alert;
  if resolved_alert.id is null then
    raise exception 'Open SOS alert not found in your community';
  end if;
  return resolved_alert;
end
$$;

revoke all on function public.accept_ride(uuid, uuid) from public;
revoke all on function public.transition_ride(uuid, text) from public;
revoke all on function public.check_ride_via_stop(uuid, uuid) from public;
revoke all on function public.resolve_sos_alert(uuid) from public;
grant execute on function public.accept_ride(uuid, uuid) to authenticated;
grant execute on function public.transition_ride(uuid, text) to authenticated;
grant execute on function public.check_ride_via_stop(uuid, uuid) to authenticated;
grant execute on function public.resolve_sos_alert(uuid) to authenticated;

revoke select, insert, update, delete on public.societies from anon, authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;
revoke update, delete on public.sos_alerts from anon, authenticated;
revoke update, delete on public.audit_logs from anon, authenticated;
grant select (id, name, tenant_type, zone_color_code, center_lat, center_lng,
  boundary_geojson, svg_layout_config, is_active, created_at) on public.societies to authenticated;
grant select on public.profiles, public.zones, public.routes,
  public.vehicles, public.batteries, public.rides, public.recurring_schedules,
  public.subscriptions, public.garage_shift_logs, public.sos_alerts, public.audit_logs
  to authenticated;
grant insert, update, delete on public.zones, public.routes,
  public.batteries, public.recurring_schedules, public.subscriptions,
  public.garage_shift_logs to authenticated;
grant insert, delete on public.vehicles to authenticated;
grant update (operational_status, current_zone_id, last_lat, last_lng, last_seen_at)
  on public.vehicles to authenticated;
grant insert on public.sos_alerts to authenticated;
grant insert on public.rides to authenticated;

