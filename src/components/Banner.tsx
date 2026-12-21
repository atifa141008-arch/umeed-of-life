import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { bannerImage } from '../lib/bannerImages'
import Icon from './Icon'
import './Banner.css'

export const TONES: Record<string, string> = {
  red: 'from-mred-600 to-mred-800', orange: 'from-orange-500 to-mred-600', peach: 'from-peach-400 to-orange-600', green: 'from-brand-600 to-brand-800',
}
type Slide = { title: string; text?: string; cta_label?: string; link?: string; tone: string; image_path?: string | null }

const DEFAULTS: Slide[] = [
  { title: 'Discover more. Shop with Umeed.', text: 'Explore categories, new products and trusted stores.', cta_label: 'Shop now', link: '/marketplace/shop', tone: 'red' },
  { title: 'Shop by category', text: 'Fashion, electronics, home, beauty and more in one place.', cta_label: 'Browse categories', link: '/marketplace/categories', tone: 'orange' },
  { title: 'Meet our verified sellers', text: 'Products from stores reviewed by the Umeed team.', cta_label: 'See stores', link: '/marketplace/vendors', tone: 'peach' },
]

export function BannerSlide({ slide, active = true, load = true, preview, source }: {
  slide: Slide; active?: boolean; load?: boolean; preview?: boolean; source?: string
}) {
  const [requested, setRequested] = useState(load)
  useEffect(() => { if (load) setRequested(true) }, [load])
  const [failed, setFailed] = useState('')
  const src = source || bannerImage(slide.image_path)
  const href = slide.link?.trim() || '/marketplace'
  const cta = <>{slide.cta_label}<Icon name="arrow" className="h-4 w-4" /></>
  return (
    <div className={'market-slide bg-gradient-to-r ' + (TONES[slide.tone] || TONES.red)}
      data-active={active} data-image={!!src && src !== failed} data-tone={slide.tone} aria-hidden={!active}>
      {src && src !== failed && (load || requested) && (
        <img key={src} className="market-art" src={src} alt="" width="2172" height="724" decoding="async"
          onError={() => setFailed(src)} />
      )}
      <div className="market-copy">
        <h2>{slide.title || 'Your title'}</h2>
        {slide.text && <p>{slide.text}</p>}
        {slide.cta_label && (preview ? <span className="market-cta">{cta}</span>
          : /^https?:\/\//i.test(href) ? <a href={href} tabIndex={active ? 0 : -1} className="market-cta">{cta}</a>
          : <Link to={/^\/(?![\/\\])/.test(href) ? href : '/marketplace'} tabIndex={active ? 0 : -1} className="market-cta">{cta}</Link>)}
      </div>
    </div>
  )
}

export default function Banner({ preview = false }: { preview?: boolean }) {
  const [slides, setSlides] = useState<Slide[]>(isSupabaseConfigured ? [] : DEFAULTS)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hovered, setHovered] = useState(false)
  const touch = useRef<{ x: number; y: number }>()
  const count = slides.length

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let current = true
    supabase.from('banners').select('*').eq('active', true).order('sort_order').order('created_at').order('id').then(({ data, error }) => {
      if (current) setSlides(!error && data?.length ? data : DEFAULTS)
    })
    return () => { current = false }
  }, [])

  useEffect(() => {
    if (paused || hovered || count < 2) return
    const timer = setTimeout(() => setIndex((index + 1) % count), 6000)
    return () => clearTimeout(timer)
  }, [index, paused, hovered, count])

  if (!count) return <div className="market-banner skeleton" aria-label="Loading promotions" />
  const move = (delta: number) => setIndex(i => (i + delta + count) % count)
  return (
    <section aria-roledescription="carousel" aria-label="Promotions" className="market-banner"
      onPointerEnter={e => { if (e.pointerType === 'mouse') setHovered(true) }}
      onPointerLeave={() => setHovered(false)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft') move(-1)
        if (e.key === 'ArrowRight') move(1)
      }}
      onFocus={e => { if (e.target.matches(':focus-visible') && !e.currentTarget.contains(e.relatedTarget)) setPaused(true) }}
      onTouchStart={e => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY } }}
      onTouchEnd={e => {
        if (!touch.current) return
        const t = e.changedTouches[0], dx = t.clientX - touch.current.x, dy = t.clientY - touch.current.y
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1)
        touch.current = undefined
      }}>
      <div className="market-slides" aria-live={paused ? 'polite' : 'off'}>
        {slides.map((slide, n) => (
          <BannerSlide key={n} preview={preview} slide={slide} active={index === n} load={index === n || n === (index + 1) % count} />
        ))}
      </div>
      {count > 1 && <div className="market-controls">
        <div className="market-dots">
          {slides.map((s, n) => <button key={n} type="button" onClick={() => setIndex(n)} aria-label={`Slide ${n + 1}`}
            title={s.title} aria-current={n === index}><span /></button>)}
        </div>
        <div className="market-arrows">
          <button type="button" aria-label="Previous banner" onClick={() => move(-1)}><Icon name="left" /></button>
          <button type="button" aria-label={paused ? 'Play banners' : 'Pause banners'} onClick={() => setPaused(!paused)}>
            <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="currentColor">
              <path d={paused ? 'M5 2 L18 10 L5 18Z' : 'M4 3h4v14H4zm8 0h4v14h-4z'} />
            </svg>
          </button>
          <button type="button" aria-label="Next banner" onClick={() => move(1)}><Icon name="right" /></button>
        </div>
      </div>}
    </section>
  )
}
