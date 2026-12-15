alter table public.rides
  add column pickup_latitude double precision,
  add column pickup_longitude double precision,
  add column pickup_place_label text,
  add column dropoff_latitude double precision,
  add column dropoff_longitude double precision,
  add column dropoff_place_label text,
  add constraint rides_pickup_place_coordinates_check check (
    (pickup_latitude is null and pickup_longitude is null and pickup_place_label is null)
    or (
      pickup_latitude is not null
      and pickup_longitude is not null
      and pickup_latitude between -90 and 90
      and pickup_longitude between -180 and 180
      and pickup_place_label is not null
      and length(btrim(pickup_place_label)) between 1 and 180
    )
  ),
  add constraint rides_dropoff_place_coordinates_check check (
    (dropoff_latitude is null and dropoff_longitude is null and dropoff_place_label is null)
    or (
      dropoff_latitude is not null
      and dropoff_longitude is not null
      and dropoff_latitude between -90 and 90
      and dropoff_longitude between -180 and 180
      and dropoff_place_label is not null
      and length(btrim(dropoff_place_label)) between 1 and 180
    )
  );

create or replace function public.is_location_within_zone(
  p_latitude double precision,
  p_longitude double precision,
  p_zone_id uuid,
  p_society_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.zones as zone
    where zone.id = p_zone_id
      and zone.society_id = p_society_id
      and zone.center_lat is not null
      and zone.center_lng is not null
      and 2 * 6371000 * asin(sqrt(least(
        1.0,
        power(sin(radians(zone.center_lat - p_latitude) / 2), 2)
          + cos(radians(p_latitude))
          * cos(radians(zone.center_lat))
          * power(sin(radians(zone.center_lng - p_longitude) / 2), 2)
      ))) <= 2500
  );
$$;

revoke all on function public.is_location_within_zone(double precision, double precision, uuid, uuid)
  from public, anon, authenticated;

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

  if new.pickup_latitude is not null
     and not public.is_location_within_zone(
       new.pickup_latitude,
       new.pickup_longitude,
       new.pickup_zone_id,
       new.society_id
     ) then
    raise exception 'Pickup place must be within 2.5 km of its selected service area';
  end if;
  if new.dropoff_latitude is not null
     and not public.is_location_within_zone(
       new.dropoff_latitude,
       new.dropoff_longitude,
       new.dropoff_zone_id,
       new.society_id
     ) then
    raise exception 'Drop-off place must be within 2.5 km of its selected service area';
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

