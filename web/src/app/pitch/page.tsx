import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { BeamArt } from '../../BeamArt.tsx'
import { Deck } from '../../Deck.tsx'

export const metadata: Metadata = { title: 'Pitch' }

const PARTS = [
  ['Ephemeral Rollup', 'Scores every seat at every price'],
  ['Hydra crank', 'Fires each tick on schedule'],
  ['Price feed', 'Live SOL, read on the rollup'],
  ['VRF', 'Draws the trades, whales included'],
  ['Magic Action', 'Mints the Crown on Solana'],
]

export default function Page() {
  return (
    <main>
      <Deck>
        <section className="slide pair">
          <div><h1>Ysen</h1><p>A one-minute arena where the best liquidity range wins.</p></div>
          <BeamArt width={30} bps={6} crop label="A price inside a lit range" />
        </section>
        <section className="slide">
          <h2>Fees are easy to see. Losses are not.</h2>
          <div className="scale">
            <p className="fee-bar">Fees, on every dashboard</p>
            <p className="loss-bar">Lost to faster traders</p>
          </div>
        </section>
        <section className="slide pair shot">
          <div><h2>Ysen shows both, live</h2><p>Pick a range and a fee. Beat three house traders in 60 seconds.</p></div>
          <Image src="/round-live.jpg" width={1170} height={780} alt="A live round: candles, your range, the timer and the ranking" sizes="(max-width: 760px) 100vw, 60vw" />
        </section>
        <section className="slide">
          <h2>Every price, scored on a rollup</h2>
          <ul className="parts">{PARTS.map(([name, job]) => <li className="tile" key={name}><strong>{name}</strong><span>{job}</span></li>)}</ul>
        </section>
        <section className="slide figures">
          <h2>Anyone can check the score</h2>
          <strong>2,121 of 2,121</strong>
          <p>numbers matched when a browser recomputed its round</p>
          <Link href="/verify">Verify a round</Link>
        </section>
        <section className="slide figures">
          <h2>Live on Solana devnet</h2>
          <div className="counts"><p><strong>11</strong>rounds settled</p><p><strong>8</strong>Crowns minted</p><p><strong>0 SOL</strong>needed to play</p></div>
        </section>
        <section className="slide figures last">
          <h2>Be the market maker</h2>
          <Link className="button primary" href="/play">Play now</Link>
        </section>
      </Deck>
    </main>
  )
}
