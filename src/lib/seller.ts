import { useOutletContext } from 'react-router-dom'
import type { Row } from './format'

export type ListingType = 'regular' | 'bulk'
export type SellerContext = {
  vendor: Row
  types: ListingType[]
  coverage: Record<string, string[]> | null
  settingsError: string
  refreshOrders: () => void
}
export const useSeller = () => useOutletContext<SellerContext>()
export const typeLabel = (t: ListingType) => (t === 'regular' ? 'Regular' : 'Bulk / Dumper')
export function coverageLabel(coverage: SellerContext['coverage']) {
  if (coverage == null) return 'All Pakistan'
  return (
    Object.entries(coverage)
      .map(([area, districts]) => {
        const name = area
          .split('-')
          .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
          .join(' ')
        return districts.length ? name + ' (' + districts.join(', ') + ')' : name + ' · all districts'
      })
      .join(' • ') || 'No districts assigned'
  )
}
