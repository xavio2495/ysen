// Recomputes a round from what the account stores: price path, seed and each seat's ranges.
import { benchLiq, EXT_DEPTH, type Flow, HOUSE, liq, newRound, rebalanceCost, step, TIERS } from '@ysen/scorer'
import { type Arena, HOUSE_SEAT, type Seat } from './arena.ts'

export type SeatTick = {
  lo: bigint
  hi: bigint
  liquidity: bigint
  active: boolean
  lvrDelta: bigint
  feeDelta: bigint
  fees: bigint
  lvr: bigint
  score: bigint
}
export type Tick = {
  prev: bigint
  cur: bigint
  flow: Flow
  depth: bigint
  seats: SeatTick[]
  benchFees: bigint
  benchLvr: bigint
  tierRef: bigint[]
}
export type Replay = { ticks: Tick[]; costs: bigint[]; liquidity: bigint[]; benchLiquidity: bigint }

/** `ticks[0]` is a placeholder for the entry price, so `ticks[t]` is tick t. */
export function replay(arena: Arena): Replay {
  const { path, seed, seats } = arena
  const round = newRound(path[0], seed, [])
  round.seats = seats.map((s) => {
    const [lo, hi] = s.rebalanceTick ? [s.prevLo, s.prevHi] : [s.lo, s.hi]
    return { tier: s.tier, lo, hi, liquidity: liq(path[0], lo, hi), fees: 0n, lvr: 0n, cost: 0n, score: 0n, rebalanceTick: 0 }
  })
  const move = (tick: number) =>
    seats.forEach(({ lo, hi, rebalanceTick }, i) => {
      if (!rebalanceTick || rebalanceTick !== tick) return
      const s = round.seats[i]
      const p = path[tick - 1]
      const liquidity = liq(p, lo, hi)
      s.cost = rebalanceCost(s.liquidity, s.lo, s.hi, liquidity, lo, hi, p)
      Object.assign(s, { lo, hi, liquidity, rebalanceTick })
    })
  const ticks: Tick[] = [{
    prev: path[0], cur: path[0], depth: 0n, seats: [], benchFees: 0n, benchLvr: 0n, tierRef: round.tierRef,
    flow: { fee: [0n, 0n, 0n], tierRef: round.tierRef, whale: false, sniped: [] },
  }]
  for (let t = 1; t < path.length; t++) {
    move(t)
    const before = round.seats.map((s) => ({ fees: s.fees, lvr: s.lvr }))
    const cur = path[t]
    const flow = step(round, cur)
    const live = round.seats.map((s) => s.lo <= cur && cur <= s.hi)
    ticks.push({
      prev: path[t - 1],
      cur,
      flow,
      depth: depthOf(round.seats.filter((_, i) => live[i]), round.benchLiquidity),
      benchFees: round.benchFees,
      benchLvr: round.benchLvr,
      tierRef: round.tierRef,
      seats: round.seats.map((s, i) => ({
        lo: s.lo, hi: s.hi, liquidity: s.liquidity, active: live[i],
        lvrDelta: s.lvr - before[i].lvr, feeDelta: s.fees - before[i].fees,
        fees: s.fees, lvr: s.lvr, score: s.score,
      })),
    })
  }
  move(path.length) // a rebalance waiting for the next tick has already been charged
  return {
    ticks,
    costs: round.seats.map((s) => s.cost),
    liquidity: round.seats.map((s) => s.liquidity),
    benchLiquidity: round.benchLiquidity,
  }
}

const depthOf = (active: { liquidity: bigint }[], bench: bigint) =>
  active.reduce((sum, s) => sum + s.liquidity, (1n + EXT_DEPTH) * bench)

export type Check = { label: string; account: bigint; recomputed: bigint }

/** Every running total an account state holds, next to the recomputed one. */
export function compare(state: Arena, r: Replay): Check[] {
  const t = r.ticks[state.tickCount - 1]
  const checks: Check[] = [
    { label: 'Benchmark fees', account: state.benchFees, recomputed: t.benchFees },
    { label: 'Benchmark arbitrage loss', account: state.benchLvr, recomputed: t.benchLvr },
    ...state.tierRef.map((account, i) => ({ label: `Pool ${TIERS[i]} bp reference price`, account, recomputed: t.tierRef[i] })),
  ]
  if (state.tickCount > 1)
    state.seats.forEach((s, i) => {
      const who = `Seat ${i + 1}`
      checks.push(
        { label: `${who} fees`, account: s.fees, recomputed: t.seats[i].fees },
        { label: `${who} arbitrage loss`, account: s.lvr, recomputed: t.seats[i].lvr },
        { label: `${who} rebalance cost`, account: s.cost, recomputed: s.rebalanceTick ? r.costs[i] : 0n },
        { label: `${who} score`, account: s.score, recomputed: t.seats[i].score },
      )
    })
  return checks
}

/** Highest score first; a tie goes to the lower seat. */
export const ranking = (seats: readonly Seat[]) =>
  seats.map((_, i) => i).sort((a, b) => (seats[a].score === seats[b].score ? a - b : seats[a].score > seats[b].score ? -1 : 1))

export const houseName = (s: Seat) =>
  s.kind === HOUSE_SEAT ? (HOUSE.find((h) => h.tier === s.tier)?.name ?? 'House') : undefined

/** How many times a passive full-range position's fee share this range gets while in range. */
export const strength = (p: bigint, lo: bigint, hi: bigint) => Number((liq(p, lo, hi) * 10n) / benchLiq(p)) / 10
