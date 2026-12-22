'use client'
import { liq, lvr, range } from '@ysen/scorer'
import { useState } from 'react'
import { money } from './format.ts'
import { strength } from './replay.ts'

const PRICE = 100_00000000n
const MOVES = [5, 10, 20, 50]

/** The game's own scorer, on a $100 price and a $100,000 position. */
export function RangeLesson() {
  const [width, setWidth] = useState(40)
  const [lo, hi] = range(PRICE, -width, width)
  const l = liq(PRICE, lo, hi)
  return (
    <div className="lesson">
      <label>
        Range: ±{(width / 100).toFixed(2)}%
        <input type="range" min={5} max={200} value={width} onChange={(e) => setWidth(e.target.valueAsNumber)} />
      </label>
      <p>
        Inside this range your money earns <strong>{strength(PRICE, lo, hi).toLocaleString('en', { maximumFractionDigits: 0 })} times</strong> the
        fees of the same money spread over every price.
      </p>
      <table>
        <caption>What one price move costs a $100,000 position</caption>
        <thead><tr><th>SOL moves up by</th>{MOVES.map((m) => <th key={m}>{(m / 100).toFixed(2)}%</th>)}</tr></thead>
        <tbody><tr><th>Arbitrage loss</th>{MOVES.map((m) => <td key={m}>{money(lvr(l, PRICE, (PRICE * BigInt(10_000 + m)) / 10_000n, [lo, hi]))}</td>)}</tr></tbody>
      </table>
    </div>
  )
}
