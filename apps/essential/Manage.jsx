import React, { useState } from 'react'
import {
  useStore,
  Icon,
  Field,
  Form,
  Tick,
  Page,
  Status,
  Photo,
  Empty,
  upload,
  money,
  categories,
  date,
  sum,
  download,
  android,
} from './shared'

const paid = (o) => o.status === 'delivered' && o.verified
const low = (items) =>
  items
    .filter((p) => p.active)
    .flatMap((p) => p.variants.filter((v) => v.stock < 6).map((v) => ({ ...v, name: p.name })))
function Numbers({ rows }) {
  return (
    <div className="numbers">
      {rows.map(([name, value, icon]) => (
        <div key={name} className="card">
          <div className="row spread">
            <small>{name}</small>
            <Icon name={icon} />
          </div>
          <h2>{value}</h2>
        </div>
      ))}
    </div>
  )
}
export function Dashboard() {
  const { job, user, items, orders, partners, payouts, go, tabs, ops, boss } = useStore()
  return (
    <Page
      title="Overview"
      sub={'Essential · ' + job}
      right={
        <button className="outline" onClick={() => go('account')}>
          <Icon name="UserRound" />
          Account
        </button>
      }
    >
      <div className="partner">
        <div>
          <small>Umeed Essential</small>
          <h2>{user.email}</h2>
          <p>
            {orders.filter((o) => o.status === 'new').length} new orders ·{' '}
            {partners.filter((p) => p.status === 'pending').length} pending applications
          </p>
        </div>
        <button className="primary" onClick={() => go('orders')}>
          View orders <Icon name="ArrowRight" />
        </button>
      </div>
      <Numbers
        rows={[
          ['Orders', orders.length, 'Package'],
          ['Collected', money(sum(orders.filter(paid), 'total')), 'Wallet'],
          ...(ops ? [['Low stock', low(items).length, 'Boxes']] : []),
          ...(job !== 'team'
            ? [
                [
                  'Open withdrawals',
                  payouts.filter((w) => ['requested', 'approved'].includes(w.status)).length,
                  'Clock',
                ],
              ]
            : []),
        ]}
      />
      <div className="grid">
        {tabs.slice(1).map(([to, label, icon]) => (
          <button key={to} className="card line" onClick={() => go(to)}>
            <Icon name={icon} />
            {label}
            <Icon name="ChevronRight" />
          </button>
        ))}
      </div>
      {ops && (
        <>
          <h2>Low stock</h2>
          {low(items).length ? (
            low(items).map((v) => (
              <div key={v.id} className="line">
                {v.name} · {v.sku}
                <b>{v.stock} left</b>
              </div>
            ))
          ) : (
            <Empty>No stock alerts</Empty>
          )}
        </>
      )}
    </Page>
  )
}
function ImageField({ photo = 'tile0', banner = false }) {
  const [src, change] = useState(photo)
  return (
    <div className="stack">
      <Photo photo={src} className="thumb" />
      <Field
        name="photo"
        label="Photo preset"
        value={src}
        onChange={(e) => change(e.target.value)}
        options={[
          ...new Set([photo, ...(banner ? ['studio'] : []), ...Array.from({ length: 9 }, (_, i) => 'tile' + i)]),
        ]}
      />
      <Field
        label="Or upload JPG, PNG or WebP up to 5 MB"
        type="file"
        name="file"
        optional
        accept="image/jpeg,image/png,image/webp"
      />
    </div>
  )
}
export function Inventory() {
  const { items, boss, save, uid } = useStore()
  const [edit, set] = useState(null),
    [variants, rows] = useState([]),
    [q, search] = useState('')
  function open(p) {
    set(p)
    rows(p.variants || [{ label: 'Standard' }])
    window.scrollTo(0, 0)
  }
  if (edit)
    return (
      <Page
        title={edit.id ? 'Edit product' : 'New product'}
        right={
          <button className="outline" onClick={() => set(null)}>
            Cancel
          </button>
        }
      >
        <Form
          className="card"
          button="Save product"
          onSave={async (d) => {
            const photo = await upload(d.file, d.photo, uid)
            const lines = variants.map((v, i) =>
              Object.fromEntries([
                ['id', v.id],
                ...['label', 'sku', 'price', 'cost', 'trade', 'stock'].map((n) => [n, d[n + i]]),
              ]),
            )
            await save('item', {
              id: edit.id,
              revision: edit.revision,
              name: d.name,
              description: d.description,
              category: d.category,
              active: d.active,
              wholesale: d.wholesale,
              featured: d.featured,
              photo,
              variants: lines,
            })
            set(null)
          }}
        >
          <div className="split">
            <div className="stack">
              <Field label="Product name" name="name" value={edit.name} />
              <Field name="category" label="Category" options={categories} value={edit.category} />
              <Field label="Description" name="description" type="textarea" value={edit.description} />
              <Tick name="active" label="Publish in store" value={edit.active} />
              <Tick name="featured" label="Featured" value={edit.featured} />
              <Tick name="wholesale" label="Available for dropshipping" value={edit.wholesale} />
            </div>
            <ImageField photo={edit.photo} />
          </div>
          {variants.map((v, i) => (
            <div key={i} className="card stack">
              <h3>Variant {i + 1}</h3>
              <div className="grid">
                {[
                  ['label', 'Size / shade'],
                  ['sku', 'SKU'],
                  ['cost', 'Purchase cost'],
                  ['trade', 'Trade price'],
                  ['price', 'Retail price'],
                  ['stock', 'Stock'],
                ].map(([key, label], j) => (
                  <Field
                    key={key}
                    name={key + i}
                    label={label}
                    type={j < 2 ? 'text' : 'number'}
                    min={j === 3 || j === 4 ? 1 : 0}
                    value={v[key]}
                  />
                ))}
              </div>
            </div>
          ))}
          <div className="row wrapline">
            <button type="button" className="outline" onClick={() => rows([...variants, {}])}>
              + Add variant
            </button>
            {variants.length > 1 && !variants.at(-1).id && (
              <button type="button" onClick={() => rows(variants.slice(0, -1))}>
                Remove last
              </button>
            )}
          </div>
        </Form>
      </Page>
    )
  return (
    <Page
      title="Inventory"
      right={
        boss && (
          <button className="primary" onClick={() => open({})}>
            + Add product
          </button>
        )
      }
    >
      <input placeholder="Search name or SKU" value={q} onChange={(e) => search(e.target.value)} />
      {!items.length && <Empty>No products yet. The store is showing collection previews.</Empty>}
      {items
        .filter((p) =>
          (p.name + ' ' + p.variants.map((v) => v.sku).join(' ')).toLowerCase().includes(q.toLowerCase()),
        )
        .map((p) => (
          <div className="card stack" key={p.id}>
            <div className="row">
              <Photo photo={p.photo} />
              <div className="grow">
                <b>{p.name}</b>
                <p>
                  {p.active ? 'Live' : 'Hidden'} · {p.category}
                </p>
              </div>
              {boss && (
                <button className="outline" onClick={() => open(p)}>
                  Edit
                </button>
              )}
            </div>
            {p.variants.map((v) => (
              <details key={v.id}>
                <summary>
                  {v.label} · {v.sku} · {money(v.price)} · {v.stock} left
                </summary>
                <Form
                  button="Update stock"
                  onSave={async (d, el) => {
                    await save('stock', { id: v.id, delta: d.delta })
                    el.reset()
                  }}
                >
                  <Field name="delta" type="number" label="Units to add or subtract" min={-v.stock} />
                </Form>
              </details>
            ))}
          </div>
        ))}
    </Page>
  )
}
export function Control() {
  const { settings, banners, promos, uid, save, run, boss } = useStore()
  const [edit, set] = useState(null),
    [pending, confirmDelete] = useState(null)
  return (
    <Page
      title="Storefront"
      right={
        <button className="outline" onClick={() => set({ photo: 'studio', active: true })}>
          + Banner
        </button>
      }
    >
      {edit && (
        <Form
          key={edit.id || 'new'}
          className="card"
          button="Save banner"
          onSave={async ({ file, ...d }) => {
            await save('banner', { ...d, id: edit.id, photo: await upload(file, d.photo, uid) })
            set(null)
          }}
        >
          <Field name="title" label="Headline" value={edit.title} maxLength={58} />
          <Field label="Link to" name="category" optional value={edit.category} options={['', ...categories]} />
          <Field name="position" label="Position" type="number" value={edit.position ?? banners.length + 1} />
          <ImageField photo={edit.photo} banner />
          <Tick label="Publish" name="active" value={edit.active} />
          <button type="button" onClick={() => set(null)}>
            Cancel
          </button>
        </Form>
      )}
      {!banners.length && <p>The original pink beauty banner is shown until a custom banner is published.</p>}
      {banners.map((b) => (
        <div className="card row wrapline" key={b.id}>
          <Photo photo={b.photo} />
          <div className="grow">
            {b.position} · {b.title}
            <p>{b.active ? 'Live' : 'Hidden'}</p>
          </div>
          <button
            className="outline"
            onClick={() => {
              set(b)
              window.scrollTo(0, 0)
            }}
          >
            Edit
          </button>
          <button onClick={() => confirmDelete(b.id)}>Delete</button>
          {pending === b.id && (
            <div className="row">
              <button onClick={() => run(() => save('delete banner', { id: b.id }))}>Confirm deletion</button>
              <button className="outline" onClick={() => confirmDelete(null)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      ))}
      {boss && (
        <div className="split">
          <Form className="card" onSave={(d) => save('settings', d)}>
            <h2>Delivery & payments</h2>
            <Field
              name="delivery"
              type="number"
              min={0}
              value={settings.delivery}
              label="Flat delivery fee (PKR)"
            />
            <Field name="pickup" label="Pickup address for approved partners" value={settings.pickup} />
            <Field
              name="instructions"
              type="textarea"
              label="Public transfer instructions · leave blank for COD only"
              optional
              value={settings.instructions}
            />
            <small>Use public payment instructions only. Never enter passwords, secret keys or PINs.</small>
          </Form>
          <Form className="card" onSave={(d) => save('promotion', d)}>
            <h2>Promo codes</h2>
            {promos.map((p) => (
              <div className="line" key={p.code}>
                {p.code} · {p.percent}%
                <button type="button" onClick={() => run(() => save('promotion', { ...p, active: !p.active }))}>
                  {p.active ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
            <Field name="code" label="Code" />
            <Field name="percent" label="Discount (%)" type="number" min={1} max={95} />
            <Tick name="active" label="Enable code" value />
          </Form>
        </div>
      )}
    </Page>
  )
}
export function People() {
  const { team, partners, save, job, run } = useStore()
  return (
    <Page title="People">
      {job === 'ceo' && (
        <div className="card stack">
          <h2>Essential team</h2>
          {team.map((t) => (
            <div className="line" key={t.uid}>
              <p>
                {t.email} · {t.job}
              </p>
              <button onClick={() => run(() => save('staff', { email: t.email, job: 'remove' }))}>Remove</button>
            </div>
          ))}
          <Form button="Assign role" onSave={(d) => save('staff', d)}>
            <Field name="email" label="Registered account email" type="email" />
            <Field name="job" label="Essential access" options={['team', 'head', 'finance']} />
          </Form>
        </div>
      )}
      <h2>Dropshippers</h2>
      {!partners.length && <Empty>No applications yet</Empty>}
      {partners.map((p) => (
        <div className="card stack" key={p.uid + p.status}>
          <Status>{p.status}</Status>
          <strong>{p.name}</strong>
          <p>
            {p.phone} · {p.city} · {p.channel}
          </p>
          <p>{p.note}</p>
          <Form button="Save decision" onSave={(d) => save('verify', { id: p.uid, ...d })}>
            <Field
              name="status"
              label="Decision"
              options={p.status === 'approved' ? ['suspended'] : ['approved', 'rejected']}
            />
            <Field name="reference" label="Message to applicant" optional />
          </Form>
        </div>
      ))}
    </Page>
  )
}

function Order({ o }) {
  const { ops, boss, finance, save, go } = useStore()
  const actions = [],
    s = o.status
  if (s === 'new' && !o.verified && (o.mine || ops)) actions.push(['cancelled', 'Cancel order'])
  if (s === 'new' && ops) actions.push(['packed', 'Mark packed'])
  if (s === 'packed' && ops) actions.push(['shipped', 'Dispatch', 'Tracking number'])
  if (s === 'shipped' && ops) actions.push(['delivered', 'Mark delivered'])
  if (ops && (s === 'shipped' || s === 'return requested' || (['new', 'packed'].includes(s) && o.verified)))
    actions.push(['received', 'Record returned goods', 'Receipt and reason'])
  if (boss && s === 'return requested') actions.push(['return denied', 'Decline return', 'Reason'])
  if (o.mine && s === 'delivered' && !o.reason)
    actions.push(['return requested', 'Request return or refund', 'Reason'])
  if (finance && !o.mine && !o.verified && ['awaiting payment', 'delivered'].includes(s))
    actions.push(['paid', 'Verify collection', 'Verified collection reference', true])
  if (finance && s === 'awaiting payment') actions.push(['declined', 'Reject payment', 'Reason'])
  if (finance && s === 'refund pending')
    actions.push(['refunded', 'Record refund', 'Refund transaction reference', true])
  const d = o.destination
  return (
    <article className="card stack">
      <div className="row spread">
        <b>#{o.id.slice(0, 8)}</b>
        <Status>{s}</Status>
      </div>
      <small>
        {date(o.created)} · {o.partner ? 'Dropship' : 'Retail'} · {o.method} · {o.verified ? 'Paid' : 'Unverified'}
      </small>
      {o.lines.map((l, i) => (
        <div key={i} className="line">
          <button onClick={() => go('product/' + l.item)}>
            {l.name} · {l.label} × {l.qty}
          </button>
          <b>{money(l.price * l.qty)}</b>
        </div>
      ))}
      <div className="line">
        <p>
          Delivery {money(o.delivery)}
          {o.discount > 0 && ' · Saved ' + money(o.discount)}
          {o.partner && ' · Margin ' + money(o.profit)}
        </p>
        <b>{money(o.total)}</b>
      </div>
      {o.tracking && <b>Tracking · {o.tracking}</b>}
      {o.reason && <p>{o.reason}</p>}
      {o.refund && <p>Refund · {o.refund}</p>}
      <details>
        <summary>Delivery & payment details</summary>
        <p>
          {d.name} · {d.phone}
          <br />
          {d.address}, {d.city}, {d.province}
        </p>
        {o.payref && <p>Submitted · {o.payref}</p>}
        {o.verified && <p>Verified · {o.verified}</p>}
      </details>
      {actions.map(([status, label, ref, amount]) => (
        <details key={status}>
          <summary>{label}</summary>
          <Form button={'Confirm · ' + label} onSave={(d) => save('order', { id: o.id, status, ...d })}>
            {ref && <Field name="reference" label={ref} />}
            {amount && <Field name="amount" label="Verified amount in PKR" type="number" />}
            {status === 'received' && <Tick name="restock" label="Return to saleable stock" />}
          </Form>
        </details>
      ))}
    </article>
  )
}
export function Orders() {
  const { orders, staff } = useStore(),
    [filter, set] = useState('All'),
    [q, search] = useState('')
  const list = orders.filter(
    (o) =>
      (filter === 'All' || (filter === 'Mine' ? o.mine : o.status === filter)) &&
      (o.id + ' ' + o.destination.name + ' ' + (o.tracking || '')).toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <Page title={staff ? 'Orders' : 'My orders'}>
      <div className="row">
        <input
          aria-label="Find order"
          placeholder="Search order, name or tracking"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Order status" value={filter} onChange={(e) => set(e.target.value)}>
          {[...new Set(['All', ...(staff ? ['Mine'] : []), ...orders.map((o) => o.status), filter])].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {list.length ? (
        <div className="grid">
          {list.map((o) => (
            <Order key={o.id + o.updated} o={o} />
          ))}
        </div>
      ) : (
        <Empty>No matching orders</Empty>
      )}
    </Page>
  )
}
export function Wallet() {
  const { ledger, payouts, boss, finance, save, page } = useStore(),
    mine = page === 'wallet',
    balance = sum(ledger, 'amount')
  const list = payouts.filter((w) => !mine || w.mine)
  return (
    <Page title={mine ? 'My wallet' : 'Withdrawals'}>
      {mine && (
        <>
          <Numbers
            rows={[
              ['Available', money(balance), 'Wallet'],
              [
                'Pending',
                money(
                  list
                    .filter((w) => ['requested', 'approved'].includes(w.status))
                    .reduce((a, w) => a + w.amount, 0),
                ),
                'Clock',
              ],
            ]}
          />
          {balance > 0 && (
            <Form
              className="card"
              button="Request withdrawal"
              onSave={async (d, form) => {
                const token = form.dataset.token || crypto.randomUUID()
                form.dataset.token = token
                await save('withdraw', { ...d, token })
                delete form.dataset.token
                form.reset()
              }}
            >
              <Field name="amount" type="number" min={1} max={balance} label="Amount" />
              <Field name="account" label="Payout method, account title and number" />
            </Form>
          )}
          <h2>Transactions</h2>
          {ledger.map((l) => (
            <div className="line" key={l.id}>
              {date(l.created)} · {l.kind} · #{l.source.slice(0, 8)}
              <b>{money(l.amount)}</b>
            </div>
          ))}
          <h2>Withdrawal history</h2>
        </>
      )}
      {!list.length && <Empty>No withdrawals yet</Empty>}
      {list.map((w) => (
        <div className="card stack" key={w.id + w.status}>
          <div className="line">
            <strong>{money(w.amount)}</strong>
            <Status>{w.status}</Status>
          </div>
          <p>
            {date(w.updated)} · {w.account}
          </p>
          {w.proof && <p>Reference · {w.proof}</p>}
          {!mine && !w.mine && ((boss && w.status === 'requested') || (finance && w.status === 'approved')) && (
            <Form button="Record decision" onSave={(d) => save('payout', { ...d, id: w.id })}>
              <Field label="Decision" name="status" options={[finance ? 'paid' : 'approved', 'rejected']} />
              <Field
                label={
                  finance ? 'Transfer proof reference or rejection reason' : 'Approval note or rejection reason'
                }
                name="reference"
              />
            </Form>
          )}
        </div>
      ))}
    </Page>
  )
}
export function Reports() {
  const { orders, expenses, history, save, boss } = useStore(),
    [period, set] = useState('Month')
  const key = (t) =>
    new Date(t)
      .toLocaleDateString('sv-SE', { timeZone: 'Asia/Karachi' })
      .slice(0, period === 'Year' ? 4 : period === 'Month' ? 7 : 10)
  const recent = (o) => key(o.created) === key(Date.now())
  const list = orders.filter(recent).filter(paid),
    costs = expenses.filter(recent),
    net =
      sum(list, 'total') -
      sum(list, 'delivery') -
      sum(list, 'profit') -
      sum(list, 'inventory_cost') -
      sum(costs, 'amount')
  const report = [
    ['Settled sales', money(sum(list, 'total')), 'Wallet'],
    ['Partner profit', money(sum(list, 'profit')), 'Users'],
    ['Expenses', money(sum(costs, 'amount')), 'CreditCard'],
    ['Estimated net', money(net), 'ChartColumn'],
  ]
  return (
    <Page
      title="Reports"
      right={
        <select aria-label="Report period" value={period} onChange={(e) => set(e.target.value)}>
          {['Day', 'Month', 'Year'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      }
    >
      <Numbers rows={report} />
      <p>
        Based on delivered and verified orders placed this period. Net excludes delivery, product costs, partner
        margins and recorded expenses.
      </p>
      {!android && (
        <button
          className="outline"
          onClick={() =>
            download(
              'essential-report.csv',
              [
                'Order,Total,Delivery,Inventory,Partner profit',
                ...list.map((o) => [o.id, o.total, o.delivery, o.inventory_cost, o.profit].join(',')),
              ].join('\n'),
              'text/csv',
            )
          }
        >
          Download orders CSV
        </button>
      )}
      <Form
        className="card"
        button="Record expense"
        onSave={async (d, el) => {
          await save('expense', d)
          el.reset()
        }}
      >
        <Field name="memo" label="Expense description" />
        <Field name="amount" label="Amount" type="number" min={1} />
      </Form>
      {costs.map((c) => (
        <div className="line" key={c.id}>
          {c.memo}
          <strong>{money(c.amount)}</strong>
        </div>
      ))}
      {boss && (
        <>
          <h2>Recent activity</h2>
          {history.filter(recent).map((h) => (
            <div className="line" key={h.id}>
              <p>
                {h.name} · {h.event} {h.target?.slice(0, 8)}
              </p>
              <small>{date(h.created)}</small>
            </div>
          ))}
        </>
      )}
    </Page>
  )
}
