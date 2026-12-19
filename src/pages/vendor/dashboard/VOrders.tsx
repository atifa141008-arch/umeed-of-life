import { useSeller } from '../../../lib/seller'
import { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { Row, dt, pkr } from '../../../lib/format'
import { useRows } from '../../../components/ui'
import Icon from '../../../components/Icon'
import { OrderBadge, Timeline, openSlip, useOrderEvents } from '../../../lib/orderFlow'
import { EmptyState, Notice, PageHeader, PageLoading, shortDate } from './parts'

const TABS: [string, string][] = [['confirmed', 'To pack'], ['packed', 'Packed'], ['shipped', 'Dispatched'], ['delivered', 'Delivered'], ['closed', 'Returned / cancelled'], ['all', 'All']]
const inTab = (o: Row, t: string) => (t === 'all' ? true : t === 'closed' ? ['returned', 'cancelled'].includes(o.status) : o.status === t)

function payoutLine(o: Row) {
  if (o.payout_status === 'released') return { tone: 'text-green-700', text: `Paid out on ${shortDate(o.released_at)}${o.payout_reference ? ` • ${o.payout_reference}` : ''}` }
  if (o.payout_status === 'pending') {
    if (new Date(o.release_after) > new Date()) return { tone: 'text-amber-700', text: `Pending — held until ${shortDate(o.release_after)} (warranty period)` }
    return { tone: 'text-blue-700', text: 'Pending release by Umeed' }
  }
  return null
}

export default function VOrders() {
  const {vendor,refreshOrders}=useSeller()
  const { data, loading, error, reload } = useRows(() => supabase.from('vendor_orders').select('*, order_items(*)').eq('vendor_id',vendor.id).order('created_at', { ascending: false }), [vendor.id])
  const { events } = useOrderEvents(data.filter((o: Row) => ['shipped', 'delivered', 'returned'].includes(o.status)).map((o: Row) => o.id))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [tab, setTab] = useState('confirmed')

  const packed = async (o: Row) => {
    if (!confirm(`Mark ${o.order_number} as packed? The Umeed team will then arrange courier pickup.`)) return
    const { error } = await supabase.from('vendor_orders').update({ status: 'packed' }).eq('id', o.id).eq('vendor_id',vendor.id).eq('status','confirmed').select('id').single()
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${o.order_number} marked as packed. The Umeed team will dispatch it.` }); reload()
    if(!error){setTab('packed');refreshOrders()}
  }
  const slip = async (path: string) => { const e = await openSlip(path); if (e) setMsg({ ok: false, text: e }) }

  if (loading) return <PageLoading />
  if (error) return <Notice tone="red">{error}</Notice>
  const n = (t: string) => data.filter((o: Row) => inTab(o, t)).length
  const shown = data.filter((o: Row) => inTab(o, tab))

  return (
    <div>
      <PageHeader title="Orders" subtitle="The Umeed team confirms every order before it reaches you. Pack it and select Mark as packed. Umeed handles courier pickup and delivery." />
      {msg && <div className="mb-4"><Notice tone={msg.ok ? 'green' : 'red'}>{msg.text}</Notice></div>}
      {!data.length ? <EmptyState icon="bag" title="No orders yet" text="Orders appear here after the Umeed team confirms them." /> : (
        <>
          <div className="no-scrollbar -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${tab === k ? 'bg-mred-600 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50'}`}>
                {l}<span className={`rounded-full px-1.5 text-[11px] ${tab === k ? 'bg-white/25' : k === 'confirmed' && n(k) > 0 ? 'bg-mred-600 text-white' : 'bg-gray-100 text-gray-500'}`}>{n(k)}</span></button>))}
          </div>
          {!shown.length && <EmptyState icon="list" title="Nothing here" text={tab === 'confirmed' ? 'No orders are waiting to be packed.' : 'No orders in this view.'} />}
          <div className="space-y-4">
            {shown.map((o: Row) => {
              const pay = payoutLine(o)
              return (
                <article key={o.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/60 px-5 py-3.5">
                    <div><p className="font-sans text-[15px] font-bold text-ink">{o.order_number}</p><p className="text-xs text-gray-500">Confirmed {dt(o.confirmed_at ?? o.created_at)}</p></div>
                    <OrderBadge s={o.status} a="vendor" />
                  </header>
                  <div className="grid gap-5 p-5 lg:grid-cols-5">
                    <ul className="space-y-3 lg:col-span-3">
                      {o.order_items.map((i: Row) => (
                        <li key={i.id} className="flex items-center gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-peach-50">{i.image_url && <img src={i.image_url} alt="" className="h-full w-full object-cover" />}</div>
                          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{i.product_name}{i.variant_name && ' · '+i.variant_name}</p><p className="text-xs text-gray-500">Qty {i.quantity} × {pkr(i.unit_price)}</p></div>
                          <p className="text-sm font-semibold">{pkr(i.line_total)}</p>
                        </li>))}
                    </ul>
                    <div className="space-y-3 lg:col-span-2">
                      <p className="rounded-xl bg-gray-50 p-3.5 text-sm text-gray-600">Deliver to <b className="text-ink">{o.ship_name}</b>, {o.ship_city}<br /><span className="text-xs text-gray-400">Courier and delivery are handled by the Umeed team.</span></p>
                      <dl className="space-y-1 text-sm">
                        <div className="flex justify-between text-gray-600"><dt>Subtotal</dt><dd>{pkr(o.subtotal)}</dd></div>
                        <div className="flex justify-between text-gray-600"><dt>Commission ({o.commission_rate}%)</dt><dd>− {pkr(o.commission_amount)}</dd></div>
                        <div className="flex justify-between border-t border-gray-100 pt-1.5 font-bold text-ink"><dt>You receive</dt><dd>{pkr(o.vendor_payable)}</dd></div>
                      </dl>
                    </div>
                  </div>

                  {o.status === 'confirmed' && (
                    <footer className="flex flex-wrap items-center gap-3 border-t border-gray-100 px-5 py-3.5">
                      <button onClick={() => packed(o)} className="btn-red btn-sm !py-2"><Icon name="package" className="mr-1.5 h-4 w-4" />Mark as packed</button>
                      <span className="text-xs text-gray-500">Pack the items securely, then mark packed. You will get a dispatch slip to attach.</span>
                    </footer>)}
                  {o.status === 'packed' && <div className="border-t border-gray-100 bg-indigo-50/60 px-5 py-3.5 text-sm text-indigo-900"><Icon name="clock" className="mr-1.5 inline h-4 w-4" />Packed {dt(o.packed_at)}. Waiting for the Umeed team to book the courier and send you the dispatch slip.</div>}
                  {['shipped', 'delivered', 'returned'].includes(o.status) && o.tracking_number && (
                    <div className="grid gap-5 border-t border-gray-100 px-5 py-4 lg:grid-cols-2">
                      <div className="space-y-3 text-sm">
                        <p className="break-all font-semibold text-ink"><Icon name="truck" className="mr-2 inline h-4 w-4" />{o.courier} • Tracking {o.tracking_number}</p>
                        {o.status === 'shipped' && o.slip_path && (
                          <div className="rounded-xl border border-dashed border-mred-300 bg-peach-50 p-3.5"><p className="text-xs text-gray-700">Print this slip and attach it to the parcel for the courier.</p>
                            <button onClick={() => slip(o.slip_path)} className="btn-red btn-sm mt-2 !py-2"><Icon name="file" className="mr-1.5 h-4 w-4" />Open dispatch slip</button></div>)}
                        {o.tracking_url && /^https?:\/\//i.test(o.tracking_url) && <a href={o.tracking_url} target="_blank" rel="noreferrer" className="inline-block text-xs font-semibold text-mred-600 hover:underline">Open courier tracking →</a>}
                      </div>
                      <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Tracking</p><Timeline events={(events[o.id] ?? []).filter((e) => e.title !== 'Order placed')} /></div>
                    </div>)}
                  {pay && o.status === 'delivered' && <div className={`border-t border-gray-100 px-5 py-3 text-sm font-medium ${pay.tone}`}><Icon name="wallet" className="mr-1.5 inline h-4 w-4" />{pay.text} <span className="font-bold">({pkr(o.vendor_payable)})</span></div>}
                  {o.status === 'returned' && <div className="border-t border-gray-100 bg-orange-50/60 px-5 py-3.5 text-sm text-orange-900">This parcel came back to you on {dt(o.returned_at)}. Return charges of <b>{pkr(o.return_charge)}</b> were deducted from your account.</div>}
                  {o.status === 'cancelled' && <div className="border-t border-gray-100 px-5 py-3 text-sm text-gray-600">Cancelled by the Umeed team{o.decline_reason ? `: ${o.decline_reason}` : '.'}</div>}
                </article>)
            })}
          </div>
        </>
      )}
    </div>
  )
}
