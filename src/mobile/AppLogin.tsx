import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import GoogleSignIn from '../components/GoogleSignIn'
import Icon from '../components/Icon'
import { AppKey, apps, installed } from './config'

export const mismatch = 'Login credentials do not match.'

export default function AppLogin({ app, message, clearMessage }: {
  app: AppKey; message: string; clearMessage: () => void
}) {
  const { signIn } = useAuth()
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const info = apps[app]
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    clearMessage()
    setError('')
    setBusy(true)
    try {
      // AppGate validates the authenticated profile for both sign-in methods.
      const result = await signIn(String(form.get('email')).trim(), String(form.get('password')))
      if (result.error) setError(result.error)
    } catch {
      setError('Could not sign in. Check your connection and try again.')
    } finally { setBusy(false) }
  }
  return (
    <main className="app-login">
      <div className="app-login-wrap">
        <div className="app-brand brand-surface">
          <img src={'/mobile/' + app + '/icon-192.png'} alt="" width="72" height="72" />
          <h1>{info.name}</h1>
          <p>{info.audience}</p>
        </div>
        <div className="app-sheet">
          <h2>Welcome back</h2>
          <p className="sign-in-sub">Sign in to your dashboard</p>
          {!isSupabaseConfigured && <p role="alert">Sign-in is currently unavailable.</p>}
          {(message || error) && <p role="alert">{message || error}</p>}
          <GoogleSignIn disabled={busy} onStart={() => { clearMessage(); setError('') }} />
          <form onSubmit={submit}>
            <label htmlFor="app-email">Email address</label>
            <div className="app-field">
              <Icon name="mail" />
              <input name="email" id="app-email" type="email" required placeholder="you@example.com" autoComplete="username" />
            </div>
            <label htmlFor="app-password">Password</label>
            <div className="app-field">
              <Icon name="lock" />
              <input id="app-password" name="password" type={visible ? 'text' : 'password'} required
                placeholder="Enter your password" autoComplete="current-password" />
              <button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'}>
                <Icon name="eye" />{visible && <span />}
              </button>
            </div>
            <button className="app-submit" disabled={busy || !isSupabaseConfigured}>
              {busy ? 'Signing in…' : 'Sign in'}<Icon name="arrow" />
            </button>
          </form>
          {!installed && <Link to="/install" className="app-install">Get the app</Link>}
        </div>
      </div>
    </main>
  )
}
