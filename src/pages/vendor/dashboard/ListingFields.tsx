import { useState } from 'react'
import { Field, Panel } from './parts'
import { coverageLabel, useSeller } from '../../../lib/seller'
import { Row } from '../../../lib/format'

type Load = { label: string; capacity: string; minimum: string; price: string }
type Bulk = { grade: string; access: string; lead_days: string; unloading: 'buyer' | 'available'; options: Load[] }
const emptyLoad = (): Load => ({ label: '', capacity: '', minimum: '1', price: '' })
type Parcel = { weight: string; length: string; width: string; height: string; standard: boolean; express: boolean }
const dimensionKeys = ['length', 'width', 'height'] as const
export function useListingFields(product: Row) {
  const saved = product.bulk_details
  const dims = product.parcel_dimensions_cm || []
  const methods: string[] = product.delivery_methods || ['standard']
  const [parcel, setParcel] = useState<Parcel>({
    weight: String(product.parcel_weight_kg ?? ''),
    length: String(dims[0] ?? ''),
    width: String(dims[1] ?? ''),
    height: String(dims[2] ?? ''),
    standard: methods.includes('standard'),
    express: methods.includes('express'),
  })
  const [bulk, setBulk] = useState<Bulk>(() => ({
    grade: saved?.grade ?? '',
    access: saved?.access ?? '',
    lead_days: String(saved?.lead_days ?? ''),
    unloading: saved?.unloading ?? 'buyer',
    options: saved?.options?.map((x: Row) => ({
      label: x.label,
      capacity: String(x.capacity),
      minimum: String(x.minimum),
      price: String(x.price),
    })) ?? [emptyLoad()],
  }))
  function validate(isBulk: boolean) {
    if (isBulk) {
      if (!bulk.grade.trim() || !bulk.access.trim() || !/^[1-9]\d{0,2}$/.test(bulk.lead_days))
        return 'Enter the grade, site access and lead time in days.'
      if (!bulk.options.length || bulk.options.length > 10) return 'Enter between one and ten dumper options.'
      if (
        bulk.options.some(
          (o) =>
            !o.label.trim() ||
            !/^[1-9]\d{0,5}$/.test(o.capacity) ||
            !/^[1-9]\d{0,2}$/.test(o.minimum) ||
            !/^\d{1,9}(\.\d{1,2})?$/.test(o.price) ||
            Number(o.price) <= 0,
        )
      )
        return 'Each dumper needs a name, brick capacity, minimum loads and a positive price per load.'
      return ''
    }
    if (!parcel.standard && !parcel.express) return 'Select a delivery method.'
    const anyDimension = dimensionKeys.some((k) => parcel[k] !== '')
    if ((parcel.weight !== '' || parcel.express) && !(Number(parcel.weight) > 0))
      return 'Enter a positive parcel weight in kg.'
    if ((anyDimension || parcel.express) && dimensionKeys.some((k) => !(Number(parcel[k]) > 0)))
      return 'Enter all three positive parcel dimensions in cm.'
    return ''
  }
  function values(isBulk: boolean) {
    if (isBulk)
      return {
        listing_type: 'bulk',
        bulk_details: {
          ...saved,
          ...bulk,
          grade: bulk.grade.trim(),
          access: bulk.access.trim(),
          lead_days: Number(bulk.lead_days),
          options: bulk.options.map((opt) => ({
            label: opt.label.trim(),
            capacity: Number(opt.capacity),
            price: Number(opt.price),
            minimum: Number(opt.minimum),
          })),
        },
        price: Math.min(...bulk.options.map((o) => Number(o.price))),
        sale_price: null,
        stock: product.stock ?? 0,
      }
    return {
      listing_type: 'regular',
      delivery_methods: [...(parcel.standard ? ['standard'] : []), ...(parcel.express ? ['express'] : [])],
      parcel_weight_kg: parcel.weight ? Number(parcel.weight) : null,
      parcel_dimensions_cm: parcel.length ? dimensionKeys.map((k) => Number(parcel[k])) : null,
    }
  }
  return { bulk, parcel, setBulk, setParcel, validate, values }
}

