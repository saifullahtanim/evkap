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
      radians(pickup.center_lat - candidate.last_lat) as delta_lat,
      radians(pickup.center_lng - candidate.last_lng) as delta_lng
  ) as delta
  where candidate.society_id = actor_society
    and candidate.operational_status = 'ONLINE'
    and candidate.last_seen_at >= now() - interval '90 seconds'
    and candidate.last_lat is not null
    and candidate.last_lng is not null
    and pickup.center_lat is not null
    and pickup.center_lng is not null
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
        * cos(radians(pickup.center_lat))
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
