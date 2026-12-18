import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import MarketLogo from '../../components/MarketLogo'
import Icon from '../../components/Icon'
import { ErrorNote, Spinner } from '../../components/ui'
import { useCart } from '../../context/CartContext'
import { pkr } from '../../lib/format'
import { cartKey, countdown, Payment, wallets } from '../../lib/payments'
import { supabase } from '../../lib/supabase'
import { usePageTitle } from '../../lib/usePageTitle'

const account = '/marketplace/account'
const messages = {
  review: ['Payment under review', 'Our finance team will check your transaction ID against the merchant statement. You can leave this page.'],
  paid: ['Payment received', 'Your payment has been verified. You can print this receipt or follow your order in My orders.'],
  rejected: ['Payment not verified', 'The submitted reference could not be verified. Contact support with your order number if you were charged.'],
  expired: ['Checkout expired', 'The stock reservation has ended. If you already paid, contact support with your transaction ID. Do not pay twice.'],
  cancelled: ['Checkout cancelled', 'No more payments should be made for this order. Contact support if you were charged.'],
  late: ['Payment received after closure', 'The stock reservation has ended. Finance will reconcile this payment. Do not pay again.'],
  refunded: ['Refund recorded', 'Our team recorded the refund shown below. Keep the reference for your records.'],
}
const urdu = {
  review: ['ادائیگی کی جانچ جاری ہے', 'ہماری ٹیم ٹرانزیکشن آئی ڈی کی تصدیق کرے گی۔ آپ یہ صفحہ بند کر سکتے ہیں۔'],
  paid: ['ادائیگی موصول ہوگئی', 'آپ رسید محفوظ کر سکتے ہیں اور اپنے آرڈر کی تفصیل دیکھ سکتے ہیں۔'],
  rejected: ['ادائیگی کی تصدیق نہیں ہوئی', 'اگر رقم کٹ گئی ہے تو آرڈر نمبر کے ساتھ ہم سے رابطہ کریں۔'],
  expired: ['وقت ختم ہوگیا', 'اگر آپ رقم بھیج چکے ہیں تو ہم سے رابطہ کریں۔ دوبارہ ادائیگی نہ کریں۔'],
  cancelled: ['آرڈر منسوخ ہوگیا', 'اس آرڈر کی ادائیگی نہ کریں۔ اگر رقم کٹ گئی ہے تو ہم سے رابطہ کریں۔'],
  late: ['رقم وقت ختم ہونے کے بعد ملی', 'ہماری ٹیم رقم کی جانچ کرے گی۔ دوبارہ ادائیگی نہ کریں۔'],
  refunded: ['رقم کی واپسی درج ہوگئی', 'واپسی کا حوالہ نمبر محفوظ رکھیں۔'],
}

export default function PaymentPage() {
  const { orderId } = useParams()
  usePageTitle('Payment', 'Umeed Marketplace')
  return <CheckoutReceipt key={orderId} id={orderId!} />
}

