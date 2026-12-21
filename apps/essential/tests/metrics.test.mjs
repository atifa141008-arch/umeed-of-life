import test from 'node:test'
import assert from 'node:assert/strict'
import { overview, dayKey } from '../metrics.mjs'

const now = '2026-12-20T19:00:00Z'
test('Empty store has zero activity and no inventory', () => {
  const data = overview([], [], 7, now)
  assert.equal(data.series.length, 7)
  assert.equal(data.sales, 0)
  assert.equal(data.stock, 0)
  assert.deepEqual(data.recent, [])
  assert.equal(data.series.at(-1).key, '2026-12-21')
})
test('Count every order by Pakistan placement date, only verified deliveries as settled sales', () => {
  const sale = { created: now, verified: 'ok', status: 'delivered', lines: [{ qty: 2 }], total: 900 }
  const orders = [
    sale,
    { ...sale, verified: null },
    { ...sale, status: 'cancelled' },
    { ...sale, status: 'refunded' },
    { ...sale, created: '2026-12-14T18:59:59Z' },
  ]
  const week = overview(orders, [], 7, now)
  assert.equal(dayKey(now), '2026-12-21')
  assert.equal(week.sales, 900)
  assert.equal(week.units, 2)
  assert.equal(week.settled, 1)
  assert.equal(week.recent.length, 4)
  assert.equal(week.series.at(-1).sales, 900)
  assert.equal(week.series.at(-1).orders, 4)
  assert.equal(overview(orders, [], 30, now).sales, 1800)
})
test('Stock watch counts only published SKUs and shows sold out first', () => {
  const data = overview(
    [],
    [
      { active: false, variants: [{ stock: 4 }] },
      { active: true, variants: [{ stock: 5 }, { stock: 0 }, { stock: 6 }] },
    ],
    7,
    now,
  )
  assert.equal(data.stock, 11)
  assert.deepEqual(
    data.low.map((v) => v.stock),
    [0, 5],
  )
})
