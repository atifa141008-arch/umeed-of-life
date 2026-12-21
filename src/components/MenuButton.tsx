import Icon from './Icon'
import MenuMark from './MenuMark'

export default function MenuButton({
  open,
  onClick,
  red = true,
}: {
  open: boolean
  onClick: () => void
  red?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={open ? 'Close menu' : 'Open menu'}
      aria-expanded={open}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors ${red ? 'bg-mred-700 text-white hover:bg-mred-800' : 'bg-brand-50 text-brand-800 hover:bg-brand-100'}`}
    >
      {open ? <Icon name="close" /> : <MenuMark width={32} />}
    </button>
  )
}
