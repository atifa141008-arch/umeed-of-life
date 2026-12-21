import { supabase } from '../../lib/supabase'

export const ASSIGNABLE = [
  'customer',
  'marketplace_staff',
  'marketplace_head',
  'central_admin',
  'finance_manager',
  'hr_manager',
  'it_manager',
  'co_ceo',
  'ceo',
]
export const ESSENTIAL = ['essential_head', 'essential_staff', 'essential_finance']
export const canManageEssential = (role: string | null) => role === 'ceo' || role === 'co_ceo'
export const separateRole = (role: string) =>
  ['ceo', 'co_ceo', 'finance_manager', 'vendor', 'applicant', 'developer'].includes(role)

export async function essentialRoles(ids: string[]) {
  if (!ids.length) return {}
  const { data, error } = await supabase.rpc('essential_team_roles', { p_users: ids })
  if (error) throw new Error(error.message)
  return (data ?? {}) as Record<string, string>
}

export async function setEssentialRole(
  user: string,
  role: string,
  expected: string,
  registration?: string,
  note?: string,
) {
  const { error } = await supabase.rpc('set_essential_role', {
    p_user: user,
    p_role: role,
    p_expected: expected,
    p_registration: registration ?? null,
    p_note: note ?? null,
  })
  if (error) throw new Error(error.message)
}
