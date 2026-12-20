// Keep the existing Supabase redirect allowlist. Restore the login page before
// selecting a router basename or creating a Supabase client (each app has its own).
export const callbackPath = '/marketplace/login'
const pages = [
  callbackPath, '/management/login', '/marketplace/vendor/login', '/marketplace/vendor/apply',
  '/apps/life/login', '/apps/marketplace/login',
]
const pendingKey = 'umeed_google_login'
export const validAppCode = (value: string) => /^[a-zA-Z0-9_-]{20,256}$/.test(value)

export function rememberGoogleLogin(from?: string) {
  const path = location.pathname.replace(/\/$/, '')
  const page = path === '/marketplace/vendor' ? '/marketplace/vendor/login' : path
  if (!pages.includes(page)) throw new Error('Unknown login page')
  sessionStorage.setItem(pendingKey, JSON.stringify({ page, from, time: Date.now() }))
}

function readPending() {
  try {
    const value = sessionStorage.getItem(pendingKey)
    sessionStorage.removeItem(pendingKey)
    if (value) {
      const { page, from, time } = JSON.parse(value)
      if (pages.includes(page) && Date.now() - time < 15 * 60_000) return { page, from }
    }
  } catch { /* Login can still finish on the default page. */ }
}

function restoreLogin() {
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.slice(1))
  const code = params.get('code')
  const failed = params.has('error') || hash.has('error')
  if (![callbackPath, '/'].includes(location.pathname) || !(failed || code || hash.has('access_token'))) return {}
  const pending = readPending()
  if (!failed && code && validAppCode(code)) {
    // Only the dashboard apps use PKCE. The system browser has no verifier.
    // Never send a session or bearer token through a link to an installed app.
    history.replaceState(null, '', callbackPath)
    if (pending?.page.startsWith('/apps/')) {
      location.replace(pending.page + '?code=' + encodeURIComponent(code))
      return { redirecting: true }
    }
    return { appCode: code }
  }
  if (!pending && !failed) return {}
  const page = pending?.page ?? callbackPath
  const cancelled = failed || page.startsWith('/apps/')
  // Supabase clears the URL hash during initialization, which can reset history.state.
  const from = page === callbackPath && !cancelled ? pending?.from : undefined
  history.replaceState(null, '', page + (cancelled ? '' : location.hash))
  return { failed: cancelled, from }
}

export const googleReturn = restoreLogin()
