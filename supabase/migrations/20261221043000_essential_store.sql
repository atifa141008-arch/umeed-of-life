-- Independent Essential store. No writes to shared profiles or legacy department tables.
create schema essential_store;
revoke all on schema essential_store from public,anon,authenticated;
grant usage on schema essential_store to anon,authenticated;
set local search_path=essential_store,pg_catalog;
create table staff(uid uuid primary key, job text not null check(job in ('head','team','finance')));
create table config(id boolean primary key default true check(id), delivery int check(delivery between 0 and 100000), pickup text, instructions text);
insert into config default values;
create table items(id uuid primary key default gen_random_uuid(),name text not null check(length(trim(name)) between 2 and 120),
 category text not null check(length(category) between 1 and 60),description text,photo text not null,active boolean not null default false,
 featured boolean not null default false,wholesale boolean not null default false,created timestamptz default now(),revision int not null default 1);
create table variants(id uuid primary key default gen_random_uuid(),item uuid not null references items,
 label text not null check(length(trim(label)) between 1 and 80),sku text not null unique check(length(trim(sku)) between 1 and 60),
 price int not null check(price between 1 and 10000000),cost int not null check(cost between 0 and price),
 trade int not null check(trade between 1 and price),stock int not null check(stock between 0 and 1000000),unique(item,label));
create table banners(id uuid primary key default gen_random_uuid(),title text not null,photo text not null,category text,position int not null,active boolean not null);
create table promos(code text primary key check(code ~ '^[A-Z0-9_-]{2,22}$'),percent int not null check(percent between 1 and 95),active boolean not null);
create table partners(uid uuid primary key,name text not null,phone text not null,city text not null,channel text not null,
 status text not null default 'pending',note text,updated timestamptz default now());
create table orders(id uuid primary key default gen_random_uuid(),buyer uuid not null,token uuid not null,partner boolean not null,
 destination jsonb not null,lines jsonb not null,method text not null check(method in ('COD','Transfer')),payref text,
 subtotal bigint not null,discount bigint not null,delivery int not null,profit bigint not null,inventory_cost bigint not null,
 total bigint not null check(total>0),status text not null,tracking text,verified text,reason text,refund text,
 created timestamptz default now(),updated timestamptz default now(),unique(buyer,token));
create unique index essential_collection on orders(lower(verified)) where verified is not null;
create table payouts(id uuid primary key default gen_random_uuid(),uid uuid not null,token uuid not null,amount bigint not null check(amount>0),
 account text not null,status text not null default 'requested',proof text,approver uuid,created timestamptz default now(),updated timestamptz default now(),unique(uid,token));
create unique index essential_transfer on payouts(lower(proof)) where status='paid';
create table ledger(id uuid primary key default gen_random_uuid(),uid uuid not null,kind text not null,source uuid not null,amount bigint not null,
 created timestamptz default now(),unique(kind,source));
create table reviews(id uuid primary key default gen_random_uuid(),buyer uuid not null,item uuid references items not null,stars int not null check(stars between 1 and 5),body text not null check(length(body) between 1 and 400),created timestamptz default now(),unique(buyer,item));
create table expenses(id uuid primary key default gen_random_uuid(),memo text not null,amount bigint not null check(amount>0),created timestamptz default now());
create table history(id uuid primary key default gen_random_uuid(),actor uuid not null,event text not null,target text,created timestamptz default now());
create index on history(created desc);
create index on orders(buyer,updated desc);
create index on ledger(uid);
create index on payouts(uid);
revoke all on all tables in schema essential_store from public,anon,authenticated;
do $$declare t record; begin
 for t in select tablename from pg_tables where schemaname='essential_store' loop
  execute format('alter table essential_store.%I enable row level security',t.tablename);
 end loop;
end $$;

create function essential_store.job() returns text language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then 'visitor'
 when public.my_role() in ('ceo','co_ceo') then 'ceo'
 when public.my_role()='finance_manager' and public.has_perm('finance') then 'finance'
 else coalesce((select job from essential_store.staff where uid=auth.uid()),'customer') end
$$;

create function essential_store.photo(v text) returns text language plpgsql immutable as $$
begin
 if v is null or v !~ '^([a-z0-9-]{36}/[a-z0-9-]{36}\.(jpg|png|webp)|tile[0-8]|studio)$' then raise exception 'Select a product or banner image'; end if;
 return v;
