import Link from 'next/link'
import { Beam } from '../Beam.tsx'
import { Preloader } from '../Preloader.tsx'
import { Scenes } from '../Scenes.tsx'

const DUST = [[4, 62, 9], [11, 22, 14], [19, 78, 6], [27, 48, 10], [33, 12, 5], [66, 14, 8], [72, 70, 13], [80, 26, 6], [88, 56, 16], [95, 18, 8], [60, 84, 5], [41, 86, 8]]

export default function Landing() {
  return (
    <main>
      <Preloader />
      <div className="landing">
        <div className="dust" aria-hidden="true">{DUST.map(([x, y, size]) => <i key={x} style={{ left: `${x}%`, top: `${y}%`, '--s': `${size}px` } as React.CSSProperties} />)}</div>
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
