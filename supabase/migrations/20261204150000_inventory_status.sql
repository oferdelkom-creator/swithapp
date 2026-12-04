-- Dealer inventory availability state. Apply before deploying code that references this column.
ALTER TABLE public.cars
  ADD COLUMN IF NOT EXISTS inventory_status text DEFAULT 'available';

ALTER TABLE public.cars
  ALTER COLUMN inventory_status SET DEFAULT 'available';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cars'::regclass
      AND conname = 'cars_inventory_status_check'
  ) THEN
    ALTER TABLE public.cars
      ADD CONSTRAINT cars_inventory_status_check
      CHECK (inventory_status IS NULL OR inventory_status IN ('available', 'reserved', 'sold'));
  END IF;
END
$$;

-- Preserve the existing sold state for listings created before this column existed.
UPDATE public.cars
SET inventory_status = 'sold'
WHERE sold_at IS NOT NULL AND inventory_status IS DISTINCT FROM 'sold';

CREATE INDEX IF NOT EXISTS idx_cars_inventory_status
  ON public.cars (inventory_status)
  WHERE inventory_status = 'available';

CREATE OR REPLACE FUNCTION public.nearby_swap_cars(my_lat double precision, my_lon double precision, my_id uuid, p_category vehicle_type DEFAULT NULL::vehicle_type, p_make text DEFAULT NULL::text, p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_min_year integer DEFAULT NULL::integer, p_max_year integer DEFAULT NULL::integer, p_max_distance_km double precision DEFAULT NULL::double precision, p_include_dealers boolean DEFAULT false, p_max_mileage integer DEFAULT NULL::integer, p_model text DEFAULT NULL::text)
 RETURNS TABLE(user_id uuid, name text, seller_online boolean, lat double precision, lon double precision, distance_km double precision, car_id uuid, make text, model text, year integer, mileage integer, transmission text, category vehicle_type, photo_urls text[], want_make text, want_notes text, price numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select
    u.id, u.name, (u.last_seen_at > now() - interval '2 minutes'), u.lat, u.lon,
    public.haversine_km(my_lat, my_lon, u.lat, u.lon) as distance_km,
    c.id, c.make, c.model, c.year, c.mileage, c.transmission, c.category, c.photo_urls,
    c.want_make, c.want_notes, c.price
  from public.users u
  join public.cars c on c.user_id = u.id
  where c.for_swap = true
    and (c.inventory_status is null or c.inventory_status = 'available')
    and u.id <> my_id
    and not exists (
      select 1 from public.swipes s
      where s.from_user_id = my_id and s.car_id = c.id and s.direction in ('left', 'right')
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = my_id and b.blocked_id = u.id)
         or (b.blocker_id = u.id and b.blocked_id = my_id)
    )
    and (
      case (select role from public.users where id = my_id)
        when 'private' then u.role = 'private' or (p_include_dealers and u.role in ('dealer', 'importer'))
        else u.role in ('dealer', 'importer')
      end
    )
    and (p_category is null or c.category = p_category)
    and (p_make is null or c.make = p_make)
    and (p_model is null or c.model = p_model)
    and (p_min_price is null or c.price >= p_min_price)
    and (p_max_price is null or c.price <= p_max_price)
    and (p_min_year is null or c.year >= p_min_year)
    and (p_max_year is null or c.year <= p_max_year)
    and (p_max_mileage is null or c.mileage <= p_max_mileage)
    and (
      p_max_distance_km is null
      or public.haversine_km(my_lat, my_lon, u.lat, u.lon) <= p_max_distance_km
    )
  order by
    (c.boosted_until > now()) desc nulls last,
    (c.make in (
      select c2.make from public.swipes s2
      join public.cars c2 on c2.id = s2.car_id
      where s2.from_user_id = my_id and s2.direction = 'right'
    )) desc,
    distance_km asc nulls last;
$function$


CREATE OR REPLACE FUNCTION public.cars_for_sale(my_id uuid DEFAULT NULL::uuid, p_make text DEFAULT NULL::text, p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_min_year integer DEFAULT NULL::integer, p_max_year integer DEFAULT NULL::integer, p_max_mileage integer DEFAULT NULL::integer, p_transmission text DEFAULT NULL::text, p_category vehicle_type DEFAULT NULL::vehicle_type, p_color text DEFAULT NULL::text, p_fuel_type fuel_type DEFAULT NULL::fuel_type, p_region car_region DEFAULT NULL::car_region, p_max_hand integer DEFAULT NULL::integer, p_model text DEFAULT NULL::text)
 RETURNS TABLE(user_id uuid, seller_name text, seller_role user_role, seller_online boolean, car_id uuid, make text, model text, year integer, mileage integer, transmission text, category vehicle_type, color text, photo_urls text[], price numeric, hand integer, fuel_type fuel_type, region car_region)
 LANGUAGE sql
 STABLE
AS $function$
  select
    u.id, u.name, u.role, (u.last_seen_at > now() - interval '2 minutes'),
    c.id, c.make, c.model, c.year, c.mileage, c.transmission, c.category, c.color,
    c.photo_urls, c.price, c.hand, c.fuel_type, c.region
  from public.cars c
  join public.users u on u.id = c.user_id
  where c.for_sale = true
    and (c.inventory_status is null or c.inventory_status = 'available')
    and c.is_seed = false
    and u.is_seed = false
    and (my_id is null or c.user_id <> my_id)
    and not exists (
      select 1 from public.swipes s
      where s.from_user_id = my_id and s.car_id = c.id and s.direction in ('left', 'right')
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = my_id and b.blocked_id = c.user_id)
         or (b.blocker_id = c.user_id and b.blocked_id = my_id)
    )
    and (
      my_id is null
      or (select role from public.users where id = my_id) = 'private'
      or u.role in ('dealer', 'importer')
    )
    and (p_make is null or c.make = p_make)
    and (p_model is null or c.model = p_model)
    and (p_min_price is null or c.price >= p_min_price)
    and (p_max_price is null or c.price <= p_max_price)
    and (p_min_year is null or c.year >= p_min_year)
    and (p_max_year is null or c.year <= p_max_year)
    and (p_max_mileage is null or c.mileage <= p_max_mileage)
    and (p_transmission is null or c.transmission = p_transmission)
    and (p_category is null or c.category = p_category)
    and (p_color is null or c.color = p_color)
    and (p_fuel_type is null or c.fuel_type = p_fuel_type)
    and (p_region is null or c.region = p_region)
    and (p_max_hand is null or c.hand <= p_max_hand)
  order by
    (u.role in ('dealer', 'importer')) desc,
    (c.boosted_until > now()) desc nulls last,
    (c.make in (
      select c2.make from public.swipes s2
      join public.cars c2 on c2.id = s2.car_id
      where s2.from_user_id = my_id and s2.direction = 'right'
    )) desc,
    c.created_at desc;
$function$

