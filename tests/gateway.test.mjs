import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { raast, signedEvent } from '../supabase/functions/_shared/safepay.ts'
import { normalizeWallet, isWallet, countdown } from '../src/lib/payments.ts'

const config = { apiKey:'merchant-fixture', secret:'mock-only', webhookSecret:'mock-webhook-only' }
const id = randomUUID()
const token = 'track_' + randomUUID()
const order = { order:id, minor:250000, tracker:token, state:'pending', lease:randomUUID() }
const base = { token, environment:'production', intent:'RAAST', mode:'payment',
  purchase_totals:{quote_amount:{amount:250000,currency:'PKR'}} }
const payment = { kind:'DYNAMIC_QR', status:'CAPTURED', payment_id:'pm_' + randomUUID() }
const result = { ...base, state:'TRACKER_ENDED', raast_payment:payment }
const raw = Buffer.from(JSON.stringify({type:'payment.succeeded',merchant_api_key:config.apiKey,
  data:{tracker:token,amount:250000,currency:'PKR',metadata:{order_id:id},intent:'RAAST'}}))
const sign = bytes => createHmac('sha512',config.webhookSecret).update(bytes).digest('hex')

function fixture(tracker=result, available=true) {
  const calls=[], requests=[]
  const client = raast(config,async args => {
    calls.push(args)
    return args.p_action==='poll' && !tracker ? {...order,tracker:null} : order
  },async (url,init)=>{
    const path = new URL(url).pathname
    assert.equal(new URL(url).origin,'https://api.getsafepay.com')
    requests.push(path)
    const json = obj => Response.json({data:obj})
    if(path==='/client/passport/v1/token') {
      assert.equal(init.headers['X-SFPY-MERCHANT-SECRET'],config.secret)
      return json('test-token')
    }
    if(path==='/order/payments/v3/') {
      assert.equal(JSON.parse(init.body).amount,order.minor)
      assert.equal(JSON.parse(init.body).metadata.order_id,order.order)
      return json({tracker:{...base,state:'TRACKER_STARTED'},capabilities:{RAAST:available}})
    }
    assert.equal(init.headers.Authorization,'Bearer test-token')
    if(path==='/order/payments/v3/'+token) {
      assert.deepEqual(JSON.parse(init.body),{payload:{raast:{kind:'DYNAMIC_QR',expiry_in_minutes:10}}})
      return json({tracker:{token,raast_payment:{kind:'DYNAMIC_QR',qr_code:{code:'PAYMENT TEST FIXTURE ONLY'},expires_at:{seconds:1900000000}}}})
    }
    assert.equal(path,'/order/payments/v3/'+token+'/status')
    return json({tracker})
  })
  return {calls,requests,client}
}

test('new checkouts attach the exact provider QR, never a client-provided value',async()=>{
  const {client,calls}=fixture(null)
  assert.equal(await client.poll(id,'buyer'),200)
  assert.equal(calls[1].p_action,'attach')
  assert.equal(calls[1].p_tracker,token)
  assert.equal(calls[1].p_qr,'PAYMENT TEST FIXTURE ONLY')
  const denied=fixture(null,false)
  assert.equal(await denied.client.poll(id,'buyer'),503)
  assert.equal(denied.calls[1].p_action,'abort')
})

test('forged webhooks are refused before contacting the database or gateway',async()=>{
  assert.equal(await signedEvent(raw,sign(raw),config.webhookSecret),true)
  const {client,calls,requests}=fixture()
  assert.equal(await client.webhook(raw,'no-signature'),401)
  assert.equal(await client.webhook(Buffer.concat([raw, Buffer.from(' ')]),sign(raw)),401)
  assert.deepEqual(calls,[]); assert.deepEqual(requests,[])
})

test('a signed webhook triggers independent status verification and amount checks',async()=>{
  const {client,calls}=fixture()
  assert.equal(await client.webhook(raw,sign(raw)),204)
  assert.deepEqual(calls.map(x=>x.p_action),['lookup','confirm'])
  assert.equal(calls[1].p_transaction,payment.payment_id)
  assert.equal(calls[1].p_minor,order.minor)
  for(const change of [{amount:1},{currency:'USD'},{metadata:{order_id:'other'}}]) {
    const event=JSON.parse(raw); Object.assign(event.data,change)
    const bytes=Buffer.from(JSON.stringify(event))
    assert.equal(await client.webhook(bytes,sign(bytes)),400)
  }
  assert.equal(calls.filter(x=>x.p_action==='confirm').length,1)
})

test('unknown trackers, currency changes, sandbox results and unfinished transfers never settle',async()=>{
  for(const bad of [{token:'track_'+randomUUID()},{intent:'OTHER'},{environment:'sandbox'},
    {purchase_totals:{quote_amount:{amount:25,currency:'PKR'}}},
    {purchase_totals:{quote_amount:{amount:250000,currency:'USD'}}}]) {
    const {client,calls}=fixture({...result,...bad})
    await assert.rejects(client.poll(id,'buyer'),/did not match/)
    assert.equal(calls.length,1)
  }
  for(const pending of [{state:'TRACKER_STARTED'}, {raast_payment:{...payment, status:'INITIATED'}}]) {
    const {client,calls}=fixture({...result,...pending})
    assert.equal(await client.webhook(raw,sign(raw)),503)
    assert.equal(calls.length,1)
  }
})

test('local wallet formats and countdown',()=>{
  assert.equal(normalizeWallet('+92 300-0000000'),'03000000000')
  assert.ok(isWallet('0300 0000000'))
  assert.ok(!isWallet('0300'))
  assert.equal(countdown(599100),'10:00')
  assert.equal(countdown(-1000),'00:00')
})
