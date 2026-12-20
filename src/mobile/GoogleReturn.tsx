import { useState } from 'react'
import { apps } from './config'

export default function GoogleReturn({ code }: { code: string }) {
  const [copy, setCopy] = useState('Copy sign-in code')
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Finish signing in</h1>
      <p>Open the app where you started Google sign-in.</p>
      {(['life', 'marketplace'] as const).map(app => (
        <a key={app} className={app === 'life' ? 'btn-primary' : 'btn-red'}
          href={'site.umeedoflife.' + (app === 'life' ? 'team' : 'marketplace') + '://google/return?code=' + encodeURIComponent(code)}>
          Open {apps[app].name}
        </a>
      ))}
      <p className="mt-3 text-sm text-gray-600">If the app doesn’t open, copy this one-time code and paste it in the original app. Keep it private.</p>
      <input className="input text-center" aria-label="One-time code" readOnly value={code} onFocus={e => e.currentTarget.select()} />
      <button className="btn-outline" onClick={async () => {
        try { await navigator.clipboard.writeText(code); setCopy('Copied') }
        catch { setCopy('Select the code above to copy it') }
      }}>{copy}</button>
    </main>
  )
}
