import type { Metadata } from 'next'
import { VerifyRound } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Verify a round' }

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
    <main className="bento proofs">
      <h1>Don’t trust the score. Recompute it.</h1>
      <div className="tile wide tall"><VerifyRound /></div>
      <section className="tile stat"><strong>400 ms</strong><p>between scored prices</p></section>
      <section className="tile stat"><strong>0 SOL</strong><p>needed to play</p></section>
      <nav className="tile links" aria-label="Sources">
        <a href={explorer('address', PROGRAM)}>Program</a>
        <a href={explorer('tx', CROWN_TX)}>A Crown being minted</a>
        <a href="https://arxiv.org/abs/2208.06046">The loss formula, by Milionis, Moallemi, Roughgarden and Zhang</a>
      </nav>
      <ol className="chain" id="chain" aria-label="Who can do what">
        {STEPS.map(([step, who, where]) => (
          <li className="tile" key={step} data-where={where}><strong>{step}</strong><span>{who}</span><em>{where}</em></li>
        ))}
      </ol>
    </main>
  )
}
