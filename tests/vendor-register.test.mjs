import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from '../supabase/functions/vendor-register/handler.js'

const form = { name: '  Sample Shop ', email: ' Test@Example.COM ', password: 'test-password-1' }
function submit(
  body,
  { allowed = true, origin = 'https://umeedoflife.site', apikey = 'public-key', error = null } = {},
) {
  const accounts = []
  const req = new Request('https://example.test/', {
    method: 'POST',
    headers: { origin, apikey, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const client = {
    async rpc(name, { p_bucket }) {
      assert.equal(name, 'vendor_signup_allowed')
      assert.match(p_bucket, /^[a-f0-9]{64}$/)
      return { data: allowed }
    },
    auth: {
      admin: {
        async createUser(user) {
          accounts.push(user)
          return error ? { error } : { data: { user: { id: 'private-id' } } }
        },
      },
    },
  }
  return register(req, { publicKeys: ['public-key'], client }).then(async (r) => ({
    accounts,
    status: r.status,
    data: await r.json(),
  }))
}

test('only a new vendor applicant can be created and no credentials are returned', async () => {
  const r = await submit({
    ...form,
    role: 'ceo',
    user_metadata: { intent: 'staff' },
    app_metadata: { role: 'ceo' },
  })
  assert.equal(r.status, 201)
  assert.deepEqual(r.accounts, [
    {
      email: 'test@example.com',
      password: form.password,
      email_confirm: true,
      user_metadata: { intent: 'vendor', full_name: 'Sample Shop' },
      app_metadata: { vendor_signup: 'self_service', vendor_email_proof: false },
    },
  ])
  assert.deepEqual(r.data, { code: 'created' })
})

test('invalid requests, wrong client and throttled signups create nothing', async () => {
  for (const [body, opts, code] of [
    [{ ...form, name: ' ' }, {}, 400],
    [{ ...form, password: 'tiny' }, {}, 400],
    [{ ...form, email: 'invalid' }, {}, 400],
    [form, { origin: 'https://wrong.example' }, 403],
    [form, { apikey: 'wrong' }, 401],
    [form, { allowed: false }, 429],
  ]) {
    const r = await submit(body, opts)
    assert.equal(r.status, code)
    assert.deepEqual(r.accounts, [])
  }
})

test('existing emails never trigger a password update or account confirmation', async () => {
  const r = await submit(form, { error: { code: 'email_exists', status: 422 } })
  assert.equal(r.status, 409)
  assert.deepEqual(r.data, { code: 'existing' })
  assert.equal(r.accounts.length, 1)
})
