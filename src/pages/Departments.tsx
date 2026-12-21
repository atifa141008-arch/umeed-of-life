import { Link } from 'react-router-dom'
import { useSite } from '../context/SiteContext'
import { PageHero } from '../components/Section'
import DepartmentList from '../components/DepartmentList'
import { usePageTitle } from '../lib/usePageTitle'

export default function Departments() {
  usePageTitle('Departments')
  const { departments } = useSite()
  return (
    <>
      <PageHero title="Departments built around real needs.">
        Explore our departments and see what’s open today.
      </PageHero>
      <div className="container-x pb-16">
        <DepartmentList departments={departments} />
      </div>
      <div className="container-x text-center">
        <Link to="/contact" className="btn-outline">Ask about a department</Link>
      </div>
    </>
  )
}
