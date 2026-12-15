create or replace function public.validate_route_via_zones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_active then
    if exists (
      select 1
      from unnest(new.via_zone_ids) as via_zone(zone_id)
      where not exists (
        select 1
        from public.zones as zone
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
  end if;

  return new;
end
$$;
