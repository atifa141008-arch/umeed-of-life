import React, { useState } from 'react'
import { useStore, Icon, Photo, money, date, root } from './shared'
import { overview } from './metrics.mjs'
import './dashboard.css'

const roles = { ceo: 'Executive', head: 'Essential head', team: 'Operations', finance: 'Finance' }
export function Management({ children }) {
  const { tabs, page, go, job, user, syncedAt, busy, run, refresh } = useStore()
  const [open, toggle] = useState(false)
  const navigate = (to) => {
    toggle(false)
    go(to)
  }
  const nav = tabs.map(([to, label, icon]) => (
    <button key={to} aria-current={page === to ? 'page' : undefined} onClick={() => navigate(to)}>
      <Icon name={icon} size={19} />
      {label}
    </button>
  ))
  return (
    <div className="management">
      <aside className="rail">
        <button className="brand" aria-label="Open store" onClick={() => navigate('home')}>
          <img src={root + 'logo.webp'} alt="Umeed Essential" />
        </button>
        <small>Management</small>
        <nav aria-label="Management">{nav}</nav>
        <button className="shoplink" onClick={() => navigate('home')}>
          <Icon name="Store" />
          View store
        </button>
        <button className="profile" onClick={() => navigate('account')}>
          <span>{user.email?.[0]?.toUpperCase()}</span>
          <div>
            {roles[job]}
            <small>{user.email}</small>
          </div>
        </button>
      </aside>
      <div className="workspace">
        <header className="deskhead">
          <button
            className="menu"
            onClick={() => toggle(!open)}
            aria-label="Management menu"
            aria-expanded={open}
          >
            <Icon name={open ? 'X' : 'Menu'} />
          </button>
          <div>
            <strong>Umeed Essential</strong>
            <small>{roles[job]} · Management</small>
          </div>
          <div className="tools">
            <button
              aria-label="Refresh dashboard"
              title="Refresh"
              disabled={busy}
              onClick={() => run(() => refresh())}
            >
              <Icon name="Clock" size={16} />
              {busy
                ? 'Updating…'
                : 'Updated ' +
                  new Date(syncedAt).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Asia/Karachi',
                  }) +
                  ' PKT'}
            </button>
            <button aria-label="Notifications" onClick={() => navigate('alerts')}>
              <Icon name="Bell" />
            </button>
            <button aria-label="My account" onClick={() => navigate('account')}>
              <Icon name="UserRound" />
            </button>
          </div>
        </header>
        {open && (
          <nav className="deskmenu" aria-label="All sections">
            {nav}
            <button onClick={() => navigate('home')}>
              <Icon name="Store" />
              View store
            </button>
          </nav>
        )}
        <main>{children}</main>
        <nav className="dock" aria-label="Shortcuts">
          {nav.slice(0, 3)}
          <button onClick={() => toggle(!open)} aria-expanded={open}>
            <Icon name="Menu" size={19} />
            More
          </button>
        </nav>
      </div>
    </div>
  )
}

