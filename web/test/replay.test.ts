import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { HOUSE, newRound, rebalance, step, type Strategy } from '@ysen/scorer'
import type { Arena, Seat } from '../src/arena.ts'
import { compare, ranking, replay } from '../src/replay.ts'

const crash = JSON.parse(readFileSync(new URL('../../packages/scorer/scenarios/crash.json', import.meta.url), 'utf8'))
const prices: bigint[] = crash.prices.slice(0, 150).map(BigInt)
const players: Strategy[] = [{ loBps: -10, hiBps: 30, tier: 5 }, ...HOUSE]
const MOVE_AT = 40

/** Plays the round step by step and keeps the account-shaped state after every tick. */
function play() {
  const round = newRound(prices[0], new Uint8Array(32).fill(7), players)
  let before = {}
  const state = () => ({
    seed: round.seed, path: [...round.path], tickCount: round.path.length, benchFees: round.benchFees, benchLvr: round.benchLvr,
    tierRef: round.tierRef, seats: round.seats.map((s, i) => ({ ...s, ...(i ? {} : before) }) as Seat),
  }) as Arena
  const states: Arena[] = []
  for (const p of prices.slice(1)) {
    if (round.path.length === MOVE_AT) {
      const { lo, hi, liquidity } = round.seats[0]
      rebalance(round, 0, -10, 30)
      before = { prevLo: lo, prevHi: hi, prevLiquidity: liquidity }
      states.push(state()) // charged, but the next tick is not scored yet
    }
    step(round, p)
    states.push(state())
  }
  return states
}

test('a finished round recomputes every state seen on the way, across a rebalance', () => {
  const states = play()
  const r = replay(states.at(-1)!)
  assert.ok(r.costs[0] > 0n)
  for (const s of states)
    for (const c of compare(s, r)) assert.equal(c.recomputed, c.account, `${c.label} at ${s.tickCount} prices`)
})

test('a round stopped right after a rebalance recomputes too', () => {
  const s = play()[MOVE_AT - 1]
  assert.equal(s.seats[0].rebalanceTick, s.tickCount)
  for (const c of compare(s, replay(s))) assert.equal(c.recomputed, c.account, c.label)
})

test('a changed total is reported', () => {
  const s = play().at(-1)!
  s.seats[2].fees += 1n
  assert.deepEqual(compare(s, replay(s)).filter((c) => c.account !== c.recomputed).map((c) => c.label), ['Seat 3 fees'])
})

test('ranking puts the lower seat first on a tie', () =>
  assert.deepEqual(ranking([{ score: 1n }, { score: 3n }, { score: 3n }] as Seat[]), [1, 2, 0]))
