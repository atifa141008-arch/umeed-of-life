import React, { useContext, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import icons from './icons.json'
export const root = '/mobile/essential/',
  home = location.origin + '/essential',
  authReturn = location.origin + '/apps/essential/index.html'
export const android = navigator.userAgent.includes('EssentialAndroid/1')
// Use the existing website session only when management sent this tab here.
export const fromManagement = !android && sessionStorage.getItem('essential-site-session') === '1'
export const client = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      ...(fromManagement ? {} : { storageKey: 'essential-v1-session' }),
      flowType: 'pkce',
      detectSessionInUrl: false,
    },
  },
)
export const jobLabels = {
  ceo: 'Executive',
  head: 'Essential Head',
  team: 'Essential Staff',
  finance: 'Essential Finance',
  customer: 'Customer',
}
export const categories = ['Skincare', 'Makeup', 'Fragrance', 'Haircare', 'Body care', 'Tools', 'Accessories']
export const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-PK')
export const date = (d) =>
  new Date(d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  })
export const sum = (rows, key) => rows.reduce((a, b) => a + Number(b[key] || 0), 0)
export const Context = React.createContext(null)
export const useStore = () => useContext(Context)
export const media = (photo) =>
  photo === 'studio'
    ? root + 'studio.webp'
    : client.storage.from('essential-media').getPublicUrl(photo || '').data.publicUrl
export function Photo({ photo, alt = '', className = '' }) {
  return (
    <span
      role="img"
      aria-label={alt}
      className={'photo ' + className}
      style={{
        backgroundImage: 'url("' + media(photo) + '")',
      }}
    />
  )
}
export function Icon({ name, size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {icons[name]?.map(([tag, p]) => React.createElement(tag, p))}
    </svg>
  )
}
export function Field({ label, name, type = 'text', value, options, optional = false, ...props }) {
  const input = { name, defaultValue: value ?? '', required: !optional, ...props }
  return (
    <label>
      {label}
      {options ? (
        <select {...input}>
          {options.map((v) => (
            <option key={v} value={v}>
              {v || 'All categories'}
            </option>
          ))}
        </select>
      ) : type === 'textarea' ? (
        <textarea {...input} />
      ) : (
        <input type={type} {...input} />
      )}
    </label>
  )
}
export function Tick({ label, name, value }) {
  return (
    <label className="check">
      <input type="checkbox" defaultChecked={value} name={name} />
      {label}
    </label>
  )
}
export function Form({ children, onSave, button = 'Save', className = '' }) {
  const { run, busy } = useStore()
  return (
    <form
      className={'stack ' + className}
      onSubmit={(e) => {
        e.preventDefault()
        const el = e.currentTarget
        const values = Object.fromEntries(new FormData(el))
        for (const i of el.querySelectorAll('input[type=checkbox]')) values[i.name] = i.checked
        run(() => onSave(values, el))
      }}
    >
      {children}
      <button disabled={busy} className="primary">
        {busy ? 'Please wait…' : button}
      </button>
    </form>
  )
}
export function Empty({ children, icon = 'Package' }) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} />
      {children}
    </div>
  )
}
export function download(name, data, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
export async function rpc(action, payload = {}) {
  const { data, error } = await client.rpc('essential_shop', { action, payload })
  if (error)
    throw new Error(
      error.code === '23505'
        ? 'That SKU, variant or payment reference already exists.'
        : error.code === '23514'
          ? 'Check your values, prices and quantities.'
          : error.message,
    )
  return data
}
export function Status({ children }) {
  return <span className="status">{children}</span>
}
export function Page({ title, sub, children, right }) {
  return (
    <section className="page stack">
      <div className="row spread">
        <div>
          {sub && <small>{sub}</small>}
          <h1>{title}</h1>
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}
export async function upload(file, original, user) {
  if (!file?.size) {
    if (!original) throw Error('Upload a photo to continue.')
    return original
  }
  const ext = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' }[file.type]
  if (!ext || file.size > 5242880) throw Error('Choose a JPG, PNG or WebP up to 5 MB.')
  const path = user + '/' + crypto.randomUUID() + '.' + ext
  const { error } = await client.storage.from('essential-media').upload(path, file)
  if (error) throw error
  return path
}
