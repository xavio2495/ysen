import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="headline">
      <h1>This page is out of range.</h1>
      <p>There is nothing at this address.</p>
      <p><Link className="button" href="/play">Play a round</Link></p>
    </main>
  )
}
