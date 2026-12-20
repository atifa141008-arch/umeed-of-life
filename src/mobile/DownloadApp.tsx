import { AppKey, apps, installPath, mobileApp } from './config'

export function Phone({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="5" y="2" width="14" height="20" rx="3" />
      <path d="M12 6v8m-3-3 3 3 3-3m-4 7h2" />
    </svg>
  )
}

export default function DownloadApp({
  app,
  compact = false,
  dark = false,
}: {
  app: AppKey
  compact?: boolean
  dark?: boolean
}) {
  if (mobileApp) return null
  const theme = dark
    ? 'bg-white/10 text-white hover:bg-white/20'
    : app === 'life'
      ? 'bg-brand-50 text-brand-800 hover:bg-brand-100'
      : 'bg-peach-100 text-mred-700 hover:bg-peach-200'
  return (
    <a
      href={installPath(app)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Download app"
      title={'Download ' + apps[app].name + ' for Android or iPhone'}
      className={
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ' +
        theme +
        (compact ? ' justify-center' : '')
      }
    >
      <Phone className="h-5 w-5 shrink-0" />
      {!compact && (
        <span>
          Download app
          <span className={'block text-xs font-normal ' + (dark ? 'text-brand-100' : 'opacity-80')}>
            Android &amp; iPhone
          </span>
        </span>
      )}
    </a>
  )
}
