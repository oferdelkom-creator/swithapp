-- Trade (swap) requests reach the dealer's leads board with their details.
-- Until now the trade form saved a 'maybe' swipe and dropped the details. A like
-- stays an interest signal (contact_consent = false); an explicit trade request
-- is a request to be contacted (contact_consent = true) and carries the details.

alter table public.dealer_leads
  add column if not exists contact_consent boolean not null default false;

create or replace function public.submit_trade_request(p_car_id uuid, p_details text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dealer uuid;
  v_car_label text;
  v_details text := left(trim(coalesce(p_details, '')), 2000);
begin
  if v_uid is null or v_details = '' then
    return false;
  end if;

  select c.user_id, trim(concat_ws(' ', c.make, c.model, c.year::text))
    into v_dealer, v_car_label
  from public.cars c
  join public.users d on d.id = c.user_id and d.role in ('dealer', 'importer')
  where c.id = p_car_id and c.sold_at is null;

  -- Private sellers have no board; own cars make no sense.
  if v_dealer is null or v_dealer = v_uid then
    return false;
  end if;

  insert into public.dealer_leads
    (dealer_id, name, phone, car_id, car_label, source, status, notes, customer_user_id, contact_consent)
  select v_dealer,
         coalesce(nullif(trim(u.name), ''), 'לקוח מ-SwitchApp'),
         uc.phone,
         p_car_id,
         v_car_label,
         'switchapp',
         'new',
         v_details,
         v_uid,
         true
  from public.users u
  left join public.user_contacts uc on uc.user_id = u.id
  where u.id = v_uid
  on conflict (dealer_id, customer_user_id, car_id) where customer_user_id is not null
  do update set notes = excluded.notes,
                phone = coalesce(excluded.phone, public.dealer_leads.phone),
                contact_consent = true,
                status = case when public.dealer_leads.status in ('won', 'lost') then 'new' else public.dealer_leads.status end;

  return true;
end;
$$;

revoke all on function public.submit_trade_request(uuid, text) from public, anon;
grant execute on function public.submit_trade_request(uuid, text) to authenticated;
