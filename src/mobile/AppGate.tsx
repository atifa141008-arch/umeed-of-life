import { ReactNode, useEffect, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { usePermissions } from '../context/PermissionsContext'
import { CENTRAL_ROLES, MARKET_STAFF_ROLES } from '../lib/format'
import { MODULES } from '../lib/permissions'
import { adminSections } from '../pages/admin/AdminLayout'
import { AppKey, installed } from './config'
import Install from './Install'
import AppLogin, { mismatch } from './AppLogin'

const marketplaceRoles = [...MARKET_STAFF_ROLES, 'vendor']
const initialParams = new URLSearchParams(location.search)
const returned = initialParams.has('code') || initialParams.has('cancelled')

export default function AppGate({ app, children }: { app: AppKey; children: (home: string) => ReactNode }) {
  const { role, session, loading, signOut } = useAuth()
  const permissions = usePermissions()
  const { pathname, search } = useLocation()
  const [message, setMessage] = useState('')
  const handled = useRef(false)
  const signingOut = useRef(false)
  const market = app === 'marketplace'
  const allowed = market ? marketplaceRoles : CENTRAL_ROLES
  const wrongAccount = !!session && !loading && (!role || !allowed.includes(role))
  const install = pathname.replace(/\/$/, '') === '/install'

  useEffect(() => {
    if (loading || install) return
    if (!handled.current) {
      handled.current = true
      if (returned && !session) setMessage('Google sign-in did not finish. Please try again.')
    }
    if (!session) signingOut.current = false
    if (!wrongAccount || signingOut.current) return
    signingOut.current = true
    setMessage(mismatch)
    void signOut()
  }, [loading, install, session, wrongAccount, signOut])

  if (install) return installed ? <Navigate replace to="/login" /> : <Install app={app} />
  if (loading || wrongAccount) return <Spinner />
  if (!session) {
    if (pathname !== '/login' || search) return <Navigate to="/login" replace />
    return <AppLogin app={app} message={message} clearMessage={() => setMessage('')} />
  }
  if (role === 'developer') return <>{children('/management/developer')}</>
  if (role === 'vendor') return <>{children('/marketplace/vendor/dashboard')}</>
  if (permissions.loading) return <Spinner />
  const first = market
    ? adminSections.find((n) => permissions.can(n.perm))?.to
    : MODULES.filter((m) => permissions.can(m.key)).map((m) => (m.path ? '/management/' + m.path : '/management'))[0]
  if (!first) return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 p-6 text-center">
      <p>Your account has no dashboard sections assigned. Contact your administrator.</p>
      <button className={market ? 'btn-red' : 'btn-primary'} onClick={() => signOut()}>Sign out</button>
    </main>
  )
  return <>{children(first)}</>
}
