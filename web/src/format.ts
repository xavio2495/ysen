import { type Seat } from './arena.ts'
import { houseName } from './replay.ts'

/** Scores are fractions of the entry value; people read them better as dollars on a $100,000 position. */
export const NOTIONAL = '$100,000'
export const dollars = (v: bigint) => Number(v) / 1e10
export const money = (v: bigint, sign = false) => {
  const n = dollars(v)
  const size = Math.abs(n)
  const mark = n < 0 ? '−' : sign && n > 0 ? '+' : ''
  return mark + (n && size < 0.01 ? 'under $0.01' : `$${size.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
}
export const usd = (p: number | bigint) =>
  `$${(typeof p === 'bigint' ? Number(p) / 1e8 : p).toFixed(3)}`
export const percent = (bps: number) => `${bps < 0 ? '−' : '+'}${(Math.abs(bps) / 100).toFixed(2)}%`
export const TIER_NAME = { 5: '0.05%', 30: '0.30%', 100: '1.00%' } as const

const JACKETS = ['#ff8fc4', '#b7e36a', '#ff9f5a', '#ff7566', '#74bcff', '#c7a5ff']
const HOUSE_CODE: Record<number, string> = { 5: 'TNA', 30: 'WLT', 100: 'TAX' }

export type Trader = { name: string; code: string; colour: string; mine: boolean }
export function trader(seat: Seat, index: number, me: string): Trader {
  const mine = seat.owner === me
  const house = houseName(seat)
  return {
    mine,
    name: mine ? 'You' : (house ?? `Guest ${seat.owner.slice(0, 4)}`),
    code: mine ? 'YOU' : house ? HOUSE_CODE[seat.tier] : seat.owner.slice(0, 3).toUpperCase(),
    colour: mine ? '#ffc83d' : JACKETS[index],
  }
}
