import { Link } from 'react-router-dom'
import type { Department } from '../data/site'
import DepartmentCard from './DepartmentCard'
import Icon from './Icon'
import Reveal from './Reveal'

function FeaturedDepartment({ d }: { d: Department }) {
  const essential = d.slug === 'essentials'
  return (
    <Link to={d.storeUrl ?? `/${d.slug}`} reloadDocument={!!d.storeUrl} className={`group relative block overflow-hidden rounded-3xl bg-gradient-to-br ${essential ? 'from-[#d51c65] to-[#921044]' : 'from-mred-600 to-mred-800'} p-8 text-white shadow-xl md:p-12`}>
      <div className="pointer-events-none absolute -right-16 -top-16 h-72 w-72 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute bottom-[-5rem] right-40 h-56 w-56 rounded-full bg-white/10" />
      <div className="relative grid items-center gap-8 md:grid-cols-[1.4fr_1fr]">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold"><span className={`h-2 w-2 rounded-full ${d.status === 'Now open' ? 'bg-green-300' : 'bg-amber-200'}`} />{d.status}</span>
          <h3 className="mt-4 text-3xl font-bold md:text-4xl">{d.name}</h3>
          <p className={`mt-3 max-w-lg ${essential ? 'text-pink-50' : 'text-peach-100'}`}>{d.short}</p>
          <span className={`mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold ${essential ? 'text-pink-800' : 'text-mred-700'} transition group-hover:gap-3`}>Visit {essential ? 'Essential' : 'Marketplace'} <Icon name="arrow" className="h-4 w-4" /></span>
        </div>
        <div className="hidden justify-self-end rounded-3xl bg-white p-4 shadow-lg md:block"><img src={essential ? '/mobile/essential/logo.webp' : '/images/umeed-marketplace-logo.png'} alt="" className="h-40 w-auto" /></div>
      </div>
    </Link>
  )
}

export default function DepartmentList({ departments }: { departments: Department[] }) {
  const featured = (d: Department) => d.slug === 'marketplace' || d.slug === 'essentials'
  const others = departments.filter((d) => !featured(d))
  return (
    <div className="mt-10 space-y-6">
      {departments.filter(featured).map((d) => (
        <Reveal key={d.slug}><FeaturedDepartment d={d} /></Reveal>
      ))}
      {others.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((d, i) => <Reveal key={d.slug} delay={i * 90}><DepartmentCard d={d} /></Reveal>)}
        </div>
      )}
    </div>
  )
}
