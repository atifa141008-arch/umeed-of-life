import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import Banner from '../components/Banner'
import Icon from '../components/Icon'
import { usePermissions } from '../context/PermissionsContext'
import { mobileApp } from './config'

function LiveBanners({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog ref={dialog} aria-label="Live Marketplace banners" className="live-banners" onCancel={close}
      onClick={e => { if (e.target === dialog.current) close() }}>
      <div className="bg-white p-3">
        <div className="mb-3 flex items-center justify-between gap-2 pl-1">
          <h2 className="text-lg font-bold">Live banners</h2>
          <button onClick={close} type="button" aria-label="Close preview" className="grid h-10 w-10 place-items-center rounded-full bg-gray-100"><Icon name="close" /></button>
        </div>
        <Banner preview />
        <a href="/marketplace" target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center justify-center gap-2 py-2 text-sm font-semibold">
          View Marketplace <Icon name="external" className="h-4 w-4" />
        </a>
      </div>
    </dialog>, document.body)
}

export function LiveBannerButton({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className={compact ? 'banner-shortcut' : 'banner-view'} type="button" onClick={() => setOpen(true)}>
      <Icon name="eye" className="h-4 w-4" />Live banners
    </button>
    {open && <LiveBanners close={() => setOpen(false)} />}
  </>
}

export default function BannerShortcut() {
  const { can } = usePermissions()
  if (!mobileApp) return null
  if (!can('banners')) return <LiveBannerButton compact />
  const target = mobileApp === 'life' ? '/management/banners' : '/marketplace/admin/banners'
  return <Link to={target} className="banner-shortcut" aria-label="Manage banners">
    <Icon name="image" className="h-4 w-4" />Banners
  </Link>
}
