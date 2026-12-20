import { ReactNode, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import LoginForm from '../components/LoginForm'
import { Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../context/PermissionsContext'
import { CENTRAL_ROLES, MARKET_STAFF_ROLES } from '../lib/format'
import { MODULES } from '../lib/permissions'
import { adminSections } from '../pages/admin/AdminLayout'
import { AppKey, apps, installed } from './config'
import Install from './Install'

export default function AppGate({ app, children }: { app: AppKey; children: (home: string) => ReactNode }) {
  const { role, session, loading, signOut } = useAuth()
  const permissions = usePermissions()
  const [signingIn, setSigningIn] = useState(false)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const info = apps[app],
    market = app === 'marketplace'
  const allowed = market ? [...MARKET_STAFF_ROLES, 'vendor'] : CENTRAL_ROLES
  const icon = <img src={'/mobile/' + app + '/icon-192.png'} alt="" className="h-24 w-24 rounded-[24px] shadow-md" />

  if (pathname.replace(/\/$/, '') === '/install') {
    return installed ? <Navigate replace to="/login" /> : <Install app={app} />
  }
  if (loading && !signingIn && (session || pathname !== '/login')) return <Spinner />
  if (!session || signingIn) {
    if (pathname !== '/login') return <Navigate to="/login" replace />
    return (
      <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,white,transparent_65%)] [&>div]:w-full">
        <LoginForm
          title={info.name}
          logo={icon}
          red={market}
          subtitle={info.audience + ' · Sign in with your existing account.'}
          allowed={allowed}
          onSigningIn={setSigningIn}
          onSuccess={() => navigate('/login', { replace: true })}
          footer={
            !installed && (
              <Link className={market ? 'font-semibold text-mred-700' : 'font-semibold text-brand-700'} to="/install">
                Get the app
              </Link>
            )
          }
        />
      </main>
    )
  }

  const denied = (message: string) => (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center gap-5 p-6 text-center">
      {icon}
      <h1 className="text-2xl font-bold">{info.name}</h1>
      <p>{message}</p>
      <button className={market ? 'btn-red' : 'btn-primary'} onClick={() => signOut()}>
        Sign out
      </button>
    </main>
  )
  if (!role || !allowed.includes(role))
    return denied(
      'This account cannot open this app. Sign in with a ' +
        (market ? 'marketplace team or vendor' : 'central management') +
        ' account.',
    )
  if (role === 'vendor') return <>{children('/marketplace/vendor/dashboard')}</>
  if (permissions.loading) return <Spinner />
  const first = market
    ? adminSections.find((n) => permissions.can(n.perm))?.to
    : MODULES.filter((m) => permissions.can(m.key)).map((m) => (m.path ? '/management/' + m.path : '/management'))[0]
  if (!first) return denied('Your account has no dashboard sections assigned. Contact your administrator.')
  return <>{children(first)}</>
}