export function ListingFields({ isBulk, fields }: { isBulk: boolean; fields: ReturnType<typeof useListingFields> }) {
  const { coverage } = useSeller()
  const { parcel, bulk, setBulk, setParcel } = fields
  function loadChange(index: number, change: Partial<Load>) {
    setBulk({ ...bulk, options: bulk.options.map((x, i) => (i === index ? { ...x, ...change } : x)) })
  }
  return (
    <>
      {isBulk ? (
        <Panel title="Bricks & dumper options">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brick grade / type">
                <input
                  className="input"
                  value={bulk.grade}
                  placeholder="e.g. First class"
                  onChange={(e) => setBulk({ ...bulk, grade: e.target.value })}
                />
              </Field>
              <Field label="Lead time (days)">
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="999"
                  value={bulk.lead_days}
                  onChange={(e) => setBulk({ ...bulk, lead_days: e.target.value })}
                />
              </Field>
              <Field label="Site access requirements">
                <input
                  className="input"
                  value={bulk.access}
                  placeholder="Road width or unloading space"
                  onChange={(e) => setBulk({ ...bulk, access: e.target.value })}
                />
              </Field>
              <Field label="Unloading">
                <select
                  className="input"
                  value={bulk.unloading}
                  onChange={(e) => setBulk({ ...bulk, unloading: e.target.value === 'buyer' ? 'buyer' : 'available' })}
                >
                  <option value="buyer">Arranged by buyer</option>
                  <option value="available">Available from seller</option>
                </select>
              </Field>
            </div>
            {bulk.options.map((o, i) => (
              <div key={i} className="rounded-xl border border-peach-200 bg-peach-50 p-4">
                <div className="mb-3 flex items-center justify-between text-sm">
                  <b>Dumper {i + 1}</b>
                  {bulk.options.length > 1 && (
                    <button
                      type="button"
                      className="text-mred-700"
                      onClick={() => setBulk({ ...bulk, options: bulk.options.filter((_, n) => n !== i) })}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Dumper name">
                    <input
                      className="input"
                      value={o.label}
                      placeholder="e.g. Large dumper"
                      onChange={(e) => loadChange(i, { label: e.target.value })}
                    />
                  </Field>
                  <Field label="Bricks per dumper">
                    <input
                      type="number"
                      className="input"
                      min={1}
                      max={999999}
                      value={o.capacity}
                      onChange={(e) => loadChange(i, { capacity: e.target.value })}
                    />
                  </Field>
                  <Field label="Minimum dumpers">
                    <input
                      type="number"
                      className="input"
                      min={1}
                      max={999}
                      value={o.minimum}
                      onChange={(e) => loadChange(i, { minimum: e.target.value })}
                    />
                  </Field>
                  <Field label="Price per dumper (PKR)">
                    <input
                      type="number"
                      className="input"
                      min={0.01}
                      step="0.01"
                      value={o.price}
                      onChange={(e) => loadChange(i, { price: e.target.value })}
                    />
                  </Field>
                </div>
              </div>
            ))}
            {bulk.options.length < 10 && (
              <button
                type="button"
                className="btn-peach btn-sm"
                onClick={() => setBulk({ ...bulk, options: [...bulk.options, emptyLoad()] })}
              >
                + Add dumper option
              </button>
            )}
            <p className="text-xs leading-5 text-gray-600">
              The buyer pays for bricks in advance. Freight is quoted separately and collected on delivery.
            </p>
          </div>
        </Panel>
      ) : (
        <Panel title="Parcel & delivery">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Parcel weight (kg)">
              <input
                className="input"
                type="number"
                min="0.001"
                step="any"
                placeholder="0.00"
                value={parcel.weight}
                onChange={(e) => setParcel({ ...parcel, weight: e.target.value })}
              />
            </Field>
            {dimensionKeys.map((k) => (
              <Field key={k} label={k[0].toUpperCase() + k.slice(1) + ' (cm)'}>
                <input
                  className="input"
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder="0"
                  value={parcel[k]}
                  onChange={(e) => setParcel({ ...parcel, [k]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <fieldset className="mt-5">
            <legend className="mb-2 text-sm font-bold">Delivery methods</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['standard', 'express'] as const).map((k) => (
                <label
                  key={k}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-semibold capitalize ${parcel[k] ? 'border-mred-500 bg-peach-50 text-mred-700' : 'bg-white'}`}
                >
                  <input
                    type="checkbox"
                    checked={parcel[k]}
                    onChange={(e) => setParcel({ ...parcel, [k]: e.target.checked })}
                    className="h-4 w-4 accent-mred-600"
                  />
                  {k}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs leading-5 text-gray-500">
              Use the packed parcel measurements. Express requires weight, length, width and height.
            </p>
          </fieldset>
        </Panel>
      )}
      <Panel title="Delivery coverage">
        <p className="text-sm font-semibold">{coverageLabel(coverage)}</p>
        <p className="mt-1 text-xs leading-5 text-gray-500">
          The Marketplace Head sets listing types and delivery areas for your store.
        </p>
      </Panel>
    </>
  )
}
