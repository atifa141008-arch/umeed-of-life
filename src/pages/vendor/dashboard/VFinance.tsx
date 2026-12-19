import { useSeller } from '../../../lib/seller'
import { supabase } from '../../../lib/supabase'
import { Row, dt, pkr } from '../../../lib/format'
import { useRows } from '../../../components/ui'
import Icon from '../../../components/Icon'
import { EmptyState, Kpi, Notice, PageHeader, PageLoading, Panel, shortDate } from './parts'

const TYPE_STYLE: Record<string, string> = {
  sale: 'bg-green-100 text-green-800', commission: 'bg-amber-100 text-amber-800', settlement: 'bg-blue-100 text-blue-800',
  return_charge: 'bg-orange-100 text-orange-800',
}
const TYPE_LABEL: Record<string, string> = { settlement: 'Payout', return_charge: 'Return charge' }

export default function VFinance() {
  const {vendor}=useSeller()
  const ledger = useRows(() => supabase.from('vendor_ledger_entries').select('*').eq('vendor_id',vendor.id).order('created_at', { ascending: false }), [vendor.id])
  const orders = useRows(() => supabase.from('vendor_orders').select('id,order_number,status,payout_status,vendor_payable,cod_received_at,release_after,delivered_at').eq('vendor_id',vendor.id).eq('status', 'delivered').eq('payout_status', 'pending').order('delivered_at', { ascending: false }), [vendor.id])
  const data = ledger.data
  const sum = (t: string[]) => data.filter((l: Row) => t.includes(l.type)).reduce((s: number, l: Row) => s + Number(l.amount), 0)
  const balance = data.reduce((s: number, l: Row) => s + Number(l.amount), 0)
  const pending = orders.data.reduce((s: number, o: Row) => s + Number(o.vendor_payable), 0)

  const csv = () => {
    const rows = [['Date', 'Type', 'Amount', 'Note'], ...data.map((l: Row) => [l.created_at, l.type, l.amount, `"${(l.note ?? '').replace(/^(?=\s*[=+@-])/, "'").replace(/"/g, '""')}"`])]
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'umeed-vendor-statement.csv'; a.click(); URL.revokeObjectURL(url)
  }
  const why = (o: Row) => new Date(o.release_after)>new Date() ? 'Warranty hold until '+shortDate(o.release_after) : 'Pending release by Umeed'

  if (ledger.loading || orders.loading) return <PageLoading />
  if (ledger.error||orders.error) return <Notice tone="red">{ledger.error||orders.error}</Notice>
  return (
    <div className="space-y-6">
      <PageHeader title="Finance" subtitle="Umeed checks receipt of payment and the warranty period before releasing the vendor balance."
        actions={data.length > 0 ? <button onClick={csv} className="btn-red-outline btn-sm !py-2.5"><Icon name="file" className="mr-1.5 h-4 w-4" />Download CSV</button> : undefined} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Pending release" value={pkr(pending)} icon="clock" tone="amber" hint={`${orders.data.length} delivered order${orders.data.length === 1 ? '' : 's'}`} />
        <Kpi label="Paid out to you" value={pkr(-sum(['settlement']) || 0)} icon="check" tone="green" hint="Released payouts" />
        <Kpi label="Return charges" value={pkr(-sum(['return_charge']) || 0)} icon="trend" tone="red" hint="Charged for returned parcels" />
        <Kpi label="Account balance" value={pkr(balance)} icon="wallet" tone="blue" hint="Released but not yet paid / adjustments" />
      </div>

      <Panel title="Pending release" pad={false}>
        {!orders.data.length ? <p className="px-5 py-8 text-center text-sm text-gray-500">No delivered orders are waiting for release.</p> : (
          <div className="overflow-x-auto"><table className="block w-full text-sm sm:table">
            <thead className="hidden sm:table-header-group"><tr><th className="th pl-5">Order</th><th className="th">Delivered</th><th className="th">Status</th><th className="th pr-5 text-right">You receive</th></tr></thead>
            <tbody className="block divide-y sm:table-row-group">{orders.data.map((o: Row) => (
              <tr className="grid grid-cols-2 items-center gap-2 p-4 sm:table-row max-sm:[&>td]:break-words max-sm:[&>td]:whitespace-normal max-sm:[&>td]:border-0 max-sm:[&>td]:p-0 max-sm:[&>td:nth-child(2)]:text-right" key={o.id}><td className="td pl-5 font-semibold">{o.order_number}</td><td className="td whitespace-nowrap text-gray-500">{shortDate(o.delivered_at)}</td>
                <td className="td text-gray-600">{why(o)}</td><td className="td pr-5 text-right font-semibold">{pkr(o.vendor_payable)}</td></tr>))}</tbody></table></div>)}
      </Panel>

      <Panel title="Statement" pad={false}>
        {!data.length ? <div className="p-5"><EmptyState icon="wallet" title="No entries yet" text="Entries appear when a payout is released or a return charge applies." /></div> : (
          <div className="overflow-x-auto"><table className="block w-full text-sm sm:table">
            <thead className="hidden sm:table-header-group"><tr><th className="th pl-5">Date</th><th className="th">Type</th><th className="th">Note</th><th className="th pr-5 text-right">Amount</th></tr></thead>
            <tbody className="block divide-y sm:table-row-group">{data.map((l: Row) => (
              <tr className="grid grid-cols-2 items-center gap-2 p-4 sm:table-row max-sm:[&>td]:break-words max-sm:[&>td]:whitespace-normal max-sm:[&>td]:border-0 max-sm:[&>td]:p-0 max-sm:[&>td:nth-child(2)]:text-right" key={l.id}><td className="td whitespace-nowrap pl-5 text-gray-500">{dt(l.created_at)}</td>
                <td className="td"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_STYLE[l.type] ?? 'bg-gray-100 text-gray-700'}`}>{TYPE_LABEL[l.type] ?? l.type}</span></td>
                <td className="td text-gray-600">{l.note}</td>
                <td className={`td whitespace-nowrap pr-5 text-right font-semibold ${l.amount < 0 ? 'text-red-700' : 'text-green-700'}`}>{pkr(l.amount)}</td></tr>))}</tbody></table></div>
        )}
      </Panel>
    </div>
  )
}
