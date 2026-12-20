import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppKey, apps } from './config'
import Icon from '../components/Icon'
import { Phone } from './DownloadApp'

type InstallEvent = Event & { prompt: () => Promise<void> }
let deferred: InstallEvent | null = null
window.addEventListener('beforeinstallprompt', (event) => {
  if (!location.pathname.match(/^\/apps\/(life|marketplace)\/install\/?$/)) return
  event.preventDefault()
  deferred = event as InstallEvent
})

const ios =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const android = /Android/i.test(navigator.userAgent)

function Device({ apple }: { apple: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-5 w-5">
      {apple ? (
        <path d="M17.3 12.7c0-2.25 1.84-3.46 1.92-3.52-1.06-1.55-2.71-1.76-3.3-1.78-1.4-.14-2.74.83-3.46.83-.73 0-1.83-.81-3.01-.79-1.53.03-2.94.9-3.72 2.27-1.59 2.76-.41 6.86 1.13 9.09.75 1.08 1.65 2.31 2.83 2.26 1.14-.05 1.57-.73 2.93-.73 1.38 0 1.77.73 2.98.71 1.24-.02 2.03-1.11 2.78-2.2.86-1.25 1.21-2.47 1.23-2.53-.03-.01-2.31-.88-2.31-3.61zm-2.24-6.78c.62-.75 1.03-1.79.91-2.83-.89.04-1.98.6-2.61 1.33-.57.65-1.08 1.72-.94 2.74.99.08 2.01-.51 2.64-1.24z" />
      ) : (
        <>
          <path
            d="M2 17a10 10 0 0 1 20 0zM7 9 5 5m12 4 2-4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <g fill="white">
            <circle cx="7.5" cy="13" r="1" />
            <circle cx="16.5" cy="13" r="1" />
          </g>
        </>
      )}
    </svg>
  )
}

export default function Install({ app }: { app: AppKey }) {
  const [apple, setApple] = useState(ios)
  const [available, setAvailable] = useState(!!deferred)
  const [installed, setInstalled] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showLink, setShowLink] = useState(false)
  const info = apps[app],
    market = app === 'marketplace'
  const background = market ? 'bg-mred-700' : 'bg-brand-800'
  const accent = market ? 'text-mred-700' : 'text-brand-800'
  const pale = market ? 'bg-peach-100' : 'bg-brand-50'
  const root = '/mobile/' + app + '/'
  const steps = apple
    ? [
        <>
          Open this page on your iPhone in <b>Safari</b>.
        </>,
        <>
          Tap <b>Share</b> <span aria-hidden="true">↑</span> in the toolbar or the More menu.
        </>,
        <>
          Choose <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.
        </>,
      ]
    : [
        <>Download the APK to your Android phone.</>,
        <>
          Open the file in <b>Downloads</b> and tap <b>Install</b>.
        </>,
        <>
          Open <b>{info.name}</b> and sign in with your existing account.
        </>,
      ]
  useEffect(() => {
    const ready = () => setAvailable(!!deferred)
    const done = () => {
      deferred = null
      setAvailable(false)
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', ready)
      window.removeEventListener('appinstalled', done)
    }
  }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
    } catch {
      setShowLink(true)
    }
  }
  const prompt = async () => {
    const current = deferred
    deferred = null
    setAvailable(false)
    try {
      await current?.prompt()
    } catch {
      setShowLink(true)
    }
  }
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-6 sm:py-12">
      <div className="w-full max-w-[820px] overflow-hidden rounded-[28px] border border-black/5 bg-white shadow-[0_18px_60px_rgba(35,25,15,0.10)] md:grid md:grid-cols-[.88fr_1.12fr]">
        <section className={'relative overflow-hidden px-6 py-7 text-white sm:p-9 ' + background}>
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-36 h-80 w-80 rounded-full border-[30px] border-white/5 ring-[30px] ring-white/5"
          />
          <div className="relative flex items-center gap-4 md:block">
            <img
              src={root + 'icon-192.png'}
              alt=""
              className="h-[72px] w-[72px] shrink-0 rounded-2xl ring-1 ring-white/20 md:mb-7 md:h-24 md:w-24"
            />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-white/80">Dashboard app</p>
              <h1 className="mt-1 text-[1.45rem] font-bold leading-tight text-white sm:text-3xl">{info.name}</h1>
            </div>
          </div>
          <p className="relative mt-4 text-sm leading-relaxed text-white/90">
            {info.subtitle} Use your existing email and password.
          </p>
          {!ios && !android && (
            <div className="mt-8 hidden md:block">
              <img className="h-36 w-36 rounded-2xl" src={root + 'install.svg'} alt={'Scan to install ' + info.name} />
              <p className="mt-3 text-sm font-semibold">Scan with your phone</p>
              <p className="mt-1 text-xs text-white/75">Opens this page on your phone.</p>
            </div>
          )}
        </section>
        <section className="flex flex-col p-6 sm:p-9">
          <h2 className="text-xl font-bold">Install on your phone</h2>
          <div role="group" aria-label="Phone type" className="mt-4 grid grid-cols-2 rounded-2xl bg-gray-100 p-1">
            {[false, true].map((i) => (
              <button
                key={String(i)}
                aria-pressed={apple === i}
                onClick={() => setApple(i)}
                className={
                  'flex items-center justify-center gap-1 rounded-xl px-2 py-3 text-sm font-bold ' +
                  (apple === i ? 'bg-white shadow-sm ' + accent : 'text-gray-600')
                }
              >
                <Device apple={i} />
                {i ? 'iPhone' : 'Android'}
              </button>
            ))}
          </div>
          <p className={'mt-5 text-xs font-semibold ' + accent}>
            {apple ? 'Safari · Home Screen web app' : 'Android 8+ · APK · v1.0.1'}
          </p>
          <ol className="my-5 space-y-4 text-sm leading-6 text-gray-700">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span
                  className={
                    'grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ' + pale + ' ' + accent
                  }
                >
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-auto space-y-3">
            {!apple && (
              <a
                href={root + info.file}
                download={info.file}
                className={
                  'flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold text-white ' +
                  background
                }
              >
                <Phone />
                Download Android APK
              </a>
            )}
            {apple && (
              <p className={'rounded-xl px-4 py-3 text-sm leading-5 ' + pale + ' ' + accent}>
                After adding the icon, open it from your Home Screen to sign in.
              </p>
            )}
            {!apple && android && available && (
              <button className={'w-full text-sm font-semibold ' + accent} onClick={prompt}>
                Install web app instead
              </button>
            )}
            {installed && (
              <p role="status" className="text-center text-sm">
                Web app installed.
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2 text-xs font-bold">
              <Link to="/login" className={'flex items-center gap-1 py-2 ' + accent}>
                Open sign-in <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <button onClick={copy} className="py-2 text-gray-600">
                {copied ? 'Link copied' : 'Copy install link'}
              </button>
            </div>
            {showLink && (
              <input
                aria-label="Install link"
                readOnly
                value={location.href}
                onFocus={(e) => e.target.select()}
                className="input"
              />
            )}
            <p className="border-t pt-3 text-xs text-gray-500">An internet connection is required.</p>
          </div>
        </section>
      </div>
    </main>
  )
}
