import '../lib/googleReturn'
export const apps = {
  life: {
    name: 'Umeed of Life',
    audience: 'Central management',
    subtitle: 'For the CEO and central management team.',
    file: 'Umeed-of-Life.apk',
  },
  marketplace: {
    name: 'Umeed Marketplace',
    audience: 'Marketplace team & vendors',
    subtitle: 'For marketplace staff, department heads and approved vendors.',
    file: 'Umeed-Marketplace.apk',
  },
} as const

export type AppKey = keyof typeof apps
export const mobileApp = /^\/apps\/(life|marketplace)(?:\/|$)/.exec(location.pathname)?.[1] as AppKey | undefined
export const installed =
  !!mobileApp &&
  (matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    navigator.userAgent.includes('UmeedDashboard/'))

export const installPath = (key: AppKey) => '/apps/' + key + '/install'

if (mobileApp && 'serviceWorker' in navigator && !navigator.userAgent.includes('UmeedDashboard/')) {
  navigator.serviceWorker.register('/mobile-worker.js', { scope: '/apps/' + mobileApp + '/' }).catch(() => {
    // Online sign-in still works when the device disables service workers.
  })
}
