// Writes golden.json, which the Rust unit test replays.
// The Rust side reads only the integers, in document order: keep digits out of keys and names.
import { readFileSync, writeFileSync } from 'node:fs'
import * as s from '../src/index.ts'

const seats: s.Strategy[] = [
  ...s.HOUSE,
  { loBps: -2000, hiBps: 3000, tier: 30 },
  { loBps: 5, hiBps: 60, tier: 5 },
  { loBps: -5000, hiBps: 5000, tier: 100 },
]
const crash: bigint[] = JSON.parse(
  readFileSync(new URL('../scenarios/crash.json', import.meta.url), 'utf8'),
).prices.map(BigInt)

/** Small integer random walk around $57. */
function walk(ticks: number, stepSize: bigint, drift = 0n): bigint[] {
  let x = 12345n
  let p = 5_712_345_678n
  return Array.from({ length: ticks }, () => {
    x = (x * 1103515245n + 12345n) & 0x7fffffffn
    p += ((x >> 8n) % (2n * stepSize + 1n)) - stepSize + drift
    return p
  })
}

const calmPath = walk(60, 700_000n)
const exitPath = walk(60, 700_000n, 400_000n)
const seedOf = (n: number) => new Uint8Array(32).fill(n)
const whales = (seed: Uint8Array) =>
  calmPath.slice(1).filter((p, i) => s.flow(seed, i + 1, p, [p, p, p]).whale).length
const whaleSeed = seedOf(Array.from({ length: 256 }, (_, n) => n).find((n) => whales(seedOf(n)) >= 3)!)
const quietSeed = seedOf(Array.from({ length: 256 }, (_, n) => n).find((n) => whales(seedOf(n)) === 0)!)

const rounds: { name: string; path: bigint[]; seed: Uint8Array; moves: s.Rebalance[] }[] = [
  { name: 'calm', path: calmPath, seed: quietSeed, moves: [] },
  { name: 'violent', path: crash, seed: seedOf(7), moves: [] },
  { name: 'range exit', path: exitPath, seed: seedOf(9), moves: [] },
  { name: 'whale', path: calmPath, seed: whaleSeed, moves: [] },
  {
    name: 'rebalance',
    path: exitPath,
    seed: seedOf(11),
    moves: [
      { tick: 30, seat: 0, loBps: -20, hiBps: 5 },
      { tick: 31, seat: 3, loBps: -10, hiBps: 40 },
      { tick: 59, seat: 4, loBps: 10, hiBps: 30 },
    ],
  },
]

export function golden(): string {
  const out = {
    constants: [
      s.V, s.NOISE, ...s.NOISE_WEIGHT, s.WHALE_ODDS, s.WHALE_MULT, s.SNIPER, s.EXT_DEPTH, s.REBALANCE_BPS,
      ...s.TIERS, ...s.HOUSE.flatMap((h) => [h.loBps, h.hiBps, h.tier]),
    ],
    rounds: rounds.map(({ name, path, seed, moves }) => {
      const round = s.newRound(path[0], seed, seats)
      const header = {
        name,
        seed: [...seed],
        seats: [seats.length, ...seats.flatMap((x) => [x.loBps, x.hiBps, x.tier])],
        rebalances: [moves.length, ...moves.flatMap((m) => [m.tick, m.seat, m.loBps, m.hiBps])],
        path: [path.length, ...path],
      }
      // Per tick: three tier fees, bench fees, bench lvr, then fees, lvr, cost, score of each seat.
      const ticks = path.slice(1).map((cur, i) => {
        for (const m of moves) if (m.tick === i + 1) s.rebalance(round, m.seat, m.loBps, m.hiBps)
        const { fee } = s.step(round, cur)
        return [...fee, round.benchFees, round.benchLvr, ...round.seats.flatMap((x) => [x.fees, x.lvr, x.cost, x.score])]
      })
      return { ...header, ticks }
    }),
  }
  return JSON.stringify(out, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) + '\n'
}

if (import.meta.main) writeFileSync(new URL('../golden.json', import.meta.url), golden())
