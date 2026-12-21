import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Row, ROLE_LABELS } from '../../lib/format'
import { useToast } from '../../components/Toast'
import CountUp from '../../components/CountUp'
import Icon from '../../components/Icon'
import { ErrorNote, useRows } from '../../components/ui'
import Registrations from './Registrations'

import { ASSIGNABLE, canChoose, assignRole } from './roles'

const isStaff = (p: Row) => (p.role !== 'customer' && ASSIGNABLE.includes(p.role))

function UsersTab() {
  const { session, role: actor } = useAuth()
  const [changing, setChanging] = useState(false)
  const toast = useToast()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const { data, loading, error, reload } = useRows(() =>
    supabase.from('profiles').select('id,full_name,email,role,created_at').order('created_at', { ascending: false }).limit(500),
    [session?.user.id])

  const count = (f: (p: Row) => boolean) => data.filter(f).length
  const rows = data.filter((p: Row) => (filter === 'all' || (filter === 'staff' ? isStaff(p) : p.role === filter)) && `${p.full_name} ${p.email}`.toLowerCase().includes(q.toLowerCase()))

  const change = async (p: Row, role: string) => {
    if (role === p.role || !confirm('Change ' + (p.full_name || p.email) + ' from ' + ROLE_LABELS[p.role] + ' to ' + ROLE_LABELS[role] + '? This replaces the current dashboard access.')) return
    setChanging(true)
    try {
      await assignRole(p.id, role, p.role)
      toast((p.full_name || p.email) + ' is now ' + ROLE_LABELS[role])
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setChanging(false)
      reload()
    }
  }
  if (error) return <ErrorNote>{error}</ErrorNote>

  const stats = [['All accounts', data.length, 'users'], ['Staff', count(isStaff), 'shield'], ['Customers', count((p) => p.role === 'customer'), 'user'], ['Vendors', count((p) => p.role === 'vendor'), 'store']] as const
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(([l, v, i]) => (
          <div key={l} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={i} className="h-5 w-5" /></span>
            <p className="mt-3 font-display text-3xl font-bold"><CountUp value={v} /></p><p className="text-sm text-gray-500">{l}</p></div>
        ))}
      </div>
      <p className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-600">Team members can register at <b>/management/registration</b>. Choose one role per account. Changing it replaces the previous dashboard access. Only the CEO can assign Developer. <a className="font-semibold text-pink-700 underline" href="/essential#dashboard">Open Essential dashboard</a></p>
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[14rem] flex-1"><Icon name="search" className="absolute left-4 top-3.5 h-4 w-4 text-gray-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="input !pl-10" /></div>
        <select aria-label="Filter accounts by role" value={filter} onChange={(e) => setFilter(e.target.value)} className="input !w-auto"><option value="all">All roles</option><option value="staff">Staff only</option>{[...ASSIGNABLE, 'vendor', 'applicant'].map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
      </div>
      <div className="overflow-x-auto rounded-3xl border border-gray-200 bg-white">
        <table className="block w-full text-sm md:table"><thead className="hidden md:table-header-group"><tr><th className="th">User</th><th className="th">Role</th></tr></thead>
          <tbody className="block md:table-row-group">
            {loading ? [0, 1, 2].map((i) => <tr key={i}><td colSpan={2} className="p-3"><div className="skeleton h-10" /></td></tr>) : rows.map((p: Row) => (
              <tr key={p.id} className="grid gap-3 border-b border-gray-100 p-4 last:border-b-0 hover:bg-brand-50/40 md:table-row">
                <td className="min-w-0 md:p-4"><div className="flex items-center gap-3 break-all"><span className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 font-bold text-brand-800">{(p.full_name || p.email || '?')[0].toUpperCase()}</span><div><p className="font-semibold">{p.full_name || '—'}</p><p className="text-xs text-gray-500">{p.email}</p></div></div></td>
                <td className="md:p-4">
                  <span className="block text-xs text-gray-500 md:hidden">Role</span>
                  {!ASSIGNABLE.includes(p.role) ? (
                    <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">{ROLE_LABELS[p.role]}</span>
                  ) : (
                    <select aria-label={`Role for ${p.email}`} value={p.role}
                      disabled={changing || p.id === session?.user.id || !canChoose(actor,p.role)}
                      onChange={e => change(p, e.target.value)}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-50 md:w-56">
                      {ASSIGNABLE.map(r => <option key={r} value={r} disabled={!canChoose(actor,r)}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  )}
                </td>
              </tr>))}
          </tbody></table>
      </div>
    </div>
  )
}

export default function Staff() {
  const [tab, setTab] = useState<'users' | 'reg'>('users')
  const [fresh, setFresh] = useState(0)
  return (
    <div className="space-y-6">
      <div className="inline-flex max-w-full items-center gap-1 rounded-full bg-gray-100 p-1 text-xs font-semibold sm:text-sm">
        <button onClick={() => setTab('users')} className={`rounded-full px-3 py-2 transition sm:px-5 ${tab === 'users' ? 'bg-white shadow' : 'text-gray-500'}`}>All accounts</button>
        <button onClick={() => setTab('reg')} className={`flex items-center gap-2 rounded-full px-3 py-2 transition sm:px-5 ${tab === 'reg' ? 'bg-white shadow' : 'text-gray-500'}`}>Team registrations{fresh > 0 && <span className="rounded-full bg-gold-400 px-2 text-[11px] font-bold text-brand-900">{fresh}</span>}</button>
      </div>
      {tab === 'users' ? <UsersTab /> : null}
      <div className={tab === 'reg' ? '' : 'hidden'}><Registrations onCount={setFresh} /></div>
    </div>
  )
}
