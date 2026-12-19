import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import handler from '../api/vendor-product-image.js'

const url = 'https://shop.example.test/api/vendor-product-image'
const image = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const path = randomUUID() + '/' + randomUUID() + '.png'
const headers = { authorization: 'Bearer test-session', 'content-type': 'image/png', 'x-upload-path': path }

const submit = (extra = {}, body = image) =>
  handler.fetch(new Request(url, { method: 'POST', headers: { ...headers, ...extra }, body }))

test.beforeEach((t) => {
  const oldUrl = process.env.VITE_SUPABASE_URL,
    oldKey = process.env.VITE_SUPABASE_ANON_KEY
  t.after(() => {
    if (oldUrl === undefined) delete process.env.VITE_SUPABASE_URL
    else process.env.VITE_SUPABASE_URL = oldUrl
    if (oldKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY
    else process.env.VITE_SUPABASE_ANON_KEY = oldKey
  })
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co'
  process.env.VITE_SUPABASE_ANON_KEY = 'test-publishable-key'
})

test('the image retry accepts only a bounded POST in a single account folder', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected request')
  })
  assert.equal((await handler.fetch(new Request(url))).status, 405)
  assert.equal((await submit({ authorization: '' })).status, 401)
  assert.equal((await submit({ 'x-upload-path': '../other/' + path })).status, 400)
  assert.equal((await submit({ 'content-type': 'video/mp4' })).status, 400)
  assert.equal((await submit({}, new Uint8Array(0))).status, 413)
  assert.equal((await submit({}, new Uint8Array(3 * 1024 * 1024 + 1))).status, 413)
  assert.equal(network.mock.callCount(), 0)
})

test('retry forwards only the existing seller session, preserves bytes and respects Storage responses', async (t) => {
  const key = 'product-images/' + path
  let response = Response.json({ Key: key })
  const network = t.mock.method(globalThis, 'fetch', async () => response)
  const saved = await submit({ cookie: 'private=skip', 'x-upsert': 'true', apikey: 'ignore' })
  assert.equal(saved.status, 200)
  assert.deepEqual(await saved.json(), { code: 'stored' })
  const [target, options] = network.mock.calls[0].arguments
  assert.equal(target, 'https://example.supabase.co/storage/v1/object/' + key)
  assert.equal(options.method, 'POST')
  assert.equal(options.redirect, 'error')
  assert.deepEqual(new Uint8Array(options.body), image)
  assert.equal(options.headers.cookie, undefined)
  assert.equal(options.headers.authorization, headers.authorization)
  assert.equal(options.headers.apikey, 'test-publishable-key')
  assert.equal(options.headers['x-upsert'], 'false')

  response = Response.json({ statusCode: '403', message: 'private detail' }, { status: 400 })
  const denied = await submit()
  assert.equal(denied.status, 403)
  assert.deepEqual(await denied.json(), { code: 'upload' })
  response = Response.json({ code: 'ResourceAlreadyExists' }, { status: 400 })
  assert.equal((await submit()).status, 409)
  response = Response.json({ Key: 'wrong-key' })
  assert.equal((await submit()).status, 502)
})
