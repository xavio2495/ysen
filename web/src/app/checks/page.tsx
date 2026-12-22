import type { Metadata } from 'next'
import Link from 'next/link'
import { StarWipe } from '../../Star.tsx'

export const metadata: Metadata = { title: 'On chain' }

const PROGRAM = '3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg'
const CROWN_TX = 'U5oV6iuYqhFS3GWhDp2rujF2donwNPdYSBU8v3fYzThAd5st3cRuDWYhqtibvvYyVbxCNsgR2bdmAaWfYqCExyZ'
const explorer = (kind: 'address' | 'tx', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`

const STEPS = [
  ['Join', 'Anyone', 'Rollup'],
  ['Random seed', 'VRF only', 'Rollup'],
  ['Score each price', 'Crank only', 'Rollup'],
  ['Close', 'Anyone', 'Rollup'],
  ['Mint the Crown', 'Anyone, once', 'Solana'],
]

export default function Page() {
  return (
    <main className="article">
      <StarWipe />
      <div className="headline"><h1>The program keeps the score.</h1></div>

      <dl className="facts">
        <div><dt>2,121 of 2,121</dt><dd>numbers matched when a browser recomputed its round</dd></div>
        <div><dt>400 ms</dt><dd>between scored prices</dd></div>
        <div><dt>0 SOL</dt><dd>needed to play</dd></div>
      </dl>

      <section>
        <h2>Who can do what</h2>
        <ol className="chain">
          {STEPS.map(([step, who, where]) => (
            <li key={step} data-where={where}><strong>{step}</strong><span>{who}</span><em>{where}</em></li>
          ))}
        </ol>
        <p className="note">Prices come from the rollup’s SOL feed or a labelled replay. Trades are drawn from the seed and each price.</p>
      </section>

      <nav className="go" aria-label="Proof">
        <Link className="button primary" href="/verify">Verify the last round</Link>
        <a href={explorer('address', PROGRAM)}>Program</a>
        <a href={explorer('tx', CROWN_TX)}>Crown mint</a>
      </nav>
    </main>
  )
}
