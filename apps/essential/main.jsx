const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"
    />
    <path
      fill="#FBBC05"
      d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"
    />
  </svg>
)
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Context,
  useStore,
  jobLabels,
  fromManagement,
  android,
  client,
  home,
  authReturn,
  root,
  Icon,
  Field,
  Form,
  Page,
  Empty,
  rpc,
} from './shared'
import { Shop, Product, Bag, Partner } from './Shop'
import { Dashboard, Management } from './Dashboard'
import { Inventory, Control, Orders, Wallet, People, Reports } from './Manage'
import './style.css'

const endpoint = new URL(location.href)
const code = endpoint.searchParams.get('code')
const failed = endpoint.searchParams.has('error') || endpoint.searchParams.has('cancelled')
const handoff = !android && endpoint.searchParams.get('android') === '1'
const redirect =
  'site.umeedoflife.essential://google/return?' +
  (code && /^[a-zA-Z0-9_-]{20,256}$/.test(code) ? 'code=' + encodeURIComponent(code) : 'cancelled=1')
// Keep the registered OAuth callback and installed Android launcher working.
if (code || failed || handoff) history.replaceState(null, '', android ? authReturn : home)
else if (!android && endpoint.pathname !== '/essential')
  history.replaceState(null, '', home + location.search + location.hash)
