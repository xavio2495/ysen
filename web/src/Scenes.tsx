import Link from 'next/link'
import { Solid } from './Solid.tsx'
import { STAR } from './Star.tsx'

const HOUSE = [
  { shape: 'cylinder', colour: '#8f80ff', name: 'Wide Walt', plan: 'Wide range, 0.30% fee' },
  { shape: 'cone', colour: '#5b48e0', name: 'Tight Tina', plan: 'Tight range, 0.05% fee' },
  { shape: 'cube', colour: '#cfc8ff', name: 'Sniper Tax', plan: 'Narrow range, 1.00% fee' },
] as const

// Widths of the drifting blocks, in rows as on an editing timeline.
const ROWS = [[22, 9, 34, 14, 26, 11, 30], [12, 30, 8, 24, 38, 10, 18], [28, 16, 20, 36, 9, 24, 14]]

const PRICE = 'M0 150L40 138L80 160L120 146L160 168L200 150L240 128L280 108L310 84L350 66L390 74L420 92L450 118L490 146L530 132L570 156L610 142L640 150'

const STEPS = [
  ['Pick a range', 'Narrow pays more. Wide is safer.'],
  ['Earn fees', 'While SOL stays inside it.'],
  ['Watch the losses', 'Every price move costs you a little.'],
  ['Win the Crown', 'Best fees minus losses takes it.'],
]

/** The home page below the beam: one picture and a few words per screen, moved by the scroll. */
export const Scenes = () => (
  <>
    <section className="act story">
      <div>
        <h2>Traders pay you</h2>
        <p>Every swap needs someone quoting the price. For one minute, that someone is you.</p>
      </div>
      <svg viewBox="0 0 640 300" role="img" aria-label="The SOL price moves through your range. It earns fees inside and nothing outside.">
        <clipPath id="band"><rect y="95" width="640" height="110" /></clipPath>
        <rect y="95" width="640" height="110" fill="#a094ff" opacity="0.1" />
        <path d="M0 95H640M0 205H640" stroke="#a094ff" strokeDasharray="3 5" />
        <text x="18" y="84">Your range</text>
        <g className="drawn" fill="none" strokeWidth="3" strokeLinejoin="round">
          <path d={PRICE} stroke="#5d5257" />
          <path d={PRICE} stroke="#2ebd85" clipPath="url(#band)" />
          <g fill="#ffebea" stroke="none">
            <text x="150" y="190">+ fees</text><text x="345" y="54">No fees</text><text x="520" y="120">+ fees</text>
          </g>
        </g>
      </svg>
      <ol>{STEPS.map(([name, text]) => <li key={name}><strong>{name}</strong><span>{text}</span></li>)}</ol>
    </section>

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
          <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter></defs>
          {[['#1a1444', 4.2], ['#0a0809', 3.1], ['#a81c30', 1.9], ['#23080f', 1.45], ['#ee4455', 0.7], ['#fff', 0.24]].map(([fill, size]) => (
            <path key={fill} d={STAR} fill={fill as string} filter="url(#glow)" transform={`translate(50 50) scale(${size}) translate(-50 -50)`} />
          ))}
        </svg>
        <h2>Win the Crown</h2>
        <Link className="button primary" href="/play">Play now</Link>
      </div>
    </section>
  </>
)
