import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { useRows, ErrorNote, PageSkeleton } from '../../components/ui'
import { MODULES } from '../../lib/permissions'
import { supabase } from '../../lib/supabase'
import { usePermissions } from '../../context/PermissionsContext'

export default function Developer() {
  const { can } = usePermissions()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const { data, loading, error, reload } = useRows(async () => {
    const [integration, ...totals] = await Promise.all([
      supabase.from('developer_integrations').select('provider,sender').eq('id', true).maybeSingle(),
      supabase.from('news_posts').select('id', { count: 'exact', head: true }).eq('published', true),
      supabase.from('banners').select('id', { count: 'exact', head: true }).eq('active', true),
      supabase.from('department_settings').select('slug', { count: 'exact', head: true }),
    ])
    return {
      data: [
        {
          integration: integration.data,
          issue: integration.error?.message,
          totals: totals.map((t) => t.count),
        },
      ],
      error: null,
    }
  })
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const provider = String(fields.get('provider') || '') || null
    const sender = String(fields.get('sender') || '').trim()
    setSaving(true)
    try {
      const { error } = await supabase
        .from('developer_integrations')
        .upsert({ id: true, provider, sender })
        .select('id')
        .single()
      if (error) throw error
      toast('Sender settings saved')
      reload()
    } catch (e: any) {
      toast(e.message, 'err')
    } finally {
      setSaving(false)
    }
  }
  if (loading) return <PageSkeleton />
  if (error) return <ErrorNote>{error}</ErrorNote>
  const { integration, issue, totals } = data[0]
  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl bg-brand-900 p-6 text-white sm:p-8">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-100">
          <Icon name="settings" className="h-4 w-4" />
          Umeed of Life
        </div>
        <h1 className="my-3 text-3xl font-bold">Developer dashboard</h1>
        <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/20 pt-5">
          {['Published posts', 'Live banners', 'Departments'].map((label, i) => (
            <div key={label}>
              <div className="text-2xl font-semibold">{totals[i] ?? '—'}</div>
              <p className="text-xs text-brand-100 sm:text-sm">{label}</p>
            </div>
          ))}
        </div>
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className="card space-y-2">
          <h2 className="mb-4 text-xl font-bold">Website tools</h2>
          {MODULES.filter((m) => can(m.key)).map((m) => (
            <Link
              key={m.key}
              to={'/management/' + m.path}
              className="flex items-center gap-3 rounded-xl p-3 hover:bg-brand-50"
            >
              <span className="rounded-xl bg-brand-50 p-3 text-brand-800">
                <Icon name={m.icon} className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <b className="text-sm">{m.label}</b>
                <span className="block text-xs text-gray-600">{m.desc}</span>
              </span>
              <Icon name="right" className="h-4 w-4" />
            </Link>
          ))}
        </section>
        <form onSubmit={save} className="card space-y-4">
          <h2 className="text-xl font-bold">Messaging settings</h2>
          <p className="text-sm text-gray-600">
            Save the provider and sender ID. Connecting an API requires separate server configuration.
          </p>
          {issue ? (
            <ErrorNote>{issue}</ErrorNote>
          ) : (
            <>
              <label className="block text-sm font-semibold">
                Provider
                <select className="input mt-2" name="provider" defaultValue={integration?.provider ?? ''}>
                  <option value="">Unconfigured</option>
                  <option value="meta">Meta</option>
                  <option value="twilio">Twilio</option>
                </select>
              </label>
              <label className="block text-sm font-semibold">
                Sender ID
                <input
                  name="sender"
                  className="input mt-2"
                  maxLength={120}
                  defaultValue={integration?.sender ?? ''}
                />
              </label>
              <button disabled={saving} className="btn-primary">
                {saving ? 'Saving…' : 'Save settings'}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
