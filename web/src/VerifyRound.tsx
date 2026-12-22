import Link from 'next/link'
import { arenaAddress } from './program.ts'
import { useFeed } from './feed.ts'
import { Verify } from './Verify.tsx'

const key = arenaAddress(1n).toBase58()

export function VerifyRound() {
  const { arena, snapshots, problem } = useFeed(key)
  if (problem) return <p className="alert" role="alert">{problem}</p>
  if (!arena) return <p className="opening" role="status">Reading the round from the rollup…</p>
  if (arena.tickCount < 2) return <p className="opening">The next round has not started, so there is nothing to check yet. <Link href="/play">Play a round</Link></p>
  return (
    <section className="proof">
      <h2>Round {String(arena.round)}</h2>
      <Verify arena={arena} me="" snapshots={snapshots} demo={false} />
    </section>
  )
}
