begin;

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
on conflict (id) do update set
  name = excluded.name,
  tenant_type = excluded.tenant_type,
  zone_color_code = excluded.zone_color_code,
  center_lat = excluded.center_lat,
  center_lng = excluded.center_lng,
  svg_layout_config = excluded.svg_layout_config,
  is_active = excluded.is_active;

update public.zones
set is_active = false
where society_id = '10000000-0000-4000-8000-000000000001'
  and name_en in ('Block A', 'Block B', 'Block C', 'Block D', 'Block E', 'Block F', 'Main Gate', 'Club House');

update public.routes
set is_active = false
where society_id = '10000000-0000-4000-8000-000000000001'
  and (
    origin_zone_id in (
      select id
      from public.zones
      where society_id = '10000000-0000-4000-8000-000000000001'
        and name_en in ('Block A', 'Block B', 'Block C', 'Block D', 'Block E', 'Block F', 'Main Gate', 'Club House')
    )
    or destination_zone_id in (
      select id
      from public.zones
      where society_id = '10000000-0000-4000-8000-000000000001'
        and name_en in ('Block A', 'Block B', 'Block C', 'Block D', 'Block E', 'Block F', 'Main Gate', 'Club House')
    )
  );

insert into public.zones (
  id,
  society_id,
  name_en,
  name_bn,
  zone_type,
  center_lat,
  center_lng,
  svg_grid_x,
  svg_grid_y,
  is_active
)
values
  ('21000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Uttara', null, 'AREA', 23.8729, 90.3985, 0, 0, true),
  ('21000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Airport', null, 'AREA', 23.851, 90.408, 1, 0, true),
  ('21000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Mirpur 1', null, 'AREA', 23.7945, 90.3537, 2, 0, true),
  ('21000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Mirpur 10', null, 'AREA', 23.8066, 90.3686, 3, 0, true),
  ('21000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Pallabi', null, 'AREA', 23.824, 90.365, 4, 0, true),
  ('21000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'Mohammadpur', null, 'AREA', 23.761, 90.359, 5, 0, true),
  ('21000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'Agargaon', null, 'AREA', 23.777, 90.379, 0, 1, true),
  ('21000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', 'Dhanmondi', null, 'AREA', 23.746, 90.376, 1, 1, true),
  ('21000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', 'Lalmatia', null, 'AREA', 23.756, 90.369, 2, 1, true),
  ('21000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000001', 'Farmgate', null, 'AREA', 23.757, 90.389, 3, 1, true),
  ('21000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001', 'Tejgaon', null, 'AREA', 23.763, 90.402, 4, 1, true),
  ('21000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000001', 'Banani', null, 'AREA', 23.794, 90.405, 5, 1, true),
  ('21000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000001', 'Gulshan 1', null, 'AREA', 23.7806, 90.416, 0, 2, true),
  ('21000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000001', 'Gulshan 2', null, 'AREA', 23.7939, 90.415, 1, 2, true),
  ('21000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000001', 'Niketan', 'নিকেতন', 'AREA', 23.77485, 90.41017, 2, 2, true),
  ('21000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000001', 'Bashundhara R/A', 'বসুন্ধরা আবাসিক এলাকা', 'AREA', 23.8189265, 90.4368229, 3, 2, true),
  ('21000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000001', 'Baridhara', null, 'AREA', 23.802, 90.423, 4, 2, true),
  ('21000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000001', 'Badda', null, 'AREA', 23.7806, 90.426, 5, 2, true),
  ('21000000-0000-4000-8000-000000000019', '10000000-0000-4000-8000-000000000001', 'Rampura', null, 'AREA', 23.762, 90.42, 0, 3, true),
  ('21000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000001', 'Khilgaon', null, 'AREA', 23.751, 90.426, 1, 3, true),
  ('21000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000001', 'Basabo', null, 'AREA', 23.74, 90.431, 2, 3, true),
  ('21000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000001', 'Shahbag', null, 'AREA', 23.738, 90.395, 3, 3, true),
  ('21000000-0000-4000-8000-000000000023', '10000000-0000-4000-8000-000000000001', 'Paltan', null, 'AREA', 23.732, 90.412, 4, 3, true),
  ('21000000-0000-4000-8000-000000000024', '10000000-0000-4000-8000-000000000001', 'Motijheel', null, 'AREA', 23.733, 90.417, 5, 3, true),
  ('21000000-0000-4000-8000-000000000025', '10000000-0000-4000-8000-000000000001', 'Old Dhaka', null, 'AREA', 23.711, 90.407, 0, 4, true),
  ('21000000-0000-4000-8000-000000000026', '10000000-0000-4000-8000-000000000001', 'Lalbagh', null, 'AREA', 23.718, 90.39, 1, 4, true),
  ('21000000-0000-4000-8000-000000000027', '10000000-0000-4000-8000-000000000001', 'Wari', null, 'AREA', 23.718, 90.414, 2, 4, true),
  ('21000000-0000-4000-8000-000000000028', '10000000-0000-4000-8000-000000000001', 'Kamalapur', null, 'AREA', 23.732, 90.427, 3, 4, true),
  ('21000000-0000-4000-8000-000000000029', '10000000-0000-4000-8000-000000000001', 'Jatrabari', null, 'AREA', 23.71, 90.435, 4, 4, true)
on conflict (society_id, name_en) do update set
  name_bn = excluded.name_bn,
  zone_type = excluded.zone_type,
  center_lat = excluded.center_lat,
  center_lng = excluded.center_lng,
  svg_grid_x = excluded.svg_grid_x,
  svg_grid_y = excluded.svg_grid_y,
  is_active = excluded.is_active;

update public.zones
set is_active = false
where society_id = '10000000-0000-4000-8000-000000000001'
  and zone_type = 'AREA'
  and name_en not in ('Bashundhara R/A', 'Dhaka University', 'Niketan');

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

insert into public.zones (
  society_id, name_en, name_bn, zone_type, center_lat, center_lng, is_active
)
values (
  '10000000-0000-4000-8000-000000000001',
  'Dhaka University',
  'ঢাকা বিশ্ববিদ্যালয়',
  'AREA',
  23.7348,
  90.3926,
  true
)
on conflict (society_id, name_en) do update set
  name_bn = excluded.name_bn,
  zone_type = excluded.zone_type,
  center_lat = excluded.center_lat,
  center_lng = excluded.center_lng,
  is_active = true;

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
  society_id,
  origin_zone_id,
  destination_zone_id,
  fixed_fare_bdt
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

commit;
