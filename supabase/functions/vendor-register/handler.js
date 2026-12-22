const origins = new Set(['https://umeedoflife.site', 'https://www.umeedoflife.site'])
const encoder = new TextEncoder()

export async function register(req, { publicKeys, client }) {
  const origin = req.headers.get('origin') || ''
  const headers = {
    'Access-Control-Allow-Origin': origins.has(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
  const respond = (status, code) => Response.json({ code }, { status, headers })
  if (!origins.has(origin)) return respond(403, 'origin')
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return respond(405, 'method')
  const key = req.headers.get('apikey')
  if (!key || !publicKeys.includes(key)) return respond(401, 'client')
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 4096
  )
    return respond(400, 'invalid')

  const body = await req.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body?.password
  if (
    !name ||
    name.length > 150 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    encoder.encode(password).length > 72
  )
    return respond(400, 'invalid')
  try {
    const ip =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      'unknown'
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode('vendor-register:' + ip))
    const bucket = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
    const limit = await client.rpc('vendor_signup_allowed', { p_bucket: bucket })
    if (limit.error) return respond(503, 'unavailable')
    if (limit.data !== true) return respond(429, 'slow_down')

    // New accounts only. Never confirm, modify or reset an existing account.
    // The database trigger assigns applicant and creates a draft, never an approved store.
    const { data, error } = await client.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { intent: 'vendor', full_name: name },
      app_metadata: { vendor_signup: 'self_service', vendor_email_proof: false },
    })
    if (error) {
      if (['email_exists', 'user_already_exists'].includes(error.code)) return respond(409, 'existing')
      if (error.code === 'weak_password') return respond(400, 'weak_password')
      if (error.status === 429) return respond(429, 'slow_down')
      return respond(error.status === 422 ? 400 : 503, error.status === 422 ? 'invalid' : 'unavailable')
    }
    return data?.user?.id ? respond(201, 'created') : respond(503, 'unavailable')
  } catch {
    return respond(503, 'unavailable')
  }
}
