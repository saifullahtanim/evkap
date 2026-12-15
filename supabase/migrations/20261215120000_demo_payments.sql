create table public.ride_payments (
  id uuid primary key default gen_random_uuid(),
  society_id uuid not null references public.societies(id) on delete cascade,
  ride_id uuid not null unique,
  payer_id uuid not null,
  payment_method text not null check (payment_method in ('BKASH', 'NAGAD', 'ROCKET', 'CARD')),
  status text not null default 'SIMULATED_COMPLETED'
    check (status = 'SIMULATED_COMPLETED'),
  amount_bdt numeric(8, 2) not null check (amount_bdt >= 0),
  simulated boolean not null default true check (simulated = true),
  money_transferred boolean not null default false check (money_transferred = false),
  created_at timestamptz not null default now(),
  foreign key (ride_id, society_id) references public.rides(id, society_id) on delete cascade,
  foreign key (payer_id, society_id) references public.profiles(id, society_id)
);

create index ride_payments_society_created_idx
  on public.ride_payments(society_id, created_at desc);

alter table public.ride_payments enable row level security;
revoke all on public.ride_payments from anon, authenticated;
grant all on public.ride_payments to service_role;

create or replace function public.request_demo_ride(
  p_pickup_zone_id uuid,
  p_dropoff_zone_id uuid,
  p_payment_method text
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
    fixed_fare_bdt,
    status
  )
  values (
    actor_profile.society_id,
    actor_id,
    approved_route.id,
    approved_route.origin_zone_id,
    approved_route.destination_zone_id,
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

revoke all on function public.request_demo_ride(uuid, uuid, text) from public;
grant execute on function public.request_demo_ride(uuid, uuid, text) to authenticated;
