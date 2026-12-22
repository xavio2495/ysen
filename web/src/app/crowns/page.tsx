import type { Metadata } from 'next'
import { Results } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Leaderboard' }

export default function Page() {
  return (
    <main className="winners">
      <h1>Leaderboard</h1>
      <Results />
    </main>
  )
}
