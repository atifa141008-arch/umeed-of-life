import assert from 'node:assert/strict'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage; create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);
create table auth.users(id uuid primary key,email text);
create table public.profiles(id uuid, role text,email text,full_name text);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function public.my_role() returns text language sql as $$ select role from public.profiles where id=auth.uid() $$;
create function public.has_perm(text) returns boolean language sql as $$ select true $$;`)
await db.exec(
  'begin;' +
    fs.readFileSync(
      new URL('../../../supabase/migrations/20261221043000_essential_store.sql', import.meta.url),
      'utf8',
    ) +
    ';commit;',
)
await db.exec(
  'begin;' +
    fs.readFileSync(
      new URL(
        '../../../supabase/migrations/20261221053000_essential_partner_applications.sql',
        import.meta.url,
      ),
      'utf8',
    ) +
    ';commit;',
)
const ids = {}
for (const role of ['ceo', 'head', 'team', 'finance_manager', 'buyer', 'seller']) {
  ids[role] = randomUUID()
  await db.query('insert into auth.users values($1,$2)', [ids[role], role + '@test.dev'])
  await db.query('insert into profiles values($1,$2,$3,$2)', [ids[role], role, role + '@test.dev'])
}
export async function call(role, action = 'load', payload = {}) {
  await db.exec(
    "reset role;set test.uid='" + (ids[role] || '') + "';set role " + (ids[role] ? 'authenticated' : 'anon'),
  )
  return (await db.query('select public.essential_shop($1,$2) as result', [action, JSON.stringify(payload)]))
    .rows[0].result
}
for (const job of ['team', 'head']) await call('ceo', 'staff', { email: job + '@test.dev', job })
await call('head', 'settings', { pickup: 'Warehouse 1', delivery: 200, instructions: 'Test transfer' })
await call('head', 'item', {
  photo: 'tile0',
  name: 'Rose serum',
  category: 'Skincare',
  description: 'Test',
  featured: true,
  wholesale: true,
  active: true,
  variants: [{ label: '30 ml', sku: 'A1', price: 1000, cost: 600, trade: 800, stock: 5 }],
})
const store = await call('guest')
assert.equal(store.items[0].variants[0].cost, undefined)
assert.equal(store.items[0].variants[0].trade, undefined)
await assert.rejects(call('guest', 'item', {}))
await assert.rejects(call('buyer', 'staff', { email: 'buyer@test.dev', job: 'head' }))
await assert.rejects(call('team', 'settings', { delivery: 10 }))
const purchase = {
  token: randomUUID(),
  lines: [{ id: store.items[0].variants[0].id, qty: 1 }],
  destination: { name: 'Test', city: 'Lahore', phone: '03000000000', address: 'Test', province: 'Punjab' },
  method: 'COD',
  partner: true,
  sale: 1200,
  total: 1400,
  subtotal: 800,
}
await assert.rejects(call('seller', 'checkout', purchase))
const details = {
  name: 'Test seller',
  phone: '+92 300 0000000',
  whatsapp: '03000000000',
  city: 'Hyderabad',
  province: 'Sindh',
  area: 'Market road',
  store: 'Test shop',
  channel: 'Website',
  businessType: 'Individual',
  profile: 'https://example.com',
  experience: '1 to 3 years',
  volume: '11 to 50',
  interests: ['Skincare', 'Haircare'],
  audience: 'Local clients',
  plan: 'Share products with customers and confirm each order.',
  consent: true,
}
await assert.rejects(call('guest', 'apply', details))
await assert.rejects(
  call('seller', 'apply', { name: 'Test', city: 'Test', channel: 'Website', phone: '03000000000' }),
)
for (const patch of [
  { whatsapp: '123' },
  { consent: false },
  { plan: ' '.repeat(50) },
  { volume: '' },
  { interests: [] },
  { interests: ['invalid'] },
  { interests: ['Makeup', 'Makeup'] },
  { profile: '' },
  { profile: 'javascript:alert(1)' },
  { channel: 'invalid' },
  { store: ' ' },
  { province: '' },
  { name: {} },
  { phone: '02100000000' },
]) {
  await assert.rejects(call('seller', 'apply', { ...details, ...patch }))
}
await assert.rejects(db.query("select essential_store.act_core('apply','{}'::jsonb)"), /permission denied/)
await call('seller', 'apply', {
  ...details,
  email: 'wrong@example.com',
  status: 'approved',
  uid: ids.buyer,
  unexpected: 'ignore',
})
const first = (await call('seller')).partners[0]
assert.equal(first.application.email, 'seller@test.dev')
assert.equal(first.application.unexpected, undefined)
assert.equal(first.status, 'pending')
assert.equal(first.phone, '03000000000')
assert.ok(first.submitted_at)
for (const user of ['guest', 'team', 'buyer', 'finance_manager'])
  assert.equal((await call(user)).partners, null)
for (const user of ['ceo', 'head'])
  assert.deepEqual((await call(user)).partners[0].application, first.application)
await assert.rejects(call('seller', 'apply', details))
await assert.rejects(call('team', 'verify', { id: ids.seller, status: 'approved' }))
await call('head', 'verify', { id: ids.seller, status: 'rejected', reference: 'Update store' })
assert.equal((await call('seller')).partners[0].note, 'Update store')
await call('seller', 'apply', { ...details, store: 'New store', profile: '', channel: 'WhatsApp' })
const second = (await call('head')).partners[0]
assert.equal(second.application.store, 'New store')
assert.equal(second.note, null)
assert.equal(second.status, 'pending')
await call('head', 'verify', { id: ids.seller, status: 'approved' })
await assert.rejects(call('seller', 'apply', details))
console.log(
  'Application validation, email binding, reviewer access, duplicate protection and resubmission passed',
)
const { id } = await call('seller', 'checkout', purchase)
assert.equal((await call('seller', 'checkout', purchase)).id, id)
assert.equal((await call('buyer')).orders, null)
assert.equal((await call('guest')).items[0].variants[0].stock, 4)
const move = (role, status, params = {}) =>
  call(role, 'order', { id, status, reference: 'test-' + status, amount: 1400, ...params })
await assert.rejects(move('seller', 'delivered'))
await assert.rejects(move('team', 'shipped'))
for (const s of ['packed', 'shipped', 'delivered']) await move('team', s)
await assert.rejects(move('head', 'paid'))
await assert.rejects(move('finance_manager', 'paid', { amount: 500 }))
await move('finance_manager', 'paid')
await assert.rejects(move('finance_manager', 'paid'))
assert.equal((await call('seller')).ledger[0].amount, 400)
const payout = await call('seller', 'withdraw', { token: randomUUID(), amount: 300, account: 'test' })
await assert.rejects(call('seller', 'withdraw', { token: randomUUID(), amount: 300, account: 'test' }))
await assert.rejects(call('finance_manager', 'payout', { ...payout, status: 'paid', reference: 'tx' }))
await call('head', 'payout', { ...payout, status: 'approved' })
await call('finance_manager', 'payout', { ...payout, status: 'paid', reference: 'tx' })
await move('seller', 'return requested')
await move('team', 'received', { restock: true })
await move('finance_manager', 'refunded')
assert.equal((await call('guest')).items[0].variants[0].stock, 5)
assert.equal(
  (await call('seller')).ledger.reduce((a, b) => a + b.amount, 0),
  -300,
)
console.log('Access, checkout, COD, stock, delivery, approval, withdrawal and reversal passed')
await call('head', 'promotion', { code: 'SAVE', percent: 10, active: true })
const req = {
  ...purchase,
  partner: false,
  method: 'Transfer',
  payref: '123',
  token: randomUUID(),
  code: 'SAVE',
  total: 1100,
  subtotal: 1000,
}
await assert.rejects(call('buyer', 'checkout', { ...req, total: 1 }))
const oid = await call('buyer', 'checkout', req)
await call('finance_manager', 'order', { ...oid, status: 'paid', amount: 1100, reference: 'tx-1' })
for (const status of ['packed', 'shipped', 'delivered'])
  await call('team', 'order', { ...oid, status, reference: 'tracking' })
await call('buyer', 'review', { id: store.items[0].id, stars: 5, body: 'Great' })
assert.equal((await call('guest')).items[0].reviews[0].stars, 5)
console.log('Manual transfer, promotions, price validation and verified review passed')
if (!process.env.TEST_SERVER) await db.close()
