import GoogleSignIn from './GoogleSignIn'
import { FormEvent, ReactNode, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { ErrorNote } from './ui'

type Props = {
  allowed: string[]            // roles allowed to sign in on this page
  onSuccess: (role: string) => void
  onSigningIn?: (pending: boolean) => void
  title: string
  subtitle?: string
  logo?: ReactNode
  signup?: boolean             // buyer "Create account" tab with extra fields
  afterGoogle?: string         // where to go after returning from Google
  red?: boolean                // marketplace colours
  footer?: ReactNode
}

export default function LoginForm({ allowed, onSuccess, onSigningIn, title, subtitle, logo, signup, afterGoogle, red, footer }: Props) {
  const { signIn, signUp, signOut, role, session, loading } = useAuth()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const btn = red ? 'btn-red' : 'btn-primary'

  // A Google callback loads a fresh page. Password submissions handle their own result.
  useEffect(() => {
    if (!busy && !loading && session && role && allowed.includes(role)) onSuccess(role)
  }, [busy, loading, session, role, allowed, onSuccess])

  if (!busy && !loading && session && (!role || !allowed.includes(role))) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <h1 className="text-2xl font-bold">This account cannot sign in here</h1>
        <p className="mt-3 text-sm text-gray-600">Sign out and select an account with access to this area.</p>
        <button onClick={() => signOut()} className={btn + ' mt-6'}>Sign out</button>
      </div>
    )
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email')).trim()
    const password = String(f.get('password'))
    setError(''); setInfo('')

    if (mode === 'up') {
      if (password !== String(f.get('confirm'))) return setError('The two passwords do not match.')
      setBusy(true)
      const r = await signUp(email, password, String(f.get('name')).trim(), {
        phone: String(f.get('phone') ?? '').trim(), city: String(f.get('city') ?? '').trim(), address: String(f.get('address') ?? '').trim(),
      }, '/marketplace/login')
      setBusy(false)
      if (r.error) return setError(r.error)
      if (r.hasSession) return onSuccess('customer')
      return setInfo('Account created. Check your email to confirm it, then sign in.')
    }

    setBusy(true)
    onSigningIn?.(true)
    try {
      const r = await signIn(email, password)
      if (r.error) return setError(r.error)
      if (!r.role || !allowed.includes(r.role)) {
        await signOut()
        return setError('This account cannot sign in here. Use the app for your account type.')
      }
      onSuccess(r.role)
    } catch {
      setError('Sign-in could not finish. Check your connection and try again.')
    } finally {
      setBusy(false)
      onSigningIn?.(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[65vh] max-w-lg items-center px-5 py-12">
      <div className="w-full rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        {logo && <div className="flex justify-center">{logo}</div>}
        <h1 className="mt-4 text-center text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-center text-sm text-gray-500">{subtitle}</p>}

        {signup && (
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-full bg-gray-100 p-1 text-sm font-semibold">
            {(['in', 'up'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setError(''); setInfo('') }}
                className={`rounded-full py-2 transition ${mode === m ? 'bg-white shadow' : 'text-gray-500'}`}>
                {m === 'in' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>
        )}

        {!isSupabaseConfigured && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Supabase is not connected yet. Add your keys to the .env file to enable sign in.</p>
        )}

        <GoogleSignIn disabled={busy} from={afterGoogle} />

        <form onSubmit={submit} className="space-y-4">
          {mode === 'up' && (
            <>
              <label className="block text-sm font-medium">Full name
                <input name="name" required minLength={2} className="input mt-1" autoComplete="name" />
              </label>
            </>
          )}
          <label className="block text-sm font-medium">Email
            <input name="email" type="email" required autoComplete="username" className="input mt-1" />
          </label>
          {mode === 'up' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">Mobile number
                  <input name="phone" type="tel" required pattern="[+0-9][0-9 \-]{8,15}" title="Enter a valid phone number, e.g. 0300 1234567" placeholder="03XX XXXXXXX" className="input mt-1" autoComplete="tel" />
                </label>
                <label className="block text-sm font-medium">City
                  <input name="city" required className="input mt-1" autoComplete="address-level2" />
                </label>
              </div>
              <label className="block text-sm font-medium">Delivery address <span className="font-normal text-gray-400">(optional)</span>
                <input name="address" className="input mt-1" autoComplete="street-address" />
              </label>
            </>
          )}
          <div className={mode === 'up' ? 'grid gap-4 sm:grid-cols-2' : ''}>
            <label className="block text-sm font-medium">Password{mode === 'up' && <span className="font-normal text-gray-400"> (8+ characters)</span>}
              <input name="password" type="password" required minLength={mode === 'up' ? 8 : 1}
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'} className="input mt-1" />
            </label>
            {mode === 'up' && (
              <label className="block text-sm font-medium">Confirm password
                <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input mt-1" />
              </label>
            )}
          </div>
          {mode === 'up' && (
            <label className="flex items-start gap-3 text-xs text-gray-600">
              <input type="checkbox" required className="mt-0.5" />
              <span>I agree to the <Link to="/marketplace/terms" className="font-semibold text-mred-600 underline">Terms</Link> and <Link to="/marketplace/privacy" className="font-semibold text-mred-600 underline">Privacy notice</Link>.</span>
            </label>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          {info && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{info}</p>}
          <button className={`${btn} w-full`} disabled={busy || !isSupabaseConfigured}>
            {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        {footer && <div className="mt-5 text-center text-sm text-gray-500">{footer}</div>}
      </div>
    </div>
  )
}