const listNames = [
  'items',
  'partners',
  'banners',
  'promos',
  'orders',
  'ledger',
  'payouts',
  'team',
  'expenses',
  'history',
]
function App() {
  const [data, setData] = useState(null),
    [user, setUser] = useState(null),
    [busy, setBusy] = useState(false),
    [notice, notify] = useState(''),
    [error, warn] = useState('')
  const [query, search] = useState(''),
    [category, choose] = useState(''),
    [resale, setMode] = useState(localStorage.getItem('essential-mode') === 'true')
  function resell(on) {
    localStorage.setItem('essential-mode', String(on))
    setMode(on)
  }
  const [hash, setHash] = useState(location.hash.slice(1) || 'home')
  const [bag, setBag] = useState(() => JSON.parse(localStorage.getItem('essential-bag') || '{}'))
  const [favorites, setFav] = useState(() => JSON.parse(localStorage.getItem('essential-hearts') || '[]'))
  const loaded = useRef(false),
    lock = useRef(false),
    lastJob = useRef(null),
    loadId = useRef(0)
  function go(page) {
    warn('')
    location.hash = page
    setHash(page)
    window.scrollTo(0, 0)
  }
  function shop(cat = '') {
    choose(cat)
    search('')
    go('shop')
  }
  function updateBag(id, qty) {
    localStorage.removeItem('essential-order')
    const next = { ...bag, [id]: qty }
    if (!qty) delete next[id]
    setBag(next)
    localStorage.setItem('essential-bag', JSON.stringify(next))
  }
  function clear() {
    setBag({})
    localStorage.removeItem('essential-bag')
    localStorage.removeItem('essential-order')
  }
  function heart(id) {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]
    setFav(next)
    localStorage.setItem('essential-hearts', JSON.stringify(next))
  }
  async function run(fn) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn(e.message || 'Could not connect. Try again.')
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  async function logout(message = '') {
    ++loadId.current
    setData(null)
    setUser(null)
    resell(false)
    clear()
    sessionStorage.removeItem('essential-after')
    await client.auth.signOut({ scope: 'local' })
    go('login')
    await refresh()
    warn(message)
  }
  async function refresh(first = false) {
    const n = ++loadId.current
    const {
      data: { session },
    } = await client.auth.getSession()
    const next = await rpc('load')
    if (n !== loadId.current) return
    if ((session?.user.id ?? null) !== next.uid) throw Error('Session expired. Please sign in again.')
    const management = ['ceo', 'head', 'team', 'finance'].includes(next.job)
    const changed = lastJob.current !== next.job
    lastJob.current = next.job
    if (management) next.partner = false
    if (session && !management && next.accountRole) {
      if (fromManagement && !['vendor', 'applicant'].includes(next.accountRole)) {
        sessionStorage.removeItem('essential-site-session')
        location.replace('/management/login')
        return
      }
      return logout('Login credentials do not match.')
    }
    if (android && session && next.job === 'customer' && !next.partner)
      return logout('Login credentials do not match.')
    for (const key of listNames) next[key] ??= []
    setData({ ...next, syncedAt: Date.now() })
    setUser(session?.user || null)
    if (!next.partner) {
      if (localStorage.getItem('essential-mode') === 'true') clear()
      resell(false)
    }
    // A saved checkout or dropshipper destination must never override staff access.
    if (session && management && (first || changed)) {
      sessionStorage.removeItem('essential-after')
      go('dashboard')
    } else if (!first && changed && session) {
      go(next.partner ? 'partner' : 'account')
    } else if (first && session && (android || location.hash === '#login' || code)) {
      const dest = sessionStorage.getItem('essential-after')
      sessionStorage.removeItem('essential-after')
      go(dest || (next.partner ? 'partner' : 'home'))
    }
  }
  async function save(action, body, success = 'Changes saved') {
    const result = await rpc(action, body)
    notify(success)
    try {
      await refresh()
    } catch {
      warn('Saved. Reload to see current data.')
    }
    return result
  }
  function requireLogin(after) {
    if (user) return true
    sessionStorage.setItem('essential-after', after)
    go('login')
    return false
  }
  useEffect(() => {
    const change = () => {
      setHash(location.hash.slice(1) || 'home')
      warn('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    async function start() {
      let message = ''
      if (code) {
        const { error } = await client.auth.exchangeCodeForSession(code)
        if (error) message = 'Sign-in expired. Please try again.'
      }
      if (failed) message = 'Sign-in was cancelled.'
      await refresh(true)
      loaded.current = true
      if (message) warn(message)
    }
    run(start)
    const checkAccess = () => {
      if (!document.hidden && loaded.current && !lock.current)
        refresh().catch(() => warn('Connection interrupted. Refresh to check for updates.'))
    }
    const timer = setInterval(checkAccess, 60000)
    document.addEventListener('visibilitychange', checkAccess)
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && loaded.current) {
        setData(null)
        setUser(null)
        setTimeout(() => refresh().catch(() => warn('Please reload.')), 0)
      }
    })
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkAccess)
      subscription.unsubscribe()
      window.removeEventListener('hashchange', change)
    }
  }, [])
  useEffect(() => {
    if (notice) {
      const i = setTimeout(() => notify(''), 3500)
      return () => clearTimeout(i)
    }
  }, [notice])
  if (!data)
    return (
      <div className="splash">
        <img src={root + 'logo.webp'} alt="Umeed Essential" />
        {error ? (
          <>
            <p>{error}</p>
            <button className="primary" onClick={() => location.replace(android ? authReturn : home)}>
              Try again
            </button>
          </>
        ) : (
          <progress />
        )}
      </div>
    )
  const boss = ['ceo', 'head'].includes(data.job),
    ops = boss || data.job === 'team',
    finance = data.job === 'finance',
    staff = ops || finance
  const tabs = [
    ['dashboard', 'Overview', 'LayoutDashboard'],
    ['orders', 'Orders', 'Package'],
    ...(ops
      ? [
          ['inventory', 'Products', 'Boxes'],
          ['control', 'Storefront', 'Image'],
        ]
      : []),
    ...(boss ? [['people', 'People', 'Users']] : []),
    ...(boss || finance
      ? [
          ['payouts', 'Payouts', 'Wallet'],
          ['reports', 'Reports', 'ChartColumn'],
        ]
      : []),
  ]
  let [page, id] = hash.split('/')
  if (android && !user) page = 'login'
  if (staff && ['partner', 'wallet', 'login'].includes(page)) page = 'dashboard'
  if (
    ['dashboard', 'inventory', 'control', 'people', 'payouts', 'reports'].includes(page) &&
    !tabs.some((t) => t[0] === page && staff)
  )
    page = user ? 'account' : 'login'
  if (['wallet', 'orders', 'alerts'].includes(page) && !user) page = 'login'
  const n = Object.values(bag).reduce((a, b) => a + b, 0)
  const admin = staff && tabs.some((t) => t[0] === page)
  const ctx = {
    ...data,
    user,
    page,
    id,
    go,
    busy,
    run,
    save,
    refresh,
    logout,
    requireLogin,
    notify,
    warn,
    bag,
    updateBag,
    clear,
    favorites,
    heart,
    query,
    search,
    category,
    shop,
    choose,
    resale,
    resell,
    ops,
    boss,
    finance,
    staff,
    tabs,
  }
  const pages = {
    home: <Shop />,
    shop: <Shop />,
    saved: <Shop />,
    product: <Product key={id} />,
    bag: <Bag />,
    partner: <Partner />,
    dashboard: <Dashboard />,
    orders: <Orders />,
    payouts: <Wallet />,
    wallet: <Wallet />,
    inventory: <Inventory />,
    control: <Control />,
    people: <People />,
    reports: <Reports />,
    account: <Account />,
    login: user ? <Account /> : <Login />,
    alerts: <Alerts />,
  }
  const links = [
    ['home', 'Home', 'House'],
    ['shop', 'Shop', 'Store'],
    [staff ? 'dashboard' : 'partner', staff ? 'Dashboard' : 'Resell', staff ? 'LayoutDashboard' : 'Sparkles'],
    ['orders', 'Orders', 'Package'],
    ['account', 'Account', 'UserRound'],
  ]
  const nav = links.map(([to, label, icon]) => (
    <button key={to} className={page === to ? 'current' : ''} onClick={() => go(to)}>
      <Icon name={icon} />
      {label}
    </button>
  ))
  return (
    <Context.Provider value={ctx}>
      <div className="essential">
        {admin ? (
          <Management>
            <React.Fragment key={hash}>{pages[page]}</React.Fragment>
          </Management>
        ) : (
          <>
            {(!android || user) && (
              <>
                <div className="strip">
                  {resale ? 'Dropship mode · Trade prices' : 'Umeed Essential   ✦   Beauty & personal care'}
                </div>
                <header>
                  <div className="wrap row spread">
                    <button className="brand" onClick={() => go('home')}>
                      <img alt="Umeed Essential" src={root + 'logo.webp'} />
                    </button>
                    <nav>{nav}</nav>
                    <div className="row actions">
                      <button
                        aria-label="Search"
                        onClick={() => {
                          shop()
                          setTimeout(() => document.getElementById('search')?.focus(), 150)
                        }}
                      >
                        <Icon name="Search" />
                      </button>
                      <button aria-label="Wishlist" onClick={() => go('saved')}>
                        <Icon name="Heart" />
                        {favorites.length > 0 && <i>{favorites.length}</i>}
                      </button>
                      {user && (
                        <button aria-label="Notifications" onClick={() => go('alerts')}>
                          <Icon name="Bell" />
                        </button>
                      )}
                      <button aria-label="Bag" onClick={() => go('bag')}>
                        <Icon name="ShoppingBag" />
                        {n > 0 && <i>{n}</i>}
                      </button>
                    </div>
                  </div>
                </header>
              </>
            )}
            <main className="wrap" key={page}>
              {pages[page] || pages.home}
            </main>
            {(!android || user) && <nav className="bottom">{nav}</nav>}
          </>
        )}
        {(error || notice) && (
          <button
            className={'toast ' + (error ? 'err' : '')}
            role={error ? 'alert' : 'status'}
            onClick={() => {
              warn('')
              notify('')
            }}
          >
            {error || notice}
            <Icon name="X" />
          </button>
        )}
      </div>
    </Context.Provider>
  )
}

