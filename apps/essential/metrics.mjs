const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Karachi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export const dayKey = (value) => calendar.format(new Date(value))
export const paid = (o) => o.status === 'delivered' && !!o.verified
export function overview(orders, items, days, now) {
  const end = Date.parse(dayKey(now) + 'T00:00:00Z')
  const series = Array.from({ length: days }, (_, i) => ({
    key: new Date(end - (days - 1 - i) * 86400000).toISOString().slice(0, 10),
    orders: 0,
    sales: 0,
    settled: 0,
  }))
  const byDate = new Map(series.map((d) => [d.key, d]))
  const recent = []
  let sales = 0,
    settled = 0,
    units = 0
  for (const o of orders) {
    const d = byDate.get(dayKey(o.created))
    if (!d) continue
    recent.push(o)
    d.orders++
    if (paid(o)) {
      d.settled++
      d.sales += Number(o.total)
      sales += Number(o.total)
      settled++
      for (const line of o.lines) units += Number(line.qty)
    }
  }
  const published = items.filter((p) => p.active)
  const variants = published.flatMap((p) => p.variants.map((v) => ({ ...v, name: p.name, photo: p.photo })))
  const low = variants.filter((v) => v.stock < 6).sort((a, b) => a.stock - b.stock)
  return {
    series,
    sales,
    settled,
    units,
    low,
    published: published.length,
    stock: variants.reduce((n, v) => n + v.stock, 0),
    recent: recent.sort((a, b) => Date.parse(b.created) - Date.parse(a.created)),
  }
}
