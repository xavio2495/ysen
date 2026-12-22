import Link from 'next/link'
import { Beam } from '../browser.tsx'

export default function Landing() {
  return (
    <main className="landing" data-live="true">
      <h1><span>Be the</span> <span>market maker.</span></h1>
      <Beam />
      <div className="go">
        <Link className="button primary" href="/play">Play now</Link>
        <Link href="/how-it-works">See how it works</Link>
      </div>
    </main>
  )
}
