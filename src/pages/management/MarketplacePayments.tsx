import { FormEvent, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ErrorNote, StatusBadge, useRows } from '../../components/ui'
import { dt, pkr } from '../../lib/format'
import { Channel, Payment, wallets } from '../../lib/payments'
import { supabase } from '../../lib/supabase'

async function readQr(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 3000000)
    throw new Error('Choose a PNG, JPG or WebP image smaller than 3 MB.')
  const img = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1000 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    if (Math.min(canvas.width,canvas.height) < 160) throw new Error('The QR image is too small.')
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    const png = canvas.toDataURL('image/png')
    if (png.length > 800000) throw new Error('Crop the image to just the QR and its white margin.')
    return png
  } finally { img.close() }
}

function WalletSettings({ channel, refresh }: { channel: Channel; refresh: () => void }) {
  const [image, setImage] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [enabled, enable] = useState(channel.enabled)
  const upload = async (file: File | undefined) => {
    setImage(null); setError('')
    if (!file) return
    setBusy(true)
    try { setImage(await readQr(file)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Image unavailable') }
    finally { setBusy(false) }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enabled && !image && !channel.payee) return setError('Choose the approved merchant QR first.')
    if (!confirm(enabled ? 'Have you scanned the QR and verified the account belongs to Umeed of Life?' : 'Disable this method for new orders?')) return
    const payee = new FormData(e.currentTarget).get('payee')
    setBusy(true)
    const result = await supabase.rpc('mp_set_method', { p_method: channel.method, p_payee: payee, p_enabled: enabled, p_png: image })
    setBusy(false)
    if (result.error) return setError('Could not save the wallet. Check the payee name and QR image.')
    refresh()
  }
  return <form className="space-y-3 rounded-xl border p-4 text-sm" onSubmit={save}>
    <label className="flex items-center justify-between gap-3 font-bold">{wallets[channel.method]}
      <span className="flex items-center gap-2 text-xs"><input type="checkbox" checked={enabled} onChange={e => enable(e.target.checked)} /> Enabled</span>
    </label>
    <label className="block">Merchant name as shown in the app
      <input className="input mt-1" name="payee" required={enabled} minLength={2} maxLength={100} defaultValue={channel.payee || ''} /></label>
    <label className="block">{channel.payee ? 'Replace merchant QR (optional)' : 'Merchant QR image'}
      <input type="file" className="mt-2 block w-full text-xs" accept="image/png,image/jpeg,image/webp"
        disabled={busy} onChange={e => upload(e.target.files?.[0])} /></label>
    {image && <img src={image} className="mx-auto h-40 w-40 object-contain" alt="Check your merchant QR" />}
    {error && <ErrorNote>{error}</ErrorNote>}
    <button disabled={busy} className="btn-primary btn-sm">Save {wallets[channel.method]}</button>
  </form>
}

function Review({ payment: p, reload }: { payment: Payment; reload: () => void }) {
  const [ref, setRef] = useState('')
  const [amount, setAmount] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const review = p.state === 'review'
  const matching = ref.toUpperCase().trim() === p.claimed_reference && Number(amount) === Number(p.amount)
  const validRef = /^[A-Za-z0-9-]{6,64}$/.test(ref.trim())
  const act = async (action: 'approve' | 'reject' | 'refund') => {
    const warning = action === 'reject' ? 'Reject this claim and release the stock?' : action === 'refund'
      ? 'Record a completed refund? This does not send money.'
      : 'Confirm the full amount was received in the merchant account and release the order for shipping?'
    if (!confirm(warning)) return
    setBusy(true)
    const { error } = await supabase.rpc('mp_finance_action', { p_id: p.order_id, p_action: action, p_reference: ref.trim(), p_received: review ? Number(amount) : null })
    setBusy(false)
    if (error) return setMsg(error.code === '23505' ? 'This transaction has already been used.' : error.message)
    reload()
  }
  return <details className="mt-3 text-sm">
    <summary className="cursor-pointer font-semibold text-brand-700">{review ? 'Verify payment' : 'Record completed refund'}</summary>
    <p className="my-3 text-xs text-gray-600">{review ? 'Check the original merchant statement, payer, date, amount and transaction ID before approval.' :
      'Use only after returning the full amount outside this dashboard. No money moves here.'}</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex-1 text-xs">{review ? 'Merchant statement ID' : 'Refund ID'}
        <input className="input mt-1 min-w-40" value={ref} onChange={e=>setRef(e.target.value)} maxLength={64} /></label>
      {review && <label className="text-xs">Received PKR
        <input className="input mt-1 block !w-32" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} /></label>}
      <button className="btn-primary disabled:opacity-40" disabled={busy || !validRef || (review && !matching)}
        onClick={()=>act(review ? 'approve' : 'refund')}>{review ? 'Approve' : 'Record'}</button>
      {review && <button disabled={busy} className="btn-outline" onClick={()=>act('reject')}>Reject</button>}
    </div>
    {msg && <ErrorNote>{msg}</ErrorNote>}
  </details>
}

