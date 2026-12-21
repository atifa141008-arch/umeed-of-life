import React, { useState, useEffect } from 'react'
import {
  useStore,
  root,
  home,
  Icon,
  Photo,
  money,
  Field,
  Form,
  Page,
  Status,
  Empty,
  categories,
  tiles,
  rpc,
  download,
  media,
  android,
} from './shared'

const series = [
  'Rose serum',
  'Cloud cream',
  'Rose perfume',
  'Lip colour',
  'Daily cleanser',
  'Hair oil',
  'Makeup brushes',
  'Face toner',
  'Vanity pouch',
]
const mood = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => ({
  name: series[t],
  category: categories[[0, 0, 2, 1, 4, 3, 5, 0, 6][t]],
  photo: 'tile' + t,
  id: 'look' + t,
  preview: true,
}))
function Hero() {
  const { banners, shop } = useStore(),
    [idx, set] = useState(0)
  const slides = banners.filter((b) => b.active)
  const b = slides[idx % slides.length]
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const i = setInterval(() => set((x) => x + 1), 6500)
    return () => clearInterval(i)
  }, [slides.length])
  return (
    <section className={'hero ' + (b ? 'custom' : '')}>
      <Photo photo={b?.photo || 'studio'} />
      <div className="copy">
        <small>
          <Icon name="Sparkles" size={15} /> The beauty edit
        </small>
        <h1>
          {b?.title || (
            <>
              Everyday
              <br />
              <em>radiance.</em>
            </>
          )}
        </h1>
        {!b && <p>Beauty essentials for your daily ritual.</p>}
        <button className="primary" onClick={() => shop(b?.category || '')}>
          Explore collection <Icon name="ArrowRight" size={17} />
        </button>
      </div>
      {slides.length > 1 && (
        <div className="dots">
          {slides.map((x, i) => (
            <button
              key={x.id}
              aria-label={'Slide ' + (i + 1)}
              className={b.id === x.id ? 'on' : ''}
              onClick={() => set(i)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
function Categories() {
  const { shop, category } = useStore()
  return (
    <div className="categories">
      {categories.map((c, i) => (
        <button key={c} className={category === c ? 'selected' : ''} onClick={() => shop(c)}>
          <Photo photo={'tile' + tiles[i]} />
          {c}
        </button>
      ))}
    </div>
  )
}
function Heart({ id }) {
  const { heart, favorites } = useStore()
  return (
    <button
      className={'heart ' + (favorites.includes(id) ? 'on' : '')}
      aria-label="Save to wishlist"
      aria-pressed={favorites.includes(id)}
      onClick={() => heart(id)}
    >
      <Icon name="Heart" size={18} />
    </button>
  )
}
function ProductCard({ p }) {
  const { go, resale } = useStore()
  const price = !p.preview && Math.min(...p.variants.map((v) => (resale ? v.trade : v.price)))
  return (
    <article className="product">
      <button onClick={() => go('product/' + p.id)}>
        <Photo photo={p.photo} alt={p.name} />
        <small>{p.category}</small>
        <strong>{p.name}</strong>
        {p.preview ? (
          <span>Coming soon</span>
        ) : (
          <b>{p.variants.some((v) => v.stock) ? money(price) : 'Out of stock'}</b>
        )}
      </button>
      {!p.preview && <Heart id={p.id} />}
    </article>
  )
}
export function Shop() {
  const { page, query, search, category, items, shop, go, favorites, resale } = useStore()
  const [sort, sortBy] = useState('Featured')
  const live = items.filter((p) => p.active && (!resale || p.wholesale))
  const start = page === 'home',
    saved = page === 'saved'
  const list = (live.length || resale || saved ? live : mood).filter((p) =>
    saved
      ? favorites.includes(p.id)
      : start ||
        ((!category || p.category === category) &&
          (p.name + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(query.toLowerCase())),
  )
  if (sort === 'Newest') list.sort((a, b) => b.created?.localeCompare(a.created) || 0)
  if (sort === 'Price low to high')
    list.sort(
      (a, b) =>
        Math.min(...a.variants.map((v) => (resale ? v.trade : v.price))) -
        Math.min(...b.variants.map((v) => (resale ? v.trade : v.price))),
    )
  return (
    <div className="store stack">
      {start ? (
        <>
          <Hero />
          <div className="row spread">
            <h2>Shop by category</h2>
            <button className="text" onClick={() => shop()}>
              View all <Icon name="ArrowRight" size={16} />
            </button>
          </div>
          <Categories />
        </>
      ) : !saved ? (
        <>
          <div className="search">
            <Icon name="Search" />
            <input
              id="search"
              placeholder="Search products and categories"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {(category || query) && <button onClick={() => shop()}>Clear</button>}
          </div>
          <Categories />
        </>
      ) : null}
      <div className="row spread">
        <h2>
          {saved
            ? 'My wishlist'
            : start
              ? live.length
                ? 'Featured products'
                : 'Collection preview'
              : category || 'All products'}
        </h2>
        {!saved && !start && live.length > 0 ? (
          <select aria-label="Sort by" value={sort} onChange={(e) => sortBy(e.target.value)}>
            <option>Featured</option>
            <option>Newest</option>
            <option>Price low to high</option>
          </select>
        ) : start ? (
          <button className="text" onClick={() => shop()}>
            View all <Icon name="ArrowRight" size={16} />
          </button>
        ) : null}
      </div>
      {list.length ? (
        <div className="products">
          {list.slice(0, start ? 8 : undefined).map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <Empty>
          {saved ? 'Save your favourites with the heart button.' : 'No matching products yet.'}
          <button className="text" onClick={() => shop()}>
            Browse all
          </button>
        </Empty>
      )}
      <section className="partner">
        <div>
          <small>Essential partners</small>
          <h2>Sell with Umeed</h2>
          <p>Choose your price. We pack and ship to your customers.</p>
        </div>
        <button className="outline" onClick={() => go('partner')}>
          Dropshipper centre <Icon name="ArrowRight" size={16} />
        </button>
      </section>
    </div>
  )
}
export function Product() {
  const { items, id, go, resale, bag, updateBag, notify, orders, save, shop, run } = useStore()
  const p = items.find((i) => i.id === id && i.active) || mood.find((i) => i.id === id)
  const [variant, set] = useState(''),
    [qty, setQty] = useState(1)
  if (!p || (resale && !p.wholesale))
    return (
      <Empty>
        Unavailable<button onClick={() => shop()}>Browse products</button>
      </Empty>
    )
  const v = p.variants?.find((x) => x.id === variant) || p.variants?.[0],
    price = resale ? v?.trade : v?.price
  const blurb = [p.name, p.description, home + '#product/' + p.id].join('\n')
  return (
    <Page
      title={p.name}
      sub={p.category}
      right={
        <button className="outline" onClick={() => shop(p.category)}>
          Back to shop
        </button>
      }
    >
      <div className="detail">
        <Photo photo={p.photo} alt={p.name} />
        <div className="stack">
          {p.preview ? (
            <>
              <h2>Coming soon</h2>
              <p>
                This is a preview of our {p.category.toLowerCase()} collection. Prices and ordering will be
                available once the team publishes products.
              </p>
            </>
          ) : (
            <>
              <div className="row spread">
                <h2>{money(price)}</h2>
                <Heart id={p.id} />
              </div>
              <p>{p.description}</p>
              <div className="row wrapline">
                {p.variants.map((x) => (
                  <button
                    className={v.id === x.id ? 'primary' : 'outline'}
                    key={x.id}
                    onClick={() => {
                      set(x.id)
                      setQty(1)
                    }}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              <small>
                {v.stock} in stock · {v.sku}
              </small>
              <div className="row">
                <Quantity n={qty} max={v.stock} min={1} set={setQty} />
                <button
                  className="primary"
                  disabled={!v.stock || (bag[v.id] || 0) + qty > Math.min(50, v.stock)}
                  onClick={() => {
                    updateBag(v.id, (bag[v.id] || 0) + qty)
                    notify('Added to bag')
                    go('bag')
                  }}
                >
                  <Icon name="ShoppingBag" />
                  Add to bag
                </button>
              </div>
              {resale && (
                <div className="card stack">
                  <b>Share with customers</b>
                  <p>
                    Suggested retail price {money(v.price)} · Your margin {money(v.price - price)}
                  </p>
                  <button
                    className="outline"
                    onClick={() =>
                      run(async () => {
                        await navigator.clipboard.writeText(blurb)
                        notify('Product details copied')
                      })
                    }
                  >
                    Copy listing
                  </button>
                  {android ? (
                    <a className="outline" href={media(p.photo)}>
                      Open product image
                    </a>
                  ) : (
                    <button
                      className="outline"
                      onClick={() =>
                        run(async () => {
                          if (p.photo.startsWith('tile')) return download('listing.txt', blurb)
                          const r = await fetch(media(p.photo))
                          if (!r.ok) throw Error('Image unavailable')
                          download(
                            v.sku + '.' + p.photo.split('.').pop(),
                            await r.blob(),
                            r.headers.get('Content-Type'),
                          )
                        })
                      }
                    >
                      {p.photo.startsWith('tile') ? 'Download details' : 'Download product image'}
                    </button>
                  )}
                </div>
              )}
              <h3>Reviews ({p.reviews?.length || 0})</h3>
              {p.reviews?.map((r) => (
                <div key={r.id}>
                  <b>{'★'.repeat(r.stars)}</b> · {r.body}
                </div>
              ))}
              {orders.some(
                (o) => o.mine && !o.partner && o.status === 'delivered' && o.lines.some((l) => l.item === id),
              ) && (
                <Form button="Post review" onSave={(d) => save('review', { ...d, id })}>
                  <Field name="stars" label="Rating" options={[5, 4, 3, 2, 1]} />
                  <Field label="Your review" name="body" maxLength={400} />
                </Form>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  )
}
function Quantity({ n, set, max, min = 0 }) {
  return (
    <div className="qty row">
      <button aria-label="Decrease" disabled={n <= min} onClick={() => set(n - 1)}>
        <Icon name={n === 1 && !min ? 'Trash2' : 'Minus'} size={16} />
      </button>
      {n}
      <button aria-label="Increase" disabled={n >= Math.min(50, max)} onClick={() => set(n + 1)}>
        <Icon name="Plus" size={16} />
      </button>
    </div>
  )
}
export function Bag() {
  const { items, bag, updateBag, resale, requireLogin, settings, save, go, clear, run, user, notify } = useStore()
  const [sale, change] = useState(''),
    [method, pay] = useState('COD'),
    [promo, set] = useState({ code: '', percent: 0 })
  const lines = Object.entries(bag).map(([id, qty]) => {
    const p = items.find((i) => i.active && i.variants.some((v) => v.id === id))
    const v = p?.variants.find((v) => v.id === id)
    return { id, p, v, qty, price: (resale ? v?.trade : v?.price) || 0 }
  })
  if (!lines.length)
    return (
      <Empty icon="ShoppingBag">
        Your bag is empty.
        <button className="primary" onClick={() => go('shop')}>
          Browse products
        </button>
      </Empty>
    )
  const invalid = lines.some((l) => !l.v || l.qty > l.v.stock || !l.price)
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const discount = Math.floor((subtotal * promo.percent) / 100),
    total = (resale ? Number(sale) : subtotal - discount) + settings.delivery
  async function submit(d) {
    if (!requireLogin('bag')) return
    if (resale && Number(sale) < subtotal) throw Error('Your selling total must cover the trade price.')
    if (invalid || settings.delivery == null) throw Error('Review your bag and delivery availability.')
    const { payref, method: ignored, ...destination } = d
    const payload = {
      destination,
      lines: lines.map(({ id, qty }) => ({ id, qty })),
      method,
      payref: d.payref,
      code: promo.code,
      partner: resale,
      sale: resale ? Number(sale) : null,
      total,
      subtotal,
    }
    const token = localStorage.getItem('essential-order') || crypto.randomUUID()
    localStorage.setItem('essential-order', token)
    await save('checkout', { ...payload, token }, 'Order placed')
    clear()
    go('orders')
  }
  return (
    <Page title="Your bag" sub={resale ? 'Dropship order' : 'Checkout'}>
      <div className="split">
        <div className="stack">
          {lines.map(({ id, p, v, qty, price }) => (
            <div key={id} className="card row wrapline">
              {p && <Photo photo={p.photo} />}
              <div className="grow">
                <strong>{p?.name || 'Unavailable'}</strong>
                <p>
                  {v?.label} · {money(price)}
                </p>
                {(!price || qty > v.stock) && <b>Unavailable</b>}
              </div>
              <Quantity n={qty} set={(n) => updateBag(id, n)} max={v?.stock || 0} />
            </div>
          ))}
          {resale ? (
            <>
              <Field
                label="Selling total before delivery"
                name="selling"
                type="number"
                min={subtotal}
                onChange={(e) => change(e.target.value)}
              />
              <b>Profit {money(sale ? sale - subtotal : 0)}</b>
            </>
          ) : (
            user && (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  const code = e.target.promo.value
                  run(async () => {
                    set({ code, percent: await rpc('promo', { code }) })
                    notify('Discount applied')
                  })
                }}
              >
                <input
                  name="promo"
                  aria-label="Promo code"
                  placeholder="Promo code"
                  required
                  onChange={() => set({ code: '', percent: 0 })}
                />
                <button className="outline">Apply</button>
              </form>
            )
          )}
          <div className="card stack">
            {[
              ['Subtotal', subtotal],
              ['Discount', -discount],
              ['Delivery', settings.delivery],
              ['Total', total],
            ].map(([label, amt]) => (
              <div className="row spread" key={label}>
                {label}
                <strong>{amt == null ? 'Pending' : money(amt)}</strong>
              </div>
            ))}
          </div>
        </div>
        {invalid ? (
          <Empty>Remove unavailable items to continue.</Empty>
        ) : settings.delivery == null ? (
          <Empty>Delivery is not available yet.</Empty>
        ) : !user ? (
          <button className="primary" onClick={() => requireLogin('bag')}>
            Sign in to check out
          </button>
        ) : (
          <Form className="card" button="Place order" onSave={submit}>
            <h2>{resale ? 'Customer details' : 'Delivery details'}</h2>
            {['name', 'phone', 'address', 'city', 'province'].map((n) => (
              <Field
                key={n}
                name={n}
                label={n === 'phone' ? 'Mobile number (03XXXXXXXXX)' : n[0].toUpperCase() + n.slice(1)}
                maxLength={180}
              />
            ))}
            <Field
              name="method"
              label="Payment method"
              options={settings.instructions ? ['COD', 'Transfer'] : ['COD']}
              onChange={(e) => pay(e.target.value)}
            />
            {method === 'Transfer' && (
              <>
                <p>{settings.instructions}</p>
                <small>Finance will verify your transfer before dispatch.</small>
                <Field name="payref" label="Transaction reference" />
              </>
            )}
          </Form>
        )}
      </div>
    </Page>
  )
}
export function Partner() {
  const { user, partners, partner, settings, resale, resell, go, shop, save, clear, requireLogin, items } =
    useStore()
  const mine = partners.find((p) => p.mine)
  return (
    <Page title="Dropshipper centre" sub="Essential partners">
      {partner ? (
        <>
          <div className="card stack">
            <Status>Verified</Status>
            <h2>{mine.name}</h2>
            <p>Pickup · {settings.pickup}</p>
            <div className="row wrapline">
              <button
                className="primary"
                onClick={() => {
                  if (!resale) clear()
                  resell(true)
                  shop()
                }}
              >
                Browse trade prices
              </button>
              <button className="outline" onClick={() => go('wallet')}>
                Wallet
              </button>
              <button className="outline" onClick={() => go('orders')}>
                My orders
              </button>
              {resale && (
                <button
                  className="outline"
                  onClick={() => {
                    clear()
                    resell(false)
                    shop()
                  }}
                >
                  Switch to retail
                </button>
              )}
            </div>
            <small>Switching modes clears your bag.</small>
          </div>
          <div className="card stack">
            <h2>Sell on Marketplace</h2>
            <p>
              Use your approved store to list these products manually. Confirm current stock before placing each
              order.
            </p>
            <a className="outline" href="/marketplace/vendor">
              Open vendor portal <Icon name="ArrowRight" />
            </a>
            {!android && (
              <button
                className="outline"
                onClick={() =>
                  download(
                    'essential-catalog.json',
                    JSON.stringify(
                      items
                        .filter((i) => i.active && i.wholesale)
                        .map((i) => ({
                          name: i.name,
                          description: i.description,
                          variants: i.variants.map(({ label, sku, price, stock }) => ({
                            label,
                            sku,
                            price,
                            stock,
                          })),
                        })),
                      null,
                      2,
                    ),
                    'application/json',
                  )
                }
              >
                Export retail catalogue
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="partner">
            <div>
              <h2>Sell without keeping stock</h2>
              <p>
                Share products, set your selling price and send us the order. We handle packing and delivery. You
                earn your margin after delivery and payment verification.
              </p>
            </div>
          </div>
          {mine && (
            <div className="card">
              <Status>{mine.status}</Status>
              <p>{mine.note || 'Your application is under review.'}</p>
            </div>
          )}
          {!user ? (
            <button className="primary" onClick={() => requireLogin('partner')}>
              Sign in to apply
            </button>
          ) : (
            (!mine || mine.status === 'rejected') && (
              <Form
                className="card"
                button="Submit application"
                onSave={(d) => save('apply', d, 'Application submitted')}
              >
                <Field name="name" label="Full name" />
                <Field name="phone" label="Phone" />
                <Field name="city" label="City" />
                <Field name="channel" label="Store or social channel" />
              </Form>
            )
          )}
        </>
      )}
    </Page>
  )
}
