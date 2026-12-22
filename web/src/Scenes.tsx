import Link from 'next/link'
import { Solid } from './Solid.tsx'
import { STAR } from './Star.tsx'

const HOUSE = [
  { shape: 'cylinder', colour: '#a58bff', name: 'Wide Walt', plan: 'Wide range, 0.30% fee' },
  { shape: 'cone', colour: '#5b9bff', name: 'Tight Tina', plan: 'Tight range, 0.05% fee' },
  { shape: 'cube', colour: '#f08bf5', name: 'Sniper Tax', plan: 'Narrow range, 1.00% fee' },
] as const

// Widths of the drifting blocks, in rows as on an editing timeline.
const ROWS = [[22, 9, 34, 14, 26, 11, 30], [12, 30, 8, 24, 38, 10, 18], [28, 16, 20, 36, 9, 24, 14]]

/** The home page below the beam: one picture and a few words per screen, moved by the scroll. */
export const Scenes = () => (
  <>
    <section className="act house">
      <h2>Beat the house</h2>
      <ul>
        {HOUSE.map((h) => <li key={h.name}><Solid who={h} /><strong>{h.name}</strong><span>{h.plan}</span></li>)}
      </ul>
    </section>

    <section className="act minute">
      <div className="blocks" aria-hidden="true">
        {ROWS.map((row, i) => <div key={i}>{row.map((w, j) => <i key={j} style={{ width: `${w}vw` }} />)}</div>)}
      </div>
      <div className="clock"><span>60s</span></div>
      <div>
        <h2>One minute, 150 prices</h2>
        <p>Every one is scored on chain.</p>
      </div>
    </section>

    <section className="finale">
      <div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4" /></filter></defs>
          {[['#b63be0', 4.2], ['#1f3df0', 3.1], ['#d95be8', 1.9], ['#2a55ff', 1.45], ['#8a4bf0', 0.7], ['#fff', 0.24]].map(([fill, size]) => (
            <path key={fill} d={STAR} fill={fill as string} filter="url(#glow)" transform={`translate(50 50) scale(${size}) translate(-50 -50)`} />
          ))}
        </svg>
        <h2>Win the Crown</h2>
        <Link className="button primary" href="/play">Play now</Link>
      </div>
    </section>
  </>
)
