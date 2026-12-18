-- Apply after schema.sql, marketplace.sql and dashboard.sql. No payment method starts enabled.
begin;
create schema if not exists mp_private;
revoke all on schema mp_private from public, anon, authenticated;

create table if not exists mp_private.methods (
  method text primary key check (method in ('jazzcash','easypaisa','raast')),
  enabled boolean not null default false,
  payee text,
  qr_png text,
  check (not enabled or (length(trim(coalesce(payee,''))) between 2 and 100
    and (method = 'raast' or qr_png is not null)))
);
insert into mp_private.methods (method) values ('jazzcash'),('easypaisa'),('raast') on conflict do nothing;

create table if not exists public.mp_payments (
  order_id uuid primary key references public.orders(id),
  order_number text not null unique,
  buyer_id uuid not null references auth.users(id),
  method text not null references mp_private.methods(method),
  payee text not null,
  amount numeric(14,2) not null check (amount > 0),
  payer_last4 text check (payer_last4 ~ '^[0-9]{4}$'),
  state text not null default 'pending' check (state in
    ('pending','review','paid','expired','cancelled','rejected','late','refunded')),
  claimed_reference text,
  verified_reference text,
  refund_reference text,
  refund_due boolean not null default false,
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  paid_at timestamptz,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists mp_payments_buyer on public.mp_payments(buyer_id,created_at desc);
create index if not exists mp_payments_expiry on public.mp_payments(expires_at) where state = 'pending';
create unique index if not exists mp_payments_tx on public.mp_payments(method,upper(verified_reference))
  where verified_reference is not null;
create unique index if not exists mp_payments_refund on public.mp_payments(method,upper(refund_reference))
  where refund_reference is not null;
alter table public.mp_payments enable row level security;
revoke all on public.mp_payments from public, anon, authenticated;
grant select on public.mp_payments to authenticated;
drop policy if exists "Buyer or finance views payments" on public.mp_payments;
create policy "Buyer or finance views payments" on public.mp_payments for select to authenticated
  using (buyer_id = (select auth.uid()) or (select public.has_perm('finance')));

-- Never put merchant tokens, QR images or initiation leases in a realtime payload.
create table if not exists mp_private.sessions (
  order_id uuid primary key references public.mp_payments(order_id),
  buyer_id uuid not null,
  request_key uuid not null,
  qr text,
  tracker text unique,
  lease_until timestamptz,
  lease_id uuid,
  unique (buyer_id, request_key)
);
alter table mp_private.sessions enable row level security;
alter table mp_private.methods enable row level security;
revoke all on all tables in schema mp_private from public, anon, authenticated;

create or replace function public.mp_methods() returns table(method text,enabled boolean,payee text)
language sql stable security definer set search_path='' as $$
  select m.method,m.enabled,m.payee from mp_private.methods m
  where auth.uid() is not null and (m.enabled or public.has_perm('finance'))
  order by m.method
$$;

-- Only the principals who control the store can change its payment destination.
create or replace function public.mp_set_method(p_method text,p_enabled boolean,p_payee text,p_png text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.my_role() is null or public.my_role() not in ('ceo','co_ceo') then raise exception 'Not permitted'; end if;
  if p_method not in ('jazzcash','easypaisa') or p_method is null then raise exception 'Invalid wallet'; end if;
  if p_png is not null and (length(p_png) > 800000 or p_png !~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$') then
    raise exception 'Use a smaller PNG image';
  end if;
  update mp_private.methods set enabled=p_enabled, payee=nullif(trim(p_payee),''),
    qr_png=coalesce(p_png,qr_png) where method=p_method;
  insert into public.audit_logs(actor,action,entity,details) values
    (auth.uid(),'configure_payment_method','mp_payments',jsonb_build_object('method',p_method,'enabled',p_enabled,'payee',p_payee));
end $$;

-- Hold shipments without posting delivery, commission or cancellation events.
alter table public.vendor_orders drop constraint if exists vendor_orders_status_check;
alter table public.vendor_orders add constraint vendor_orders_status_check check
  (status in ('awaiting_payment','new','accepted','processing','shipped','delivered','cancelled'));
drop trigger if exists vendor_order_after_t on public.vendor_orders;
create trigger vendor_order_after_t after update of status on public.vendor_orders
  for each row when (old.status <> 'awaiting_payment' and new.status <> 'awaiting_payment')
  execute function public.vendor_order_after();

create or replace function mp_private.guard_hold() returns trigger language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') and
     (old.status in ('awaiting_payment','cancelled') or new.status='awaiting_payment') then
    raise exception 'This shipment is locked';
  end if;
  return new;
end $$;
drop trigger if exists guard_payment_hold on public.vendor_orders;
create trigger guard_payment_hold before update on public.vendor_orders for each row execute function mp_private.guard_hold();
drop policy if exists "vendor read own orders" on public.vendor_orders;
create policy "vendor read own orders" on public.vendor_orders for select using
  (vendor_id=public.my_vendor_id() and status <> 'awaiting_payment');

-- place_order is still the source of prices, delivery, commissions and row-locked stock.
-- Its immediate sold_count increment is deferred until payment has been verified.
create or replace function public.mp_checkout(p_method text,p_payer text,p_items jsonb,p_ship jsonb,p_key uuid,p_total numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); oid uuid; ord public.orders; cfg mp_private.methods; normal text;
begin
  if uid is null or public.my_role() is distinct from 'customer' or p_key is null then raise exception 'Customer sign-in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  select order_id into oid from mp_private.sessions where buyer_id=uid and request_key=p_key;
  if found then return oid; end if;
  select * into cfg from mp_private.methods where method=p_method and enabled for share;
  if not found then raise exception 'That payment method is currently unavailable'; end if;
  if p_method <> 'raast' then
    normal := regexp_replace(coalesce(p_payer,''),'[[:space:]-]','','g');
    normal := regexp_replace(normal,'^[+]92','0');
    if normal !~ '^03[0-9]{9}$' then raise exception 'Enter a valid Pakistani wallet number'; end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100
     or (select count(distinct (x->>'id')::uuid) from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items)
     or exists (select 1 from jsonb_array_elements(p_items) x where coalesce(x->>'qty','') !~ '^[1-9][0-9]?$')
     then raise exception 'Please check your cart'; end if;
  if (select count(*) from public.mp_payments where buyer_id=uid and state in ('review','pending') and
       (state='review' or expires_at>now())) >= 3 then raise exception 'Please finish your pending payments in My orders'; end if;
  if (select count(*) from public.mp_payments where buyer_id=uid and created_at > now()-interval '15 minutes') >= 10 then
    raise exception 'Too many payment attempts. Please try again later';
  end if;
  select public.place_order(jsonb_agg(x order by x->>'id'),p_ship) into oid from jsonb_array_elements(p_items) x;
  select * into ord from public.orders where id=oid;
  if ord.total is distinct from p_total or ord.total <= 0 or round(ord.total,2)<>ord.total or ord.total::text='NaN' then
    raise exception 'Order amount has changed. Refresh your cart and check the total';
  end if;
  update public.orders set payment_method=p_method where id=oid;
  update public.vendor_orders set status='awaiting_payment' where order_id=oid;
  update public.products p set sold_count=greatest(0,p.sold_count-i.quantity)
    from public.order_items i where i.order_id=oid and i.product_id=p.id;
  insert into public.mp_payments(order_id,order_number,buyer_id,method,payee,amount,payer_last4)
    values (oid,ord.order_number,uid,p_method,cfg.payee,ord.total,right(normal,4));
  insert into mp_private.sessions(order_id,buyer_id,request_key,qr) values (oid,uid,p_key,cfg.qr_png);
  return oid;
end $$;

-- This helper is deliberately outside the API schema. Finalising and releasing
-- inventory use the same payment row lock, so retries cannot repeat either action.
create or replace function mp_private.finish(oid uuid, outcome text, reference text default null)
returns void language plpgsql security definer set search_path='' as $$
declare p public.mp_payments;
begin
  select * into p from public.mp_payments where order_id=oid for update;
  if not found or p.state not in ('pending','review') then return; end if;
  if outcome='paid' and reference is not null then
    if not exists (select 1 from public.orders where id=oid and total=p.amount and payment_status='pending' and status='placed')
       or exists (select 1 from public.vendor_orders where order_id=oid and status<>'awaiting_payment') then
      raise exception 'Order requires reconciliation';
    end if;
    update public.mp_payments set state='paid',paid_at=now(),verified_reference=reference,updated_at=now() where order_id=oid;
    update public.orders set payment_status='paid' where id=oid;
    update public.vendor_orders set status='new' where order_id=oid;
    update public.products pr set sold_count=coalesce(pr.sold_count,0)+i.quantity
      from public.order_items i where i.order_id=oid and i.product_id=pr.id;
  elsif outcome in ('cancelled','expired','rejected') then
    update public.mp_payments set state=outcome,updated_at=now() where order_id=oid;
    update public.orders set payment_status='failed',status='cancelled' where id=oid;
    update public.vendor_orders set status='cancelled' where order_id=oid and status='awaiting_payment';
    update public.products pr set stock=pr.stock+i.quantity
      from public.order_items i where i.order_id=oid and i.product_id=pr.id;
  else raise exception 'Invalid payment outcome'; end if;
  update mp_private.sessions set qr=null where order_id=oid;
  insert into public.audit_logs(actor,action,entity,details) values
    (auth.uid(),'payment_'||outcome,'mp_payments',jsonb_build_object('order_id',oid,'amount',p.amount));
end $$;

create or replace function public.mp_payment_status(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.mp_payments; img text;
begin
  select * into p from public.mp_payments where order_id=p_id and buyer_id=auth.uid() for update;
  if not found then raise exception 'Payment unavailable'; end if;
  if p.state='pending' and p.expires_at <= now() then
    perform mp_private.finish(p_id,'expired');
    p.state:='expired';
  end if;
  if p.state='pending' then select qr into img from mp_private.sessions where order_id=p_id; end if;
  return to_jsonb(p) || jsonb_build_object('qr',img,'server_time',now());
end $$;

create or replace function public.mp_buyer_action(p_id uuid,p_action text,p_reference text default null) returns void
language plpgsql security definer set search_path='' as $$
declare p public.mp_payments; ref text:=upper(trim(coalesce(p_reference,'')));
begin
  select * into p from public.mp_payments where order_id=p_id and buyer_id=auth.uid() for update;
  if not found then raise exception 'Payment unavailable'; end if;
  if p_action='cancel' and p.state='pending' then
    perform mp_private.finish(p_id,'cancelled');
  elsif p_action='submit' and p.method<>'raast' and p.state='pending' and p.expires_at>now() then
    if ref !~ '^[A-Z0-9-]{6,64}$' then raise exception 'Enter your transaction ID'; end if;
    update public.mp_payments set state='review',claimed_reference=ref,updated_at=now() where order_id=p_id;
    update mp_private.sessions set qr=null where order_id=p_id;
  else raise exception 'This payment can no longer be changed. Check My orders'; end if;
end $$;

-- Manual review requires the actual reference from the merchant statement.
-- Refunds are records of transfers already made outside this application.
create or replace function public.mp_finance_action(p_id uuid,p_action text,p_reference text,p_received numeric) returns void
language plpgsql security definer set search_path='' as $$
declare p public.mp_payments; ref text:=upper(trim(coalesce(p_reference,'')));
begin
  if not public.has_perm('finance') or auth.uid() is null then raise exception 'Finance access required'; end if;
  select * into p from public.mp_payments where order_id=p_id for update;
  if not found or p.buyer_id=auth.uid() then raise exception 'Payment unavailable'; end if;
  if p_action='refund' and (p.state='late' or (p.state='paid' and exists
      (select 1 from public.orders where id=p_id and status='cancelled'))) then
    if ref !~ '^[A-Z0-9-]{6,64}$' then raise exception 'Enter the completed refund reference'; end if;
    update public.mp_payments set state='refunded',refund_reference=ref,refund_due=false,updated_at=now() where order_id=p_id;
    update public.orders set payment_status='refunded' where id=p_id;
    insert into public.audit_logs(actor,action,entity,details) values
      (auth.uid(),'refund_recorded','mp_payments',jsonb_build_object('order_id',p_id));
  elsif p.method<>'raast' and p.state='review' and p_action='approve' and ref=p.claimed_reference and p_received=p.amount then
    perform mp_private.finish(p_id,'paid',ref);
  elsif p.method<>'raast' and p.state='review' and p_action='reject' then
    perform mp_private.finish(p_id,'rejected');
  else raise exception 'Check the payment status and merchant reference'; end if;
  update public.mp_payments set reviewed_by=auth.uid(),reviewed_at=now() where order_id=p_id;
end $$;

-- This API is used by the two Edge Functions only. The explicit role check
-- survives the broad legacy grants in dashboard.sql if that file is re-run.
create or replace function public.mp_gateway(p_action text,p_id uuid default null,p_buyer uuid default null,
  p_tracker text default null,p_lease uuid default null,p_qr text default null,p_expires timestamptz default null,
  p_minor bigint default null,p_currency text default null,p_transaction text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.mp_payments; s mp_private.sessions; lease uuid; result jsonb;
begin
  if current_setting('role',true) is distinct from 'service_role' then raise exception 'Server only'; end if;
  if p_action='lookup' then
    select order_id into p_id from mp_private.sessions where tracker=p_tracker;
  end if;
  select * into p from public.mp_payments where order_id=p_id and method='raast' for update;
  if not found then return null; end if;
  select * into strict s from mp_private.sessions where order_id=p_id for update;
  result:=jsonb_build_object('order',p_id,'minor',round(p.amount*100)::bigint,
    'tracker',s.tracker,'state',p.state,'expires',p.expires_at);
  if p_action='lookup' then return result; end if;
  if p_action='poll' then
    if p_buyer is distinct from p.buyer_id then return null; end if;
    if p.state<>'pending' or s.lease_until>now() then return result || '{"wait":true}'::jsonb; end if;
    if s.tracker is null and p.expires_at <= now() then
      perform mp_private.finish(p_id,'expired');
      return result || '{"wait":true}'::jsonb;
    end if;
    lease:=gen_random_uuid();
    update mp_private.sessions set lease_id=lease,lease_until=now()+
      case when s.tracker is null then interval '45 seconds' else interval '4 seconds' end where order_id=p_id;
    return result || jsonb_build_object('lease',lease);
  end if;
  if p_action='attach' then
    if p.state<>'pending' or p.expires_at<=now() or s.tracker is not null or p_lease is null or p_lease is distinct from s.lease_id
      or coalesce(p_tracker,'') !~ '^track_[A-Za-z0-9_-]{10,100}$' or coalesce(length(p_qr),0) not between 20 and 2800
      or p_expires is null or p_expires<=now() or p_expires>now()+interval '11 minutes' then
      raise exception 'Invalid or stale QR session';
    end if;
    update mp_private.sessions set tracker=p_tracker,qr=p_qr,lease_until=null where order_id=p_id;
    update public.mp_payments set expires_at=p_expires,updated_at=now() where order_id=p_id;
    return '{}'::jsonb;
  end if;
  if p_action='abort' and p_lease is not null and p_lease=s.lease_id and s.tracker is null then
    perform mp_private.finish(p_id,'cancelled');
    return '{}'::jsonb;
  end if;
  if p_action is distinct from 'confirm' or p_tracker is null or p_tracker is distinct from s.tracker
    or p_minor is distinct from round(p.amount*100)::bigint or p_currency is distinct from 'PKR'
    or coalesce(length(p_transaction),0) not between 4 and 150 then raise exception 'Payment mismatch'; end if;
  if p.state in ('paid','refunded','late') then return result; end if;
  if p.state='pending' and p.expires_at>now() then
    perform mp_private.finish(p_id,'paid',p_transaction);
  else
    if p.state='pending' then perform mp_private.finish(p_id,'expired'); end if;
    -- Stock may already be sold to somebody else. Never silently ship a late payment.
    update public.mp_payments set state='late',verified_reference=p_transaction,refund_due=true,paid_at=now(),updated_at=now() where order_id=p_id;
    update public.orders set payment_status='paid' where id=p_id;
    insert into public.audit_logs(action,entity,details) values
      ('late_payment','mp_payments',jsonb_build_object('order_id',p_id));
  end if;
  return '{}'::jsonb;
end $$;

create or replace function mp_private.mark_refund_due() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.mp_payments set refund_due=true,updated_at=now() where order_id=new.id and state='paid';
  return new;
end $$;
drop trigger if exists check_refund_due on public.orders;
create trigger check_refund_due after update of status on public.orders for each row
  when (new.status='cancelled' and old.status<>'cancelled' and new.payment_status='paid')
  execute function mp_private.mark_refund_due();

-- Keep the existing management bell and add a Finance-only review counter.
create or replace function public.pending_counts() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'messages', case when public.has_perm('messages') then (select count(*) from public.contact_messages where status='new') end,
    'applications', case when public.has_perm('mp_applications') then (select count(*) from public.vendor_applications where status='under_review') end,
    'products', case when public.has_perm('mp_products') then (select count(*) from public.products where status='pending_review') end,
    'orders', case when public.has_perm('mp_orders') then (select count(*) from public.vendor_orders where status='new') end,
    'payments', case when public.has_perm('finance') then (select count(*) from public.mp_payments where state='review' or refund_due) end)
$$;

create or replace function mp_private.expire_holds() returns void
language plpgsql security definer set search_path='' as $$
declare oid uuid;
begin
  for oid in select order_id from public.mp_payments where state='pending' and expires_at<=now()
      order by expires_at limit 250 for update skip locked loop
    perform mp_private.finish(oid,'expired');
  end loop;
end $$;
revoke execute on all functions in schema mp_private from public, anon, authenticated;

revoke execute on function public.mp_gateway(text,uuid,uuid,text,uuid,text,timestamptz,bigint,text,text) from public,anon,authenticated;
grant execute on function public.mp_gateway(text,uuid,uuid,text,uuid,text,timestamptz,bigint,text,text) to service_role;
revoke execute on function public.mp_methods(),public.mp_set_method(text,boolean,text,text),
  public.mp_checkout(text,text,jsonb,jsonb,uuid,numeric),public.mp_payment_status(uuid),
  public.mp_buyer_action(uuid,text,text),public.mp_finance_action(uuid,text,text,numeric) from public,anon;
grant execute on function public.mp_methods(),public.mp_set_method(text,boolean,text,text),
  public.mp_checkout(text,text,jsonb,jsonb,uuid,numeric),public.mp_payment_status(uuid),
  public.mp_buyer_action(uuid,text,text),public.mp_finance_action(uuid,text,text,numeric) to authenticated;

do $$
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('marketplace-expire-holds','* * * * *','select mp_private.expire_holds()');
  else
    raise notice 'Schedule select mp_private.expire_holds() each minute on this PostgreSQL instance';
  end if;
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists
      (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mp_payments') then
    alter publication supabase_realtime add table public.mp_payments;
  end if;
end $$;
commit;
