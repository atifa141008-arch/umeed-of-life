import { googleReturn } from '../../lib/googleReturn'
import { useLocation, useNavigate } from 'react-router-dom'
import LoginForm from '../../components/LoginForm'
import MarketLogo from '../../components/MarketLogo'
import { MARKET_STAFF_ROLES } from '../../lib/format'

const ALLOWED = ['customer', ...MARKET_STAFF_ROLES]

// Buyers and marketplace management use this login. Vendors and central staff have their own.
export default function MarketLogin() {
  const navigate = useNavigate()
  const from = useLocation().state?.from ?? googleReturn.from
  const dest = (r: string) => {
    if (MARKET_STAFF_ROLES.includes(r)) return '/marketplace/admin'
    return typeof from === 'string' && /^\/marketplace\/(checkout|orders(?:\/[^/]+)?|account)$/.test(from)
      ? from : '/marketplace'
  }

  return (
    <LoginForm
      red signup afterGoogle={from}
      allowed={ALLOWED}
      onSuccess={(r) => {
        googleReturn.from = undefined
        navigate(dest(r), { replace: true })
      }}
      title="Welcome to Umeed Marketplace"
      subtitle="Sign in or create an account to shop and track your orders."
      logo={<MarketLogo className="h-20" />}
    />
  )
}
