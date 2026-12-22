import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'On chain' }

const PROGRAM = '3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg'
const CROWN_TX = 'U5oV6iuYqhFS3GWhDp2rujF2donwNPdYSBU8v3fYzThAd5st3cRuDWYhqtibvvYyVbxCNsgR2bdmAaWfYqCExyZ'
const explorer = (kind: 'address' | 'tx', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`

const RULES = [
  ['Take a seat', 'Any guest key, while a seat is free', 'Rollup'],
  ['Score a price', 'Only the crank created for this round', 'Rollup'],
  ['Deliver the random seed', 'Only MagicBlock’s VRF, for this round', 'Rollup'],
  ['Move a range', 'The player in that seat, once per round', 'Rollup'],
  ['Close the round', 'Anyone, after the last price is scored', 'Rollup'],
  ['Award the Crown', 'Anyone, and it mints once', 'Solana'],
]

export default function Page() {
  return (
    <main className="article">
      <div className="headline">
        <h1>The program keeps the score.</h1>
        <p>Every price, seed, range and total is stored in the round’s account. This page shows who can change what, and where to look.</p>
      </div>

      <section>
        <h2>Who can do what</h2>
        <div className="scroll">
          <table className="rules">
            <thead><tr><th>Action</th><th>Who</th><th>Where</th></tr></thead>
            <tbody>{RULES.map(([action, who, where]) => <tr key={action}><th>{action}</th><td>{who}</td><td>{where}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Where the inputs come from</h2>
        <p>
          SOL prices come from the price feed on the rollup, or from a recorded path that is labelled as a replay. The trades are
          drawn from the random seed and the price of each tick, by a rule you can recompute.
        </p>
      </section>

      <section>
        <h2>Your guest key</h2>
        <p>Your browser creates the key and keeps it. It signs game moves on the rollup, holds no money, and owns the Crowns you win in this browser.</p>
      </section>

      <section>
        <h2>Measured on devnet, 22 December 2026</h2>
        <dl className="facts">
          <div><dt>2,121 of 2,121</dt><dd>numbers identical when a browser recomputed its round</dd></div>
          <div><dt>60 seconds</dt><dd>for the 150 prices of a round</dd></div>
          <div><dt>0.35 to 0.62 s</dt><dd>from the start of a round to its random seed, over three rounds</dd></div>
        </dl>
      </section>

      <section>
        <h2>Look it up</h2>
        <ul className="links">
          <li><a href={explorer('address', PROGRAM)}>The Ysen program on Solana Explorer</a></li>
          <li><a href={explorer('tx', CROWN_TX)}>A Crown minted by a Magic Action</a></li>
          <li><a href="https://github.com/xavio2495/ysen">The source code</a></li>
          <li><Link href="/verify">Verify the latest round</Link></li>
        </ul>
      </section>
    </main>
  )
}
