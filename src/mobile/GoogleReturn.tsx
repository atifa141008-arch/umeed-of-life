import { useEffect, useState } from 'react'
import { googleReturn } from '../lib/googleReturn'
import { apps } from './config'

// A browser that blocks automatic app switching can require one tap.
// Never present an app picker or expose the one-time code on the page.
export default function GoogleReturn() {
  const { returnApp, returnUrl } = googleReturn
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    if (!returnUrl) return
    const show = window.setTimeout(() => setFallback(true), 1400)
    const launch = window.setTimeout(() => location.replace(returnUrl), 0)
    return () => { clearTimeout(launch); clearTimeout(show) }
  }, [returnUrl])
  return (
    <main className="grid min-h-screen place-content-center gap-4 p-6 text-center" role="status">
      {returnApp && returnUrl ? <>
        <img src={'/mobile/' + returnApp + '/icon-192.png'} alt="" className="mx-auto h-16 w-16 rounded-2xl" />
        {fallback
          ? <a className={returnApp === 'life' ? 'btn-primary' : 'btn-red'} href={returnUrl}>Return to {apps[returnApp].name}</a>
          : <p>Returning to {apps[returnApp].name}…</p>}
      </> : <p>Sign-in expired. Please try again from your app.</p>}
    </main>
  )
}
