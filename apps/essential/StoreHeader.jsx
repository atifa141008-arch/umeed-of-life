import React, { useEffect, useRef, useState } from 'react'
import MenuMark from '../../src/components/MenuMark'
import { useStore, categories, root, Icon } from './shared'

const tiles = { Skincare: 0, Makeup: 3, Fragrance: 2, Haircare: 5, 'Body care': 4, Tools: 6, Accessories: 8 }

export function CategoryPhoto({ name }) {
  const tile = tiles[name] ?? 1
  return (
    <span
      aria-hidden="true"
      className="photo category-art"
      style={{ backgroundPosition: (tile % 3) * 50 + '% ' + Math.floor(tile / 3) * 50 + '%' }}
    />
  )
}

export function StoreHeader({ links, count }) {
  const { user, page, category, favorites, query, search, shop, resale, go } = useStore()
  const [term, setTerm] = useState(query)
  const drawer = useRef(null)
  useEffect(() => {
    setTerm(page === 'shop' ? query : '')
    drawer.current?.close()
  }, [page, category, query])
  function visit(to) {
    drawer.current.close()
    if (to === 'account' && !user) {
      go('login')
    } else if (to === 'shop') {
      setTerm('')
      shop()
    } else go(to)
  }
  function submit(e) {
    e.preventDefault()
    const text = term.trim()
    shop()
    search(text)
    setTerm(text)
    e.currentTarget.querySelector('input').blur()
  }
  return (
    <>
      <div className="strip">
        {resale ? 'Dropship mode · Trade prices' : 'Umeed Essential   ✦   Beauty & personal care'}
      </div>
      <header className="storehead">
        <div className="wrap storebar">
          <button
            className="rose-menu"
            aria-label="Open menu"
            aria-haspopup="dialog"
            onClick={() => drawer.current.showModal()}
          >
            <MenuMark width={32} />
          </button>
          <button className="brand" onClick={() => go('home')}>
            <img alt="Umeed Essential" src={root + 'logo.webp'} />
          </button>
          <form role="search" className="store-search" onSubmit={submit}>
            <input
              aria-label="Search products"
              type="search"
              placeholder="Search in Umeed Essential"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <button aria-label="Search">
              <Icon name="Search" />
            </button>
          </form>
          <div className="row actions">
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
              {count > 0 && <i>{count}</i>}
            </button>
          </div>
        </div>
        <nav aria-label="Essential navigation">
          <div className="wrap">
            {links.map(([to, label]) => (
              <button key={to} aria-current={page === to ? 'page' : undefined} onClick={() => visit(to)}>
                {label}
              </button>
            ))}
          </div>
        </nav>
      </header>
      <dialog
        ref={drawer}
        className="store-drawer"
        aria-label="Menu"
        onClick={(e) => {
          if (e.target === drawer.current && e.clientX >= drawer.current.getBoundingClientRect().right)
            drawer.current.close()
        }}
      >
        <div className="drawer-top">
          <img src={root + 'logo.webp'} alt="Umeed Essential" />
          <button aria-label="Close menu" onClick={() => drawer.current.close()}>
            <Icon name="X" />
          </button>
        </div>
        <nav aria-label="Essential menu">
          {links.map(([to, label, icon]) => (
            <button key={to} aria-current={page === to ? 'page' : undefined} onClick={() => visit(to)}>
              <Icon name={icon} />
              {to === 'account' && !user ? 'Sign in / Register' : label}
            </button>
          ))}
          <h2>Categories</h2>
          {categories.map((name) => (
            <button
              key={name}
              onClick={() => {
                drawer.current.close()
                shop(name)
              }}
            >
              <CategoryPhoto name={name} />
              {name}
              <Icon name="ChevronRight" size={16} />
            </button>
          ))}
        </nav>
      </dialog>
    </>
  )
}
