// Safepay Raast v3. Keep both secrets, the time-based token and tracker on the server.
export interface Config { apiKey: string; secret: string; webhookSecret: string }
export interface Order { order: string; minor: number; state: string; tracker: string | null; lease?: string; wait?: boolean }
interface Tracker {
  token: string
  state: string
  intent: string
  mode: string
  environment: string
  purchase_totals: { quote_amount: { amount: number; currency: string } }
  raast_payment?: {
    kind: string; status: string; payment_id?: string; qr_code?: { code: string }; expires_at?: { seconds: number }
  }
}
interface ResponseData { tracker: Tracker; capabilities?: { RAAST?: boolean }; raast_payment?: Tracker['raast_payment'] }
export type Rpc = (args: Record<string, unknown>) => Promise<Order | null>

const host = 'https://api.getsafepay.com'
const tokenPattern = /^track_[a-zA-Z0-9_-]{10,100}$/
const encoder = new TextEncoder()

export async function signedEvent(raw: Uint8Array, signature: string, secret: string) {
  if (!secret || !/^[a-f0-9]{128}$/i.test(signature)) return false
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['verify'])
  const bytes = Uint8Array.from(signature.match(/../g)!, octet => parseInt(octet, 16))
  return crypto.subtle.verify('HMAC', key, bytes, new Uint8Array(raw))
}

function validate(t: Tracker, order: Order) {
  const quote = t.purchase_totals?.quote_amount
  if (!tokenPattern.test(t.token) || (order.tracker && t.token !== order.tracker)
      || t.intent !== 'RAAST' || t.mode !== 'payment' || !['live', 'production'].includes(t.environment)
      || quote?.currency !== 'PKR' || !Number.isSafeInteger(order.minor) || quote.amount !== order.minor) {
    throw new Error('Payment details did not match')
  }
}

export function raast(config: Config, rpc: Rpc, send = fetch) {
  async function request<T>(path: string, body?: object, bearer?: string): Promise<T> {
    const response = await send(host + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(8500),
      headers: {
        'Content-Type': 'application/json',
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : { 'X-SFPY-MERCHANT-SECRET': config.secret }),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error('Gateway unavailable')
    const json = await response.json()
    if (!json.data || json.status?.errors?.length) throw new Error('Invalid gateway response')
    return json.data
  }

  async function token() {
    const result = await request<string>('/client/passport/v1/token', {})
    if (typeof result !== 'string' || !result) throw new Error('No checkout token')
    return result
  }

  async function start(order: Order) {
    const setup = await request<ResponseData>('/order/payments/v3/', {
      merchant_api_key: config.apiKey, intent: 'RAAST', mode: 'payment', entry_mode: 'raw',
      currency: 'PKR', amount: order.minor, metadata: { source: 'umeed-marketplace', order_id: order.order },
    })
    validate(setup.tracker, order)
    if (setup.capabilities?.RAAST !== true) throw new Error('Raast is unavailable')
    const tracker = setup.tracker.token
    const pay = await request<ResponseData>('/order/payments/v3/' + tracker,
      { payload: { raast: { kind: 'DYNAMIC_QR', expiry_in_minutes: 10 } } }, await token())
    const qr = pay.tracker.raast_payment ?? pay.raast_payment
    if (pay.tracker.token !== tracker || qr?.kind !== 'DYNAMIC_QR' || !qr.qr_code?.code || !qr.expires_at?.seconds)
      throw new Error('QR was not issued')
    await rpc({ p_action: 'attach', p_id: order.order, p_lease: order.lease, p_tracker: tracker,
      p_qr: qr.qr_code.code, p_expires: new Date(qr.expires_at.seconds * 1000).toISOString() })
  }

  async function check(order: Order) {
    if (!order.tracker || !tokenPattern.test(order.tracker)) throw new Error('Unrecognised tracker')
    const data = await request<ResponseData>('/order/payments/v3/' + order.tracker + '/status', undefined, await token())
    const t = data.tracker
    validate(t, order)
    const payment = t.raast_payment ?? data.raast_payment
    if (t.state !== 'TRACKER_ENDED' || payment?.kind !== 'DYNAMIC_QR'
        || !['CAPTURED', 'SETTLED'].includes(payment.status)) return false
    await rpc({ p_action: 'confirm', p_id: order.order, p_tracker: t.token, p_minor: order.minor,
      p_currency: 'PKR', p_transaction: payment.payment_id || t.token })
    return true
  }

  return {
    async poll(id: string, buyer: string) {
      const order = await rpc({ p_action: 'poll', p_id: id, p_buyer: buyer })
      if (!order) return 404
      if (order.wait) return 202
      if (order.tracker) await check(order)
      else {
        try { await start(order) }
        catch {
          await rpc({ p_action: 'abort', p_id: id, p_lease: order.lease })
          return 503
        }
      }
      return 200
    },

    async webhook(raw: Uint8Array, signature: string) {
      if (!await signedEvent(raw, signature, config.webhookSecret)) return 401
      const event = JSON.parse(new TextDecoder().decode(raw))
      if (event.type !== 'payment.succeeded' || event.data?.intent !== 'RAAST') return 204
      const { tracker, metadata, amount, currency } = event.data
      if (!tokenPattern.test(tracker) || event.merchant_api_key !== config.apiKey) return 400
      const order = await rpc({ p_action: 'lookup', p_tracker: tracker })
      if (!order) return 204 // A merchant may use one webhook for other stores.
      if (metadata?.order_id !== order.order || currency !== 'PKR' || amount !== order.minor) return 400
      if (['paid', 'refunded', 'late'].includes(order.state)) return 204
      // A valid notification triggers an independent server-side lookup.
      return await check(order) ? 204 : 503
    },
  }
}
