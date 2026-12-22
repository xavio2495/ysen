import type { Metadata } from 'next'
import Link from 'next/link'
import { BeamArt } from '../../BeamArt.tsx'
import { RangeLesson } from '../../RangeLesson.tsx'
import { StarWipe } from '../../Star.tsx'

export const metadata: Metadata = { title: 'How it works' }

const SCENES = [
  { width: 22, bps: 4, title: 'In your light, you earn', text: 'Every trade pays you a fee.' },
  { width: 14, bps: 27, title: 'Outside, you don’t', text: 'Move your range once per round.' },
  { width: 34, bps: 20, title: 'Every move costs', text: 'Faster traders take your old price.' },
]

export default function Page() {
  return (
    <main className="article">
      <StarWipe />
      <div className="headline"><h1>Keep SOL in your light.</h1></div>

      <ul className="scenes">
        {SCENES.map((s) => (
          <li key={s.title}>
            <BeamArt width={s.width} bps={s.bps} crop label="" />
            <h2>{s.title}</h2>
            <p>{s.text}</p>
          </li>
        ))}
      </ul>

      <section>
        <h2>Narrow earns more, and loses more</h2>
        <RangeLesson />
      </section>

      <section>
        <h2>Your score</h2>
        <div className="sum">
          <p className="gain" style={{ flexGrow: 5 }}>Fees</p>
          <span aria-label="minus">−</span>
          <p className="cost" style={{ flexGrow: 3 }}>Losses to price moves</p>
          <span aria-label="equals">=</span>
          <p className="net" style={{ flexGrow: 2 }}>Score</p>
        </div>
        <p className="note">Measured against the same money spread over every price. Best score after 60 seconds wins a Crown.</p>
      </section>

      <Link className="button primary" href="/play">Play a round</Link>
    </main>
  )
}
