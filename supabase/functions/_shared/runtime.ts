import { raast } from './safepay.ts'

function env(name: string) {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error('Missing server configuration')
  return value
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

export async function handler(req: Request, webhook: boolean) {
  const reply = (status: number) => new Response(null, { status, headers: webhook ? {} : cors })
  if (!webhook && req.method === 'OPTIONS') return reply(204)
  if (req.method !== 'POST') return reply(405)
  if (Number(req.headers.get('content-length')) > 65536) return reply(413)
  try {
    const url = env('SUPABASE_URL')
    const key = env('SUPABASE_SERVICE_ROLE_KEY')
    const client = raast({
      apiKey: env('SAFEPAY_API_KEY'), secret: env('SAFEPAY_SECRET_KEY'), webhookSecret: env('SAFEPAY_WEBHOOK_SECRET'),
    }, async args => {
      const answer = await fetch(url + '/rest/v1/rpc/mp_gateway', {
        method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(args), signal: AbortSignal.timeout(5500), redirect: 'error',
      })
      if (!answer.ok) throw new Error('RPC unavailable')
      return answer.json()
    })
    const raw = new Uint8Array(await req.arrayBuffer())
    if (raw.length > 65536) return reply(413)
    if (webhook) return reply(await client.webhook(raw, req.headers.get('x-sfpy-signature') || ''))
    const authorization = req.headers.get('Authorization') || ''
    if (!/^Bearer \S+$/i.test(authorization)) return reply(401)
    const user = await fetch(url + '/auth/v1/user', {
      headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: authorization },
      signal: AbortSignal.timeout(5000), redirect: 'error',
    })
    if (!user.ok) return reply(401)
    const { id } = await user.json()
    const { order_id } = JSON.parse(new TextDecoder().decode(raw))
    if (!id || typeof order_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(order_id)) return reply(400)
    return reply(await client.poll(order_id, id))
  } catch (error) {
    // Never echo or log request contents, tokens, secrets, or upstream error bodies.
    return reply(error instanceof SyntaxError ? 400 : 503)
  }
}
