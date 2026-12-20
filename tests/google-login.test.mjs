import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const file = new URL('../src/lib/googleReturn.ts', import.meta.url)
const { outputText } = ts.transpileModule((await readFile(file, 'utf8')).replace("import.meta.env.VITE_SUPABASE_URL", "'https://project.supabase.co'"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
})
const origin = 'https://www.umeedoflife.site'
const callback = '/marketplace/login'
function tab() {
  const storage = new Map()
  return (path) => {
    const location = new URL(path, origin)
    location.replace = url => { location.href = new URL(url, origin).href }
    const history = {
      replaceState(state, _, url) {
        this.state = state
        location.href = new URL(url, origin).href
      },
    }
    const sessionStorage = {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    }
    const exports = {}
    runInNewContext(outputText, { exports, location, history, sessionStorage, URLSearchParams, URL })
    return { ...exports, location, history }
  }
}

test('Google returns to the initiating web login once, retaining the buyer destination', () => {
  for (const page of [callback, '/management/login', '/marketplace/vendor', '/marketplace/vendor/login', '/marketplace/vendor/apply']) {
    const visit = tab()
    visit(page).rememberGoogleLogin('/marketplace/orders')
    const result = visit(callback + '#access_token=mock')
    assert.equal(result.location.pathname, page === '/marketplace/vendor' ? page + '/login' : page)
    assert.equal(result.googleReturn.from, page === callback ? '/marketplace/orders' : undefined)
    assert.equal(visit(callback + '#access_token=mock').location.pathname, callback)
  }
})

test('apps isolate PKCE callbacks and a browser with no context never exposes the code', () => {
  for (const page of ['/apps/life/login', '/apps/marketplace/login']) {
    const visit = tab()
    visit(page).rememberGoogleLogin()
    const code = randomUUID()
    const path = callback + '?code=' + code
    const browser = tab()(path)
    assert.equal(browser.googleReturn.expired, true)
    assert.equal(browser.location.search, '')
    assert.equal(visit(path).location.href, origin + page + '?code=' + code)
  }
})

test('Google cancellation, invalid app codes and unexpected redirect destinations', () => {
  const visit = tab()
  visit('/management/login').rememberGoogleLogin()
  const result = visit(callback + '#error=access_denied')
  assert.equal(result.googleReturn.failed, true)
  assert.equal(result.location.href, origin + '/management/login')
  assert.equal(visit(callback + '?code=bad%26redirect%3Dhttps://example.com').googleReturn.returnUrl, undefined)
  assert.throws(() => visit('/unrelated').rememberGoogleLogin())
})

for (const [app, pkg] of [['life', 'team'], ['marketplace', 'marketplace']]) {
  test(app + ' keeps the Android app identity across the browser round trip', () => {
    for (const direct of ['0', '1']) {
      const visit = tab()
      const challenge = 'x'.repeat(43)
      const { location } = visit('/auth/android/' + app + '#challenge=' + challenge + '&direct=' + direct)
      const path = direct === '1' ? '/apps/' + app + '/google-return' : callback
      assert.equal(location.origin, 'https://project.supabase.co')
      assert.equal(location.searchParams.get('redirect_to'), origin + path)
      assert.equal(location.searchParams.get('code_challenge'), challenge)
      assert.equal(location.searchParams.get('code_challenge_method'), 's256')
      assert.equal(location.searchParams.get('provider'), 'google')
      const code = randomUUID()
      const result = visit(path + '?code=' + code)
      assert.equal(result.location.search, '')
      assert.equal(result.googleReturn.returnApp, app)
      assert.equal(result.googleReturn.returnUrl, 'site.umeedoflife.' + pkg + '://google/return?code=' + code)
    }
  })
}

test('Android return rejects crossed destinations, invalid challenges and access tokens', () => {
  const visit = tab()
  assert.equal(visit('/auth/android/life#challenge=bad').googleReturn.expired, true)
  visit('/auth/android/life#challenge=' + 'y'.repeat(43))
  assert.equal(visit('/apps/marketplace/google-return?code=' + randomUUID()).googleReturn.expired, true)
  const invalid = visit('/apps/life/google-return#access_token=mock')
  assert.equal(invalid.googleReturn.returnUrl, 'site.umeedoflife.team://google/return?cancelled=1')
  assert.equal(invalid.location.hash, '')
})
