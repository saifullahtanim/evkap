create table if not exists public.role_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  society_id uuid not null references public.societies(id) on delete cascade,
  requested_role text not null check (requested_role in ('DRIVER', 'COMMUNITY_ADMIN', 'SUPER_ADMIN')),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id)
);

create unique index if not exists role_applications_one_pending_per_user
  on public.role_applications(user_id)
  where status = 'PENDING';

alter table public.role_applications enable row level security;
revoke all on public.role_applications from anon, authenticated;
grant all on public.role_applications to service_role;

create or replace function public.decide_role_application(p_application_id uuid, p_decision text)
returns public.role_applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor public.profiles;
  application public.role_applications;
begin
  select * into actor
  from public.profiles
  where id = (select auth.uid()) and is_active = true;

  if actor.id is null or actor.role not in ('COMMUNITY_ADMIN', 'SUPER_ADMIN') then
    raise exception 'An active administrator profile is required';
  end if;
  if p_decision not in ('APPROVED', 'REJECTED') then
    raise exception 'Decision must be APPROVED or REJECTED';
  end if;

  select * into application
  from public.role_applications
  where id = p_application_id and status = 'PENDING'
  for update;

  if application.id is null then
    raise exception 'Pending role application was not found';
  end if;
  if application.user_id = actor.id then
    raise exception 'Administrators cannot review their own application';
  end if;
  if actor.role = 'COMMUNITY_ADMIN'
    and (application.society_id <> actor.society_id or application.requested_role <> 'DRIVER') then
    raise exception 'Community administrators may only review driver applications for their community';
  end if;

  if p_decision = 'APPROVED' then
    update public.profiles
    set role = application.requested_role,
        is_active = true,
        driver_qr_code = case
          when application.requested_role = 'DRIVER' then
            coalesce(driver_qr_code, 'EVK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)))
          else driver_qr_code
        end
    where id = application.user_id and society_id = application.society_id;
    if not found then
      raise exception 'Applicant profile could not be activated';
    end if;
  end if;

  update public.role_applications
  set status = p_decision,
      decided_at = now(),
      decided_by = actor.id
  where id = application.id
  returning * into application;

  return application;
end;
$$;

revoke all on function public.decide_role_application(uuid, text) from public;
grant execute on function public.decide_role_application(uuid, text) to authenticated;

insert into public.societies (
  id,
  name,
  tenant_type,
  zone_color_code,
  center_lat,
  center_lng,
  svg_layout_config,
  is_active
)
values (
  '10000000-0000-4000-8000-000000000001',
  'Dhaka City Service Area',
  'RESIDENTIAL',
  'GREEN',
  23.7806,
  90.403,
  '{"columns": 6, "rows": 5, "layout": "dhaka-demo-v1"}'::jsonb,
  true
)
on conflict (id) do nothing;

update public.zones
set is_active = false
where society_id = '10000000-0000-4000-8000-000000000001'
  and zone_type = 'AREA'
  and name_en not in ('Bashundhara R/A', 'Dhaka University', 'Niketan');

insert into public.zones (
  society_id, name_en, name_bn, zone_type, center_lat, center_lng, is_active
)
values
  ('10000000-0000-4000-8000-000000000001', 'Bashundhara R/A', 'বসুন্ধরা আবাসিক এলাকা', 'AREA', 23.815, 90.425, true),
  ('10000000-0000-4000-8000-000000000001', 'Dhaka University', 'ঢাকা বিশ্ববিদ্যালয়', 'AREA', 23.7348, 90.3926, true),
  ('10000000-0000-4000-8000-000000000001', 'Niketan', 'নিকেতন', 'AREA', 23.77485, 90.41017, true)
on conflict (society_id, name_en) do update set
  name_bn = excluded.name_bn,
  zone_type = excluded.zone_type,
  center_lat = excluded.center_lat,
  center_lng = excluded.center_lng,
  is_active = true;

update public.routes
set is_active = false
where society_id = '10000000-0000-4000-8000-000000000001'
  and (
    origin_zone_id in (
      select id from public.zones
      where society_id = '10000000-0000-4000-8000-000000000001' and is_active = false
    )
    or destination_zone_id in (
      select id from public.zones
      where society_id = '10000000-0000-4000-8000-000000000001' and is_active = false
    )
  );

with active_zones as (
  select id, center_lat, center_lng
  from public.zones
  where society_id = '10000000-0000-4000-8000-000000000001'
    and zone_type = 'AREA'
    and is_active = true
    and center_lat is not null
    and center_lng is not null
),
zone_pairs as (
  select
    origin.id as origin_zone_id,
    destination.id as destination_zone_id,
    6371 * 2 * asin(sqrt(
      power(sin(radians(destination.center_lat - origin.center_lat) / 2), 2)
      + cos(radians(origin.center_lat))
      * cos(radians(destination.center_lat))
      * power(sin(radians(destination.center_lng - origin.center_lng) / 2), 2)
    )) as distance_km
  from active_zones as origin
  cross join active_zones as destination
  where origin.id <> destination.id
)
insert into public.routes (
  society_id, origin_zone_id, destination_zone_id, fixed_fare_bdt
)
select
  '10000000-0000-4000-8000-000000000001',
  pairs.origin_zone_id,
  pairs.destination_zone_id,
  greatest(30, ceil((30 + 18 * pairs.distance_km) / 5.0) * 5)::numeric(8, 2)
from zone_pairs as pairs
where not exists (
  select 1
  from public.routes as existing
  where existing.society_id = '10000000-0000-4000-8000-000000000001'
    and existing.origin_zone_id = pairs.origin_zone_id
    and existing.destination_zone_id = pairs.destination_zone_id
);
