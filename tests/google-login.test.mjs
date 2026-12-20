import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const file = new URL('../src/lib/googleReturn.ts', import.meta.url)
const { outputText } = ts.transpileModule(await readFile(file, 'utf8'), {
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
    runInNewContext(outputText, { exports, location, history, sessionStorage, URLSearchParams })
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

test('apps isolate PKCE callbacks and external browsers only offer the code', () => {
  for (const page of ['/apps/life/login', '/apps/marketplace/login']) {
    const visit = tab()
    visit(page).rememberGoogleLogin()
    const code = randomUUID()
    const path = callback + '?code=' + code
    const browser = tab()(path)
    assert.equal(browser.googleReturn.appCode, code)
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
  assert.equal(visit(callback + '?code=bad%26redirect%3Dhttps://example.com').googleReturn.appCode, undefined)
  assert.throws(() => visit('/unrelated').rememberGoogleLogin())
})
