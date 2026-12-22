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

const GUESTS = ['#5b48e0', '#7a68ff', '#9d90ff', '#bdb4ff', '#6a58c9', '#8f86c4']
const HOUSE = {
  5: { code: 'Tina', colour: '#6a55ff', shape: 'cone' },
  30: { code: 'Walt', colour: '#a89cff', shape: 'cylinder' },
  100: { code: 'Tax', colour: '#d9d4ff', shape: 'cube' },
} as const
export const YOU = { code: 'You', name: 'You', colour: '#8676ff', shape: 'sphere', mine: true } as const

export type Trader = { name: string; code: string; colour: string; mine: boolean; shape: 'sphere' | 'cone' | 'cylinder' | 'cube' }
export function trader(seat: Seat, index: number, me: string): Trader {
  if (seat.owner === me) return YOU
  const house = houseName(seat)
  if (house) return { mine: false, name: house, ...HOUSE[seat.tier] }
  return { mine: false, name: `Guest ${seat.owner.slice(0, 4)}`, code: seat.owner.slice(0, 4), colour: GUESTS[index], shape: 'sphere' }
}
