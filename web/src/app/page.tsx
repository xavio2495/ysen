import Link from 'next/link'
import { LiveBoard } from '../browser.tsx'

export default function Landing() {
  return (
    <main className="landing" data-live="true">
      <h1>Be the market maker.</h1>
      <p>Pick a price range on live SOL. Earn fees, dodge arbitrage, beat the house.</p>
      <div className="go">
        <Link className="button primary" href="/play">Play now</Link>
        <Link href="/how-it-works">See how it works</Link>
      </div>
      <div className="live">
        <LiveBoard />
      </div>
      <p className="caption">Live SOL price from the MagicBlock rollup, with the ranges Tight Tina, Wide Walt and Sniper Tax would pick now.</p>
    </main>
  )
}
