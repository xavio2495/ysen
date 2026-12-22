import Link from 'next/link'
import { Beam } from '../Beam.tsx'
import { Preloader } from '../Preloader.tsx'
import { Scenes } from '../Scenes.tsx'

export default function Landing() {
  return (
    <main>
      <Preloader />
      <div className="landing">
        <h1><span>Be the</span> <span>market maker.</span></h1>
        <Beam />
        <div className="go">
          <Link className="button primary" href="/play">Play now</Link>
          <Link href="/how-it-works">See how it works</Link>
        </div>
      </div>
      <Scenes />
    </main>
  )
}
