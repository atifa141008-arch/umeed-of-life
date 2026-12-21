import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Row } from '../../lib/format'
import { useToast } from '../../components/Toast'
import { Empty, ErrorNote, Switch, useRows } from '../../components/ui'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/AuthContext'
import { bannerImage, checkImage, uploadBannerImage } from '../../lib/bannerImages'
import { LiveBannerButton } from '../../mobile/BannerShortcut'
import { BannerSlide, TONES } from '../../components/Banner'

const blank = { title: '', text: '', cta_label: 'Shop now', link: '/marketplace/shop', tone: 'red', active: true, image_path: null }

export default function BannersAdmin() {
  const toast = useToast()
  const { session } = useAuth()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!file) { setPreview(undefined); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const [confirmId, setConfirmId] = useState('')
  const [filter, setFilter] = useState<'All'|'Live'|'Hidden'>('All')
  const close = () => { setEdit(null); setFile(undefined); setConfirmId('') }
  const { data, loading, error, reload } = useRows(() => supabase.from('banners').select('*').order('sort_order').order('created_at').order('id'))
  const [edit, setEdit] = useState<Row | null>(null)

  const save = async () => {
    if (!edit?.title?.trim()) return toast('Title is required', 'err')
    if (saving || !session) return
    if (edit.link?.trim() && !/^(?:\/(?![\/\\\\])|https?:\/\/)/i.test(edit.link.trim())) {
      return toast('Enter a site path starting with / or a full web address.', 'err')
    }
    setSaving(true)
    try {
      const image_path = file ? await uploadBannerImage(file, session.user.id) : edit.image_path || null
      const row = { title: edit.title.trim(), text: edit.text, cta_label: edit.cta_label, link: edit.link?.trim(), tone: edit.tone, active: edit.active, image_path }
      const res = edit.id
        ? await supabase.from('banners').update(row).eq('id', edit.id).select('id').single()
        : await supabase.from('banners').insert({ ...row, sort_order: Math.max(0, ...data.map(b => b.sort_order || 0)) + 1 }).select('id').single()
      if (res.error) {
        // Retry a failed database save without uploading another copy of the same file.
        if (file) { setEdit({ ...edit, image_path }); setFile(undefined) }
        return toast(res.error.message, 'err')
      }
      toast('Banner saved'); setFilter('All'); close(); reload(); window.scrollTo(0,0)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the banner. Please try again.', 'err')
    } finally { setSaving(false) }
  }
  const change = async (operation: () => PromiseLike<{error: {message:string}|null}>, message: string) => {
    if (saving || loading) return
    setSaving(true)
    try {
      const { error } = await operation()
      if (error) toast(error.message, 'err')
      else toast(message)
    } catch { toast('Unable to update the banner. Check your connection.', 'err') }
    finally { setConfirmId(''); setSaving(false); reload() }
  }
  const del = (b: Row) => change(() => supabase.from('banners').delete().eq('id', b.id).select('id').single(), 'Banner deleted')
  const toggle = (b: Row, active: boolean) => change(() => supabase.from('banners').update({ active })
    .eq('id', b.id).eq('active', b.active).select('id').single(), active ? 'Banner published' : 'Banner hidden')
  const move = (i: number, direction: number) => change(() => supabase.rpc('move_marketplace_banner', {
    p_ids: data.map(b => b.id), p_index: i + 1, p_direction: direction,
  }), 'Banner order saved')

  if (error) return <div className="space-y-3"><ErrorNote>{error}</ErrorNote><button onClick={reload} className="btn-outline">Retry</button></div>
  const visible = data.filter(b => filter === 'All' || b.active === (filter === 'Live'))
  const live = data.filter(b => b.active).length
  const busy = saving || loading
  const openEditor = (b: Row) => {
    setConfirmId('')
    setEdit(b)
    window.scrollTo(0,0)
  }

  if (edit)
    return (
      <div className="grid min-w-0 animate-fade-in grid-cols-1 gap-5 lg:grid-cols-2">
        <fieldset disabled={saving} className="min-w-0 space-y-4 rounded-3xl border border-gray-200 bg-white p-4 sm:p-6">
          <h2 className="font-sans text-lg font-bold">{edit.id ? 'Edit banner' : 'New banner'}</h2>
          <label className="block text-sm font-medium">Banner image
            <input className="input mt-1 min-w-0 max-w-full !px-2 file:mr-2 file:rounded-lg file:border-0 file:px-2 file:py-1" type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => {
                const chosen = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!chosen) return
                const problem = checkImage(chosen)
                if (problem) return toast(problem, 'err')
                setFile(chosen)
              }} />
            <span className="mt-1 block text-xs text-gray-500">JPG, PNG or WebP up to 5 MB. Use a wide 3:1 image with the subject on the right.</span>
          </label>
          {file && <p className="break-all text-sm">{file.name}</p>}
          {(file || edit.image_path) && <button type="button" className="text-sm font-semibold text-red-700" onClick={() => {
            if (file) setFile(undefined)
            else setEdit({ ...edit, image_path: null })
          }}>{file ? 'Undo image selection' : 'Remove image'}</button>}
          <label className="block text-sm font-medium">Title<input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className="input mt-1" /></label>
          <label className="block text-sm font-medium">Text<textarea value={edit.text ?? ''} onChange={(e) => setEdit({ ...edit, text: e.target.value })} rows={2} className="input mt-1" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">Button text<input value={edit.cta_label ?? ''} onChange={(e) => setEdit({ ...edit, cta_label: e.target.value })} className="input mt-1" /></label>
            <label className="block text-sm font-medium">Button link<input value={edit.link ?? ''} onChange={(e) => setEdit({ ...edit, link: e.target.value })} className="input mt-1" /></label>
          </div>
          <div><p className="text-sm font-medium">Colour</p><div className="mt-2 flex gap-2">{Object.entries(TONES).map(([k, g]) => (
            <button key={k} onClick={() => setEdit({ ...edit, tone: k })} aria-label={k} className={`h-10 w-16 rounded-xl bg-gradient-to-r ${g} ring-offset-2 transition ${edit.tone === k ? 'ring-2 ring-brand-700' : ''}`} />))}</div></div>
          <div className="flex items-center gap-3 text-sm"><Switch checked={!!edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Active" />Show on the marketplace</div>
          <div className="flex flex-wrap gap-2"><button onClick={save} className="btn-primary">{saving ? 'Saving…' : 'Save banner'}</button><button onClick={close} className="btn-outline">Cancel</button></div>
        </fieldset>
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-gray-500">Preview</p>
          <div className="market-banner">
            <BannerSlide preview source={preview} slide={{ ...blank, ...edit }} />
          </div>
        </div>
      </div>
    )

  return (
    <section className="min-w-0 space-y-4" aria-label="Banner management">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LiveBannerButton />
        <button onClick={() => openEditor({ ...blank })} className="btn-primary btn-sm !px-3 !py-3" disabled={busy}>
          <Icon name="plus" className="mr-1 h-4 w-4" />New banner
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-gray-200/70 p-1" role="group" aria-label="Banner visibility">
        {(['All','Live','Hidden'] as const).map((name,i) => (
          <button key={name} type="button" aria-pressed={name===filter} onClick={() => { setFilter(name); setConfirmId('') }}
            className={`rounded-xl py-3 text-xs font-semibold ${name === filter ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
            {name} · {[data.length,live,data.length-live][i]}
          </button>
        ))}
      </div>
      {!loading && !live && <p className="text-sm text-gray-600">The shop is showing the default slides.</p>}
      {loading && !data.length ? <div className="skeleton h-48" /> : !visible.length ? <Empty>No banners in this view.</Empty> : (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map(b => {
            const i = data.indexOf(b)
            return (
              <article key={b.id} className="app-panel flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <button type="button" className={`relative block aspect-[3/1] w-full overflow-hidden bg-gradient-to-r ${TONES[b.tone] ?? TONES.red}`}
                  onClick={() => openEditor(b)} disabled={busy} aria-label={'Edit ' + b.title}>
                  {b.image_path && <img src={bannerImage(b.image_path)} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  <span className="absolute left-3 top-3 rounded-lg bg-black/60 px-2 py-1 text-xs font-bold text-white">{String(i + 1).padStart(2,'0')}</span>
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 break-words font-sans text-base font-bold">{b.title}</h2>
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <Switch checked={b.active} disabled={busy} onChange={v => toggle(b, v)} label={'Show ' + b.title} />
                      <span className={`text-[11px] font-semibold ${b.active ? 'text-emerald-700' : 'text-gray-500'}`}>{b.active ? 'Live' : 'Hidden'}</span>
                    </div>
                  </div>
                  {b.text && <p className="mt-1 line-clamp-2 break-words text-sm text-gray-600">{b.text}</p>}
                  <div className="mt-auto pt-4">
                    {confirmId === b.id ? (
                      <div className="rounded-xl bg-red-50 p-3" role="alert">
                        <p className="mb-2 text-sm text-red-900">Delete this banner permanently?</p>
                        <div className="flex gap-2">
                          <button className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white" disabled={busy} onClick={() => del(b)}>Delete</button>
                          <button className="px-3 py-2 text-sm font-semibold" disabled={busy} onClick={() => setConfirmId('')}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 border-t border-gray-100 pt-3">
                        <button onClick={() => openEditor(b)} disabled={busy} aria-label="Edit" className="btn-primary btn-sm mr-auto gap-2 !py-3"><Icon name="edit" className="h-4 w-4" />Edit</button>
                        {filter === 'All' && <>
                          <button onClick={() => move(i,-1)} disabled={busy || !i} aria-label="Move up" className="grid h-11 w-11 place-items-center rounded-xl bg-gray-50 disabled:opacity-30"><Icon name="up2" /></button>
                          <button onClick={() => move(i,1)} disabled={busy || i === data.length-1} aria-label="Move down" className="grid h-11 w-11 place-items-center rounded-xl bg-gray-50 disabled:opacity-30"><Icon name="down" /></button>
                        </>}
                        <button onClick={() => setConfirmId(b.id)} disabled={busy} aria-label="Delete" className="grid h-11 w-11 place-items-center rounded-xl text-red-700 hover:bg-red-50"><Icon name="trash" /></button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
