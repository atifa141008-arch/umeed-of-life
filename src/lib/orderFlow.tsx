import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Row, dt } from './format'

/** Order workflow (vendor_orders.status):
 *  new → confirmed → packed → shipped → delivered   (or declined / cancelled / returned)
 *  new = waiting for management · confirmed = with vendor · packed = ready to dispatch · shipped = with courier */

type Audience = 'customer' | 'vendor' | 'staff'
const LABELS: Record<Audience, Record<string, string>> = {
  customer: { new: 'Awaiting confirmation', confirmed: 'Confirmed', packed: 'Packed', shipped: 'On the way', delivered: 'Delivered', declined: 'Declined', cancelled: 'Cancelled', returned: 'Returned' },
  vendor: { new: 'With management', confirmed: 'To pack', packed: 'Packed — awaiting dispatch', shipped: 'Dispatched', delivered: 'Delivered', declined: 'Declined', cancelled: 'Cancelled', returned: 'Returned to you' },
  staff: { new: 'To confirm', confirmed: 'With vendor', packed: 'Ready to dispatch', shipped: 'In transit', delivered: 'Delivered', declined: 'Declined', cancelled: 'Cancelled', returned: 'Returned' },
}
const TONE: Record<string, string> = {
  new: 'bg-amber-100 text-amber-800', confirmed: 'bg-blue-100 text-blue-800', packed: 'bg-indigo-100 text-indigo-800', shipped: 'bg-sky-100 text-sky-800',
  delivered: 'bg-green-100 text-green-800', declined: 'bg-red-100 text-red-800', cancelled: 'bg-gray-200 text-gray-700', returned: 'bg-orange-100 text-orange-800',
}
export const orderLabel = (s: string, a: Audience) => LABELS[a][s] ?? s
export function OrderBadge({ s, a }: { s: string; a: Audience }) {
  return <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${TONE[s] ?? 'bg-gray-100 text-gray-700'}`}>{orderLabel(s, a)}</span>
}

export const STEPS = ['new', 'confirmed', 'packed', 'shipped', 'delivered']
export const STEP_LABEL: Record<string, string> = { new: 'Placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Dispatched', delivered: 'Delivered' }

/** Opens a private dispatch slip (PDF / image) in a new tab through a short-lived signed link. */
export async function openSlip(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('dispatch-slips').createSignedUrl(path, 300)
  if (error || !data) return error?.message ?? 'Could not open the slip'
  window.open(data.signedUrl, '_blank', 'noopener')
  return null
}

/** Tracking events for a set of shipments. Refreshes by itself (realtime + every 20 s) so the page stays live. */
export function useOrderEvents(ids: string[]) {
  const key = ids.join(',')
  const [events, setEvents] = useState<Record<string, Row[]>>({})
  const load = useCallback(async () => {
    if (!key) return setEvents({})
    const { data } = await supabase.from('order_events').select('*').in('vendor_order_id', key.split(',')).order('created_at', { ascending: false })
    const m: Record<string, Row[]> = {}
    ;(data ?? []).forEach((e: Row) => { (m[e.vendor_order_id] ??= []).push(e) })
    setEvents(m)
  }, [key])
  useEffect(() => {
    load()
    const t = setInterval(load, 20000)
    const ch = supabase.channel(`order-events-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_events' }, () => load()).subscribe()
    return () => { clearInterval(t); supabase.removeChannel(ch) }
  }, [load])
  return { events, reload: load }
}

export function Timeline({ events, empty = 'No updates yet.' }: { events: Row[]; empty?: string }) {
  if (!events?.length) return <p className="text-xs text-gray-400">{empty}</p>
  return (
    <ol className="space-y-3 border-l-2 border-gray-200 pl-4">
      {events.map((e, i) => (
        <li key={e.id} className="relative text-sm">
          <span className={`absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${i === 0 ? 'bg-green-600' : 'bg-gray-300'}`} />
          <p className={`font-semibold ${i === 0 ? 'text-ink' : 'text-gray-700'}`}>{e.title}{e.location && <span className="font-normal text-gray-500"> • {e.location}</span>}</p>
          {e.note && <p className="text-xs text-gray-600">{e.note}</p>}
          <p className="text-[11px] text-gray-400">{dt(e.created_at)}</p>
        </li>))}
    </ol>
  )
}
