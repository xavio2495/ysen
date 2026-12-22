'use client'
import { liq, lvr, range } from '@ysen/scorer'
import { useState } from 'react'
import { BeamArt } from './BeamArt.tsx'
import { money } from './format.ts'
import { strength } from './replay.ts'

const PRICE = 100_00000000n
const MOVED = 100_05000000n

/** The game's own scorer, on a $100 price and a $100,000 position. */
export function RangeLesson() {
  const [width, setWidth] = useState(20)
  const [lo, hi] = range(PRICE, -width, width)
  return (
    <div className="lesson">
      <BeamArt width={width} bps={0} crop label={`A light ±${(width / 100).toFixed(2)}% wide`} />
      <div>
        <label>
          Range ±{(width / 100).toFixed(2)}%
          <input type="range" min={5} max={35} value={width} onChange={(e) => setWidth(e.target.valueAsNumber)} />
        </label>
        <dl className="readout">
          <div className="gain"><dt>Fee power</dt><dd>{strength(PRICE, lo, hi).toLocaleString('en', { maximumFractionDigits: 0 })}×</dd></div>
          <div className="cost"><dt>Lost when SOL moves 0.05%</dt><dd>{money(lvr(liq(PRICE, lo, hi), PRICE, MOVED, [lo, hi]))}</dd></div>
        </dl>
      </div>
    </div>
  )
}
