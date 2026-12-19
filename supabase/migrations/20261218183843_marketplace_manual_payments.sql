-- UOL production schema (profiles, orders, vendor_orders, products and place_order).
-- The older marketplace_schema.sql describes a different model. Do not run it here.
create schema if not exists uol_pay;
revoke all on schema uol_pay from public,anon,authenticated;
grant usage on schema uol_pay to authenticated;

create table uol_pay.accounts (
  id uuid primary key default gen_random_uuid(),
  institution text not null check(length(institution) between 2 and 50),
  holder text not null check(length(holder) between 2 and 90),
  account_no text not null,
  qr text,
  enabled boolean not null default false,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  unique(institution,account_no)
);
create table uol_pay.transfers (
  order_id uuid primary key references public.orders(id),
  buyer uuid not null references auth.users(id),
  request_id uuid not null,
  destination uuid not null references uol_pay.accounts(id),
  order_number text not null,
  amount numeric(14,2) not null check(amount>0),
  recipient text not null, institution text not null, account_no text not null, qr text,
  sender text not null, bank text not null, last4 text not null check(last4 ~ '^[0-9]{4}$'),
  state text not null default 'pending' check(state in ('pending','review','correction','paid','expired','cancelled')),
  claimed_ref text, proof text, reason text,
  verified_ref text unique, reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  revision integer not null default 1,
  expires_at timestamptz not null default now()+interval '10 minutes',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(buyer,request_id)
);
create index transfers_expiry on uol_pay.transfers(expires_at) where state='pending';
create index transfers_queue on uol_pay.transfers(state,updated_at desc);
create index transfers_account on uol_pay.transfers(destination);
create index transfers_reviewer on uol_pay.transfers(reviewed_by);
create table uol_pay.history (
  id bigint generated always as identity primary key,
  order_id uuid not null references uol_pay.transfers(order_id),
  revision integer not null, action text not null, actor uuid references auth.users(id),
  reason text, proof text, reference text, created_at timestamptz not null default now(),
  unique(order_id,revision)
);
create index history_actor on uol_pay.history(actor);
alter table uol_pay.accounts enable row level security;
alter table uol_pay.transfers enable row level security;
alter table uol_pay.history enable row level security;
revoke all on all tables in schema uol_pay from public,anon,authenticated;
revoke all on all sequences in schema uol_pay from public,anon,authenticated;

create function uol_pay.reviewer() returns boolean language sql stable security invoker set search_path='' as $$
  select auth.uid() is not null and coalesce(public.my_role()='ceo' or
    (public.my_role()='finance_manager' and public.has_perm('finance')),false)
$$;

create function uol_pay.log_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into uol_pay.history(order_id,revision,action,actor,reason,proof,reference)
  values(new.order_id,new.revision,new.state,auth.uid(),new.reason,new.proof,coalesce(new.verified_ref,new.claimed_ref));
  return new;
end $$;
create trigger transfer_history after insert or update of state on uol_pay.transfers
  for each row execute function uol_pay.log_change();

-- Existing seller workflows must never dispatch an unpaid transfer or collect COD again.
create function uol_pay.guard_shipment() returns trigger language plpgsql security definer set search_path='' as $$
declare s text;
begin
  select state into s from uol_pay.transfers where order_id=old.order_id;
  if not found then return new; end if;
  if (to_jsonb(new)->>'cod_received_at') is distinct from (to_jsonb(old)->>'cod_received_at') then
    raise exception 'This is a prepaid shipment. Do not collect COD.';
  end if;
  if s <> 'paid' and new.status is distinct from old.status
    and not (s in ('expired','cancelled') and new.status='cancelled') then
    raise exception 'Payment must be verified first';
  end if;
  return new;
end $$;
create trigger uol_transfer_guard before update on public.vendor_orders for each row execute function uol_pay.guard_shipment();