function Activity({ series }) {
  const [mode, change] = useState('sales')
  const [selected, select] = useState(null)
  const max = Math.max(1, ...series.map((d) => d[mode]))
  const point = series.find((d) => d.key === selected) || series[series.length - 1]
  const label = (d) =>
    new Date(d.key + 'T00:00:00Z').toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
  const display = (d) => (mode === 'sales' ? money(d.sales) : d.orders + ' orders')
  return (
    <section className="panel activity">
      <div className="row spread">
        <h2>Daily activity</h2>
        <div className="switch">
          {['sales', 'orders'].map((k) => (
            <button key={k} aria-pressed={mode === k} onClick={() => change(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite">
        {label(point)} · <strong>{display(point)}</strong>
      </p>
      <div className="plot" aria-label="Select a day">
        {series.map((d) => (
          <button
            key={d.key}
            title={label(d) + ' · ' + display(d)}
            aria-label={label(d) + ' · ' + display(d)}
            aria-pressed={point === d}
            onClick={() => select(d.key)}
          >
            <span style={{ height: (100 * d[mode]) / max + '%' }} />
          </button>
        ))}
      </div>
      <div className="axis">
        {series
          .filter((d, i) => series.length === 7 || i === 0 || (i + 1) % 6 === 0)
          .map((d) => (
            <span key={d.key}>{label(d)}</span>
          ))}
      </div>
      <small>
        Sales include delivery on verified, delivered orders. Dates are based on when orders were placed in
        Pakistan.
      </small>
    </section>
  )
}
function WorkList({ title, rows, empty }) {
  const { go } = useStore()
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length ? (
        rows.map(([label, icon, to, value]) => (
          <button className="task" key={label} onClick={() => go(to)}>
            <Icon name={icon} size={17} />
            <span>{label}</span>
            {value != null && <b>{value}</b>}
            <Icon name="ChevronRight" size={16} />
          </button>
        ))
      ) : (
        <div className="vacant">
          <Icon name="CircleCheck" />
          {empty}
        </div>
      )}
    </section>
  )
}
export function Dashboard() {
  const { orders, items, partners, banners, payouts, boss, ops, finance, settings, syncedAt, go } = useStore()
  const [days, set] = useState(7)
  const { series, recent, sales, settled, units, low, published, stock } = overview(
    orders,
    items,
    days,
    syncedAt,
  )
  const outstanding = payouts.filter((p) => ['requested', 'approved'].includes(p.status))
  const tasks = []
  const add = (label, icon, to, count) => {
    if (count) tasks.push([label, icon, to, count])
  }
  const count = (s) => orders.filter((o) => o.status === s).length
  if (ops) {
    add('Ready to pack', 'Package', 'orders/new', count('new'))
    add('Ready to ship', 'Truck', 'orders/packed', count('packed'))
    add('Return requests', 'ShoppingBag', 'orders/return_requested', count('return requested'))
  }
  if (finance) {
    add('Payment review', 'CreditCard', 'orders/awaiting_payment', count('awaiting payment'))
    add(
      'Unverified deliveries',
      'Truck',
      'orders/unverified',
      orders.filter((o) => o.status === 'delivered' && !o.verified).length,
    )
    add('Refunds pending', 'Wallet', 'orders/refund_pending', count('refund pending'))
  }
  if (boss)
    add('Partner applications', 'Users', 'people', partners.filter((p) => p.status === 'pending').length)
  if (boss || finance)
    add(
      finance ? 'Ready for release' : 'Payout approvals',
      'Wallet',
      'payouts',
      outstanding.filter((p) => p.status === (finance ? 'approved' : 'requested')).length,
    )
  const setup = []
  if (boss && !published)
    setup.push([
      items.length ? 'Publish a product' : 'Add your first product',
      'Boxes',
      items.length ? 'inventory' : 'inventory/add',
    ])
  if (boss && (settings.delivery == null || !settings.pickup?.trim()))
    setup.push(['Set delivery fee & pickup', 'Truck', 'control/delivery'])
  if (ops && !banners.some((b) => b.active)) setup.push(['Add a store banner', 'Image', 'control/banner'])
  const stats = [
    ['Settled sales', money(sales), 'Wallet', settled + ' verified & delivered', 'berry'],
    [
      'Orders placed',
      recent.length,
      'Package',
      recent.filter((o) => o.partner).length + ' dropship orders',
      'plum',
    ],
    ['Units sold', units, 'ShoppingBag', 'Settled orders only', 'teal'],
    [
      'Avg. settled order',
      settled ? money(Math.round(sales / settled)) : '—',
      'ChartColumn',
      settled ? 'Including delivery' : 'No settled orders',
      'gold',
    ],
  ]
  return (
    <div className="overview">
      <div className="row spread">
        <h1>Overview</h1>
        <div className="switch">
          {[7, 30].map((n) => (
            <button key={n} aria-pressed={days === n} onClick={() => set(n)}>
              {n} days
            </button>
          ))}
        </div>
      </div>
      <div className="kpis">
        {stats.map(([name, val, icon, desc, color]) => (
          <div key={name} className={'metric ' + color}>
            <div>
              <Icon name={icon} size={17} />
              {name}
            </div>
            <strong>{val}</strong>
            <small>{desc}</small>
          </div>
        ))}
      </div>
      <div className="panels">
        <Activity key={days} series={series} />
        <div className="work">
          {setup.length > 0 && <WorkList title="Store setup" rows={setup} />}
          <WorkList title="Needs attention" rows={tasks} empty="No pending actions" />
        </div>
        <section className="panel">
          <div className="row spread">
            <h2>Recent orders</h2>
            <button className="text" onClick={() => go('orders')}>
              View all <Icon name="ArrowRight" size={15} />
            </button>
          </div>
          {recent.length ? (
            recent.slice(0, 5).map((o) => (
              <button key={o.id} className="task" onClick={() => go('orders/' + o.id)}>
                <span>
                  #{o.id.slice(0, 8)}
                  <small>{date(o.created)}</small>
                </span>
                <span className="status">{o.status}</span>
                <strong>{money(o.total)}</strong>
              </button>
            ))
          ) : (
            <div className="vacant">
              <Icon name="Package" />
              No orders in the last {days} days
            </div>
          )}
        </section>
        {ops ? (
          <section className="panel">
            <div className="row spread">
              <h2>Stock watch</h2>
              <button className="text" onClick={() => go('inventory')}>
                Inventory <Icon name="ArrowRight" size={15} />
              </button>
            </div>
            <p>
              {published} live products · {stock} units in stock
            </p>
            {low.length ? (
              low.slice(0, 5).map((v) => (
                <button className="task" key={v.id} onClick={() => go('inventory/' + v.id)}>
                  <Photo photo={v.photo} />
                  <span>
                    {v.name}
                    <small>{v.sku}</small>
                  </span>
                  <b>{v.stock === 0 ? 'Sold out' : v.stock + ' left'}</b>
                </button>
              ))
            ) : (
              <div className="vacant">
                <Icon name="Boxes" />
                {published ? 'No variants below 6 units' : 'No published products'}
              </div>
            )}
          </section>
        ) : (
          <WorkList
            title="Finance"
            rows={[
              ['Open withdrawals', 'Wallet', 'payouts', outstanding.length],
              ['Sales & expenses', 'ChartColumn', 'reports'],
            ]}
          />
        )}
      </div>
    </div>
  )
}