end $$;

create function essential_store.snapshot() returns jsonb language plpgsql stable security definer set search_path=essential_store,pg_catalog as $$
declare u uuid:=auth.uid(); j text:=essential_store.job(); ops boolean:=j in ('ceo','team','head');
 boss boolean:=j in ('ceo','head'); money boolean:=j in ('ceo','finance'); partner boolean:=exists(select 1 from partners where uid=u and status='approved');
begin
 return jsonb_build_object('job',j,'uid',u,'partner',partner,
 'settings',(select to_jsonb(c)-'id' - case when ops or partner then '' else 'pickup' end from config c),
 'items',(select jsonb_agg((to_jsonb(i)||jsonb_build_object('variants',
   (select jsonb_agg(to_jsonb(v) - case when boss then '' else 'cost' end - case when boss or (partner and i.wholesale) then '' else 'trade' end order by v.label) from variants v where v.item=i.id),
   'reviews',(select jsonb_agg(to_jsonb(r)-'buyer' order by r.created desc) from reviews r where r.item=i.id))) order by i.featured desc,i.created desc)
   from items i where active or ops),
 'banners',(select jsonb_agg(to_jsonb(b) order by position,id) from banners b where active or ops),
 'promos',(select jsonb_agg(to_jsonb(p)) from promos p where boss),
 'partners',(select jsonb_agg(to_jsonb(p)||jsonb_build_object('mine',p.uid=u) order by updated desc) from partners p where uid=u or boss),
 'orders',(select jsonb_agg(to_jsonb(o) - case when money or boss then '' else 'inventory_cost' end ||jsonb_build_object('mine',o.buyer=u) order by updated desc) from orders o where buyer=u or ops or money),
 'ledger',(select jsonb_agg(to_jsonb(l) order by created desc) from ledger l where uid=u),
 'payouts',(select jsonb_agg(to_jsonb(w)||jsonb_build_object('mine',w.uid=u) order by updated desc) from payouts w where uid=u or boss or money),
 'team',(select jsonb_agg(to_jsonb(s)||jsonb_build_object('email',p.email)) from staff s join public.profiles p on p.id=s.uid where j='ceo'),
 'expenses',(select jsonb_agg(to_jsonb(e) order by created desc) from expenses e where boss or money),
 'history',(select jsonb_agg(to_jsonb(h)||jsonb_build_object('name',coalesce(p.full_name,'Team')) order by h.created desc) from (select * from history where boss order by created desc limit 200) h left join public.profiles p on p.id=h.actor));
end $$;

create function essential_store.checkout(d jsonb) returns uuid language plpgsql security definer set search_path=essential_store,pg_catalog as $$
declare u uuid:=auth.uid(); k uuid:=(d->>'token')::uuid; oid uuid; resale boolean:=coalesce((d->>'partner')::boolean,false);
 address jsonb:=d->'destination'; method text:=d->>'method'; c config%rowtype;
 l jsonb; v record; qty int; amount bigint:=0; discount int:=0; reduction bigint:=0; sale bigint; lines jsonb:='[]'; costs bigint:=0;
