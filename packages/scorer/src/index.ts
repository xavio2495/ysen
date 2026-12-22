// Reference scorer, the bit-exact twin of programs/ysen/src/math.rs.
// Prices are USD * 1e8. Money is in units of 1e-15 of a seat's entry value.
import { sha256 } from '@noble/hashes/sha2.js'

export type Tier = 5 | 30 | 100

// Calibrated constants: change them together with programs/ysen/src/math.rs.
export const V = 1_000_000_000_000_000n
export const TIERS: readonly Tier[] = [5, 30, 100]
/** Mean noise volume per tick. */
export const NOISE = 5_000_000_000_000n
/** Share of the noise volume each tier attracts, in bps. */
export const NOISE_WEIGHT = [10_000n, 2_600n, 900n]
/** Out of 256. */
export const WHALE_ODDS = 4
export const WHALE_MULT = 12n
/** Arbitrage volume per unit of log price gap. */
export const SNIPER = 800_000_000_000_000_000n
/** Passive liquidity besides the seats, in multiples of the benchmark's. */
export const EXT_DEPTH = 4_000n
export const REBALANCE_BPS = 1n

export type Strategy = { loBps: number; hiBps: number; tier: Tier }
export const HOUSE: readonly (Strategy & { name: string })[] = [
  { name: 'Tight Tina', loBps: -8, hiBps: 8, tier: 5 },
  { name: 'Wide Walt', loBps: -40, hiBps: 40, tier: 30 },
  { name: 'Sniper Tax', loBps: -12, hiBps: 12, tier: 100 },
]

const PRICE = 100_000_000n
const BPS = 10_000n

const abs = (x: bigint) => (x < 0n ? -x : x)
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b
const clamp = (p: bigint, lo: bigint, hi: bigint) => (p < lo ? lo : p > hi ? hi : p)

function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = BigInt(Math.floor(Math.sqrt(Number(n))))
  x = (x + n / x) >> 1n
  while (x * x > n) x--
  while ((x + 1n) * (x + 1n) <= n) x++
  return x
}

/** Square root of a price, Q32. */
export const sq = (p: bigint) => isqrt((p << 64n) / PRICE)

export const range = (p0: bigint, loBps: number, hiBps: number): [bigint, bigint] => [
  (p0 * BigInt(10_000 + loBps)) / BPS,
  (p0 * BigInt(10_000 + hiBps)) / BPS,
]

/** Liquidity that V buys at price p in [lo, hi]. */
export function liq(p: bigint, lo: bigint, hi: bigint): bigint {
  const sc = sq(clamp(p, lo, hi))
  const sl = sq(lo)
  const sh = sq(hi)
  const pq = (p << 32n) / PRICE
  return (V << 32n) / (((pq * (sh - sc)) << 32n) / (sc * sh) + (sc - sl))
}

/** Liquidity of the passive full-range benchmark. */
export const benchLiq = (p: bigint) => (V << 32n) / (2n * sq(p))

/** Log distance between two prices, Q48. */
const gap = (a: bigint, b: bigint) => (abs(a - b) << 49n) / (a + b)

/** Loss-versus-rebalancing of one tick, rounded up: L * sqrt(P) * r^2 / 4. No bounds = benchmark. */
export function lvr(l: bigint, prev: bigint, cur: bigint, bounds?: readonly [bigint, bigint]): bigint {
  const a = bounds ? clamp(prev, ...bounds) : prev
  const b = bounds ? clamp(cur, ...bounds) : cur
  const r = gap(a, b)
  const r2 = (r * r) >> 32n
  return ceilDiv(((l * sq(b)) >> 32n) * r2, 1n << 66n)
}

function base(l: bigint, lo: bigint, hi: bigint, p: bigint): bigint {
  const sc = sq(clamp(p, lo, hi))
  const sh = sq(hi)
  return ((l * (sh - sc)) << 32n) / (sc * sh)
}

/** Cost of trading from one position into another at price p, rounded up. */
export function rebalanceCost(
  lOld: bigint, lo: bigint, hi: bigint,
  lNew: bigint, lo2: bigint, hi2: bigint,
  p: bigint,
): bigint {
  const traded = (abs(base(lNew, lo2, hi2, p) - base(lOld, lo, hi, p)) * p) / PRICE
  return ceilDiv(traded * REBALANCE_BPS, BPS)
}

export type Flow = { fee: bigint[]; tierRef: bigint[]; whale: boolean; sniped: boolean[] }