create or replace function public.request_demo_ride_with_places(
  p_pickup_zone_id uuid,
  p_dropoff_zone_id uuid,
  p_payment_method text,
  p_pickup_latitude double precision,
  p_pickup_longitude double precision,
  p_pickup_place_label text,
  p_dropoff_latitude double precision,
  p_dropoff_longitude double precision,
  p_dropoff_place_label text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_profile public.profiles;
  approved_route public.routes;
  created_ride public.rides;
  created_payment public.ride_payments;
begin
  if actor_id is null then
    raise exception 'An authenticated passenger is required';
  end if;
  if p_payment_method is null or p_payment_method not in ('BKASH', 'NAGAD', 'ROCKET', 'CARD') then
    raise exception 'Select a supported demo payment method';
  end if;
  if p_pickup_zone_id is null or p_dropoff_zone_id is null or p_pickup_zone_id = p_dropoff_zone_id then
    raise exception 'Choose two different service locations';
  end if;

  select * into actor_profile
  from public.profiles
  where id = actor_id and is_active = true;
  if actor_profile.id is null or actor_profile.role <> 'PASSENGER' then
    raise exception 'An active passenger profile is required';
  end if;

  if exists (
    select 1
    from public.rides
    where passenger_id = actor_id
      and status in ('REQUESTED', 'ACCEPTED', 'IN_PROGRESS')
  ) then
    raise exception 'An active ride already exists for this passenger';
  end if;

  select * into approved_route
  from public.routes
  where society_id = actor_profile.society_id
    and origin_zone_id = p_pickup_zone_id
    and destination_zone_id = p_dropoff_zone_id
    and is_active = true
  order by created_at
  limit 1;
  if approved_route.id is null then
    raise exception 'No approved route is available for the selected locations';
  end if;

  insert into public.rides (
    society_id,
    passenger_id,
    route_id,
    pickup_zone_id,
    dropoff_zone_id,
    pickup_latitude,
    pickup_longitude,
    pickup_place_label,
    dropoff_latitude,
    dropoff_longitude,
    dropoff_place_label,
    fixed_fare_bdt,
    status
  )
  values (
    actor_profile.society_id,
    actor_id,
    approved_route.id,
    approved_route.origin_zone_id,
    approved_route.destination_zone_id,
    p_pickup_latitude,
    p_pickup_longitude,
    p_pickup_place_label,
    p_dropoff_latitude,
    p_dropoff_longitude,
    p_dropoff_place_label,
    approved_route.fixed_fare_bdt,
    'REQUESTED'
  )
  returning * into created_ride;

  insert into public.ride_payments (
    society_id,
    ride_id,
    payer_id,
    payment_method,
    amount_bdt
  )
  values (
    actor_profile.society_id,
    created_ride.id,
    actor_id,
    p_payment_method,
    created_ride.fixed_fare_bdt
  )
  returning * into created_payment;

  insert into public.audit_logs (society_id, actor_id, action, entity_type, entity_id, details)
  values (
    actor_profile.society_id,
    actor_id,
    'DEMO_PAYMENT_COMPLETED',
    'RIDE_PAYMENT',
    created_payment.id,
    jsonb_build_object(
      'ride_id', created_ride.id,
      'payment_method', created_payment.payment_method,
      'amount_bdt', created_payment.amount_bdt,
      'money_transferred', false
    )
  );

  return jsonb_build_object('ride', to_jsonb(created_ride), 'payment', to_jsonb(created_payment));
end;
$$;

revoke all on function public.request_demo_ride_with_places(
  uuid, uuid, text, double precision, double precision, text, double precision, double precision, text
) from public;
grant execute on function public.request_demo_ride_with_places(
  uuid, uuid, text, double precision, double precision, text, double precision, double precision, text
) to authenticated;

create or replace function public.accept_ride(p_ride_id uuid, p_vehicle_id uuid)
returns public.rides
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_society uuid;
  actor_role text;
  requested_ride public.rides;
  nearest_driver uuid;
  accepted_ride public.rides;
begin
  select p.society_id, p.role into actor_society, actor_role
  from public.profiles as p
  where p.id = (select auth.uid()) and p.is_active = true;

  if actor_role is distinct from 'DRIVER' then
    raise exception 'Only an active driver can accept a ride';
  end if;

  select r.* into requested_ride
  from public.rides as r
  where r.id = p_ride_id
    and r.society_id = actor_society
    and r.status = 'REQUESTED'
    and r.driver_id is null
  for update;

  if requested_ride.id is null then
    raise exception 'Ride is no longer available';
  end if;

  if not exists (
    select 1
    from public.vehicles as v
    where v.id = p_vehicle_id
      and v.society_id = actor_society
      and v.assigned_driver_id = (select auth.uid())
      and v.operational_status = 'ONLINE'
      and v.last_seen_at >= now() - interval '90 seconds'
  ) then
    raise exception 'A recently active online vehicle assigned to this driver is required';
  end if;

  select candidate.assigned_driver_id into nearest_driver
  from public.vehicles as candidate
  join public.profiles as driver
    on driver.id = candidate.assigned_driver_id
   and driver.society_id = candidate.society_id
  join public.zones as pickup
    on pickup.id = requested_ride.pickup_zone_id
   and pickup.society_id = requested_ride.society_id
  cross join lateral (
    select
      radians(coalesce(requested_ride.pickup_latitude, pickup.center_lat) - candidate.last_lat) as delta_lat,
      radians(coalesce(requested_ride.pickup_longitude, pickup.center_lng) - candidate.last_lng) as delta_lng
  ) as delta
  where candidate.society_id = actor_society
    and candidate.operational_status = 'ONLINE'
    and candidate.last_seen_at >= now() - interval '90 seconds'
    and candidate.last_lat is not null
    and candidate.last_lng is not null
    and coalesce(requested_ride.pickup_latitude, pickup.center_lat) is not null
    and coalesce(requested_ride.pickup_longitude, pickup.center_lng) is not null
    and driver.role = 'DRIVER'
    and driver.is_active = true
    and not exists (
      select 1
      from public.rides as active_ride
      where active_ride.driver_id = candidate.assigned_driver_id
        and active_ride.status in ('ACCEPTED', 'IN_PROGRESS')
    )
  order by
    2 * 6371000 * asin(sqrt(least(
      1.0,
      power(sin(delta.delta_lat / 2), 2)
        + cos(radians(candidate.last_lat))
        * cos(radians(coalesce(requested_ride.pickup_latitude, pickup.center_lat)))
        * power(sin(delta.delta_lng / 2), 2)
    ))),
    candidate.assigned_driver_id,
    candidate.id
  limit 1;

  if nearest_driver is null then
    raise exception 'No online driver with a recent GPS location is available';
  end if;
  if nearest_driver is distinct from (select auth.uid()) then
    raise exception 'This request is reserved for the nearest available driver';
  end if;

  update public.rides as r
  set driver_id = (select auth.uid()), vehicle_id = p_vehicle_id, status = 'ACCEPTED'
  where r.id = requested_ride.id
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

grant execute on function public.accept_ride(uuid, uuid) to authenticated;
