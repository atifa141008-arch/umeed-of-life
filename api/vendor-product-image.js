// A same-origin retry for small product images if the browser cannot reach Storage.
// The destination is fixed and Supabase enforces the same user and folder policies
// as a direct upload. Never use a service key here or forward cookies.
const maxBytes = 3 * 1024 * 1024
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
const imagePath = new RegExp('^' + uuid + '/' + uuid + '\\.(jpeg|png|webp)$')
const reply = (status, code) => Response.json({ code }, { status, headers: { 'Cache-Control': 'no-store' } })

export default {
  async fetch(request) {
    if (request.method !== 'POST') return reply(405, 'method')
    const auth = request.headers.get('authorization')
    if (!auth || !/^Bearer [^\s]+$/i.test(auth)) return reply(401, 'session')
    const path = request.headers.get('x-upload-path') || ''
    const match = imagePath.exec(path)
    const type = request.headers.get('content-type')
    if (!match || type !== 'image/' + match[1]) return reply(400, 'image')
    if (Number(request.headers.get('content-length')) > maxBytes) return reply(413, 'size')

    const origin = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
    const apikey = process.env.VITE_SUPABASE_ANON_KEY?.trim()
    if (!origin || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origin) || !apikey) return reply(503, 'unavailable')
    try {
      const bytes = await request.arrayBuffer()
      if (!bytes.byteLength || bytes.byteLength > maxBytes) return reply(413, 'size')
      const key = 'product-images/' + path
      const upstream = await fetch(origin + '/storage/v1/object/' + key, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: { apikey, authorization: auth, 'content-type': type, 'x-upsert': 'false', 'cache-control': 'max-age=3600' },
        body: bytes,
      })
      const body = await upstream.json().catch(() => null)
      if (upstream.ok) return body?.Key === key ? reply(200, 'stored') : reply(502, 'unconfirmed')
      if (
        ['ResourceAlreadyExists', 'KeyAlreadyExists', 'Duplicate'].includes(body?.code) ||
        /already exists/i.test(body?.message || '')
      )
        return reply(409, 'duplicate')
      const status = Number(body?.statusCode || upstream.status)
      return reply([400, 401, 403, 413, 415, 429].includes(status) ? status : 502, 'upload')
    } catch {
      return reply(502, 'unavailable')
    }
  },
}
