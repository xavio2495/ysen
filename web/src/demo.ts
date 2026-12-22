// Plays a round in the browser with the reference scorer. No account or transaction is involved.
import { useCallback, useEffect, useRef, useState } from 'react'
import { HOUSE, newRound, rebalance, type Round, step, type Strategy, winner } from '@ysen/scorer'
import chop from '@ysen/scorer/scenarios/chop.json'
import crash from '@ysen/scorer/scenarios/crash.json'
import squeeze from '@ysen/scorer/scenarios/squeeze.json'
import { type Arena, FINISHED, HOUSE_SEAT, LIVE, LOBBY, MAX_SEATS, PLAYER, type Scenario, type Seat, STARTING } from './arena.ts'
import { useFeed } from './feed.ts'
import type { Game } from './game.ts'

const TICK_MS = 400
const TICKS = 150
const ME = 'You'
const NOBODY = ''

export const recordings: Scenario[] = [chop, crash, squeeze].map((s, i) => ({
  id: i + 1, name: s.name, recordedAt: s.recordedAt, prices: s.prices.map(BigInt),
}))

const lobby = (round: bigint, history: Arena['history']): Arena => ({
  id: 0n, round, authority: NOBODY, mint: NOBODY, entry: 0n, priceSource: NOBODY, crank: NOBODY,
  seed: new Uint8Array(32), startSlot: 0n, requestedAt: 0n, entryPrice: 0n, lastPrice: 0n,
  benchLiquidity: 0n, benchFees: 0n, benchLvr: 0n, tierRef: [0n, 0n, 0n], intervalSlots: BigInt(TICK_MS / 10),
  ticksTotal: TICKS, tickCount: 0, status: LOBBY, scenario: 0, seatCount: 0, bump: 0, seats: [], history, path: [],
})

const seatOf = (s: Strategy, kind: number, owner: string): Seat => ({
  owner, session: owner, kind, tier: s.tier, loBps: s.loBps, hiBps: s.hiBps, lo: 0n, hi: 0n, liquidity: 0n,
  prevLo: 0n, prevHi: 0n, prevLiquidity: 0n, fees: 0n, lvr: 0n, cost: 0n, score: 0n, rebalanceTick: 0,
})

export function useDemo(): Game {
  const feed = useFeed(null)
  const [arena, setArena] = useState(() => lobby(1n, []))
  const [snapshots, setSnapshots] = useState<ReadonlyMap<number, Arena>>(new Map())
  const [error, setError] = useState<string>()
  const round = useRef<Round>(undefined)
  const price = useRef<bigint>(undefined)
  price.current = feed.connection === 'live' ? feed.prices.at(-1)?.price : undefined

  /** Copies the scorer's round into the account shape the screens read. */
  const publish = useCallback((status: number) => {
    const r = round.current!
    setArena((a) => {
      const next: Arena = {
        ...a, status, seed: r.seed, path: [...r.path], tickCount: r.path.length, entryPrice: r.path[0],
        lastPrice: r.path[r.path.length - 1], benchLiquidity: r.benchLiquidity, benchFees: r.benchFees, benchLvr: r.benchLvr,
        tierRef: r.tierRef, seats: a.seats.map((s, i) => ({ ...s, ...r.seats[i] })),
      }
      setSnapshots((m) => (m.has(next.tickCount) ? m : new Map(m).set(next.tickCount, { ...next, path: [] })))
      return next
    })
  }, [])

  const running = arena.status === STARTING || arena.status === LIVE
  useEffect(() => {
    if (!running) return
    const recorded = recordings.find((s) => s.id === arena.scenario)?.prices
    const timer = setInterval(() => {
      const r = round.current
      const p = recorded ? recorded[r?.path.length ?? 0] : price.current
      if (p === undefined) return setError('Waiting for the live SOL price. The round continues when it returns.')
      setError(undefined)
      if (r) step(r, p)
      else round.current = newRound(p, crypto.getRandomValues(new Uint8Array(32)), arena.seats.map((s) => ({ loBps: s.loBps, hiBps: s.hiBps, tier: s.tier })))
      const done = round.current!.path.length >= TICKS
      publish(done ? FINISHED : LIVE)
    }, TICK_MS)
    return () => clearInterval(timer)
    // Seats and scenario are fixed once the round is running.
  }, [running, publish])

  const finished = arena.status === FINISHED
  return {
    feed: { ...feed, arena, snapshots },
    me: ME,
    scenarios: recordings,
    error,
    join: (range) => setArena((a) => ({ ...a, seats: [seatOf(range, PLAYER, ME)], seatCount: 1 })),
    start: (scenario) => {
      round.current = undefined
      setSnapshots(new Map())
      setArena((a) => {
        const seats = [...a.seats, ...HOUSE.map((h) => seatOf(h, HOUSE_SEAT, NOBODY))].slice(0, MAX_SEATS)
        return { ...a, scenario, status: STARTING, seats, seatCount: seats.length }
      })
    },
    rebalance: (loBps, hiBps) => {
      const r = round.current
      if (!r || arena.status !== LIVE || r.seats[0].rebalanceTick) return
      const { lo, hi, liquidity } = r.seats[0]
      rebalance(r, 0, loBps, hiBps)
      setArena((a) => ({ ...a, seats: a.seats.map((s, i) => (i ? s : { ...s, prevLo: lo, prevHi: hi, prevLiquidity: liquidity })) }))
      publish(LIVE)
    },
    settle: () => {},
    next: () => {
      if (!finished) return
      const best = arena.seats[winner(round.current!)]
      setArena(lobby(arena.round + 1n, [{
        winner: best.owner, round: arena.round, score: best.score, lo: best.lo, hi: best.hi, ticks: arena.tickCount,
        tierBps: best.tier, winnerSeat: 0, winnerKind: best.kind, scenario: arena.scenario, status: FINISHED,
      }, ...arena.history].slice(0, 8)))
    },
  }
}
