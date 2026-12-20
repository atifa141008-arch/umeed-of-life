import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { DEFAULT_PERMS, MODULES } from '../lib/permissions'

type PermState = { can: (module: string) => boolean; loading: boolean; reload: () => void }
const Ctx = createContext<PermState | null>(null)

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { role, session } = useAuth()
  const [allowed, setAllowed] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [resolvedRole, setResolvedRole] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!role) { setResolvedRole(null); setLoading(false); setAllowed(new Set()); return }
    if (role === 'ceo' || role === 'co_ceo') { setResolvedRole(role); setLoading(false); setAllowed(new Set(MODULES.map((m) => m.key))); return }
    if (!isSupabaseConfigured || !session) return
    let on = true
    setLoading(true)
    supabase.from('role_permissions').select('module, allowed').eq('role', role).then(({ data, error }) => {
      if (!on) return
      // table missing (SQL not run yet) → fall back to the built-in defaults
      setAllowed(error ? new Set(DEFAULT_PERMS[role] ?? []) : new Set((data ?? []).filter((r: any) => r.allowed).map((r: any) => r.module as string)))
      setResolvedRole(role)
      setLoading(false)
    })
    return () => { on = false }
  }, [role, session, tick])

  const can = useCallback((m: string) => resolvedRole === role && allowed.has(m), [allowed, resolvedRole, role])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const pending = loading || (!!role && resolvedRole !== role)
  const value = useMemo(() => ({ can, loading: pending, reload }), [can, pending, reload])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function usePermissions() {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePermissions must be used inside PermissionsProvider')
  return c
}
