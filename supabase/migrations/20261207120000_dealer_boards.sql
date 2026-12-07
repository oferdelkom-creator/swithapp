-- Dealer management boards (monday-style): a leads board and lot-stage fields on cars.
-- Apply before deploying code that reads public.dealer_leads or the new cars columns.

-- ── Leads board ─────────────────────────────────────────────────────────
create table if not exists public.dealer_leads (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.users (id) on delete cascade,
  name text not null,
  phone text,
  car_id uuid references public.cars (id) on delete set null,
  car_label text,
  source text not null default 'manual'
    check (source in ('manual', 'switchapp', 'website', 'whatsapp', 'phone', 'facebook', 'walk_in', 'other')),
  status text not null default 'new'
    check (status in ('new', 'in_progress', 'test_drive', 'offer', 'won', 'lost')),
  assignee text,
  follow_up_on date,
  notes text,
  customer_user_id uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists dealer_leads_dealer_created_idx
  on public.dealer_leads (dealer_id, created_at desc);

-- One automatic lead per customer and car.
create unique index if not exists dealer_leads_customer_car_uidx
  on public.dealer_leads (dealer_id, customer_user_id, car_id)
  where customer_user_id is not null;

alter table public.dealer_leads enable row level security;

drop policy if exists "Dealers manage their own leads" on public.dealer_leads;
create policy "Dealers manage their own leads" on public.dealer_leads
  for all to authenticated
  using (dealer_id = auth.uid())
  with check (dealer_id = auth.uid());

revoke all on table public.dealer_leads from anon;
grant select, insert, update, delete on table public.dealer_leads to authenticated;
grant all on table public.dealer_leads to service_role;

create or replace function public.touch_dealer_leads_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists dealer_leads_touch_updated_at on public.dealer_leads;
create trigger dealer_leads_touch_updated_at
  before update on public.dealer_leads
  for each row execute function public.touch_dealer_leads_updated_at();

-- A right swipe ("like") on a dealer's car becomes a lead on that dealer's board.
-- Phone numbers are not copied: contact details stay behind the existing match flow.
-- Any failure here is swallowed so that a swipe is never blocked by the board.
create or replace function public.dealer_lead_from_swipe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.direction <> 'right' then
    return new;
  end if;
  begin
    insert into public.dealer_leads (dealer_id, name, car_id, car_label, source, customer_user_id)
    select new.to_user_id,
           coalesce(nullif(trim(liker.name), ''), 'לקוח מ-SwitchApp'),
           new.car_id,
           trim(concat_ws(' ', c.make, c.model, c.year::text)),
           'switchapp',
           new.from_user_id
    from public.users dealer
    join public.users liker on liker.id = new.from_user_id
    left join public.cars c on c.id = new.car_id
    where dealer.id = new.to_user_id
      and dealer.role in ('dealer', 'importer')
    on conflict do nothing;
  exception when others then
    raise warning 'dealer_lead_from_swipe skipped: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.dealer_lead_from_swipe() from public, anon, authenticated;

drop trigger if exists swipes_create_dealer_lead on public.swipes;
create trigger swipes_create_dealer_lead
  after insert on public.swipes
  for each row execute function public.dealer_lead_from_swipe();

-- Backfill: likes from the last 30 days, one lead per liker and car.
insert into public.dealer_leads (dealer_id, name, car_id, car_label, source, customer_user_id, created_at)
select distinct on (s.to_user_id, s.from_user_id, s.car_id)
       s.to_user_id,
       coalesce(nullif(trim(liker.name), ''), 'לקוח מ-SwitchApp'),
       s.car_id,
       trim(concat_ws(' ', c.make, c.model, c.year::text)),
       'switchapp',
       s.from_user_id,
       s.created_at
from public.swipes s
join public.users dealer on dealer.id = s.to_user_id and dealer.role in ('dealer', 'importer')
join public.users liker on liker.id = s.from_user_id
left join public.cars c on c.id = s.car_id
where s.direction = 'right'
  and s.created_at > now() - interval '30 days'
order by s.to_user_id, s.from_user_id, s.car_id, s.created_at desc
on conflict do nothing;

-- ── Inventory board: lot stage and costs, private to the dealer ─────────
-- cars rows are publicly readable, so costs live in their own table with RLS.
-- Reserved/sold still come from cars.inventory_status; lot_stage only describes an
-- unsold car's preparation (arrived -> prep -> ready).
create table if not exists public.dealer_car_lot (
  car_id uuid primary key references public.cars (id) on delete cascade,
  dealer_id uuid not null references public.users (id) on delete cascade,
  lot_stage text not null default 'ready' check (lot_stage in ('arrived', 'prep', 'ready')),
  acquisition_cost integer check (acquisition_cost is null or acquisition_cost >= 0),
  prep_cost integer check (prep_cost is null or prep_cost >= 0),
  updated_at timestamptz not null default now()
);

alter table public.dealer_car_lot enable row level security;

drop policy if exists "Dealers manage their own lot data" on public.dealer_car_lot;
create policy "Dealers manage their own lot data" on public.dealer_car_lot
  for all to authenticated
  using (dealer_id = auth.uid())
  with check (
    dealer_id = auth.uid()
    and exists (select 1 from public.cars c where c.id = car_id and c.user_id = auth.uid())
  );

revoke all on table public.dealer_car_lot from anon;
grant select, insert, update, delete on table public.dealer_car_lot to authenticated;
grant all on table public.dealer_car_lot to service_role;
