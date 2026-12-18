import { FormEvent, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { pkr } from '../../lib/format'
import { useCartDetails } from './Cart'
import { Empty, ErrorNote, Spinner, useRows } from '../../components/ui'
import { cartKey, Channel, isWallet, Method, normalizeWallet, paymentPath, wallets } from '../../lib/payments'
import Icon from '../../components/Icon'

export default function Checkout() {
  const { profile } = useAuth()
  const { lines, clear } = useCart()
  const { items, loading, subtotal, delivery, total } = useCartDetails()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [method, choose] = useState<Method | 'cod'>('cod')
  const [payer, setPayer] = useState(profile?.phone || '')
  const channels = useRows<Channel>(() => supabase.rpc('mp_methods'))
  const key = useRef('')
  const manual = method === 'jazzcash' || method === 'easypaisa'

  if (loading) return <Spinner />
  if (!items.length) return <div className="mx-auto max-w-3xl px-5 py-16"><Empty>Your cart is empty. <Link to="/marketplace/shop" className="font-semibold text-mred-600">Go to shop</Link></Empty></div>

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    if (manual && !isWallet(payer)) return setError('Enter a valid wallet number, for example 03XX XXXXXXX.')
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBusy(true); setError('')
    const payload = {
      p_items: (method === 'cod' ? lines : items).map(({ id, qty }) => ({ id, qty })),
      p_ship: { name: f.name, phone: f.phone, address: f.address, city: f.city, notes: f.notes },
    }
    try {
      if (method === 'cod') {
        const result = await supabase.rpc('place_order', payload)
        if (result.error) return setError(result.error.message)
        clear()
        navigate('/marketplace/account', { state: { placed: result.data } })
      } else {
        key.current ||= crypto.randomUUID()
        const result = await supabase.rpc('mp_checkout', {
          ...payload, p_key: key.current, p_total: Number(total.toFixed(2)),
          p_method: method, p_payer: manual ? normalizeWallet(payer) : null,
        })
        if (result.error || !result.data) return setError(result.error?.message || 'Check My orders before retrying.')
        try { sessionStorage.setItem(cartKey(result.data), JSON.stringify(lines)) } catch { /* Storage disabled */ }
        navigate(paymentPath(result.data), { replace: true })
      }
    } catch {
      setError('Connection interrupted. Check My orders before you try again.')
    } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 lg:grid-cols-3">
      <form onSubmit={submit} className="space-y-4 lg:col-span-2">
        <h1 className="text-3xl font-bold">Checkout</h1>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">Full name<input name="name" required defaultValue={profile?.full_name ?? ''} className="input mt-1" /></label>
          <label className="block text-sm font-medium">Phone<input name="phone" required defaultValue={profile?.phone ?? ''} className="input mt-1" /></label>
          <label className="block text-sm font-medium sm:col-span-2">Delivery address<input name="address" required defaultValue={profile?.address ?? ''} className="input mt-1" /></label>
          <label className="block text-sm font-medium">City<input name="city" required defaultValue={profile?.city ?? ''} className="input mt-1" /></label>
          <label className="block text-sm font-medium">Order notes (optional)<input name="notes" className="input mt-1" /></label>
        </div>
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="mb-3 pt-3 font-bold">Payment method</legend>
          {(['cod', ...channels.data.filter(c => c.enabled && c.method in wallets).map(c => c.method)] as const).map(m => (
            <label key={m} className={'flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3.5 text-sm ' +
              (m === method ? 'border-mred-600 bg-peach-50' : 'border-gray-200 bg-white')}>
              <input className="h-4 w-4 accent-mred-600" type="radio" name="payment" checked={m === method}
                onChange={() => { choose(m); setError(''); key.current = '' }} />
              <span className="flex-1"><b>{m === 'cod' ? 'Cash on Delivery' : wallets[m]}</b>
                <span className="mt-1 block text-xs text-gray-600">{m === 'cod' ? 'Pay when your order arrives.' :
                  m === 'raast' ? 'Automatic confirmation · Use a supported wallet or bank app.' :
                  'Scan the merchant QR and submit the transaction ID for review.'}</span>
              </span>
              <Icon name={m === 'cod' ? 'truck' : m === 'raast' ? 'apps' : 'wallet'} className="h-5 w-5 shrink-0 text-mred-600" />
            </label>
          ))}
          {manual && <label className="block pt-2 text-sm font-semibold">Your {wallets[method]} number
            <input className="input mt-2 font-normal" type="tel" inputMode="tel" autoComplete="tel" placeholder="03XX XXXXXXX"
              maxLength={18} value={payer} onChange={e => setPayer(e.target.value)} required />
            <span className="mt-2 block text-xs font-normal text-gray-600">We keep the last four digits for matching. Never share your wallet PIN or OTP.</span>
          </label>}
        </fieldset>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn-red w-full sm:w-auto" disabled={busy}>{busy ? 'Please wait…' : (method === 'cod' ? 'Place order' : 'Continue to QR') + ' · ' + pkr(total)}</button>
      </form>
      <aside className="card h-fit space-y-2 text-sm">
        <h2 className="text-lg font-bold">Order summary</h2>
        {items.map(({ id, qty, p }) => <p key={id} className="flex justify-between gap-3"><span>{p!.name} × {qty}</span><span>{pkr((p!.sale_price ?? p!.price) * qty)}</span></p>)}
        <p className="flex justify-between border-t pt-2"><span>Subtotal</span><span>{pkr(subtotal)}</span></p>
        <p className="flex justify-between"><span>Delivery</span><span>{pkr(delivery)}</span></p>
        <p className="flex justify-between text-base font-bold"><span>Total</span><span>{pkr(total)}</span></p>
      </aside>
    </div>
  )
}
