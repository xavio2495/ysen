import type { Metadata } from 'next'
import { Results } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Crowns' }

export default function Page() {
  return (
    <main>
      <div className="headline">
        <h1>Latest rounds and Crowns.</h1>
        <p>A player who wins a round receives a Crown card on Solana. Scores are for a $100,000 position, against passive liquidity.</p>
      </div>
      <Results />
    </main>
  )
}
