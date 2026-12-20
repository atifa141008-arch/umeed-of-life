import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { callbackPath, googleReturn, rememberGoogleLogin, validAppCode } from '../lib/googleReturn'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { installed } from '../mobile/config'

const GoogleG = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
)

export default function GoogleSignIn({ disabled, from }: { disabled: boolean; from?: string }) {
  const { signInWithGoogle } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(googleReturn.failed ? 'Google sign-in was cancelled or failed. Please try again.' : '')
  const [code, setCode] = useState('')
  const [waiting, setWaiting] = useState(false)

  const start = async () => {
    setError('')
    setBusy(true)
    try {
      rememberGoogleLogin(from)
      const message = await signInWithGoogle(callbackPath)
      if (message) setError(message)
      else if (installed) setWaiting(true)
    } catch {
      setError('Could not start Google sign-in. Check your connection and browser storage, then try again.')
    } finally { setBusy(false) }
  }

  const finish = async () => {
    setBusy(true)
    setError('')
    try {
      const { error } = await supabase.auth.exchangeCodeForSession(code.trim())
      if (error) setError('This code is invalid or expired. Start Google sign-in again.')
    } catch { setError('Could not complete Google sign-in. Please try again.') }
    finally { setBusy(false) }
  }

  return (
    <div className="mt-5">
      <button type="button" onClick={start} disabled={disabled || busy || !isSupabaseConfigured}
        className="flex w-full items-center justify-center gap-3 rounded-full border border-gray-300 bg-white py-3 text-sm font-semibold text-gray-800 transition hover:bg-gray-50 disabled:opacity-50">
        <GoogleG />Continue with Google
      </button>
      {installed && <details open={waiting} onToggle={e => setWaiting(e.currentTarget.open)} className="mt-3 text-center text-sm">
        <summary className="cursor-pointer">Have a code from the Umeed app?</summary>
        <input aria-label="One-time code" placeholder="Paste the code from your browser" className="input mt-3"
          autoComplete="off" value={code} onChange={e => setCode(e.target.value)} />
        <button type="button" className="mt-2 font-semibold underline disabled:opacity-50"
          disabled={disabled || busy || !isSupabaseConfigured || !validAppCode(code.trim())} onClick={finish}>Finish signing in</button>
      </details>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="my-5 flex items-center gap-3 text-xs text-gray-500"><span className="h-px flex-1 bg-gray-200" />or use your email<span className="h-px flex-1 bg-gray-200" /></div>
    </div>
  )
}
