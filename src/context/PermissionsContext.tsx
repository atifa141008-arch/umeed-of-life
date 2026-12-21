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
    // Developer permissions are fixed in has_perm, outside the legacy matrix.
    if (role === 'developer') {
      setResolvedRole(role)
      setAllowed(new Set(DEFAULT_PERMS.developer))
      setLoading(false)
      return
    }
    if (!isSupabaseConfigured || !session) return
    let on = true
    setLoading(true)
    // The live banner policy uses has_perm, which can differ from legacy role_permissions.
    Promise.all([
      supabase.from('role_permissions').select('module, allowed').eq('role', role),
      supabase.rpc('has_perm', { p_module: 'banners' }),
    ]).then(([{ data, error }, banner]) => {
      if (!on) return
      // table missing (SQL not run yet) → fall back to the built-in defaults
      const next = new Set<string>(error ? DEFAULT_PERMS[role] ?? [] : (data ?? []).filter(r => r.allowed).map(r => r.module))
      if (!banner.error && typeof banner.data === 'boolean') {
        if (banner.data) next.add('banners')
        else next.delete('banners')
      }
      setAllowed(next)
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