-- Reuse the store's own cancellation triggers to restore both product and variant inventory.
create function uol_pay.close_order(oid uuid, outcome text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if outcome not in ('expired','cancelled') then raise exception 'Invalid status'; end if;
  update uol_pay.transfers set state=outcome,qr=null,revision=revision+1,updated_at=now()
    where order_id=oid and state='pending';
  if not found then return; end if;
  update public.vendor_orders set status='cancelled' where order_id=oid and status='new';
  update public.orders set status='cancelled',payment_status='failed' where id=oid;
end $$;
create function uol_pay.expire_holds() returns void language plpgsql security definer set search_path='' as $$
declare oid uuid;
begin
  for oid in select order_id from uol_pay.transfers where state='pending' and expires_at<=now()
      order by expires_at limit 250 for update skip locked loop
    perform uol_pay.close_order(oid,'expired');
  end loop;
end $$;

-- A private bucket. Upload only to a current checkout, read only as its buyer or assigned reviewer.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('uol-transfer-proofs','uol-transfer-proofs',false,5242880,array['image/jpeg']);

create function uol_pay.proof_access(path text,writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1 from uol_pay.transfers t where split_part(path,'/',2)=t.order_id::text
      and split_part(path,'/',1)=t.buyer::text and path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$'
      and case when writing then t.buyer=auth.uid() and
        (t.state='correction' or (t.state='pending' and t.expires_at>now())) and
        (select count(*) from storage.objects o where o.bucket_id='uol-transfer-proofs'
         and split_part(o.name,'/',2)=t.order_id::text)<t.revision+3
      else t.proof=path and (t.buyer=auth.uid() or uol_pay.reviewer()) end
  )
$$;
create policy "UOL buyer inserts a new receipt" on storage.objects for insert to authenticated
  with check(bucket_id='uol-transfer-proofs' and uol_pay.proof_access(name,true));
create policy "UOL proof belongs to buyer or reviewer" on storage.objects for select to authenticated
  using(bucket_id='uol-transfer-proofs' and uol_pay.proof_access(name,false));

create function uol_pay.request(op text,body jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); actor_role text:=public.my_role(); reviewer boolean:=uol_pay.reviewer();
  a uol_pay.accounts; t uol_pay.transfers; ord public.orders;
  oid uuid; req uuid; v_id uuid; items jsonb; ship jsonb; doc text; reason_text text;
  holder_name text:=trim(regexp_replace(coalesce(body->>'holder',''),'[[:space:]]+',' ','g'));
  bank_name text:=trim(regexp_replace(coalesce(body->>'bank',''),'[[:space:]]+',' ','g'));
  digits text:=coalesce(body->>'last4','');
  ref text:=nullif(upper(trim(body->>'reference')),'');
  account text:=upper(regexp_replace(coalesce(body->>'number',''),'[[:space:]-]','','g'));
  image text:=nullif(body->>'qr','');
  result jsonb;
begin
  if uid is null or actor_role is null then raise exception 'Please sign in'; end if;

  if op='access' then
    return jsonb_build_object('ceo',actor_role='ceo','reviewer',reviewer,'customer',actor_role='customer');
  end if;

  if op='accounts' then
    if actor_role not in ('customer','ceo') then raise exception 'Access denied'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'bank',m.institution,'holder',m.holder,
      'number',case when actor_role='ceo' then m.account_no else right(m.account_no,4) end,
      'enabled',m.enabled,'has_qr',m.qr is not null,'revision',m.revision) order by m.updated_at desc),'[]'::jsonb)
      into result from uol_pay.accounts m where actor_role='ceo' or m.enabled;
    return result;
  end if;

  if op in ('save','toggle') then
    if actor_role<>'ceo' then raise exception 'Only the CEO may edit receiving accounts'; end if;
    v_id:=(body->>'id')::uuid;
    if v_id is not null then
      select * into a from uol_pay.accounts where id=v_id for update;
      if not found or a.revision is distinct from (body->>'revision')::int then raise exception 'Refresh the accounts first'; end if;
    end if;
    if op='toggle' then
      if v_id is null then raise exception 'Select an account'; end if;
      update uol_pay.accounts set enabled=not enabled,revision=revision+1,updated_at=now() where id=v_id returning * into a;
    else
      if length(holder_name) not between 2 and 90 or length(bank_name) not between 2 and 50 then raise exception 'Enter the institution and account title'; end if;
      if lower(bank_name) in ('easypaisa','jazzcash') then
        account:=regexp_replace(account,'^[+]?92','0');
        if account !~ '^03[0-9]{9}$' then raise exception 'Enter a valid wallet number'; end if;
      elsif account !~ '^([0-9]{6,24}|PK[0-9]{2}[A-Z]{4}[A-Z0-9]{16})$' then
        raise exception 'Enter an account number or Pakistani IBAN';
      end if;
      if image is not null and (length(image)>750000 or image !~ '^data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$') then
        raise exception 'Invalid merchant QR';
      end if;
      if v_id is null then
        insert into uol_pay.accounts(institution,holder,account_no,qr,enabled)
          values(bank_name,holder_name,account,image,coalesce((body->>'enabled')::boolean,false)) returning * into a;
      else
        update uol_pay.accounts set institution=bank_name,holder=holder_name,account_no=account,
          enabled=coalesce((body->>'enabled')::boolean,false),updated_at=now(),revision=revision+1,
          qr=case when image is not null then image when (body->>'remove_qr')::boolean or account_no<>account
             or institution<>bank_name or holder<>holder_name then null else qr end
        where id=v_id returning * into a;
      end if;
    end if;
    insert into public.audit_logs(actor,action,entity,details) values
      (uid,'receiving_account_'||op,'uol_pay.accounts',jsonb_build_object('id',a.id,'enabled',a.enabled,'revision',a.revision));
    return jsonb_build_object('id',a.id);
  end if;

  if op='checkout' then
    if actor_role<>'customer' then raise exception 'A customer account is required'; end if;
    req:=(body->>'key')::uuid;
    if req is null then raise exception 'Missing checkout reference'; end if;
    perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
    select order_id into oid from uol_pay.transfers where buyer=uid and request_id=req;
    if found then return to_jsonb(oid); end if;
    select * into a from uol_pay.accounts where id=(body->>'account')::uuid and enabled for share;
    if not found or a.revision is distinct from (body->>'account_revision')::integer then
      raise exception 'Receiving account changed. Reload checkout before paying';
    end if;
    if length(holder_name) not between 2 and 90 or length(bank_name) not between 2 and 50 or digits !~ '^[0-9]{4}$'
      then raise exception 'Enter the sender name, institution and last four digits'; end if;
    if (select count(*) from uol_pay.transfers where buyer=uid and state in ('pending','review','correction'))>=3
      then raise exception 'Finish your existing payments in My orders first'; end if;
    if (select count(*) from uol_pay.transfers where buyer=uid and created_at>now()-interval '15 minutes')>=10
      then raise exception 'Please wait before trying checkout again'; end if;
    items:=body->'items'; ship:=body->'ship';
    if jsonb_typeof(items) is distinct from 'array' or jsonb_typeof(ship) is distinct from 'object'
      or jsonb_array_length(items) not between 1 and 100 or exists(
        select 1 from jsonb_array_elements(items) x group by (x->>'id')::uuid,nullif(x->>'variant_id','')::uuid having count(*)>1
      ) then raise exception 'Check the cart items'; end if;
    -- Do not let a customer bind an existing COD order to a new payment.
    oid:=public.place_order(items,ship||jsonb_build_object('request_id',gen_random_uuid()));
    select * into strict ord from public.orders where id=oid for update;
    if ord.buyer_id<>uid or ord.status<>'placed' or ord.payment_status<>'pending'
       or ord.total is distinct from (body->>'total')::numeric or ord.total<=0 or ord.total<>round(ord.total,2)
       or ord.total::text in ('NaN','Infinity') then raise exception 'Prices changed. Refresh your cart'; end if;
    update public.orders set payment_method='manual_transfer' where id=oid;
    insert into uol_pay.transfers(order_id,buyer,request_id,destination,order_number,amount,recipient,institution,account_no,qr,sender,bank,last4)
      values(oid,uid,req,a.id,ord.order_number,ord.total,a.holder,a.institution,a.account_no,a.qr,holder_name,bank_name,digits);
    return to_jsonb(oid);
  end if;

  if op='cod' then
    if actor_role<>'customer' or (body->>'key') is null then raise exception 'A customer account and checkout reference are required'; end if;
    oid:=public.place_order(body->'items',(body->'ship')||jsonb_build_object('request_id',(body->>'key')::uuid));
    select * into strict ord from public.orders where id=oid;
    if ord.buyer_id is distinct from uid or ord.total is distinct from (body->>'total')::numeric
      or ord.payment_method='manual_transfer' then raise exception 'Refresh the cart and check its total'; end if;
    return to_jsonb(oid);
  end if;

  if op='orders' then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc),'[]') into result from (
      select o.id,o.order_number,o.total,o.status,o.payment_method,o.payment_status,o.created_at,tr.state
      from public.orders o left join uol_pay.transfers tr on tr.order_id=o.id
      where o.buyer_id=uid order by o.created_at desc limit 30 offset greatest(0,(body->>'offset')::integer)
    ) m;
    return result;
  end if;

  if op='queue' then
    if not reviewer then raise exception 'Review access required'; end if;
    select coalesce(jsonb_agg(to_jsonb(m) order by m.updated_at desc),'[]') into result from (
      select order_id,order_number,amount,recipient,institution,account_no,sender,bank,last4,state,
        claimed_ref,verified_ref,proof,reason,revision,updated_at,reviewed_at,created_at
      from uol_pay.transfers
      where state=coalesce(body->>'state','review') and state in ('review','correction','paid')
      order by updated_at desc limit 30 offset greatest(0,(body->>'offset')::integer)
    ) m;
    return result;
  end if;

  oid:=(body->>'id')::uuid;
  if op='status' then
    select * into ord from public.orders where id=oid and buyer_id=uid;
    if not found then raise exception 'Order unavailable'; end if;
    select * into t from uol_pay.transfers where order_id=oid and buyer=uid for update;
    if found and t.state='pending' and t.expires_at<=clock_timestamp() then
      perform uol_pay.close_order(oid,'expired');
      select * into t from uol_pay.transfers where order_id=oid;
      select * into ord from public.orders where id=oid;
    end if;
    return jsonb_build_object('order_id',oid,'order_number',ord.order_number,'amount',ord.total,
      'delivery_fee',ord.delivery_fee,'status',ord.status,'payment_method',ord.payment_method,
      'payment_status',ord.payment_status,'server_time',clock_timestamp(),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('name',product_name,'qty',quantity,
        'variant',variant_name,'total',line_total)),'[]') from public.order_items where order_id=oid),
      'transfer',case when t.order_id is not null then (to_jsonb(t)-'buyer'-'request_id'-'reviewed_by'-'destination') end);
  end if;

  if op in ('submit','cancel') then
    select * into t from uol_pay.transfers where order_id=oid and buyer=uid for update;
  elsif op in ('approve','return') and reviewer then
    select * into t from uol_pay.transfers where order_id=oid and buyer<>uid for update;
  else raise exception 'Access denied'; end if;
  if t.order_id is null or t.revision is distinct from (body->>'revision')::integer then
    raise exception 'Payment changed or unavailable. Refresh the page';
  end if;
  if t.state='pending' and t.expires_at<=clock_timestamp() then
    perform uol_pay.close_order(oid,'expired');
    return '"expired"'::jsonb;
  end if;
  if op='cancel' and t.state='pending' then
    perform uol_pay.close_order(oid,'cancelled');
    return '"cancelled"'::jsonb;
  end if;
  if op='submit' and t.state in ('pending','correction') then
    if length(holder_name) not between 2 and 90 or length(bank_name) not between 2 and 50 or digits !~ '^[0-9]{4}$'
      then raise exception 'Check the sender name, institution and last four digits'; end if;
    doc:=nullif(trim(body->>'proof'),'');
    if doc is null and ref is null then raise exception 'Attach a screenshot or enter the transaction ID'; end if;
    if ref is not null and ref !~ '^[A-Z0-9][A-Z0-9./_-]{3,63}$' then raise exception 'Check the transaction ID'; end if;
    if doc is not null and not exists (
      select 1 from storage.objects o where bucket_id='uol-transfer-proofs' and name=doc and owner_id=uid::text
      and split_part(doc,'/',1)=uid::text and split_part(doc,'/',2)=oid::text
      and doc ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$'
    ) then raise exception 'Please upload a receipt for this order'; end if;
    update uol_pay.transfers set state='review',sender=holder_name,bank=bank_name,last4=digits,
      claimed_ref=ref,proof=doc,reason=null,reviewed_at=null,reviewed_by=null,qr=null,
      updated_at=now(),revision=revision+1 where order_id=oid;
    return '"review"'::jsonb;
  end if;
  if op='return' and t.state='review' then
    reason_text:=trim(coalesce(body->>'reason',''));
    if length(reason_text) not between 4 and 350 then raise exception 'Explain what the customer should correct'; end if;
    update uol_pay.transfers set state='correction',reason=reason_text,reviewed_by=uid,
      reviewed_at=now(),updated_at=now(),revision=revision+1 where order_id=oid;
    return '"correction"'::jsonb;
  end if;
  if op='approve' and t.state='review' then
    if body->>'checked' is distinct from 'true' or (body->>'amount')::numeric is distinct from t.amount
      or upper(holder_name)<>upper(t.sender) or upper(bank_name)<>upper(t.bank) or digits<>t.last4
      or upper(body->>'receiver') is distinct from right(t.account_no,4)
      or ref is null or ref !~ '^[A-Z0-9][A-Z0-9./_-]{3,63}$'
      or (t.claimed_ref is not null and ref<>t.claimed_ref)
      then raise exception 'The statement details do not match this transfer'; end if;
    select * into strict ord from public.orders where id=oid for update;
    perform 1 from public.vendor_orders where order_id=oid for update;
    if not found or ord.status is distinct from 'placed' or ord.payment_method is distinct from 'manual_transfer'
      or ord.payment_status is distinct from 'pending' or ord.total is distinct from t.amount
      or exists(select 1 from public.vendor_orders where order_id=oid and status is distinct from 'new')
      then raise exception 'Order changed. Check it before approving'; end if;
    begin
      update uol_pay.transfers set state='paid',verified_ref=ref,reviewed_by=uid,
        reviewed_at=now(),updated_at=now(),revision=revision+1 where order_id=oid;
    exception when unique_violation then raise exception 'Statement reference already used. Check the payment'; end;
    update public.orders set payment_status='paid' where id=oid;
    update public.vendor_orders set status='confirmed',confirmed_at=now() where order_id=oid;
    return '"paid"'::jsonb;
  end if;
  raise exception 'This step is no longer available. Refresh the order';
