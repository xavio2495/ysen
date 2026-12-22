import type { Metadata } from 'next'
import Link from 'next/link'
import { BeamArt } from '../../BeamArt.tsx'
import { RangeLesson } from '../../RangeLesson.tsx'

export const metadata: Metadata = { title: 'How it works' }

const SCENES = [
  { width: 22, bps: 4, title: 'In your light, you earn' },
  { width: 14, bps: 27, title: 'Outside, you don’t' },
  { width: 34, bps: 20, title: 'Every move costs' },
]

export default function Page() {
  return (
    <main className="bento lessons">
      <h1>Keep SOL in your light</h1>
      {SCENES.map((s) => (
        <section className="tile scene" key={s.title}>
          <BeamArt width={s.width} bps={s.bps} crop label="" />
          <h2>{s.title}</h2>
        </section>
      ))}
      <section className="tile wide" aria-label="Narrow earns more, and loses more"><RangeLesson /></section>
      <section className="tile sum">
        <p className="gain">Fees</p>
        <p className="cost"><span aria-label="minus">−</span> Losses</p>
        <p className="net"><span aria-label="equals">=</span> Score</p>
        <Link className="button primary" href="/play">Play a round</Link>
      </section>
    </main>
  )
}