export default function MarketplacePayments() {
  const { role } = useAuth()
  const owner = role === 'ceo' || role === 'co_ceo'
  const [filter, setFilter] = useState('review')
  const [page, setPage] = useState(0)
  const [changed, setChanged] = useState(false)
  const methods = useRows<Channel>(() => supabase.rpc('mp_methods'))
  const payments = useRows<Payment>(() => {
    let q = supabase.from('mp_payments').select('*').order('updated_at', { ascending: false }).range(page * 20, page * 20 + 19)
    if (filter === 'review') q = q.or('state.eq.review,refund_due.eq.true')
    else if (filter !== 'all') q = q.eq('state', filter)
    return q
  }, [page, filter])
  const monitor = useRef(false)
  useEffect(() => {
    monitor.current = true
    const ch = supabase.channel('finance-payments')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mp_payments' },
        () => { if (monitor.current) setChanged(true) }).subscribe()
    return () => { monitor.current = false; void supabase.removeChannel(ch) }
  }, [])
  function refresh() { setChanged(false); payments.reload() }
  if (methods.error || payments.error) {
    return <p className="text-sm text-gray-600">Marketplace payments unavailable. Check the payments migration and Finance access.</p>
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Marketplace payments</h2>
      <button className="btn-outline btn-sm" onClick={refresh}>{changed ? 'New activity · Refresh' : 'Refresh'}</button>
    </div>
    {owner && <details className="card">
      <summary className="cursor-pointer font-semibold">Merchant QR settings</summary>
      <p className="my-3 text-xs leading-5 text-gray-600">Use the permanent Umeed merchant QR from each wallet. Verify it before enabling. Changes apply to new checkouts. Raast is enabled separately on the server.</p>
      <div className="grid gap-3 lg:grid-cols-2">{methods.data.filter(c=>c.method !== 'raast').map(c => (
        <WalletSettings key={c.method} channel={c} refresh={()=>methods.reload()} />
      ))}</div>
    </details>}
    <select className="input max-w-xs" aria-label="Filter payments" value={filter} onChange={e => {setPage(0);setFilter(e.target.value)}}>
      <option value="review">Needs review</option><option value="pending">Awaiting payment</option>
      <option value="paid">Paid</option><option value="refunded">Refunded</option><option value="all">All payments</option>
    </select>
    {payments.loading ? <p>Loading payments…</p> : !payments.data.length ? <p className="text-sm text-gray-500">No payments in this view.</p> :
      payments.data.map(p => <article className="card text-sm" key={p.order_id}>
        <div className="flex flex-wrap items-center gap-3">
          <b>{p.order_number}</b><span>{wallets[p.method]} {p.payer_last4 && '•••• ' + p.payer_last4}</span>
          <StatusBadge s={p.state} /><b className="ml-auto">{pkr(p.amount)}</b>
        </div>
        <p className="mt-2 break-all text-xs text-gray-600">{dt(p.created_at)} · {p.payee} · {p.verified_reference || p.claimed_reference || 'No transaction ID'}
          {p.refund_reference && ' · Refund ' + p.refund_reference}</p>
        {p.refund_due && <p className="mt-2 text-xs font-bold text-amber-800">Refund due · Reconcile with the merchant statement first.</p>}
        {(p.state === 'review' || p.refund_due) && <Review payment={p} reload={refresh} />}
      </article>)}
    <div className="flex gap-3">
      {page>0 && <button className="btn-outline btn-sm" onClick={()=>setPage(page-1)}>Previous</button>}
      {payments.data.length===20 && <button className="btn-outline btn-sm" onClick={()=>setPage(page+1)}>Next</button>}
    </div>
  </section>
}
