import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { golden } from '../scripts/golden.ts'
import * as s from '../src/index.ts'

const P0 = 57_00000000n
const seed = new Uint8Array(32).fill(3)
const close = (got: number, want: number, rel: number) =>
  assert.ok(Math.abs(got / want - 1) < rel, `${got} vs ${want}`)
/** Seed for which `flow` of tick 1 at `cur` does, or does not, bring a whale. */
const seedWith = (whale: boolean, cur: bigint) => {
  for (let n = 0; ; n++) {
    const sd = new Uint8Array(32)
    new DataView(sd.buffer).setUint32(0, n)
    if (s.flow(sd, 1, cur, [cur, cur, cur]).whale === whale) return sd
  }
}

test('sq is the floored root', () => {
  for (const p of [1n, 99_999_999n, P0, 123_456_78901234n]) {
    const n = (p << 64n) / 100_000_000n
    const r = s.sq(p)
    assert.ok(r * r <= n && (r + 1n) * (r + 1n) > n)
  }
  assert.equal(s.sq(4_00000000n), 2n << 32n)
})

test('LVR in range equals L * sqrt(P) * r^2 / 4', () => {
  const [lo, hi] = s.range(P0, -100, 100)
  const l = s.liq(P0, lo, hi)
  for (const cur of [57_00400000n, 57_05700000n, 56_80000000n]) {
    const r = Math.log(Number(cur) / Number(P0))
    close(Number(s.lvr(l, P0, cur, [lo, hi])), (Number(l) * Math.sqrt(Number(cur) / 1e8) * r * r) / 4, 1e-4)
  }
})

test('benchmark LVR is V * r^2 / 8', () => {
  const r = Math.log(58 / 57)
  close(Number(s.lvr(s.benchLiq(P0), P0, 58_00000000n)), (1e15 * r * r * Math.sqrt(58 / 57)) / 8, 1e-3)
})

test('LVR is zero outside the range and capped at its edge', () => {
  const b = s.range(P0, -10, 10)
  const l = s.liq(P0, ...b)
  assert.equal(s.lvr(l, 60_00000000n, 61_00000000n, b), 0n)
  assert.equal(s.lvr(l, P0, 61_00000000n, b), s.lvr(l, P0, b[1], b))
})

test('a position is worth V when it opens, in or out of range', () => {
  for (const [lo, hi] of [[-10, 10], [-5000, 5000], [20, 80], [-80, -20]]) {
    const [a, b] = s.range(P0, lo, hi).map((x) => Number(x) / 1e8)
    const p = 57
    const c = Math.min(Math.max(p, a), b)
    const l = Number(s.liq(P0, ...s.range(P0, lo, hi)))
    close(l * (p * (1 / Math.sqrt(c) - 1 / Math.sqrt(b)) + Math.sqrt(c) - Math.sqrt(a)), 1e15, 1e-6)
  }
})

test('snipers trade only past the tier and then reset its reference', () => {
  const cur = (P0 * 10_010n) / 10_000n
  const f = s.flow(seed, 1, cur, [P0, P0, P0])
  assert.deepEqual(f.sniped, [true, false, false])
  assert.deepEqual(f.tierRef, [cur, P0, P0])
})

test('a whale multiplies the noise and depends on the price', () => {
  const quiet = s.flow(seedWith(false, P0), 1, P0, [P0, P0, P0]).fee[0]
  const whale = s.flow(seedWith(true, P0), 1, P0, [P0, P0, P0]).fee[0]
  assert.ok(whale >= quiet * 4n - 4n)
  assert.notDeepEqual(s.flow(seed, 1, P0, [P0, P0, P0]).fee, s.flow(seed, 1, P0 + 1n, [P0, P0, P0]).fee)
})

test('an out-of-range seat earns nothing and never more than its tier pays', () => {
  const r = s.newRound(P0, seed, [{ loBps: 20, hiBps: 40, tier: 5 }, ...s.HOUSE])
  const f = s.step(r, P0 + 100_000n)
  assert.equal(r.seats[0].fees, 0n)
  assert.ok(r.seats[1].fees > 0n && r.seats[1].fees < f.fee[0])
})

test('rebalancing costs half the position when leaving a one-sided range, once per seat', () => {
  const up = (P0 * 10_020n) / 10_000n
  const r = s.newRound(P0, seed, [{ loBps: -10, hiBps: 10, tier: 5 }])
  s.step(r, up)
  s.rebalance(r, 0, -10, 10)
  close(Number(r.seats[0].cost), (1e15 / 2) * (Number(s.REBALANCE_BPS) / 1e4), 0.01)
  assert.equal(r.seats[0].rebalanceTick, 2)
  assert.throws(() => s.rebalance(r, 0, -10, 10))
})

test('too narrow loses to wide in every violent recorded path', () => {
  for (const f of ['crash', 'squeeze', 'chop']) {
    const sc = JSON.parse(readFileSync(new URL(`../scenarios/${f}.json`, import.meta.url), 'utf8'))
    assert.equal(sc.prices.length, 450)
    const r = s.simulate(sc.prices.map(BigInt), seed, [
      { loBps: -8, hiBps: 8, tier: 30 },
      { loBps: -400, hiBps: 400, tier: 30 },
    ])
    assert.equal(s.winner(r), 1, f)
  }
})

test('ties go to the lower seat', () => {
  assert.equal(s.winner(s.simulate([P0, P0 + 1n], seed, [s.HOUSE[0], s.HOUSE[0]])), 0)
})

test('golden.json is current', () => {
  assert.equal(readFileSync(new URL('../golden.json', import.meta.url), 'utf8'), golden())
})
