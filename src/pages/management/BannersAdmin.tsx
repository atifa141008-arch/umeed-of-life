import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Row } from '../../lib/format'
import { useToast } from '../../components/Toast'
import { Empty, ErrorNote, Switch, useRows } from '../../components/ui'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/AuthContext'
import { bannerImage, checkImage, uploadBannerImage } from '../../lib/bannerImages'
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
  const close = () => { setEdit(null); setFile(undefined) }
  const { data, loading, error, reload } = useRows(() => supabase.from('banners').select('*').order('sort_order').order('created_at'))
  const [edit, setEdit] = useState<Row | null>(null)

  const save = async () => {
    if (!edit?.title?.trim()) return toast('Title is required', 'err')
    if (saving || !session) return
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
      toast('Banner saved'); close(); reload()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the banner. Please try again.', 'err')
    } finally { setSaving(false) }
  }
  const del = async (b: Row) => { if (!confirm(`Delete "${b.title}"?`)) return; await supabase.from('banners').delete().eq('id', b.id); toast('Banner deleted'); reload() }
  const move = async (i: number, d: number) => {
    const a = data[i], b = data[i + d]; if (!a || !b) return
    await supabase.from('banners').update({ sort_order: b.sort_order ?? i + d }).eq('id', a.id)
    await supabase.from('banners').update({ sort_order: a.sort_order ?? i }).eq('id', b.id)
    reload()
  }
  const toggle = async (b: Row, active: boolean) => { await supabase.from('banners').update({ active }).eq('id', b.id); reload() }

  if (error) return <ErrorNote>{error}. Run <b>supabase/dashboard.sql</b> first.</ErrorNote>

  if (edit)
    return (
      <div className="grid animate-fade-in gap-6 lg:grid-cols-2">
        <fieldset disabled={saving} className="min-w-0 space-y-4 rounded-3xl border border-gray-200 bg-white p-6">
          <h2 className="font-sans text-lg font-bold">{edit.id ? 'Edit banner' : 'New banner'}</h2>
          <label className="block text-sm font-medium">Banner image
            <input className="input mt-1" type="file" accept="image/png,image/jpeg,image/webp"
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
          <div className="flex gap-2"><button onClick={save} className="btn-primary">{saving ? 'Saving…' : 'Save banner'}</button><button onClick={close} className="btn-outline">Cancel</button></div>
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
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-sm text-gray-600">Banners rotate on the Marketplace home page. If none are active, the default slides are used.</p>
        <button onClick={() => setEdit({ ...blank })} className="btn-primary btn-sm"><Icon name="plus" className="mr-1 h-4 w-4" />New banner</button></div>
      {loading ? <div className="skeleton h-28" /> : !data.length ? <Empty>No banners yet. The default slides are being shown.</Empty> : data.map((b: Row, i) => (
        <div key={b.id} className="animate-fade-in flex flex-wrap items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4">
          <div className={`h-12 w-36 shrink-0 overflow-hidden rounded-lg bg-gradient-to-r ${TONES[b.tone] ?? TONES.red}`}>
            {b.image_path && <img src={bannerImage(b.image_path)} alt="" loading="lazy" className="h-full w-full object-cover" />}
          </div>
          <div className="min-w-0 flex-1"><p className="truncate font-bold">{b.title}</p><p className="truncate text-sm text-gray-500">{b.text}</p><p className="text-xs text-gray-400">{b.cta_label} → {b.link}</p></div>
          <Switch checked={b.active} onChange={(v) => toggle(b, v)} label="Active" />
          <div className="flex gap-1">
            <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-gray-100 disabled:opacity-30"><Icon name="up2" className="h-4 w-4" /></button>
            <button onClick={() => move(i, 1)} disabled={i === data.length - 1} aria-label="Move down" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-gray-100 disabled:opacity-30"><Icon name="down" className="h-4 w-4" /></button>
            <button onClick={() => setEdit(b)} aria-label="Edit" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-gray-100"><Icon name="edit" className="h-4 w-4" /></button>
            <button onClick={() => del(b)} aria-label="Delete" className="grid h-9 w-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"><Icon name="trash" className="h-4 w-4" /></button>
          </div>
        </div>
      ))}
    </div>
  )
}
