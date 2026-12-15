update public.zones as z
set
  center_lat = 23.8189265,
  center_lng = 90.4368229
from public.societies as s
where z.society_id = s.id
  and s.name = 'Dhaka City Service Area'
  and z.name_en = 'Bashundhara R/A'
  and z.zone_type = 'AREA';