/** Order flow of tick t >= 1. Returns the moved `tierRef` instead of mutating it. */
export function flow(seed: Uint8Array, tick: number, cur: bigint, tierRef: readonly bigint[]): Flow {
  const msg = new Uint8Array(44)
  const view = new DataView(msg.buffer)
  msg.set(seed)
  view.setUint32(32, tick, true)
  view.setBigUint64(36, cur, true)
  const h = sha256(msg)
  const u = BigInt(new DataView(h.buffer, h.byteOffset).getUint32(0, true))
  const whale = h[4] < WHALE_ODDS
  const noise = (NOISE / 2n + ((NOISE * u) >> 32n)) * (whale ? WHALE_MULT : 1n)
  const out: Flow = { fee: [], tierRef: [...tierRef], whale, sniped: [] }
  TIERS.forEach((tier, i) => {
    let vol = (noise * NOISE_WEIGHT[i]) / BPS
    const g = gap(cur, tierRef[i])
    const sniped = g > (BigInt(tier) << 48n) / BPS
    if (sniped) {
      vol += (SNIPER * g) >> 48n
      out.tierRef[i] = cur
    }
    out.sniped.push(sniped)
    out.fee.push((vol * BigInt(tier)) / BPS)
  })
  return out
}

/** A position's part of its tier's fee. */
export const share = (fee: bigint, l: bigint, depth: bigint) => (fee * l) / depth

export type Seat = {
  tier: Tier
  lo: bigint
  hi: bigint
  liquidity: bigint
  fees: bigint
  lvr: bigint
  cost: bigint
  score: bigint
  rebalanceTick: number
}
export type Round = {
  seed: Uint8Array
  /** path[0] is the entry price. */
  path: bigint[]
  benchLiquidity: bigint
  benchFees: bigint
  benchLvr: bigint
  tierRef: bigint[]
  seats: Seat[]
}

export function newRound(p0: bigint, seed: Uint8Array, seats: readonly Strategy[]): Round {
  return {
    seed,
    path: [p0],
    benchLiquidity: benchLiq(p0),
    benchFees: 0n,
    benchLvr: 0n,
    tierRef: [p0, p0, p0],
    seats: seats.map(({ loBps, hiBps, tier }) => {
      const [lo, hi] = range(p0, loBps, hiBps)
      return { tier, lo, hi, liquidity: liq(p0, lo, hi), fees: 0n, lvr: 0n, cost: 0n, score: 0n, rebalanceTick: 0 }
    }),
  }
}

/** Scores the next tick at price `cur`. Mutates the round and returns the tick's flow. */
export function step(round: Round, cur: bigint): Flow {
  const { path, seats } = round
  const prev = path[path.length - 1]
  const f = flow(round.seed, path.length, cur, round.tierRef)
  round.tierRef = f.tierRef
  const active = seats.map((s) => s.lo <= cur && cur <= s.hi)
  const depth = seats.reduce(
    (sum, s, i) => (active[i] ? sum + s.liquidity : sum),
    (1n + EXT_DEPTH) * round.benchLiquidity,
  )
  round.benchLvr += lvr(round.benchLiquidity, prev, cur)
  round.benchFees += share(f.fee[1], round.benchLiquidity, depth)
  seats.forEach((s, i) => {
    s.lvr += lvr(s.liquidity, prev, cur, [s.lo, s.hi])
    if (active[i]) s.fees += share(f.fee[TIERS.indexOf(s.tier)], s.liquidity, depth)
    s.score = s.fees - s.lvr - s.cost - (round.benchFees - round.benchLvr)
  })
  path.push(cur)
  return f
}

/** Moves a seat to a range around the last price. The next tick scores the new range. */
export function rebalance(round: Round, seat: number, loBps: number, hiBps: number): void {
  const s = round.seats[seat]
  if (s.rebalanceTick) throw new Error('seat already rebalanced')
  const p = round.path[round.path.length - 1]
  const [lo, hi] = range(p, loBps, hiBps)
  const liquidity = liq(p, lo, hi)
  s.cost += rebalanceCost(s.liquidity, s.lo, s.hi, liquidity, lo, hi, p)
  Object.assign(s, { lo, hi, liquidity, rebalanceTick: round.path.length })
}

/** Highest score; a tie goes to the lower seat. */
export const winner = (round: Round) =>
  round.seats.reduce((best, s, i) => (s.score > round.seats[best].score ? i : best), 0)

export type Rebalance = { tick: number; seat: number; loBps: number; hiBps: number }

/** Plays a whole round. A rebalance applies just before its tick is scored. */
export function simulate(
  path: readonly bigint[],
  seed: Uint8Array,
  seats: readonly Strategy[],
  rebalances: readonly Rebalance[] = [],
): Round {
  const round = newRound(path[0], seed, seats)
  for (let t = 1; t < path.length; t++) {
    for (const r of rebalances) if (r.tick === t) rebalance(round, r.seat, r.loBps, r.hiBps)
    step(round, path[t])
  }
  return round
}
