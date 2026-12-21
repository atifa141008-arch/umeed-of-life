import assert from 'node:assert/strict'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage; create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);
create table auth.users(id uuid primary key,email text);
create table public.profiles(id uuid, role text,email text,full_name text);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function public.my_role() returns text language sql stable security definer set search_path=public as $$ select role from public.profiles where id=auth.uid() $$;
create table public.staff_registrations(id uuid primary key,user_id uuid,status text,assigned_role text,review_note text,reviewed_by uuid,reviewed_at timestamptz);
create table public.audit_logs(created_at timestamptz default now(), actor uuid,action text,entity text,details jsonb);
create function public.has_perm(text) returns boolean language sql as $$ select public.my_role() in ('ceo','co_ceo','it_manager') $$;`)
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
await db.exec(
  'begin;' +
    fs.readFileSync(
      new URL('../../../supabase/migrations/20261221060000_essential_management_roles.sql', import.meta.url),
      'utf8',
    ) +
    ';commit;',
)
const ids = {}
for (const role of [
  'ceo',
  'co_ceo',
  'head',
  'team',
  'it_manager',
  'finance_manager',
  'buyer',
  'seller',
  'marketplace_staff',
  'marketplace_head',
  'developer',
  'essential_finance',
  'customer',
  'vendor',
]) {
  ids[role] = randomUUID()
  await db.query('insert into auth.users values($1,$2)', [ids[role], role + '@test.dev'])
  await db.query('insert into profiles values($1,$2,$3,$2)', [
    ids[role],
    ['head', 'team', 'buyer', 'seller'].includes(role) ? 'customer' : role,
    role + '@test.dev',
  ])
}
async function asRole(role) {
  await db.exec(
    "reset role;set test.uid='" + (ids[role] || '') + "';set role " + (ids[role] ? 'authenticated' : 'anon'),
  )
}
export async function call(role, action = 'load', payload = {}) {
  await asRole(role)
  return (await db.query('select public.essential_shop($1,$2) as result', [action, JSON.stringify(payload)]))
    .rows[0].result
}
const registration = randomUUID()
await db.query('insert into staff_registrations (id,user_id,status) values ($1,$2,$3)', [
  registration,
  ids.customer,
  'new',
])
// Reproduce a profile with two assignments before the upgrade.
await db.query("insert into essential_store.staff values($1,'head')", [ids.marketplace_head])
await db.query("insert into audit_logs(actor,action,details) values($1,'set_essential_role',$2)", [
  ids.ceo,
  JSON.stringify({ user: ids.marketplace_head, role: 'essential_head' }),
])
await db.exec(
  'begin;' +
    fs.readFileSync(
      new URL('../../../supabase/migrations/20261221070000_single_account_role.sql', import.meta.url),
      'utf8',
    ) +
    ';commit;',
)
async function assign(actor, user, role, expected = 'customer', reg = null) {
  await asRole(actor)
  await db.query('select public.assign_account_role($1,$2,$3,$4,$5)', [
    ids[user],
    role,
    expected,
    reg,
    'Checked',
  ])
}
async function actual(user, expectedRole, job) {
  assert.equal((await call(user)).job, job)
  assert.equal((await db.query('select public.my_role() as role')).rows[0].role, expectedRole)
}
await actual('marketplace_head', 'essential_head', 'head')
await actual('finance_manager', 'finance_manager', 'customer')
for (const r of ['guest', 'customer', 'it_manager', 'marketplace_staff', 'finance_manager', 'developer']) {
  await assert.rejects(assign(r, 'buyer', 'essential_head'))
  await assert.rejects(assign(r, 'buyer', 'developer'))
}
await assert.rejects(assign('co_ceo', 'buyer', 'developer'))
await assert.rejects(assign('co_ceo', 'developer', 'essential_head', 'developer'))
await assert.rejects(assign('ceo', 'ceo', 'customer', 'ceo'))
await assert.rejects(assign('ceo', 'vendor', 'essential_staff', 'vendor'))
await assert.rejects(assign('ceo', 'buyer', 'none'))
await assert.rejects(assign('ceo', 'buyer', 'essential_staff', 'customer', registration))
await actual('buyer', 'customer', 'customer')
await assign('ceo', 'customer', 'essential_staff', 'customer', registration)
await actual('customer', 'essential_staff', 'team')
await assert.rejects(call('customer', 'settings', { delivery: 10 }))
await db.exec('reset role')
const decision = (await db.query('select * from staff_registrations')).rows[0]
assert.equal(decision.assigned_role, 'essential_staff')
assert.equal(decision.status, 'assigned')
assert.equal(decision.reviewed_by, ids.ceo)
await assert.rejects(assign('ceo', 'customer', 'essential_head', 'customer'))
await assign('co_ceo', 'customer', 'essential_head', 'essential_staff')
await actual('customer', 'essential_head', 'head')
await call('customer', 'settings', { delivery: 15, pickup: 'Test' })
await assert.rejects(assign('customer', 'buyer', 'essential_staff'))
await assert.rejects(assign('it_manager', 'customer', 'customer', 'essential_head'))
await assign('ceo', 'customer', 'developer', 'essential_head')
await actual('customer', 'developer', 'customer')
await assign('ceo', 'customer', 'customer', 'developer')
await assign('ceo', 'marketplace_staff', 'essential_finance', 'marketplace_staff')
await actual('marketplace_staff', 'essential_finance', 'finance')
await call('ceo', 'staff', { email: 'marketplace_staff@test.dev', job: 'remove' })
await actual('marketplace_staff', 'customer', 'customer')
await assert.rejects(call('ceo', 'staff', { email: 'developer@test.dev', job: 'head' }))
await asRole('ceo')
await assert.rejects(
  db.query("select public.set_essential_role($1,'essential_staff','none')", [ids.customer]),
)
await db.query("select public.set_user_role($1,'marketplace_head')", [ids.marketplace_head])
await actual('marketplace_head', 'marketplace_head', 'customer')
await db.exec('reset role')
assert.equal(
  (await db.query("select count(*)::int as n from audit_logs where action='set_role'")).rows[0].n,
  7,
)
console.log(
  'Migration, single-role transitions, Developer guards, registration, audit and stale changes passed',
)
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
await assign('ceo', 'seller', 'essential_head')
await actual('seller', 'essential_head', 'head')
assert.equal((await call('seller')).partner, false)
await assert.rejects(call('seller', 'checkout', purchase))
await assign('ceo', 'seller', 'customer', 'essential_head')
assert.equal((await call('seller')).partner, true)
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
await assert.rejects(move('essential_finance', 'paid', { amount: 500 }))
await move('essential_finance', 'paid')
await assert.rejects(move('essential_finance', 'paid'))
assert.equal((await call('seller')).ledger[0].amount, 400)
const payout = await call('seller', 'withdraw', { token: randomUUID(), amount: 300, account: 'test' })
await assert.rejects(call('seller', 'withdraw', { token: randomUUID(), amount: 300, account: 'test' }))
await assert.rejects(call('essential_finance', 'payout', { ...payout, status: 'paid', reference: 'tx' }))
await call('head', 'payout', { ...payout, status: 'approved' })
await call('essential_finance', 'payout', { ...payout, status: 'paid', reference: 'tx' })
await move('seller', 'return requested')
await move('team', 'received', { restock: true })
await move('essential_finance', 'refunded')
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
await call('essential_finance', 'order', { ...oid, status: 'paid', amount: 1100, reference: 'tx-1' })
for (const status of ['packed', 'shipped', 'delivered'])
  await call('team', 'order', { ...oid, status, reference: 'tracking' })
await call('buyer', 'review', { id: store.items[0].id, stars: 5, body: 'Great' })
assert.equal((await call('guest')).items[0].reviews[0].stars, 5)
console.log('Manual transfer, promotions, price validation and verified review passed')
if (!process.env.TEST_SERVER) await db.close()
