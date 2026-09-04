-- Canonical comparable items. Deliberately small — ~15 rows covers most orders.
create table skus (
  id          serial primary key,
  name        text not null,        -- 'Pint — draught lager'
  category    text not null,        -- beer | wine | spirit | cocktail | soft
  unit        text not null         -- 'pint' | '175ml' | '25ml single'
);

create table venues (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  location    geography(point, 4326) not null,   -- PostGIS, not two floats
  address     text,
  category    text,                              -- pub | cocktail | wine | club
  hours       jsonb,
  osm_id      text unique,                       -- provenance if seeded from OSM
  created_at  timestamptz default now()
);
create index venues_location_idx on venues using gist (location);

-- Every individual observation. Never overwritten — price history falls out free.
create table price_reports (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid references venues(id) on delete cascade,
  sku_id      int  references skus(id),
  price_minor int  not null,                     -- pennies. Never floats for money
  currency    char(3) not null default 'GBP',
  reported_by text,                              -- device id; anonymous for now
  observed_at timestamptz default now(),
  source      text default 'user'                -- user | seed | venue | ocr
);
create index price_reports_venue_sku_idx on price_reports (venue_id, sku_id, observed_at desc);

-- Consensus view: current price per venue per SKU, with confidence.
create materialized view current_prices as
select distinct on (venue_id, sku_id)
  venue_id, sku_id,
  percentile_cont(0.5) within group (order by price_minor)
    over (partition by venue_id, sku_id) as median_minor,
  count(*)      over (partition by venue_id, sku_id) as report_count,
  max(observed_at) over (partition by venue_id, sku_id) as last_seen
from price_reports
where observed_at > now() - interval '120 days'
order by venue_id, sku_id, observed_at desc;

-- The nearby query. Feeds both the venue list and the geofence set, so the list you
-- see is exactly what gets armed.
-- $1 = position (geography), $2 = sku_id, $3 = radius metres, $4 = price cap (minor units)
create or replace function nearby_venues(
  pos geography, sku int, radius_m int, cap_minor int
) returns table (
  id uuid, name text, metres double precision,
  median_minor numeric, report_count bigint, last_seen timestamptz
) language sql stable as $$
  select v.id, v.name,
         st_distance(v.location, pos) as metres,
         cp.median_minor, cp.report_count, cp.last_seen
  from venues v
  left join current_prices cp on cp.venue_id = v.id and cp.sku_id = sku
  where st_dwithin(v.location, pos, radius_m)
    and (cp.median_minor is null or cp.median_minor <= cap_minor)
  order by metres
  limit 18;
$$;

-- Seed SKUs — deliberately small. ~15 rows covers most of what anyone orders,
-- and every one is comparable across venues.
insert into skus (name, category, unit) values
  ('Pint — draught lager','beer','pint'),
  ('Pint — draught ale','beer','pint'),
  ('Pint — stout','beer','pint'),
  ('Bottled beer — imported','beer','bottle'),
  ('Glass — house red','wine','175ml'),
  ('Glass — house white','wine','175ml'),
  ('Bottle — house wine','wine','750ml'),
  ('Single — house spirit','spirit','25ml'),
  ('Double — house spirit','spirit','50ml'),
  ('Cocktail — house','cocktail','each'),
  ('Cocktail — signature','cocktail','each'),
  ('Soft drink — cola','soft','330ml'),
  ('Coffee — americano','soft','each'),
  ('Shot — tequila','spirit','25ml'),
  ('Half — draught lager','beer','half');
