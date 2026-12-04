-- Dealer inventory availability state. Apply before deploying code that references this column.
ALTER TABLE public.cars
  ADD COLUMN IF NOT EXISTS inventory_status text DEFAULT 'available';

ALTER TABLE public.cars
  ALTER COLUMN inventory_status SET DEFAULT 'available';

ALTER TABLE public.cars
  ADD CONSTRAINT cars_inventory_status_check
  CHECK (inventory_status IS NULL OR inventory_status IN ('available', 'reserved', 'sold'));

-- Preserve the existing sold state for listings created before this column existed.
UPDATE public.cars
SET inventory_status = 'sold'
WHERE sold_at IS NOT NULL AND inventory_status IS DISTINCT FROM 'sold';

CREATE INDEX IF NOT EXISTS idx_cars_inventory_status
  ON public.cars (inventory_status)
  WHERE inventory_status = 'available';

-- Update every existing overload without losing production filters or sort order.
DO $migration$
DECLARE
  fn record;
  definition text;
BEGIN
  FOR fn IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('cars_for_sale', 'nearby_swap_cars')
  LOOP
    definition := pg_get_functiondef(fn.oid);

    IF fn.proname = 'cars_for_sale' THEN
      definition := replace(
        definition,
        'where c.for_sale = true',
        E'where c.for_sale = true\n    and (c.inventory_status is null or c.inventory_status = ''available'')'
      );
    ELSE
      definition := replace(
        definition,
        'where c.for_swap = true',
        E'where c.for_swap = true\n    and (c.inventory_status is null or c.inventory_status = ''available'')'
      );
    END IF;

    IF definition NOT LIKE '%c.inventory_status%' THEN
      RAISE EXCEPTION 'Could not add inventory status filter to % overload', fn.proname;
    END IF;

    EXECUTE definition;
  END LOOP;
END;
$migration$;