begin
 if u is null or k is null then raise exception 'Sign in first'; end if;
 perform pg_advisory_xact_lock(hashtextextended('essential.checkout'||u||k,0));
 select id into oid from orders where buyer=u and token=k;
 if found then return oid; end if;
 if jsonb_typeof(address) is distinct from 'object' or length(address::text)>2000 or exists(select from unnest(array['name','phone','address','city','province']) f where coalesce(trim(address->>f),'')='') then raise exception 'Complete the address'; end if;
 if coalesce(address->>'phone','') !~ '^(03[0-9]{9}|[+]923[0-9]{9})$' then raise exception 'Enter a valid Pakistani mobile number'; end if;
 if jsonb_typeof(d->'lines') is distinct from 'array' or jsonb_array_length(d->'lines') not between 1 and 40 then raise exception 'Check your bag'; end if;
 select * into c from config for share;
 if c.delivery is null then raise exception 'Delivery is not configured yet'; end if;
 if method='Transfer' and (coalesce(c.instructions,'')='' or coalesce(trim(d->>'payref'),'')='') then raise exception 'Transfer details required'; end if;
 if resale then
  perform from partners where uid=u and status='approved' for share;
  if not found or coalesce(c.pickup,'')='' then raise exception 'Approved partner and pickup address required'; end if;
 elsif coalesce(d->>'code','')<>'' then
  select percent into discount from promos where active and code=upper(trim(d->>'code')) for share;
  if not found then raise exception 'Promo code not available'; end if;
 end if;
 for l in select value from jsonb_array_elements(d->'lines') order by value->>'id' loop
  qty:=(l->>'qty')::int;
  select x.*,i.name,i.wholesale into v from variants x join items i on i.id=x.item where x.id=(l->>'id')::uuid and i.active for update of x;
  if not found or qty is null or qty not between 1 and 50 or v.stock<qty or (resale and not v.wholesale) then raise exception 'Insufficient stock or item unavailable'; end if;
  v.price:=case when resale then v.trade else v.price end;
  amount:=amount+v.price*qty; costs:=costs+v.cost*qty;
  lines:=lines||jsonb_build_object('item',v.item,'id',v.id,'label',v.label,'name',v.name,'price',v.price,'qty',qty,'sku',v.sku);
  update variants set stock=stock-qty where id=v.id;
  update items set revision=revision+1 where id=v.item;
 end loop;
 reduction:=floor(amount*discount/100.0);
 sale:=case when resale then (d->>'sale')::bigint else amount-reduction end;
 if sale is null or sale not between amount-reduction and 99999999999 or sale+c.delivery is distinct from (d->>'total')::bigint or amount is distinct from (d->>'subtotal')::bigint then raise exception 'Price changed. Refresh your bag and confirm again.'; end if;
 insert into orders(buyer,token,partner,destination,lines,method,payref,subtotal,discount,delivery,profit,inventory_cost,total,status)
 values(u,k,resale,address,lines,method,left(d->>'payref',140),amount,reduction,c.delivery,case when resale then sale-amount else 0 end,costs,sale+c.delivery,case when method='Transfer' then 'awaiting payment' else 'new' end) returning id into oid;
 return oid;
end $$;
create function essential_store.act(a text,d jsonb) returns jsonb language plpgsql security definer set search_path=essential_store,pg_catalog as $$
declare u uuid:=auth.uid(); j text:=essential_store.job(); boss boolean:=j in ('ceo','head'); ops boolean:=j in ('ceo','head','team');
 finance boolean:=j='finance'; oid uuid:=(d->>'id')::uuid; o orders%rowtype; w payouts%rowtype; s text:=d->>'status';
 ref text:=nullif(trim(left(d->>'reference',250)),''); l jsonb; balance bigint; n int; k uuid; v uuid; evt text:=a;
