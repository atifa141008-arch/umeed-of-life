export const wallets = { jazzcash: 'JazzCash', easypaisa: 'Easypaisa', raast: 'Raast QR' } as const
export type Method = keyof typeof wallets
export type Channel = { method: Method; enabled: boolean; payee: string | null }
export type Payment = {
  order_id: string
  order_number: string
  method: Method
  state: 'pending' | 'review' | 'paid' | 'cancelled' | 'expired' | 'rejected' | 'late' | 'refunded'
  amount: number
  payer_last4: string | null
  payee: string
  qr: string | null
  created_at: string
  expires_at: string
  server_time: string
  paid_at: string | null
  updated_at: string
  verified_reference: string | null
  claimed_reference: string | null
  refund_due: boolean
  refund_reference: string | null
}

export const paymentPath = (id: string) => '/marketplace/payment/' + id
export const cartKey = (id: string) => 'umeed_pending_cart_' + id
export const normalizeWallet = (value: string) => value.replace(/[\s-]/g, '').replace(/^\+92/, '0')
export const isWallet = (value: string) => /^03\d{9}$/.test(normalizeWallet(value))

export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map(t => String(t).padStart(2, '0')).join(':')
}
