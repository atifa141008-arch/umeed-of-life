import { FormEvent, useState } from 'react'
import { pkr, Row } from '../../../lib/format'
import { useSeller } from '../../../lib/seller'
import { supabase } from '../../../lib/supabase'
import { StatusBadge, useRows } from '../../../components/ui'
import { EmptyState, Field, Notice, PageHeader, PageLoading, Panel } from './parts'

function RequestCard({ request, reload }: { request: Row; reload: () => void }) {
  const current = request.bulk_quotes?.find((q: Row) => q.revision === request.revision)
  const delivery = current?.delivery ?? request.requested_delivery
  const opt = request.option_snapshot
  const [edit, setEdit] = useState(!current)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(() => crypto.randomUUID())
  const [freight, setFreight] = useState(String(current?.freight ?? ''))
  const [unloading, setUnloading] = useState(String(current?.unloading ?? 0))
  const [when, setWhen] = useState(current?.unloading_due ?? 'delivery')
  const [quantity, setQuantity] = useState(String(delivery.quantity))
  const canUnload = opt.unloading === 'available'
  const canQuote = ['requested', 'quoted', 'awaiting_advance', 'scheduled'].includes(request.status)
  const send = async (action: 'quote' | 'dispatch' | 'deliver', details: Row) => {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const { error } = await supabase.rpc('bulk_workflow', {
        p_action: action,
        p_key: key,
        p_request: request.id,
        p_data: { ...details, revision: request.revision },
      })
      if (error) setError(error.message)
      else reload()
    } catch {
      setError('Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }
  const quote = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (current && !confirm('Send a revised quote? The buyer must accept the new amounts again.')) return
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    void send('quote', {
      ...fields,
      province: delivery.province,
      quantity: Number(quantity),
      freight: Number(freight),
      unloading: canUnload ? Number(unloading) : 0,
      unloading_due: canUnload ? when : 'delivery',
    })
  }
  return (
    <Panel title={request.product_name} action={<StatusBadge s={request.status} />}>
      <div className="space-y-4 text-sm">
        <div className="rounded-xl bg-peach-50 p-4">
          <b>
            {opt.label} · {opt.capacity} bricks per dumper · {pkr(opt.price)} each
          </b>
          <p className="mt-2 break-words">
            {delivery.quantity} dumper(s) · {delivery.district}, {delivery.province}
          </p>
          <p className="mt-1 whitespace-pre-line break-words">{delivery.address}</p>
          <p className="mt-1 break-words text-gray-600">Site access · {delivery.access}</p>
        </div>
        {current && (
          <div className="flex flex-wrap gap-4">
            <span>
              Advance <b>{pkr(current.pay_now)}</b>
            </span>
            <span>
              On delivery <b>{pkr(current.pay_on_delivery)}</b>
            </span>
            <span>Expected {current.expected_date}</span>
          </div>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        {canQuote && !edit && (
          <button onClick={() => setEdit(true)} className="btn-red-outline btn-sm">
            Revise quote
          </button>
        )}
        {canQuote && edit && (
          <form onSubmit={quote} className="grid gap-4 sm:grid-cols-2">
            <Field label="Dumpers">
              <input
                required
                type="number"
                min={opt.minimum}
                max={999}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="input"
              />
            </Field>
            <Field label="District">
              <input name="district" required defaultValue={delivery.district} maxLength={100} className="input" />
            </Field>
            <Field label="Delivery address">
              <textarea name="address" required defaultValue={delivery.address} maxLength={1000} className="input" />
            </Field>
            <Field label="Site access">
              <textarea name="access" required defaultValue={delivery.access} maxLength={1000} className="input" />
            </Field>
            <Field label="Freight (PKR)">
              <input
                required
                type="number"
                min={0}
                step="0.01"
                value={freight}
                onChange={(e) => setFreight(e.target.value)}
                className="input"
              />
            </Field>
            <Field label="Expected delivery">
              <input name="expected_date" required type="date" defaultValue={current?.expected_date} className="input" />
            </Field>
            {canUnload && (
              <>
                <Field label="Unloading charge (PKR)">
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={unloading}
                    onChange={(e) => setUnloading(e.target.value)}
                    className="input"
                  />
                </Field>
                <Field label="Unloading payment">
                  <select value={when} onChange={(e) => setWhen(e.target.value)} className="input">
                    <option value="delivery">On delivery</option>
                    <option value="now">In advance</option>
                  </select>
                </Field>
              </>
            )}
            <p className="sm:col-span-2">
              Advance <b>{pkr(Number(quantity) * opt.price + (when === 'now' ? Number(unloading) : 0))}</b> · On delivery{' '}
              <b>{pkr(Number(freight) + (when === 'delivery' ? Number(unloading) : 0))}</b>
            </p>
            <button className="btn-red" disabled={pending}>
              Send quote
            </button>
            {current && (
              <button type="button" onClick={() => setEdit(false)} className="btn-outline">
                Cancel
              </button>
            )}
          </form>
        )}
        {request.status === 'scheduled' && !edit && (
          <button
            className="btn-red btn-sm"
            disabled={pending}
            onClick={() => {
              if (confirm('Confirm that the load has been dispatched?')) void send('dispatch', {})
            }}
          >
            Mark dispatched
          </button>
        )}
        {request.status === 'dispatched' && current && (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              const amount = Number(new FormData(e.currentTarget).get('amount'))
              if (confirm('Confirm delivery and record ' + pkr(amount) + ' collected?')) void send('deliver', { amount })
            }}
          >
            <Field label="Actually collected on delivery (PKR)">
              <input
                required
                type="number"
                max={current.pay_on_delivery}
                min={0}
                step="0.01"
                name="amount"
                className="input"
              />
            </Field>
            <button className="btn-red" disabled={pending}>
              Confirm delivery
            </button>
          </form>
        )}
        {request.receipt_number && <p className="break-all">Receipt · {request.receipt_number}</p>}
      </div>
    </Panel>
  )
}

export default function VBulk() {
  const { vendor, types } = useSeller()
  const enabled = types.includes('bulk')
  const requests = useRows(
    () =>
      enabled
        ? supabase
            .from('bulk_requests')
            .select('*,bulk_quotes(*)')
            .eq('vendor_id', vendor.id)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    [vendor.id, enabled],
  )
  if (!enabled) return <Notice tone="amber">Bulk listings are not enabled for this store.</Notice>
  if (requests.loading) return <PageLoading />
  return (
    <div className="space-y-5">
      <PageHeader
        title="Bulk requests"
        subtitle="Review delivery locations, quote freight and track dumper orders."
        actions={
          <button onClick={requests.reload} className="btn-red-outline btn-sm">
            Refresh
          </button>
        }
      />
      {requests.error ? (
        <Notice tone="red">{requests.error}</Notice>
      ) : !requests.data.length ? (
        <EmptyState icon="truck" title="No bulk requests yet" text="Buyer requests for dumper listings will appear here." />
      ) : (
        requests.data.map((r) => (
          <RequestCard key={r.id + '-' + r.revision + '-' + r.status} request={r} reload={requests.reload} />
        ))
      )}
    </div>
  )
}
