import type { Metadata } from 'next'
import { VerifyRound } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Verify a round' }

export default function Page() {
  return (
    <main>
      <div className="headline">
        <h1>Check the score yourself.</h1>
        <p>Your browser reads the round from the rollup, scores it again from the stored prices, and compares every total with the account.</p>
      </div>
      <VerifyRound />
    </main>
  )
}
