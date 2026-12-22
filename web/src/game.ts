import type { Strategy } from '@ysen/scorer'
import type { Scenario } from './arena.ts'
import type { Feed } from './feed.ts'

export type Crown = { address: string; url: string; minted: boolean }

/** What the screens need, whether the round runs on the rollup or in this browser. */
export type Game = {
  feed: Feed
  /** This browser's key, base58. */
  me: string
  scenarios: Scenario[]
  /** Label of the action in flight. */
  busy?: string
  error?: string
  crown?: Crown
  join(range: Strategy): void
  start(scenario: number): void
  rebalance(loBps: number, hiBps: number): void
  settle(): void
  next(): void
}