begin
 if a='load' then return essential_store.snapshot(); end if;
 if u is null or d is null or length(d::text)>36000 then raise exception 'Sign in or check your request'; end if;
 if a='promo' then
   select percent into n from promos where active and code=upper(trim(d->>'code'));
   if not found then raise exception 'Invalid or inactive code'; end if; return to_jsonb(n);
 elsif a='checkout' then oid:=essential_store.checkout(d);
 elsif a='staff' and j='ceo' then
   select id into oid from public.profiles where lower(email)=lower(trim(d->>'email'));
   if oid is null or oid=u then raise exception 'Enter another registered account email'; end if;
   if d->>'job'='remove' then delete from staff where uid=oid;
   else insert into staff values(oid,d->>'job') on conflict(uid) do update set job=excluded.job; end if;
   evt:='staff '||(d->>'job');
 elsif a='settings' and boss then
   update config set delivery=(d->>'delivery')::int,pickup=trim(d->>'pickup'),instructions=trim(d->>'instructions');
 elsif a='expense' and (boss or finance) then
   insert into expenses(memo,amount) values(d->>'memo',(d->>'amount')::bigint) returning id into oid;
 elsif a='promotion' and boss then
   insert into promos values(upper(trim(d->>'code')),(d->>'percent')::int,(d->>'active')::boolean)
   on conflict(code) do update set percent=excluded.percent,active=excluded.active;
 elsif a='banner' and ops then
   insert into banners values(coalesce(oid,gen_random_uuid()),d->>'title',essential_store.photo(d->>'photo'),d->>'category',(d->>'position')::int,(d->>'active')::boolean)
   on conflict(id) do update set title=excluded.title,photo=excluded.photo,category=excluded.category,position=excluded.position,active=excluded.active returning id into oid;
 elsif a='delete banner' and ops then delete from banners where id=oid;
 elsif a='item' and boss then
   if oid is null then
    insert into items(name,category,description,photo,active,featured,wholesale)
    values(d->>'name',d->>'category',d->>'description',essential_store.photo(d->>'photo'),(d->>'active')::boolean,(d->>'featured')::boolean,(d->>'wholesale')::boolean) returning id into oid;
   else
    update items set name=d->>'name',category=d->>'category',description=d->>'description',photo=essential_store.photo(d->>'photo'),active=(d->>'active')::boolean,
    featured=(d->>'featured')::boolean,wholesale=(d->>'wholesale')::boolean,revision=revision+1 where id=oid and revision=(d->>'revision')::int;
    if not found then raise exception 'Inventory changed. Reopen this product.'; end if;
   end if;
   if jsonb_typeof(d->'variants') is distinct from 'array' or jsonb_array_length(d->'variants') not between 1 and 40 then raise exception 'Add variants'; end if;
   for l in select value from jsonb_array_elements(d->'variants') loop
    v:=coalesce((l->>'id')::uuid,gen_random_uuid());
    insert into variants values(v,oid,trim(l->>'label'),upper(trim(l->>'sku')),(l->>'price')::int,(l->>'cost')::int,(l->>'trade')::int,(l->>'stock')::int)
    on conflict(id) do update set label=excluded.label,sku=excluded.sku,price=excluded.price,cost=excluded.cost,trade=excluded.trade,stock=excluded.stock where variants.item=oid;
    if not found then raise exception 'Invalid variant'; end if;
   end loop;
 elsif a='stock' and ops then
   update variants set stock=stock+(d->>'delta')::int where id=oid returning item into v;
   if not found then raise exception 'Unknown variant'; end if;
   update items set revision=revision+1 where id=v; evt:='stock '||(d->>'delta');
 elsif a='apply' then
   if exists(select from unnest(array['name','phone','city','channel']) f where coalesce(trim(d->>f),'')='') then raise exception 'Complete your application'; end if;
   insert into partners(uid,name,phone,city,channel) values(u,d->>'name',d->>'phone',d->>'city',d->>'channel')
   on conflict(uid) do update set name=excluded.name,phone=excluded.phone,city=excluded.city,channel=excluded.channel,status='pending',note=null,updated=now()
   where partners.status='rejected';
   if not found then raise exception 'Application already submitted'; end if; oid:=u;
 elsif a='verify' and boss and s in ('approved','rejected','suspended') then
   if s='approved' and coalesce((select pickup from config),'')='' then raise exception 'Save a pickup location first'; end if;
   update partners set status=s,note=ref,updated=now() where uid=oid and uid<>u;
   if not found then raise exception 'Another manager must review this request'; end if; evt:='partner '||s;
 elsif a='review' then
   if not exists(select 1 from orders where buyer=u and not partner and status='delivered' and lines @> jsonb_build_array(jsonb_build_object('item',oid))) then raise exception 'A delivered purchase is required'; end if;
   insert into reviews(buyer,item,stars,body) values(u,oid,(d->>'stars')::int,trim(d->>'body')) on conflict(buyer,item) do update set body=excluded.body,stars=excluded.stars;
 elsif a='order' then
   select * into o from orders where id=oid and (buyer=u or finance or ops) for update;
   if not found then raise exception 'Order unavailable'; end if;
   if s='cancelled' and (ops or o.buyer=u) and o.status='new' and o.verified is null then null;
   elsif s='packed' and ops and o.status='new' then null;
   elsif s='shipped' and ops and o.status='packed' and ref is not null then o.tracking:=ref;
   elsif s='delivered' and ops and o.status='shipped' then null;
   elsif s='paid' and finance and o.buyer<>u and o.verified is null and o.status in ('awaiting payment','delivered') and ref is not null and (d->>'amount')::bigint=o.total then
     o.verified:=ref; s:=case when o.status='awaiting payment' then 'new' else 'delivered' end;
   elsif s='declined' and finance and o.status='awaiting payment' and ref is not null then o.reason:=ref;
   elsif s='return requested' and o.status='delivered' and o.reason is null and o.buyer=u and ref is not null then o.reason:=ref;
   elsif s='return denied' and boss and o.status='return requested' and ref is not null then s:='delivered'; o.reason:='Declined: '||ref;
   elsif s='received' and ops and (o.status='return requested' or o.status='shipped' or (o.status in ('new','packed') and o.verified is not null)) and ref is not null then
     o.reason:=ref; s:=case when o.verified is null then 'returned' else 'refund pending' end;
   elsif s='refunded' and finance and o.status='refund pending' and ref is not null and (d->>'amount')::bigint=o.total then o.refund:=ref;
   else raise exception 'Check the order status, access, amount and reference'; end if;
   if s in ('returned','cancelled','declined','refund pending') then
     for l in select value from jsonb_array_elements(o.lines) order by value->>'id' loop
      if s in ('cancelled','declined') or (d->>'restock')::boolean then
        update variants set stock=stock+(l->>'qty')::int where id=(l->>'id')::uuid;
        update items set revision=revision+1 where id=(l->>'item')::uuid;
      end if;
     end loop;
   end if;
   if o.profit>0 then
    perform pg_advisory_xact_lock(hashtextextended('essential.ledger'||o.buyer,0));
    if s='delivered' and o.verified is not null then
     insert into ledger(uid,kind,source,amount) values(o.buyer,'profit',oid,o.profit) on conflict do nothing;
    elsif s='return requested' and exists(select from ledger where kind='profit' and source=oid) then
     insert into ledger(uid,kind,source,amount) values(o.buyer,'return hold',oid,-o.profit) on conflict do nothing;
    end if;
    if d->>'status'='return denied' and exists(select from ledger where kind='return hold' and source=oid) then
     insert into ledger(uid,kind,source,amount) values(o.buyer,'restore',oid,o.profit) on conflict do nothing;
    end if;
   end if;
   update orders set status=s,updated=now(),tracking=o.tracking,reason=o.reason,refund=o.refund,verified=o.verified where id=oid;
   evt:='order '||(d->>'status');
 elsif a='withdraw' then
   perform pg_advisory_xact_lock(hashtextextended('essential.ledger'||u,0));
   k:=(d->>'token')::uuid;
   if exists(select from payouts where uid=u and token=k) then return 'true'; end if;
   select coalesce(sum(amount),0) into balance from ledger where uid=u;
   if (d->>'amount')::bigint>balance or coalesce(trim(d->>'account'),'')='' then raise exception 'Check available balance and payout details'; end if;
   insert into payouts(uid,token,amount,account) values(u,k,(d->>'amount')::bigint,d->>'account') returning id into oid;
   insert into ledger(uid,kind,source,amount) values(u,'withdrawal',oid,-(d->>'amount')::bigint);
 elsif a='payout' then
   select * into w from payouts where id=oid and uid<>u for update;
   if not found then raise exception 'Another staff member must process this request'; end if;
   perform pg_advisory_xact_lock(hashtextextended('essential.ledger'||w.uid,0));
   if s='rejected' and ((boss and w.status='requested') or (finance and w.status='approved')) and ref is not null then
     insert into ledger(uid,kind,source,amount) values(w.uid,'release',oid,w.amount);
   elsif (select coalesce(sum(amount),0) from ledger where uid=w.uid)<0 then raise exception 'Review the outstanding return first';
   elsif s='approved' and boss and w.status='requested' then w.approver:=u;
   elsif s='paid' and finance and w.status='approved' and w.approver<>u and ref is not null then null;
   else raise exception 'Check approval status, permissions and transfer reference'; end if;
   update payouts set status=s,proof=ref,approver=w.approver,updated=now() where id=oid; evt:='payout '||s;
 else raise exception 'Essential access required'; end if;
 insert into history(actor,event,target) values(u,evt,oid::text);
 return jsonb_build_object('id',oid);
end $$;
revoke all on all functions in schema essential_store from public,anon,authenticated;
grant execute on function essential_store.act(text,jsonb),essential_store.job() to anon,authenticated;
create function public.essential_shop(action text,payload jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select essential_store.act(action,payload)
$$;
revoke all on function public.essential_shop(text,jsonb) from public;
grant execute on function public.essential_shop(text,jsonb) to anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('essential-media','essential-media',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy essential_media_add on storage.objects for insert to authenticated with check
(bucket_id='essential-media' and split_part(name,'/',1)=auth.uid()::text and essential_store.job() in ('ceo','head','team'));
reset search_path;
