import type { Metadata } from 'next'
import { StarWipe } from '../../Star.tsx'
import { Results } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Crowns' }

export default function Page() {
  return (
    <main>
      <StarWipe />
      <div className="headline">
        <h1>Latest winners</h1>
      </div>
      <Results />
    </main>
  )
}
