import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

test('Marketplace payments on the existing SQL schema', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  const rows = async (sql, args) => (await db.query(sql, args)).rows
  const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    grant usage on schema auth to authenticated, anon, service_role;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(id uuid primary key, name text, bucket_id text);
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
  `)
  for (const name of ['schema','marketplace','dashboard','payments','payments']) {
    try { await db.exec(await readFile(new URL('../supabase/' + name + '.sql',import.meta.url),'utf8')) }
    catch(e) { throw new Error(name + ': ' + e.message + ' at ' + e.position + ' ' + e.where) }
  }
  const [buyer, other, owner, finance, vendor, staff, store, item] = Array.from({length:8},()=>randomUUID())
  const as = (who, role = who ? 'authenticated' : 'none') =>
    db.exec("reset role; set request.jwt.claim.sub = '" + (who || '') + "'; set role " + role)
  for (const [id,role] of [[buyer,'customer'],[other,'customer'],[owner,'ceo'],[finance,'finance_manager'],[vendor,'vendor'],[staff,'marketplace_staff']]) {
    await db.query('insert into auth.users(id) values($1)',[id])
    await db.query('update public.profiles set role=$2 where id=$1',[id,role])
  }
  await db.query("insert into vendors(id,user_id,slug,store_name) values($1,$2,'shop','Store')",[store,vendor])
  await db.query("insert into products(id,vendor_id,slug,name,price,stock,status) values($1,$2,'item','Item',375,10,'approved')",[item,store])
  const cart=JSON.stringify([{id:item,qty:2}])
  const ship=JSON.stringify({name:'Test',phone:'Customer',address:'Street',city:'City'})
  const checkout=(key=randomUUID(),method='jazzcash',total=1000,items=cart)=>one(
    "select mp_checkout($1,'+92 300 0000000',$2,$3,$4,$5)",[method,items,ship,key,total])
  const state=id=>one('select mp_payment_status($1)->>\'state\'',[id])
  const inventory=async (stock,sold)=>assert.deepEqual(await rows('select stock,sold_count from products'),[{stock,sold_count:sold}])
  const action=(id,ref='T123456')=>one("select mp_buyer_action($1,'submit',$2)",[id,ref])
  const decide=(id,kind,ref='T123456',amount=1000)=>one('select mp_finance_action($1,$2,$3,$4)',[id,kind,ref,amount])
  const configure=()=>db.exec("select mp_set_method('jazzcash',true,'Umeed','data:image/png;base64,iVBORw0KGgoAAAA=')")
  await as(buyer)
  assert.equal(await one('select count(*)::int from mp_methods()'),0)
  await assert.rejects(checkout(),/unavailable/)
  await assert.rejects(configure(),/Not permitted/)
  await as(owner); await configure(); await as(buyer)
  await assert.rejects(checkout(randomUUID(),'jazzcash',1),/amount has changed/)
  await assert.rejects(checkout(randomUUID(),'jazzcash',1000,JSON.stringify([{id:item,qty:1},{id:item,qty:1}])),/cart/)
  await inventory(10,0)
  const key=randomUUID(), id=await checkout(key)
  assert.equal(id,await checkout(key))
  assert.equal(await state(id),'pending')
  await inventory(8,0)
  await assert.rejects(db.exec("update mp_payments set state='paid'"),/permission denied/)
  await assert.rejects(db.exec("select mp_gateway('poll')"),/permission denied|Server only/)
  await as(other)
  assert.equal(await one('select count(*)::int from mp_payments'),0)
  await assert.rejects(state(id),/unavailable/)
  await assert.rejects(action(id),/unavailable/)
  await as(vendor)
  assert.equal(await one('select count(*)::int from vendor_orders'),0)
  await as(staff)
  await assert.rejects(db.exec("update vendor_orders set status='delivered'"),/locked/)
  await as(buyer)
  await action(id)
  assert.equal(await state(id),'review')
  await assert.rejects(decide(id,'approve'),/Finance access/)
  await assert.rejects(db.query("select mp_buyer_action($1,'cancel')",[id]),/no longer/)
  await as(finance)
  assert.equal(await one("select pending_counts()->'payments'"),1)
  await assert.rejects(decide(id,'approve','WRONGREF'),/reference/)
  await assert.rejects(decide(id,'approve','T123456',100),/reference/)
  await decide(id,'approve')
  await assert.rejects(decide(id,'approve'),/status/)
  await inventory(8,2)
  await as(vendor)
  assert.equal(await one('select status from vendor_orders'),'new')
  await as(buyer)
  const duplicate=await checkout()
  await action(duplicate)
  await as(finance)
  await assert.rejects(decide(duplicate,'approve'),/duplicate key/)
  await decide(duplicate,'reject')
  await inventory(8,2)
  await as(buyer)
  const cancelled=await checkout()
  await db.query("select mp_buyer_action($1,'cancel')",[cancelled])
  assert.equal(await state(cancelled),'cancelled')
  await inventory(8,2)
  const expired=await checkout()
  await as(null)
  await db.query("update mp_payments set expires_at=now()-interval '1 second' where order_id=$1",[expired])
  await db.exec("select mp_private.expire_holds();select mp_private.expire_holds()")
  await inventory(8,2)
  await db.exec("update mp_private.methods set payee='Umeed',enabled=true where method='raast'")
  await as(buyer)
  assert.equal(await state(expired),'expired')
  const start=async tracker=>{
    await as(buyer)
    const order=await checkout(randomUUID(),'raast')
    await assert.rejects(action(order),/no longer/)
    await as(null,'service_role')
    const poll=user=>one("select mp_gateway('poll',$1,$2)",[order,user])
    assert.equal(await poll(other),null)
    const {lease,minor}=await poll(buyer)
    assert.equal(minor,100000)
    assert.equal((await poll(buyer)).wait,true)
    await db.query("select mp_gateway('attach',$1,null,$2,$3,'test-payload-not-a-payable-QR',now()+interval '10 minutes')",[order,tracker,lease])
    return order
  }
  const confirm=(order,tracker,minor=100000)=>one(
    "select mp_gateway('confirm',$1,null,$2,null,null,null,$3,'PKR',$4)",[order,tracker,minor,'tx-'+tracker])
  const token='track_'+randomUUID()
  const success=await start(token)
  await assert.rejects(confirm(success,token,2),/mismatch/)
  await assert.rejects(confirm(success,'track_'+randomUUID()),/mismatch/)
  await confirm(success,token); await confirm(success,token)
  await as(buyer)
  assert.equal(await state(success),'paid')
  await inventory(6,4)
  const token2='track_'+randomUUID(), late=await start(token2)
  await as(buyer)
  await db.query("select mp_buyer_action($1,'cancel')",[late])
  await as(null,'service_role')
  await confirm(late,token2)
  await as(buyer)
  assert.equal(await state(late),'late')
  await inventory(6,4)
  await as(finance)
  await decide(late,'refund','REFUND001')
  await as(buyer)
  assert.equal(await state(late),'refunded')
  const cod=await one('select place_order($1,$2)',[cart,ship])
  assert.equal(await one('select payment_method from orders where id=$1',[cod]),'cod')
  await inventory(4,6)
  await as(vendor)
  await db.query("update vendor_orders set status='cancelled' where order_id=$1",[cod])
  await inventory(6,4)
  await as(finance)
  await assert.rejects(decide(success,'refund','REFUNDTWO'),/status/)
  await as(vendor)
  await db.query("update vendor_orders set status='cancelled' where order_id=$1",[success])
  await as(finance)
  assert.equal(await one("select pending_counts()->'payments'"),1)
  await decide(success,'refund','REFUNDTWO')
  assert.equal(await one("select pending_counts()->'payments'"),0)
  await inventory(8,2)
})