function Login() {
  const { run, busy, refresh, notify } = useStore()
  const [signup, set] = useState(false)
  async function google() {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: authReturn + (android ? '?android=1' : ''),
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) throw error
    location.assign(data.url)
  }
  return (
    <div className="login stack">
      <img src={root + 'logo.webp'} alt="Umeed Essential" />
      <h1>{signup ? 'Create account' : 'Welcome back'}</h1>
      <p>{android ? 'Essential team and approved dropshippers' : 'Sign in to Umeed Essential'}</p>
      <button className="outline" disabled={busy} onClick={() => run(google)}>
        <GoogleG />
        Continue with Google
      </button>
      <small>or use email</small>
      <Form
        button={signup ? 'Create account' : 'Sign in'}
        onSave={async ({ email, password }) => {
          const { data, error } = signup
            ? await client.auth.signUp({ email, password, options: { emailRedirectTo: authReturn } })
            : await client.auth.signInWithPassword({ email, password })
          if (error) throw Error(signup ? error.message : 'Login credentials do not match.')
          if (!data.session) {
            notify('Check your email for the confirmation link.')
            set(false)
            return
          }
          await refresh(true)
        }}
      >
        <Field label="Email" name="email" type="email" />
        <Field label="Password" name="password" type="password" minLength={signup ? 8 : 1} />
      </Form>
      {!android && (
        <button onClick={() => set(!signup)}>
          {signup ? 'Already registered? Sign in' : 'Create an account'}
        </button>
      )}
    </div>
  )
}
function Account() {
  const { user, go, job, staff, partner, logout, run } = useStore()
  return (
    <Page title="My account" sub={user ? jobLabels[job] : 'Welcome'}>
      <div className="card stack">
        {user ? (
          <strong>{user.email}</strong>
        ) : (
          <button className="primary" onClick={() => go('login')}>
            Sign in or register
          </button>
        )}
        {[
          [staff && 'dashboard', 'Open dashboard'],
          [!staff && 'orders', 'My orders'],
          ['saved', 'My wishlist'],
          [!staff && 'partner', partner ? 'Dropshipper centre' : 'Become a dropshipper'],
          [partner && 'wallet', 'My wallet'],
        ].map(
          ([to, label]) =>
            to && (
              <button className="line" key={to} onClick={() => go(to)}>
                {label}
                <Icon name="ChevronRight" />
              </button>
            ),
        )}
        {!android && (
          <a className="outline" href={root + 'Umeed-Essential.apk'}>
            Download team & partner APK <Icon name="Download" />
          </a>
        )}
        {user && (
          <button className="outline" onClick={() => run(() => logout())}>
            Sign out
          </button>
        )}
      </div>
    </Page>
  )
}
function Alerts() {
  const { orders, payouts, partners, go, staff } = useStore()
  const entries = [
    ...orders.map((o) => [o.updated, 'Order ' + o.id.slice(0, 8) + ' · ' + o.status, 'orders']),
    ...payouts.map((w) => [w.updated, 'Withdrawal · ' + w.status, staff ? 'payouts' : 'wallet']),
    ...partners.map((p) => [p.updated, 'Dropshipper · ' + p.status, p.mine ? 'partner' : 'people']),
  ].sort((a, b) => b[0].localeCompare(a[0]))
  return (
    <Page title="Notifications">
      {entries.length ? (
        entries.map(([time, msg, to], i) => (
          <button className="line" key={i} onClick={() => go(to)}>
            {msg}
            <span>{new Date(time).toLocaleString()}</span>
          </button>
        ))
      ) : (
        <Empty>No updates yet</Empty>
      )}
    </Page>
  )
}
if (handoff) {
  location.replace(redirect)
  createRoot(document.getElementById('root')).render(
    <div className="splash">
      <a className="primary" href={redirect}>
        Return to Umeed Essential
      </a>
    </div>,
  )
} else createRoot(document.getElementById('root')).render(<App />)