end $$;

create function public.uol_payment(op text,body jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select uol_pay.request(op,body)
$$;
revoke execute on all functions in schema uol_pay from public,anon,authenticated;
grant execute on function uol_pay.request(text,jsonb),uol_pay.proof_access(text,boolean) to authenticated;
revoke execute on function public.uol_payment(text,jsonb) from public,anon;
grant execute on function public.uol_payment(text,jsonb) to authenticated;
create policy "No direct account access" on uol_pay.accounts for all using(false) with check(false);
create policy "No direct transfer access" on uol_pay.transfers for all using(false) with check(false);
create policy "No direct history access" on uol_pay.history for all using(false) with check(false);

-- Preserve the existing delivery, warranty, finance and ledger checks. A confirmed
-- bank credit satisfies the collection check without marking a fake courier receipt.
do $migration$
declare source text;
begin
  if to_regprocedure('public.release_payout(uuid,text)') is not null then
    source:=pg_get_functiondef('public.release_payout(uuid,text)'::regprocedure);
    if strpos(source,'if o.cod_received_at is null then')=0 then
      raise exception 'Payout check changed. Review compatibility first';
    end if;
    execute replace(source,'if o.cod_received_at is null then',
      'if o.cod_received_at is null and not exists (select 1 from uol_pay.transfers tr join public.orders po on po.id=tr.order_id where tr.order_id=o.order_id and tr.state=''paid'' and po.payment_status=''paid'' and po.total=tr.amount) then');
  end if;
end $migration$;

-- pg_cron is available on hosted UOL. Local test databases can run the same function directly.
do $jobs$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('uol-expire-transfers','* * * * *','select uol_pay.expire_holds()');
  end if;
end $jobs$;
notify pgrst,'reload schema';
