alter table public.routes drop constraint if exists routes_check;
alter table public.rides drop constraint if exists rides_check;

insert into public.routes (
  society_id,
  origin_zone_id,
  destination_zone_id,
  fixed_fare_bdt,
  is_active
)
select
  zone.society_id,
  zone.id,
  zone.id,
  30,
  true
from public.zones as zone
where zone.society_id = '10000000-0000-4000-8000-000000000001'
  and zone.zone_type = 'AREA'
  and zone.is_active = true
  and zone.name_en in ('Bashundhara R/A', 'Dhaka University', 'Niketan')
  and not exists (
    select 1
    from public.routes as existing
    where existing.society_id = zone.society_id
      and existing.origin_zone_id = zone.id
      and existing.destination_zone_id = zone.id
  );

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

  if new.pickup_zone_id = new.dropoff_zone_id then
    if coalesce((select auth.role()), '') <> 'service_role' then
      raise exception 'Same-area rides must be booked through the application server';
    end if;
  else
    new.fixed_fare_bdt := approved_route.fixed_fare_bdt;
  end if;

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

create or replace function public.request_demo_ride_with_places_service(
  p_passenger_id uuid,
  p_pickup_zone_id uuid,
  p_dropoff_zone_id uuid,
  p_payment_method text,
  p_pickup_latitude double precision,
  p_pickup_longitude double precision,
  p_pickup_place_label text,
  p_dropoff_latitude double precision,
  p_dropoff_longitude double precision,
  p_dropoff_place_label text,
  p_road_distance_meters double precision
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_profile public.profiles;
  pickup_zone public.zones;
  dropoff_zone public.zones;
  approved_route public.routes;
  created_ride public.rides;
  created_payment public.ride_payments;
  trip_fare numeric(8, 2);
  endpoint_distance_meters double precision;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Ride booking must be submitted through the application server';
  end if;
  if p_passenger_id is null then
    raise exception 'An authenticated passenger is required';
  end if;
  if p_payment_method is null or p_payment_method not in ('BKASH', 'NAGAD', 'ROCKET', 'CARD') then
    raise exception 'Select a supported demo payment method';
  end if;
  if p_pickup_zone_id is null or p_dropoff_zone_id is null then
    raise exception 'Choose valid pickup and destination areas';
  end if;

  select * into actor_profile
  from public.profiles
  where id = p_passenger_id and is_active = true
  for update;
  if actor_profile.id is null or actor_profile.role <> 'PASSENGER' then
    raise exception 'An active passenger profile is required';
  end if;

  if exists (
    select 1
    from public.rides
    where passenger_id = p_passenger_id
      and status in ('REQUESTED', 'ACCEPTED', 'IN_PROGRESS')
  ) then
    raise exception 'An active ride already exists for this passenger';
  end if;

  select * into pickup_zone
  from public.zones
  where id = p_pickup_zone_id
    and society_id = actor_profile.society_id
    and zone_type = 'AREA'
    and is_active = true;
  select * into dropoff_zone
  from public.zones
  where id = p_dropoff_zone_id
    and society_id = actor_profile.society_id
    and zone_type = 'AREA'
    and is_active = true;
  if pickup_zone.id is null or dropoff_zone.id is null then
    raise exception 'Pickup and destination areas are not active in this community';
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

  if p_pickup_zone_id = p_dropoff_zone_id then
    if p_pickup_latitude is null
      or p_pickup_longitude is null
      or p_dropoff_latitude is null
      or p_dropoff_longitude is null
      or p_road_distance_meters is null
      or p_road_distance_meters <= 0
      or p_road_distance_meters > 100000 then
      raise exception 'Two exact points and a valid road distance are required for an in-area ride';
    end if;

    if p_pickup_latitude not between -90 and 90
      or p_dropoff_latitude not between -90 and 90
      or p_pickup_longitude not between -180 and 180
      or p_dropoff_longitude not between -180 and 180 then
      raise exception 'Pickup and destination coordinates are invalid';
    end if;

    endpoint_distance_meters := 6371000 * 2 * asin(sqrt(
      power(sin(radians(p_dropoff_latitude - p_pickup_latitude) / 2), 2)
      + cos(radians(p_pickup_latitude))
        * cos(radians(p_dropoff_latitude))
        * power(sin(radians(p_dropoff_longitude - p_pickup_longitude) / 2), 2)
    ));
    if endpoint_distance_meters < 50 then
      raise exception 'Choose two different pickup and destination points';
    end if;

    if 6371000 * 2 * asin(sqrt(
      power(sin(radians(p_pickup_latitude - pickup_zone.center_lat) / 2), 2)
      + cos(radians(pickup_zone.center_lat))
        * cos(radians(p_pickup_latitude))
        * power(sin(radians(p_pickup_longitude - pickup_zone.center_lng) / 2), 2)
    )) > 2500
      or 6371000 * 2 * asin(sqrt(
        power(sin(radians(p_dropoff_latitude - dropoff_zone.center_lat) / 2), 2)
        + cos(radians(dropoff_zone.center_lat))
          * cos(radians(p_dropoff_latitude))
          * power(sin(radians(p_dropoff_longitude - dropoff_zone.center_lng) / 2), 2)
      )) > 2500 then
      raise exception 'Pickup and destination must be inside the selected service area';
    end if;

    trip_fare := greatest(
      30::numeric,
      ceil((30 + 18 * (p_road_distance_meters / 1000.0)) / 5.0) * 5
    )::numeric(8, 2);
  else
    trip_fare := approved_route.fixed_fare_bdt;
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
    p_passenger_id,
    approved_route.id,
    approved_route.origin_zone_id,
    approved_route.destination_zone_id,
    p_pickup_latitude,
    p_pickup_longitude,
    p_pickup_place_label,
    p_dropoff_latitude,
    p_dropoff_longitude,
    p_dropoff_place_label,
    trip_fare,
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
    p_passenger_id,
    p_payment_method,
    created_ride.fixed_fare_bdt
  )
  returning * into created_payment;

  insert into public.audit_logs (society_id, actor_id, action, entity_type, entity_id, details)
  values (
    actor_profile.society_id,
    p_passenger_id,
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

revoke all on function public.request_demo_ride_with_places_service(
  uuid, uuid, uuid, text, double precision, double precision, text, double precision, double precision, text, double precision
) from public, anon, authenticated;
grant execute on function public.request_demo_ride_with_places_service(
  uuid, uuid, uuid, text, double precision, double precision, text, double precision, double precision, text, double precision
) to service_role;
