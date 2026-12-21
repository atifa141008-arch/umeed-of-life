import React, { useRef, useState } from 'react'
import { categories, date, Field, Form, Icon, Status, useStore } from './shared'
import './partner-application.css'

const provinces = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Islamabad Capital Territory',
  'Azad Jammu and Kashmir',
  'Gilgit-Baltistan',
]
const channels = [
  'WhatsApp',
  'Instagram',
  'Facebook',
  'TikTok',
  'Daraz',
  'Umeed Marketplace',
  'Website',
  'In person',
  'Other',
]
const types = ['Individual', 'Sole proprietor', 'Partnership', 'Company']
const experience = ['Just starting', 'Under 1 year', '1 to 3 years', 'Over 3 years']
const volumes = ['1 to 10', '11 to 50', '51 to 100', 'Over 100']
const steps = ['Contact', 'Business', 'Sales plan', 'Review']
const mobile = /^(0|[+]?92)3[0-9]{9}$/
const phoneNumber = (v) => v?.replace(/[\s()-]/g, '')
const profilePattern = /^(https?:\/\/[^\s/?#]+[.][^\s]+|@[a-z0-9_.-]{2,80})$/i

function Summary({ data, edit }) {
  const sections = [
    [
      'Contact details',
      [
        ['Full name', data.name],
        ['Account email', data.email],
        ['Mobile', data.phone],
        ['WhatsApp', data.whatsapp],
        ['Business location', [data.area, data.city, data.province].filter(Boolean).join(', ')],
      ],
    ],
    [
      'Business details',
      [
        ['Business type', data.businessType],
        ['Store or brand', data.store],
        ['Main channel', data.channel],
        ['Public link or handle', data.profile],
        ['Experience', data.experience],
      ],
    ],
    [
      'Selling plan',
      [
        ['Expected orders per month', data.volume],
        ['Product interests', data.interests?.join(', ')],
        ['Target customers', data.audience],
        ['Sales & order confirmation', data.plan],
      ],
    ],
  ]
  return (
    <div className="application-summary">
      {sections.map(([title, rows], i) => (
        <section key={title}>
          <div className="row spread">
            <h3>{title}</h3>
            {edit && (
              <button type="button" className="text" onClick={() => edit(i)}>
                Edit <Icon name="Pencil" size={14} />
              </button>
            )}
          </div>
          <dl>
            {rows
              .filter(([, val]) => val)
              .map(([name, val]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
      {data.consent && !edit && (
        <small className="row">
          <Icon name="CircleCheck" size={16} />
          Applicant confirmed accuracy and agreed to review and contact.
        </small>
      )}
    </div>
  )
}
function submitted(p) {
  return { name: p.name, phone: p.phone, city: p.city, channel: p.channel, ...p.application }
}
export function MyApplication({ partner }) {
  const message = {
    pending: 'Your application is under review.',
    suspended: 'Your dropshipping access is suspended.',
    rejected: 'Update the details below to reapply.',
  }
  return (
    <div className="card stack">
      <div className="row spread">
        <Status>{partner.status}</Status>
        {partner.submitted_at && <small>Submitted {date(partner.submitted_at)}</small>}
      </div>
      {message[partner.status] && <p>{message[partner.status]}</p>}
      {partner.note && (
        <p>
          <strong>Reviewer message</strong>
          {'\n'}
          {partner.note}
        </p>
      )}
      <details>
        <summary>View submitted details</summary>
        <Summary data={submitted(partner)} />
      </details>
    </div>
  )
}
export function PartnerApplication({ previous }) {
  const { user, run, busy, save } = useStore()
  const old = previous ? submitted(previous) : {}
  const [form, set] = useState(() => ({
    name: user.user_metadata?.full_name || '',
    interests: [],
    ...old,
    email: user.email,
    consent: false,
  }))
  const [same, setSame] = useState(!old.whatsapp || old.whatsapp === old.phone)
  const [step, show] = useState(0)
  const [error, warn] = useState('')
  const box = useRef(null)
  const needsProfile =
    form.experience &&
    form.experience !== 'Just starting' &&
    form.channel &&
    !['WhatsApp', 'In person', 'Other'].includes(form.channel)
  const data = { ...form, whatsapp: same ? form.phone : form.whatsapp }
  function change(key, value) {
    warn('')
    set((f) => ({ ...f, [key]: value, consent: key === 'consent' ? value : false }))
  }
  function move(i) {
    warn('')
    show(i)
    requestAnimationFrame(() => {
      box.current?.scrollIntoView({ block: 'start' })
      box.current?.querySelector('h2')?.focus({ preventScroll: true })
    })
  }
  const input = (key, title, props = {}) => (
    <label>
      {title}
      <input
        required
        name={key}
        value={form[key] || ''}
        onChange={(e) => change(key, e.target.value)}
        {...props}
      />
    </label>
  )
  const pick = (key, title, list) => (
    <label>
      {title}
      <select required name={key} value={form[key] || ''} onChange={(e) => change(key, e.target.value)}>
        <option value="">Select an option</option>
        {list.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
  function submit(e) {
    e.preventDefault()
    const clean = Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
    )
    if (step === 0) {
      if ([clean.name, clean.city, clean.area].some((v) => !v || v.length < 2))
        return warn('Enter your full name, city and business area.')
      if (!mobile.test(phoneNumber(clean.phone)) || !mobile.test(phoneNumber(clean.whatsapp)))
        return warn('Enter Pakistani mobile numbers starting with 03 or +923.')
      if (!clean.email) return warn('Please sign in with an account that has an email address.')
    } else if (step === 1) {
      if (!clean.store || clean.store.length < 2)
        return warn('Enter your store name or a proposed brand name.')
      if ((needsProfile || clean.profile) && !profilePattern.test(clean.profile || ''))
        return warn('Use a public https:// link or an @handle.')
    } else if (step === 2) {
      if (!clean.interests.length) return warn('Select at least one product category.')
      if (!clean.audience || clean.audience.length < 3 || !clean.plan || clean.plan.length < 20)
        return warn('Describe your customers and enter at least 20 characters for your sales plan.')
    } else {
      if (!clean.consent) return warn('Confirm your details before submitting.')
      return run(async () => {
        const { email, ...application } = clean
        await save('apply', application, 'Application submitted for review')
        window.scrollTo(0, 0)
      })
    }
    set(clean)
    move(step + 1)
  }
  return (
    <form className="application card stack" onSubmit={submit} ref={box}>
      <div className="row spread">
        <small>Step {step + 1} of 4</small>
        <small>{previous ? 'Update application' : 'Dropshipper application'}</small>
      </div>
      <ol aria-label="Application progress">
        {steps.map((label, i) => (
          <li key={label} className={i <= step ? 'done' : ''} aria-current={step === i ? 'step' : undefined}>
            {label}
          </li>
        ))}
      </ol>
      <h2 tabIndex={-1}>
        {['Your contact details', 'Your business', 'How you plan to sell', 'Review your application'][step]}
      </h2>
      {step === 0 && (
        <>
          <div className="grid">
            {input('name', 'Full name', { autoComplete: 'name', maxLength: 100, minLength: 2 })}
            {input('email', 'Account email', { type: 'email', readOnly: true })}
            {input('phone', 'Mobile number', {
              autoComplete: 'tel',
              type: 'tel',
              placeholder: '03XX XXXXXXX',
              maxLength: 22,
            })}
            <div className="stack">
              <label className="check">
                <input
                  type="checkbox"
                  checked={same}
                  onChange={(e) => {
                    setSame(e.target.checked)
                    change('whatsapp', '')
                  }}
                />
                Use my mobile number for WhatsApp
              </label>
              {!same && input('whatsapp', 'WhatsApp number', { type: 'tel', maxLength: 22 })}
            </div>
            {pick('province', 'Province or territory', provinces)}
            {input('city', 'City or town', { maxLength: 70, minLength: 2, autoComplete: 'address-level2' })}
          </div>
          {input('area', 'Business area or locality', { maxLength: 120, minLength: 2 })}
          <small>
            Enter your operating area in Pakistan. No house number or private home address is needed.
          </small>
        </>
      )}
      {step === 1 && (
        <>
          <div className="grid">
            {pick('businessType', 'Business type', types)}
            {input('store', 'Store or proposed brand name', {
              minLength: 2,
              maxLength: 100,
              autoComplete: 'organization',
            })}
            {pick('experience', 'Selling experience', experience)}
            {pick('channel', 'Main selling channel', channels)}
          </div>
          {input('profile', 'Public store link or handle' + (needsProfile ? '' : ' (optional)'), {
            required: !!needsProfile,
            maxLength: 240,
            placeholder: 'https://… or @yourstore',
            autoCapitalize: 'none',
            spellCheck: false,
          })}
          <small>
            Use a public business page only. If you are just starting out, you can leave this blank.
          </small>
        </>
      )}
      {step === 2 && (
        <>
          <fieldset>
            <legend>Which products would you like to sell?</legend>
            <div className="choices">
              {categories.map((c) => (
                <label key={c}>
                  <input
                    type="checkbox"
                    name="interests"
                    value={c}
                    checked={form.interests.includes(c)}
                    onChange={(e) =>
                      change(
                        'interests',
                        e.target.checked ? [...form.interests, c] : form.interests.filter((x) => x !== c),
                      )
                    }
                  />
                  {c}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid">
            {pick('volume', 'Expected orders per month', volumes)}
            {input('audience', 'Target customers and cities', { minLength: 3, maxLength: 150 })}
          </div>
          <label>
            How will you promote products and confirm orders?
            <textarea
              name="plan"
              required
              minLength={20}
              maxLength={800}
              rows={5}
              value={form.plan || ''}
              onChange={(e) => change('plan', e.target.value)}
            />
            <small>20–800 characters · {(form.plan || '').length} entered</small>
          </label>
          <small>Leave out customer details, CNIC numbers, passwords and payment information.</small>
        </>
      )}
      {step === 3 && (
        <>
          <Summary data={data} edit={move} />
          <p>Essential management will review your application before you can place dropshipping orders.</p>
          <label className="check">
            <input
              required
              type="checkbox"
              name="consent"
              checked={form.consent}
              onChange={(e) => change('consent', e.target.checked)}
            />
            I confirm these details are accurate and agree that Umeed Essential may review them and contact me
            about this application.
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row spread">
        {step > 0 && (
          <button type="button" className="outline" disabled={busy} onClick={() => move(step - 1)}>
            Back
          </button>
        )}
        <button disabled={busy} className="primary">
          {busy
            ? 'Please wait…'
            : step === 3
              ? 'Submit application'
              : step === 2
                ? 'Review application'
                : 'Continue'}
          <Icon name="ArrowRight" size={16} />
        </button>
      </div>
    </form>
  )
}

export function PartnerReviews() {
  const { partners, save } = useStore()
  const [search, find] = useState('')
  const [status, filter] = useState('All')
  const shown = partners.filter(
    (p) =>
      (status === 'All' || p.status === status) &&
      [
        p.name,
        p.city,
        p.phone,
        p.channel,
        p.application?.store,
        p.application?.email,
        p.application?.whatsapp,
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  return (
    <>
      <h2>Dropshippers</h2>
      <div className="row">
        <input
          type="search"
          aria-label="Find applicant"
          value={search}
          placeholder="Name, store, city or contact"
          onChange={(e) => find(e.target.value)}
        />
        <select aria-label="Application status" value={status} onChange={(e) => filter(e.target.value)}>
          {['All', 'pending', 'approved', 'rejected', 'suspended'].map((s) => (
            <option key={s} value={s}>
              {s === 'All' ? 'All statuses' : s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 && <p>{partners.length ? 'No matching applications.' : 'No applications yet.'}</p>}
      {shown.map((p) => (
        <details key={p.uid + p.updated} className="card review-card">
          <summary>
            <span className="row spread">
              <strong>{p.name}</strong>
              <Status>{p.status}</Status>
            </span>
            <small>{[p.application?.store, p.channel, p.city].filter(Boolean).join(' · ')}</small>
            <small>{p.submitted_at ? 'Submitted ' + date(p.submitted_at) + ' · ' : ''}View application</small>
          </summary>
          <Summary data={submitted(p)} />
          {p.note && <p>Last message · {p.note}</p>}
          {p.mine ? (
            <p>Another manager must review your application.</p>
          ) : (
            <Form
              button="Save decision"
              onSave={(d) => save('verify', { id: p.uid, ...d }, 'Decision saved')}
            >
              <label>
                Decision
                <select name="status" required defaultValue="">
                  <option value="">Choose a decision</option>
                  {(p.status === 'approved' ? ['suspended'] : ['approved', 'rejected']).map((s) => (
                    <option key={s} value={s}>
                      {s[0].toUpperCase() + s.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <Field name="reference" label="Message to applicant (optional)" maxLength={250} optional />
            </Form>
          )}
        </details>
      ))}
    </>
  )
}
