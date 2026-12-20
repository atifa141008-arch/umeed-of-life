import DownloadApp from '../mobile/DownloadApp'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Row } from '../lib/format'
import { ListingType, SellerContext, typeLabel, coverageLabel } from '../lib/seller'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { useRows, StatusBadge, Spinner } from './ui'
import Drawer from './Drawer'
import MenuButton from './MenuButton'
import MarketLogo from './MarketLogo'
import Icon from './Icon'

const base = '/marketplace/vendor/dashboard'
const links = [
  { title: 'Overview', path: '', icon: 'grid', group: 'Store' },
  { title: 'Products', path: '/products', icon: 'package', group: 'Store' },
  { title: 'Add product', path: '/products?new=1', icon: 'plus', group: 'Store' },
  { title: 'Orders', path: '/orders', icon: 'bag', group: 'Sales' },
  { title: 'Bulk requests', path: '/bulk', icon: 'truck', group: 'Sales' },
  { title: 'Finance', path: '/finance', icon: 'wallet', group: 'Sales' },
  { title: 'Store profile', path: '/store', icon: 'store', group: 'Settings' },
]

export default function VendorDashShell({ vendor }: { vendor: Row }) {
  const { profile, session, signOut } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('uol_vendor_sidebar') === 'small')
  const [menu, setMenu] = useState<'mobile' | 'jump' | 'profile' | 'alerts' | ''>('')
  const [term, setTerm] = useState('')
  const actions = useRef<HTMLDivElement>(null)
  const settings = useRows(
    () => supabase.from('vendor_selling_settings').select('listing_types,coverage').eq('vendor_id', vendor.id),
    [vendor.id],
  )
  const orders = useRows(
    () => supabase.from('vendor_orders').select('id,status').eq('vendor_id', vendor.id).eq('status', 'confirmed'),
    [vendor.id, pathname],
  )
  const count = orders.data.length
  const cfg = settings.data[0]
  const types: ListingType[] = settings.error ? [] : (cfg?.listing_types ?? ['regular'])
  const context: SellerContext = {
    vendor,
    types,
    coverage: cfg?.coverage ?? null,
    settingsError: settings.error,
    refreshOrders: orders.reload,
  }
  const nav = links.filter((x) => x.path !== '/bulk' || types.includes('bulk'))
  const matches = nav.filter((x) => x.title.toLowerCase().includes(term.trim().toLowerCase()))
  const name = profile?.full_name || session?.user.email || vendor.store_name
  const add = pathname === base + '/products' && new URLSearchParams(search).has('new')
  const current = nav.find((x) => (add ? x.path.includes('?') : base + x.path === pathname)) ?? nav[0]
  const close = () => setMenu('')
  const jump = () => {
    setTerm('')
    setMenu('jump')
  }
  useEffect(() => {
    setMenu('')
    window.scrollTo(0, 0)
  }, [pathname, search])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        jump()
      }
    }
    const outside = (e: MouseEvent) => {
      if (!actions.current?.contains(e.target as Node)) setMenu((v) => (v === 'profile' || v === 'alerts' ? '' : v))
    }
    window.addEventListener('keydown', key)
    document.addEventListener('mousedown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('mousedown', outside)
    }
  }, [])
  const toggle = () => {
    localStorage.setItem('uol_vendor_sidebar', collapsed ? 'full' : 'small')
    setCollapsed(!collapsed)
  }
  function navigation(small = false) {
    return (
      <nav aria-label="Vendor dashboard" className="flex h-full flex-col gap-1">
        {nav.map((item, i) => {
          const active = item.path === current.path
          return (
            <div key={item.path}>
              {nav[i - 1]?.group !== item.group && !small && (
                <p className="mb-2 mt-5 px-3 text-[10px] font-bold uppercase tracking-[.15em] text-gray-400">{item.group}</p>
              )}
              <NavLink
                end
                to={base + item.path}
                aria-label={item.title}
                onClick={close}
                title={small ? item.title : undefined}
                aria-current={active ? 'page' : false}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${small ? 'justify-center' : ''} ${active ? 'bg-mred-600 text-white shadow-sm' : 'text-gray-700 hover:bg-peach-100 hover:text-mred-700'}`}
              >
                <Icon name={item.icon} className="h-5 w-5 shrink-0" />
                {!small && (
                  <>
                    <span>{item.title}</span>
                    {item.path === '/orders' && count > 0 && (
                      <b className="ml-auto rounded-full bg-peach-100 px-2 py-0.5 text-xs text-mred-700">{count}</b>
                    )}
                  </>
                )}
              </NavLink>
            </div>
          )
        })}
        <DownloadApp app="marketplace" compact={small}/>
        {!small && (
          <div className="my-4 rounded-2xl border border-peach-200 bg-peach-50 p-3.5 text-xs">
            <div className="flex items-center gap-2">
              <Icon name="truck" className="h-4 w-4 text-mred-600" />
              <b>Delivery coverage</b>
            </div>
            <p className="mt-2 break-words leading-5 text-gray-600">
              {settings.error ? 'Unavailable' : coverageLabel(context.coverage)}
            </p>
            <p className="mt-2 font-bold text-mred-700">{types.map(typeLabel).join(' + ')}</p>
          </div>
        )}
        <a target="_blank" rel="noopener noreferrer"
          className="mt-auto flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-gray-600 hover:bg-peach-50"
          href="/marketplace"
          aria-label="Visit marketplace"
        >
          <Icon name="external" />
          {!small && 'Visit marketplace'}
        </a>
        <button
          onClick={() => signOut()}
          aria-label="Sign out"
          className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-mred-700 hover:bg-peach-50"
        >
          <Icon name="logout" />
          {!small && 'Sign out'}
        </button>
      </nav>
    )
  }
  if (settings.loading) return <Spinner />
  return (
    <div className="app-frame min-h-screen bg-[#fffaf7] text-ink">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-peach-200 bg-white transition-[width] duration-300 lg:flex ${collapsed ? 'w-[76px]' : 'w-64'}`}
      >
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-peach-100 px-3">
          <MarketLogo to={base} className="h-12" />
          {!collapsed && (
            <div className="leading-tight">
              <b className="font-display text-base text-mred-700">Umeed</b>
              <p className="text-xs font-semibold text-gray-500">Vendor dashboard</p>
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4 pt-2">{navigation(collapsed)}</div>
        <button
          onClick={toggle}
          className="flex items-center gap-3 border-t border-peach-100 px-6 py-4 text-sm font-medium text-gray-600 hover:text-mred-700"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <Icon name="panel" />
          {!collapsed && 'Collapse sidebar'}
        </button>
      </aside>
      <Drawer
        open={menu === 'mobile'}
        onClose={close}
        header={
          <div className="flex items-center gap-3">
            <MarketLogo to={base} />
            <b className="text-sm">Vendor dashboard</b>
          </div>
        }
      >
        {menu === 'mobile' && navigation()}
      </Drawer>
      <div className={`transition-[padding] duration-300 ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-64'}`}>
        <header className="app-topbar sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-peach-200 bg-white/95 px-3 backdrop-blur md:px-7">
          <div className="lg:hidden">
            <MenuButton open={menu === 'mobile'} onClick={() => setMenu('mobile')} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-gray-500">
              Vendor dashboard<span className="hidden sm:inline"> / {current.group}</span>
            </p>
            <p className="truncate font-display text-lg font-bold text-mred-800">{current.title}</p>
          </div>
          <div ref={actions} className="relative ml-auto flex shrink-0 items-center gap-1 md:gap-3">
            <button
              onClick={jump}
              aria-label="Quick jump"
              className="flex h-10 items-center gap-2 rounded-full px-2 text-sm text-gray-600 hover:bg-peach-50 md:border md:border-gray-200 md:px-4"
            >
              <Icon name="search" className="h-[18px] w-[18px]" />
              <span className="hidden md:inline">Quick jump</span>
              <kbd className="hidden text-xs text-gray-400 md:inline">Ctrl K</kbd>
            </button>
            <button
              aria-label="Notifications"
              aria-expanded={menu === 'alerts'}
              className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-peach-100"
              onClick={() => setMenu(menu === 'alerts' ? '' : 'alerts')}
            >
              <Icon name="bell" />
              {!!count && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-mred-600 ring-2 ring-white" />}
            </button>
            <button
              aria-label="Store menu"
              aria-expanded={menu === 'profile'}
              onClick={() => setMenu(menu === 'profile' ? '' : 'profile')}
              className="flex items-center gap-2 text-left"
            >
              {vendor.logo_url ? (
                <img src={vendor.logo_url} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-peach-200" />
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-full bg-peach-100 text-sm font-bold text-mred-700">
                  {vendor.store_name?.[0]?.toUpperCase()}
                </span>
              )}
              <span className="hidden max-w-[175px] truncate text-sm font-bold md:block">
                {vendor.store_name}
                <span className="block truncate text-xs font-normal text-gray-500">{name}</span>
              </span>
              <Icon name="down" className="hidden h-4 w-4 md:block" />
            </button>
            {menu === 'alerts' && (
              <div className="absolute right-0 top-12 w-64 rounded-2xl border bg-white p-4 text-sm shadow-xl">
                <b>Orders</b>
                <Link to={base + '/orders'} onClick={close} className="mt-2 block text-mred-700">
                  {count ? count + ' awaiting packing →' : 'View orders →'}
                </Link>
              </div>
            )}
            {menu === 'profile' && (
              <div className="absolute right-0 top-12 w-60 space-y-3 rounded-2xl border bg-white p-4 text-sm shadow-xl">
                <p className="truncate font-bold">{vendor.store_name}</p>
                <StatusBadge s={vendor.status} />
                <p className="text-xs text-gray-600">Commission · {vendor.commission_rate}%</p>
                <Link onClick={close} to={base + '/store'} className="block font-medium">
                  Store profile
                </Link>
                <button className="text-mred-700" onClick={() => signOut()}>
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-[1550px] p-4 sm:p-6 lg:p-8">
          {settings.error && (
            <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
              Could not load listing permissions.{' '}
              <button className="underline" onClick={settings.reload}>
                Retry
              </button>
            </p>
          )}
          <div className="animate-fade-in">
            <Outlet context={context} />
          </div>
        </main>
      </div>
      {menu === 'jump' && (
        <div className="fixed inset-0 z-50 bg-black/40 px-4 pt-[12vh]" onClick={close}>
          <div
            role="dialog"
            aria-label="Quick jump"
            className="mx-auto max-w-md rounded-2xl bg-white p-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              autoFocus
              placeholder="Find a page"
              className="input"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches[0]) {
                  navigate(base + matches[0].path)
                  close()
                }
              }}
            />
            {matches.map((n) => (
              <Link
                key={n.path}
                to={base + n.path}
                onClick={close}
                className="mt-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-peach-100"
              >
                <Icon name={n.icon} />
                {n.title}
              </Link>
            ))}
            {!matches.length && <p className="p-3 text-sm text-gray-500">No matching page</p>}
          </div>
        </div>
      )}
    </div>
  )
}
