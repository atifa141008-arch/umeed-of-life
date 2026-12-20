// This runs before routing and Supabase initialization. Only the originating
// WebView owns the PKCE verifier. The browser never needs it or a session token.
export const callbackPath = '/marketplace/login'
const pages = [
  callbackPath, '/management/login', '/marketplace/vendor/login', '/marketplace/vendor/apply',
  '/apps/life/login', '/apps/marketplace/login',
]
const pendingKey = 'umeed_google_login'
const validCode = (value: string) => /^[a-zA-Z0-9_-]{20,256}$/.test(value)
const validChallenge = (value: string) => /^[a-zA-Z0-9_-]{43}$/.test(value)
type App = 'life' | 'marketplace'
type Pending = { page: string; from?: string; android?: App; time: number }
type Result = { failed?: boolean; from?: string; redirecting?: boolean; returnApp?: App; returnUrl?: string; expired?: boolean }

export function rememberGoogleLogin(from?: string) {
  const path = location.pathname.replace(/\/$/, '')
  const page = path === '/marketplace/vendor' ? '/marketplace/vendor/login' : path
  if (!pages.includes(page)) throw new Error('Unknown login page')
  sessionStorage.setItem(pendingKey, JSON.stringify({ page, from, time: Date.now() }))
}

function readPending(): Pending | undefined {
  try {
    const value = sessionStorage.getItem(pendingKey)
    sessionStorage.removeItem(pendingKey)
    if (value) {
      const pending = JSON.parse(value)
      if (pages.includes(pending.page) && Date.now() - pending.time < 15 * 60_000) return pending
    }
  } catch { /* Missing storage cannot be used to select a return app. */ }
}

// WebView opens this same-site URL in the system browser. Pass the public
// challenge in the fragment, never a caller-controlled destination URL.
export function launchAndroid(app: App, authorize: string) {
  const query = new URL(authorize).searchParams
  const challenge = query.get('code_challenge') || ''
  if (!validChallenge(challenge) || query.get('code_challenge_method')?.toLowerCase() !== 's256') {
    throw new Error('Could not start secure sign-in')
  }
  const direct = navigator.userAgent.includes('UmeedDashboard/2')
  location.assign('/auth/android/' + app + '#' + new URLSearchParams({ challenge, direct: direct ? '1' : '0' }))
}

function restoreLogin(): Result {
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.slice(1))
  const start = /^\/auth\/android\/(life|marketplace)$/.exec(location.pathname)?.[1] as App | undefined
  if (start) {
    const challenge = hash.get('challenge') || ''
    history.replaceState(null, '', location.pathname)
    if (!validChallenge(challenge)) return { expired: true }
    try {
      sessionStorage.setItem(pendingKey, JSON.stringify({ page: '/apps/' + start + '/login', android: start, time: Date.now() }))
      const endpoint = new URL('/auth/v1/authorize', import.meta.env.VITE_SUPABASE_URL)
      const target = hash.get('direct') === '1' ? '/apps/' + start + '/google-return' : callbackPath
      endpoint.search = new URLSearchParams({
        provider: 'google', redirect_to: location.origin + target, code_challenge: challenge,
        code_challenge_method: 's256', prompt: 'select_account',
      }).toString()
      location.replace(endpoint.href)
      return { redirecting: true }
    } catch { return { expired: true } }
  }

  const direct = /^\/apps\/(life|marketplace)\/google-return$/.exec(location.pathname)?.[1] as App | undefined
  const code = params.get('code')
  const failed = params.has('error') || hash.has('error')
  if (!direct && (![callbackPath, '/'].includes(location.pathname) || !(failed || code || hash.has('access_token')))) return {}
  const pending = readPending()
  if (direct || pending?.android || code) {
    history.replaceState(null, '', location.pathname)
    if (direct && pending?.android && pending.android !== direct) return { expired: true }
    const app = direct || pending?.android
    if (app === 'life' || app === 'marketplace') {
      const packageName = app === 'life' ? 'site.umeedoflife.team' : 'site.umeedoflife.marketplace'
      const result = !failed && code && validCode(code) ? 'code=' + encodeURIComponent(code) : 'cancelled=1'
      const returnUrl = packageName + '://google/return?' + result
      return { returnApp: app, returnUrl }
    }
    if (!failed && code && validCode(code) && pending?.page.startsWith('/apps/')) {
      location.replace(pending.page + '?code=' + encodeURIComponent(code))
      return { redirecting: true }
    }
    return { expired: true }
  }
  if (!pending && !failed) return {}
  const page = pending?.page ?? callbackPath
  const cancelled = failed || page.startsWith('/apps/')
  const from = page === callbackPath && !cancelled ? pending?.from : undefined
  history.replaceState(null, '', page + (cancelled ? '' : location.hash))
  return { failed: cancelled, from }
}

export const googleReturn = restoreLogin()
