import type { Metadata } from 'next'
import { Results } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Crowns' }

export default function Page() {
  return (
    <main className="winners">
      <h1>Latest winners</h1>
      <Results />
    </main>
  )
}
