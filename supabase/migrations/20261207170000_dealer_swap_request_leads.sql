-- Swap requests reach the dealer's leads board; likes stay anonymous interest.
--
-- Before this, a swap request ('maybe' swipe + trade details form) saved only the swipe:
-- the trigger handled 'right' only and the details text was dropped in the client.
-- Meanwhile a plain like created a lead with the customer's name.
--
-- Apply before deploying code that reads dealer_leads.kind / request_details.

-- ── Lead kind + request details ─────────────────────────────────────────
alter table public.dealer_leads
  add column if not exists kind text not null default 'manual',
  add column if not exists request_details text;

alter table public.dealer_leads drop constraint if exists dealer_leads_kind_check;
alter table public.dealer_leads
  add constraint dealer_leads_kind_check check (kind in ('manual', 'interest', 'swap_request'));

alter table public.dealer_leads drop constraint if exists dealer_leads_request_details_len;
alter table public.dealer_leads
  add constraint dealer_leads_request_details_len check (request_details is null or char_length(request_details) <= 2000);

-- Existing automatic leads came from likes: mark them as interest and drop the name.
update public.dealer_leads
set kind = 'interest',
    name = 'לקוח אנונימי'
where customer_user_id is not null
  and source = 'switchapp'
  and kind = 'manual';

-- Dealers must not be able to see who liked their car. Row access stays as before
-- (dealer_id = auth.uid()); only the customer_user_id column is hidden from them.
-- Column grants only work once the table-wide SELECT grant is gone.
revoke select on table public.dealer_leads from authenticated;
grant select (id, dealer_id, name, phone, car_id, car_label, source, status, assignee,
              follow_up_on, notes, kind, request_details, created_at, updated_at)
  on public.dealer_leads to authenticated;
-- Dealers create manual leads only; automatic leads are written by the functions below.
revoke insert on table public.dealer_leads from authenticated;
grant insert (dealer_id, name, phone, car_id, car_label, source, status, assignee, follow_up_on, notes)
  on public.dealer_leads to authenticated;
revoke update on table public.dealer_leads from authenticated;
grant update (name, phone, car_id, car_label, source, status, assignee, follow_up_on, notes)
  on public.dealer_leads to authenticated;

-- ── Like -> anonymous interest ──────────────────────────────────────────
-- Same trigger as before, but the lead carries no name. customer_user_id is kept
-- (hidden from the dealer) so a later swap request from the same customer upgrades
-- this row instead of adding a second one.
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
    insert into public.dealer_leads (dealer_id, name, car_id, car_label, source, kind, customer_user_id)
    select new.to_user_id,
           'לקוח אנונימי',
           new.car_id,
           trim(concat_ws(' ', c.make, c.model, c.year::text)),
           'switchapp',
           'interest',
           new.from_user_id
    from public.users dealer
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

-- ── Swap request -> named lead with the request details ─────────────────
-- Called by the client right after its 'maybe' swipe was inserted. The dealer is the
-- car's owner as stored in cars (never taken from the client), and the caller must
-- already have a 'maybe' swipe on that car, so the swipe RLS (daily cap, roles) has
-- already been applied. Sold cars are skipped. Returns true when a lead was written.
create or replace function public.submit_swap_request(p_car_id uuid, p_details text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_dealer uuid;
  v_label text;
  v_name text;
  v_details text := nullif(left(trim(coalesce(p_details, '')), 2000), '');
begin
  if me is null or p_car_id is null then
    return false;
  end if;

  select c.user_id, trim(concat_ws(' ', c.make, c.model, c.year::text))
    into v_dealer, v_label
  from public.cars c
  join public.users d on d.id = c.user_id and d.role in ('dealer', 'importer')
  where c.id = p_car_id
    and c.sold_at is null
    and c.inventory_status is distinct from 'sold';

  if v_dealer is null or v_dealer = me then
    return false;
  end if;

  if not exists (
    select 1 from public.swipes s
    where s.from_user_id = me
      and s.car_id = p_car_id
      and s.to_user_id = v_dealer
      and s.direction = 'maybe'
  ) then
    return false;
  end if;

  select coalesce(nullif(trim(u.name), ''), 'לקוח מ-SwitchApp') into v_name
  from public.users u where u.id = me;

  insert into public.dealer_leads
    (dealer_id, name, car_id, car_label, source, kind, request_details, customer_user_id)
  values
    (v_dealer, coalesce(v_name, 'לקוח מ-SwitchApp'), p_car_id, v_label, 'switchapp', 'swap_request', v_details, me)
  on conflict (dealer_id, customer_user_id, car_id) where customer_user_id is not null
  do update set
    kind = 'swap_request',
    name = excluded.name,
    request_details = coalesce(excluded.request_details, dealer_leads.request_details),
    -- A new request on a closed lead puts it back in front of the dealer.
    status = case when dealer_leads.status in ('won', 'lost') then 'new' else dealer_leads.status end;

  return true;
end;
$$;

revoke all on function public.submit_swap_request(uuid, text) from public, anon;
grant execute on function public.submit_swap_request(uuid, text) to authenticated;

-- ── Backfill: swap requests from the last 30 days ───────────────────────
-- Their details were never stored, so these leads carry a name and car only.
insert into public.dealer_leads (dealer_id, name, car_id, car_label, source, kind, customer_user_id, created_at)
select distinct on (s.to_user_id, s.from_user_id, s.car_id)
       s.to_user_id,
       coalesce(nullif(trim(customer.name), ''), 'לקוח מ-SwitchApp'),
       s.car_id,
       trim(concat_ws(' ', c.make, c.model, c.year::text)),
       'switchapp',
       'swap_request',
       s.from_user_id,
       s.created_at
from public.swipes s
join public.users dealer on dealer.id = s.to_user_id and dealer.role in ('dealer', 'importer')
join public.users customer on customer.id = s.from_user_id
left join public.cars c on c.id = s.car_id
where s.direction = 'maybe'
  and s.created_at > now() - interval '30 days'
order by s.to_user_id, s.from_user_id, s.car_id, s.created_at desc
on conflict (dealer_id, customer_user_id, car_id) where customer_user_id is not null
do update set kind = 'swap_request', name = excluded.name;
