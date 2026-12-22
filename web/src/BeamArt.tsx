import { useId } from 'react'
import { STAR } from './Star.tsx'

const MID = 600
const TOP = 70
const FLOOR = 520
/** Drawing units per bp, the same for the light and the ball, so the picture is to scale. */
const UNIT = 7
const EDGE = 560

/** The light is a range, `width` bps to each side; the ball is a price, `bps` from its middle. */
export function BeamArt({ width, bps, label, crop }: { width: number; bps: number; label: string; crop?: boolean }) {
  const id = useId()
  const url = (name: string) => `url(#${id}${name})`
  const r = width * UNIT
  return (
    <svg className="beam-art" viewBox={crop ? '330 20 540 540' : '0 0 1200 572'} role="img" aria-label={label} data-in={Math.abs(bps) <= width}>
      <defs>
        <linearGradient id={`${id}cone`} x2="0" y2="1">
          <stop stopColor="#fff4f2" /><stop offset="0.12" stopColor="#ff9a9a" stopOpacity="0.85" />
          <stop offset="0.5" stopColor="#df083b" stopOpacity="0.45" /><stop offset="1" stopColor="#2a0a30" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={`${id}ray`} x2="0" y2="1"><stop stopColor="#ffcbc9" stopOpacity="0.8" /><stop offset="0.5" stopColor="#fba1a1" stopOpacity="0.3" /><stop offset="1" stopColor="#fba8a7" stopOpacity="0" /></linearGradient>
        <radialGradient id={`${id}pool`}><stop stopColor="#fff" /><stop offset="0.6" stopColor="#ffc7c6" /><stop offset="0.88" stopColor="#f4626a" /><stop offset="1" stopColor="#920925" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}halo`}><stop stopColor="#ffd9d6" stopOpacity="0.6" /><stop offset="1" stopColor="#b02a3a" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}ball`} cx="0.5" cy="0.62" r="0.62"><stop stopColor="#090000" /><stop offset="0.72" stopColor="#1a1014" /><stop offset="0.93" stopColor="#f57478" /><stop offset="1" stopColor="#ffc7c6" /></radialGradient>
        <filter id={`${id}soft`} x="-20%" width="140%"><feGaussianBlur stdDeviation="7" /></filter>
        <filter id={`${id}blur`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      <g className="light">
        <path d={`M${MID} ${TOP}L${MID - r} ${FLOOR}A${r} ${r * 0.13} 0 0 0 ${MID + r} ${FLOOR}Z`} fill={url('cone')} filter={url('soft')} />
        <path className="ray" d={`M${MID} ${TOP}L${MID - r * 0.3} ${FLOOR - 170}L${MID - r * 0.12} ${FLOOR - 170}Z`} fill={url('ray')} filter={url('soft')} />
        <path className="ray" d={`M${MID} ${TOP}L${MID + r * 0.14} ${FLOOR - 150}L${MID + r * 0.34} ${FLOOR - 150}Z`} fill={url('ray')} filter={url('soft')} />
        <ellipse className="pool" cx={MID} cy={FLOOR} rx={r * 1.08} ry={Math.max(9, r * 0.14)} fill={url('pool')} />
      </g>
      <circle className="halo" cx={MID} cy={TOP} r="92" fill={url('halo')} />
      <g className="star"><path d={STAR} fill="#fff" transform={`translate(${MID - 30} ${TOP - 30}) scale(0.6)`} /></g>
      <g className="ball" style={{ transform: `translateX(${MID + Math.max(-EDGE, Math.min(EDGE, bps * UNIT))}px)` }}>
        <g className="roll">
        <ellipse cy={FLOOR + 6} rx="30" ry="6" fill="#000" opacity="0.7" />
        <circle cy={FLOOR - 27} r="32" fill={url('ball')} />
        <ellipse className="shine" cx="-9" cy={FLOOR - 39} rx="8" ry="5" fill="#fff" opacity="0.55" filter={url('blur')} />
        </g>
      </g>
    </svg>
  )
}
