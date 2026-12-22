import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candles } from '../src/candles.ts'

test('candles keep every high, low and trade, and open where the last one closed', () => {
  const line = [5, 7, 4, 6, 9].map((y, x) => ({ x, y }))
  const volume = [0, 1, 2, 3, 4].map((size) => ({ size, whale: size === 3 }))
  const [a, b, ...rest] = candles(line, (i) => Math.floor(i / 3), volume)
  assert.deepEqual(rest, [])
  assert.deepEqual(a, { x0: 0, x1: 2, open: 5, close: 4, high: 7, low: 4, size: 3, whale: false })
  assert.deepEqual(b, { x0: 3, x1: 4, open: 4, close: 9, high: 9, low: 4, size: 7, whale: true })
})
