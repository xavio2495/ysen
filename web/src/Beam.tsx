'use client'
import { range } from '@ysen/scorer'
import { useRef, useState } from 'react'
import { BeamArt } from './BeamArt.tsx'
import { LivePrice } from './browser.tsx'
import { usd } from './format.ts'
import type { Live } from './LivePrice.tsx'
import { strength } from './replay.ts'

/** The ball moves with the live SOL price since you last set the light. */
export function Beam() {
  const [{ now, offline }, setLive] = useState<Live>({})
  const [width, setWidth] = useState(20)
  const anchor = useRef<bigint>(undefined)
  anchor.current ??= now
  const bps = now && anchor.current ? (Number(now) / Number(anchor.current) - 1) * 10_000 : 0
  const inside = Math.abs(bps) <= width
  const size = `±${(width / 100).toFixed(2)}%`

  return (
    <div className="beam">
      <LivePrice onChange={setLive} />
      <BeamArt width={width} bps={bps} label={`A light ${size} wide. The SOL price is ${inside ? 'inside' : 'outside'} it.`} />
      <dl className="readout">
        <div><dt>SOL</dt><dd>{now ? usd(now) : offline ? 'Offline' : '…'}</dd></div>
        <div><dt>Your range</dt><dd>{size}</dd></div>
        <div data-in={inside}><dt>Fee power</dt><dd>{!now ? '…' : inside ? `${strength(now, ...range(now, -width, width)).toLocaleString('en', { maximumFractionDigits: 0 })}×` : '0×'}</dd></div>
      </dl>
      <input
        type="range" min={5} max={50} value={width} aria-label="Width of your range" aria-valuetext={size}
        onChange={(e) => { setWidth(e.target.valueAsNumber); anchor.current = now }}
      />
    </div>
  )
}
