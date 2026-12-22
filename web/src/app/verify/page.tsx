import type { Metadata } from 'next'
import { StarWipe } from '../../Star.tsx'
import { VerifyRound } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Verify a round' }

export default function Page() {
  return (
    <main>
      <StarWipe />
      <div className="headline">
        <h1>Don’t trust the score. Recompute it.</h1>
      </div>
      <VerifyRound />
    </main>
  )
}