function CheckoutReceipt({ id }: { id: string }) {
  const [payment, setPayment] = useState<Payment>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, reload] = useState(0)
  const [ur, setUr] = useState(false)
  const [image, setImage] = useState('')
  const [reference, setReference] = useState('')
  const [remaining, setRemaining] = useState(0)
  const [cancel, setCancel] = useState(false)
  const { lines, clear } = useCart()
  const cart = useRef({ lines, clear })
  cart.current = { lines, clear }
  const l = (en: string, local: string) => ur ? local : en

  useEffect(() => {
    let alive = true, active = false, queued = false
    let current: Payment | undefined, deadline = 0, timer = 0
    const schedule = (ms: number) => {
      window.clearTimeout(timer)
      if (alive) timer = window.setTimeout(() => refresh(false), ms)
    }
    const refresh = async (full = true) => {
      if (!alive) return
      if (active) { queued = true; return }
      active = true
      window.clearTimeout(timer)
      try {
        let gatewayError = false
        if (current?.method === 'raast' && current.state === 'pending' && (current.qr || deadline > Date.now())) {
          const res = await supabase.functions.invoke('raast-payment', { body: { order_id: id } })
          gatewayError = Boolean(res.error)
          full ||= !current.qr
        }
        if (!alive) return
        // Don't download the merchant image on every poll.
        if (!full && current && (current.state !== 'pending' || deadline > Date.now())) {
          const check = await supabase.from('mp_payments').select('state,updated_at').eq('order_id', id).single()
          if (!check.error && current.updated_at === check.data.updated_at && current.state === check.data.state) {
            setError(gatewayError ? 'Checking the payment is taking longer than usual. Please do not pay twice.' : '')
            schedule(current.state === 'review' ? 15000 : 6000)
            return
          }
        }
        const { data, error } = await supabase.rpc('mp_payment_status', { p_id: id })
        if (!alive) return
        if (error || !data) throw new Error()
        const p = data as Payment
        current = p
        deadline = Date.now() + Date.parse(p.expires_at) - Date.parse(p.server_time)
        setRemaining(deadline - Date.now())
        setPayment(p)
        setError(gatewayError && p.state === 'pending' ? 'Payment service unavailable. We will retry automatically.' : '')
        if (p.state === 'review' || p.state === 'paid') {
          try {
            const snapshot = sessionStorage.getItem(cartKey(id))
            if (snapshot === JSON.stringify(cart.current.lines)) cart.current.clear()
            sessionStorage.removeItem(cartKey(id))
          } catch { /* Storage unavailable */ }
        }
        if (p.state === 'pending') schedule(!p.qr && !gatewayError ? 150 : 6000)
        if (p.state === 'review') schedule(15000)
      } catch {
        if (alive) {
          setError('Unable to check this payment. Reconnect and check My orders before retrying.')
          if (current) schedule(9000)
        }
      } finally {
        active = false
        if (queued) { queued = false; schedule(300) }
      }
    }
    let deadlineChecked = false
    const tick = window.setInterval(() => {
      if (current?.state !== 'pending') return
      setRemaining(deadline - Date.now())
      if (Date.now() >= deadline && !active && !deadlineChecked) {
        deadlineChecked = true
        void refresh()
      }
    }, 1000)
    const resume = () => { if (!document.hidden) void refresh() }
    const channel = supabase.channel('mp-payment-' + id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mp_payments', filter: 'order_id=eq.' + id },
        () => { void refresh() }).subscribe()
    document.addEventListener('visibilitychange', resume)
    void refresh()
    return () => {
      alive = false
      window.clearInterval(tick)
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      void supabase.removeChannel(channel)
    }
  }, [id, version])

  useEffect(() => {
    let active = true
    setImage('')
    if (!payment?.qr) return
    if (payment.method !== 'raast') { setImage(payment.qr); return }
    const payload = payment.qr
    import('qrcode').then(q => q.toDataURL(payload, { width: 720, margin: 4, errorCorrectionLevel: 'M' }))
      .then(url => { if (active) setImage(url) })
      .catch(() => { if (active) setError('QR image unavailable. Please refresh the page.') })
    return () => { active = false }
  }, [payment?.qr, payment?.method])

  async function act(action: 'cancel' | 'submit') {
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('mp_buyer_action', {
      p_id: id, p_action: action, p_reference: action === 'submit' ? reference.trim() : null,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setCancel(false)
    reload(n => n + 1)
  }

  const p = payment
  const auto = p?.method === 'raast'
  return (
    <div className="min-h-screen bg-[#faf5ef] px-4 pb-14 text-ink print:bg-white">
      <header className="mx-auto flex max-w-xl items-center justify-between gap-4 py-5">
        <MarketLogo className="h-12" />
        <div className="flex items-center gap-4 print:hidden">
          <button className="rounded-full border border-gray-300 bg-white px-4 py-1.5 text-sm font-semibold" onClick={() => setUr(!ur)}>{ur ? 'English' : 'اردو'}</button>
          <Link aria-label="My orders" to={account} className="rounded-full bg-white p-2"><Icon name="close" /></Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl [&:lang(ur)_p]:leading-8 [&:lang(ur)_h1]:leading-[2.2] [&:lang(ur)_label]:leading-8" dir={ur ? 'rtl' : 'ltr'} lang={ur ? 'ur' : 'en'}>
        {error && <div className="mb-3"><ErrorNote>{error} <button className="underline" onClick={() => reload(n => n + 1)}>Retry</button></ErrorNote></div>}
        {!p ? !error && <Spinner /> : (
          <article className="overflow-hidden rounded-[26px] bg-white shadow-xl shadow-[#703b2312] ring-1 ring-black/5 print:shadow-none">
            <div className="relative overflow-hidden bg-[#153a32] px-5 py-6 text-white sm:px-8 print:bg-white print:text-black">
              <div className="absolute -right-24 -top-28 h-60 w-60 rounded-full border-[34px] border-white/5" />
              <div className="relative flex items-center justify-between gap-3 text-sm font-semibold">
                <span className="flex items-center gap-2"><Icon name="lock" className="h-4 w-4" />{wallets[p.method]}</span>
                <bdi className="font-mono text-sm tracking-wider">{p.order_number}</bdi>
              </div>
              <div className="relative mt-6 flex items-end justify-between gap-2">
                <div><p className="text-xs text-white/80 print:text-black">{l('Order total','آرڈر کی رقم')}</p>
                  <bdi className="mt-1 block text-2xl font-bold sm:text-3xl">{pkr(p.amount)}</bdi></div>
                {p.state === 'pending' && <div className="flex items-center gap-1.5 rounded-full bg-[#fff0c4] px-3 py-2 text-sm font-bold tabular-nums text-[#593d13]">
                  <Icon name="clock" className="h-4 w-4" /><bdi>{countdown(remaining)}</bdi>
                </div>}
              </div>
            </div>
            {p.state === 'pending' ? (
              <div className="px-5 pb-6 pt-5 sm:px-8">
                <h1 className="text-center font-sans text-xl font-bold">{l('Scan and pay','اسکین کرکے ادائیگی کریں')}</h1>
                <p className="mt-1 text-center text-sm text-gray-600">{l('Pay to','وصول کنندہ')} <bdi className="font-semibold text-ink">{p.payee}</bdi></p>
                {p.payer_last4 && <p className="mt-1 text-center text-xs text-gray-600">{l('From wallet ending in','والٹ کے آخری ہندسے')} <bdi>•••• {p.payer_last4}</bdi></p>}
                {remaining <= 0 ? <Spinner /> : image ? (
                  <>
                    <div className="mx-auto my-4 w-56 max-w-full overflow-hidden rounded-2xl border-2 border-brand-700 bg-white p-2">
                      <img src={image} alt={wallets[p.method] + ' payment QR'} className="aspect-square w-full object-contain" />
                    </div>
                    <a className="btn-primary w-full gap-2" href={image} download={'Umeed-' + p.order_number + '.png'}>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
                      {l('Save QR code','کیو آر کوڈ محفوظ کریں')}
                    </a>
                    <p className="mt-4 text-sm leading-6 text-gray-700">{auto
                      ? l('Scan in a Raast-enabled banking or wallet app. Check the payee and amount, then confirm. This QR belongs to this order only.','راست والی ایپ میں کوڈ اسکین کریں۔ وصول کنندہ اور رقم دیکھ کر ادائیگی کریں۔ یہ کوڈ صرف اس آرڈر کے لیے ہے۔')
                      : l('Scan this merchant QR in your wallet. Check the recipient, enter the exact total and pay once. The timer reserves your items. This merchant QR stays active after checkout ends.','اپنے والٹ میں کوڈ اسکین کریں، وصول کنندہ چیک کریں اور پوری رقم ایک بار ادا کریں۔ وقت صرف آرڈر کے لیے ہے۔')}</p>
                    {auto ? <div role="status" className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-800">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-brand-600" />{l('Waiting for payment…','ادائیگی کا انتظار ہے…')}
                    </div> : <form className="mt-4 border-t border-dashed pt-4" onSubmit={e => { e.preventDefault(); void act('submit') }}>
                      <label className="text-sm font-semibold">{l('Transaction ID after payment','ادائیگی کے بعد ٹرانزیکشن آئی ڈی')}
                        <input name="reference" dir="ltr" autoComplete="off" placeholder="Transaction ID" className="input mt-2" required
                          minLength={6} maxLength={64} pattern="[A-Za-z0-9\-]{6,64}" value={reference} onChange={e=>setReference(e.target.value)} />
                      </label>
                      <button className="btn-red mt-3 w-full" disabled={busy}>{l('Submit for verification','تصدیق کے لیے بھیجیں')}</button>
                    </form>}
                  </>
                ) : <div className="my-6 text-center text-sm text-gray-600" role="status">{l('Preparing your QR code…','کوڈ تیار ہو رہا ہے…')}</div>}
                <p className="mt-4 text-center text-xs leading-5 text-gray-600">{l('Already paid? Do not pay again. Never share a PIN or OTP.','ادائیگی ہو چکی ہے تو دوبارہ رقم نہ بھیجیں۔ پن یا او ٹی پی کسی کو نہ دیں۔')}</p>
                {!cancel ? <button disabled={busy} className="mx-auto mt-3 block px-3 py-2 text-sm font-semibold text-mred-700" onClick={()=>setCancel(true)}>
                  {l('Cancel checkout','آرڈر منسوخ کریں')}</button> :
                  <div className="mt-4 rounded-xl bg-peach-50 p-4 text-center text-sm">
                    <p>{l('Cancel only if you have not paid. This releases your items.','اگر ادائیگی نہیں کی تو ہی آرڈر منسوخ کریں۔')}</p>
                    <div className="mt-3 flex justify-center gap-3">
                      <button disabled={busy} className="btn-red-outline btn-sm" onClick={()=>setCancel(false)}>{l('Go back','واپس')}</button>
                      <button disabled={busy} className="btn-red btn-sm" onClick={()=>act('cancel')}>{l('Confirm cancellation','منسوخ کریں')}</button>
                    </div>
                  </div>}
              </div>
            ) : <section className="space-y-4 px-5 py-7 text-center sm:px-8" aria-live="polite">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Icon name={p.state === 'paid' ? 'check' : p.state === 'review' ? 'clock' : 'info'} className="h-7 w-7" />
              </span>
              <h1 className="font-sans text-xl font-bold">{(ur ? urdu : messages)[p.state][0]}</h1>
              <p className="text-sm leading-6 text-gray-600">{(ur ? urdu : messages)[p.state][1]}</p>
              {p.refund_due && p.state === 'paid' && <p className="text-sm font-semibold text-amber-800">{l('Order cancelled. Refund pending.', 'آرڈر منسوخ ہو گیا ہے۔ رقم کی واپسی باقی ہے۔')}</p>}
              <dl className="space-y-3 border-y border-dashed py-4 text-sm">
                {[[l('Recipient','وصول کنندہ'),p.payee],[l('Transaction ID','ٹرانزیکشن آئی ڈی'), p.verified_reference || p.claimed_reference],
                  [l('Verified','تصدیق'),p.paid_at && new Date(p.paid_at).toLocaleString('en-PK',{timeZone:'Asia/Karachi'}) + ' PKT'],
                  [l('Refund ID','واپسی کا حوالہ'),p.refund_reference]].map(([name, value]) => value && (
                    <div className="flex justify-between gap-4" key={name}><dt className="shrink-0 text-gray-500">{name}</dt><dd className="break-all font-semibold" dir="ltr">{value}</dd></div>))}
              </dl>
              {p.state === 'paid' && <button onClick={()=>window.print()} className="btn-primary w-full print:hidden">{l('Print or save receipt','رسید محفوظ کریں')}</button>}
              {['expired','rejected','late','cancelled'].includes(p.state) && <Link className="btn-red-outline w-full" to="/contact">{l('Contact support','رابطہ کریں')}</Link>}
            </section>}
          </article>
        )}
        <Link to={account} className="mx-auto mt-5 block w-fit p-2 text-sm font-semibold text-brand-800 print:hidden">{l('Back to my orders','میرے آرڈرز')}</Link>
      </main>
    </div>
  )
}
