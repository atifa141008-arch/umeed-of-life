import { useNavigate } from 'react-router-dom'
import LoginForm from '../components/LoginForm'
import Logo from '../components/Logo'
import { CENTRAL_ROLES, ESSENTIAL_ROLES, MARKET_STAFF_ROLES } from '../lib/format'

export default function ManagementLogin() {
  const navigate = useNavigate()
  return (
    <LoginForm
      allowed={[...CENTRAL_ROLES, ...ESSENTIAL_ROLES, ...MARKET_STAFF_ROLES]}
      onSuccess={(role) => {
        if (ESSENTIAL_ROLES.includes(role)) {
          // Same origin, same signed-in website account. Never pass a token in a link.
          sessionStorage.setItem('essential-site-session', '1')
          window.location.replace('/essential#dashboard')
          return
        }
        if (MARKET_STAFF_ROLES.includes(role)) {
          navigate('/marketplace/admin', { replace: true })
          return
        }
        navigate(role === 'developer' ? '/management/developer' : '/management', { replace: true })
      }}
      title="Central Management Login"
      subtitle="For Umeed of Life, Marketplace and Essential management staff."
      logo={<Logo className="h-24" />}
    />
  )
}
