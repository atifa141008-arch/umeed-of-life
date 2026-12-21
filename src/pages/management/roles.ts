import { supabase } from '../../lib/supabase'
import { ESSENTIAL_ROLES, MARKET_STAFF_ROLES, CENTRAL_ROLES } from '../../lib/format'

export const ASSIGNABLE = ['customer', ...MARKET_STAFF_ROLES, ...ESSENTIAL_ROLES, ...CENTRAL_ROLES]
export const DEPARTMENTS = ['Central', 'Marketplace', 'Essential', 'Developer', 'Care', 'WorkHub', 'Global']
export const POSITIONS = ASSIGNABLE.filter((r) => !['customer', 'ceo', 'co_ceo'].includes(r))

export function canChoose(actor: string | null, role: string) {
  if (['ceo', 'co_ceo', 'developer'].includes(role)) return actor === 'ceo'
  if (ESSENTIAL_ROLES.includes(role)) return actor === 'ceo' || actor === 'co_ceo'
  return ASSIGNABLE.includes(role)
}

export async function assignRole(
  user: string,
  role: string,
  expected: string,
  registration?: string,
  note?: string,
) {
  const { error } = await supabase.rpc('assign_account_role', {
    p_user: user,
    p_role: role,
    p_expected: expected,
    p_registration: registration ?? null,
    p_note: note ?? null,
  })
  if (error) throw new Error(error.message)
}
