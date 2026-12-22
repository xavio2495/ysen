// Decodes the program's zero-copy accounts. Field order mirrors programs/ysen/src/state.rs.
import type { Seat as ScoredSeat, Tier } from '@ysen/scorer'
import { PublicKey } from '@solana/web3.js'

export const MAX_SEATS = 6
export const MAX_TICKS = 450
export const HISTORY = 8
export const LOBBY = 0, STARTING = 1, LIVE = 2, FINISHED = 3, VOID = 4
export const EMPTY = 0, PLAYER = 1, HOUSE_SEAT = 2

export type Seat = ScoredSeat & {
  owner: string
  session: string
  prevLo: bigint
  prevHi: bigint
  prevLiquidity: bigint
  loBps: number
  hiBps: number
  kind: number
}

export type RoundResult = {
  winner: string
  round: bigint
  score: bigint
  lo: bigint
  hi: bigint
  ticks: number
  tierBps: number
  winnerSeat: number
  winnerKind: number
  scenario: number
  status: number
}

export type Arena = {
  id: bigint
  round: bigint
  authority: string
  mint: string
  entry: bigint
  priceSource: string
  crank: string
  seed: Uint8Array
  startSlot: bigint
  requestedAt: bigint
  entryPrice: bigint
  lastPrice: bigint
  benchLiquidity: bigint
  benchFees: bigint
  benchLvr: bigint
  tierRef: bigint[]
  intervalSlots: bigint
  ticksTotal: number
  tickCount: number
  status: number
  scenario: number
  seatCount: number
  bump: number
  /** Taken seats only, in account order. */
  seats: Seat[]
  history: RoundResult[]
  /** The first `tickCount` prices; path[0] is the entry price. */
  path: bigint[]
}

export type Scenario = { id: number; name: string; recordedAt: number; prices: bigint[] }

const DISCRIMINATOR = 8
export const ARENA_SIZE = 5424

function reader(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let at = DISCRIMINATOR
  const take = (n: number) => (at += n) - n
  return {
    u8: () => view.getUint8(take(1)),
    u16: () => view.getUint16(take(2), true),
    i16: () => view.getInt16(take(2), true),
    u64: () => view.getBigUint64(take(8), true),
    i64: () => view.getBigInt64(take(8), true),
    key: () => new PublicKey(data.subarray(take(32), at)).toBase58(),
    bytes: (n: number) => data.slice(take(n), at),
    many: <T>(n: number, f: () => T) => Array.from({ length: n }, f),
  }
}

export function decodeArena(data: Uint8Array): Arena {
  if (data.length < ARENA_SIZE) throw new Error(`Arena account is ${data.length} bytes, expected ${ARENA_SIZE}`)
  const r = reader(data)
  const head = {
    id: r.u64(),
    round: r.u64(),
    authority: r.key(),
    mint: r.key(),
    entry: r.u64(),
    priceSource: r.key(),
    crank: r.key(),
    seed: r.bytes(32),
    startSlot: r.u64(),
    requestedAt: r.i64(),
    entryPrice: r.u64(),
    lastPrice: r.u64(),
    benchLiquidity: r.u64(),
    benchFees: r.i64(),
    benchLvr: r.i64(),
    tierRef: r.many(3, r.u64),
    intervalSlots: r.u64(),
    ticksTotal: r.u16(),
    tickCount: r.u16(),
    status: r.u8(),
    scenario: r.u8(),
    seatCount: r.u8(),
    bump: r.u8(),
  }
  const seats = r.many(MAX_SEATS, (): Seat => {
    const seat = {
      owner: r.key(),
      session: r.key(),
      lo: r.u64(),
      hi: r.u64(),
      liquidity: r.u64(),
      prevLo: r.u64(),
      prevHi: r.u64(),
      prevLiquidity: r.u64(),
      fees: r.i64(),
      lvr: r.i64(),
      cost: r.i64(),
      score: r.i64(),
      loBps: r.i16(),
      hiBps: r.i16(),
      tier: r.u16() as Tier,
      rebalanceTick: r.u16(),
      kind: r.u8(),
    }
    r.bytes(7)
    return seat
  })
  const history = r.many(HISTORY, (): RoundResult => ({
    winner: r.key(),
    round: r.u64(),
    score: r.i64(),
    lo: r.u64(),
    hi: r.u64(),
    ticks: r.u16(),
    tierBps: r.u16(),
    winnerSeat: r.u8(),
    winnerKind: r.u8(),
    scenario: r.u8(),
    status: r.u8(),
  }))
  return { ...head, seats: seats.slice(0, head.seatCount), history, path: r.many(head.tickCount, r.u64) }
}

export function decodeScenario(data: Uint8Array): Scenario {
  const r = reader(data)
  r.key()
  const len = r.u16()
  const id = r.u8()
  r.bytes(5)
  const recordedAt = Number(r.i64())
  const name = new TextDecoder().decode(r.bytes(32)).replace(/\0+$/, '')
  return { id, name, recordedAt, prices: r.many(len, r.u64) }
}

/** SOL/USD feed on the rollup: price at byte 73, publish time in seconds at byte 93. */
export function decodeOracle(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  return { price: view.getBigInt64(73, true), publishedAt: Number(view.getBigInt64(93, true)) }
}
