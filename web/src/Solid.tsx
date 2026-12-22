import { useId } from 'react'
import type { Trader } from './format.ts'

/** Every trader is a lit solid: players are spheres, each house trader has its own shape. */
export function Solid({ who }: { who: Pick<Trader, 'shape' | 'colour'> }) {
  const id = useId()
  const side = `url(#${id}s)`
  const lit = `url(#${id}l)`
  const dark = `color-mix(in oklab, ${who.colour} 32%, #06020a)`
  return (
    <svg className="solid" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}s`} x2="1" y2="0.4">
          <stop stopColor="#fff" stopOpacity="0.85" />
          <stop offset="0.35" stopColor={who.colour} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <radialGradient id={`${id}l`} cx="0.36" cy="0.3" r="0.8">
          <stop stopColor="#fff" />
          <stop offset="0.3" stopColor={who.colour} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
      </defs>
      {who.shape === 'sphere' && <circle cx="24" cy="24" r="19" fill={lit} />}
      {who.shape === 'cone' && <path d="M25 4L42 36C38 45 11 45 7 36Z" fill={side} />}
      {who.shape === 'cylinder' && <><path d="M8 12V37C8 44 40 44 40 37V12Z" fill={side} /><ellipse cx="24" cy="12" rx="16" ry="6" fill={who.colour} /><ellipse cx="24" cy="12" rx="16" ry="6" fill="#fff" opacity="0.55" /></>}
      {who.shape === 'cube' && <><path d="M24 4L42 14L24 24L6 14Z" fill="#fff" /><path d="M24 4L42 14L24 24L6 14Z" fill={who.colour} opacity="0.45" /><path d="M6 14L24 24V45L6 34Z" fill={who.colour} /><path d="M42 14L24 24V45L42 34Z" fill={dark} /><path d="M42 14L24 24V45L42 34Z" fill={who.colour} opacity="0.35" /></>}
    </svg>
  )
}
