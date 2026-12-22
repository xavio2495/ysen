import Link from 'next/link'
import { useEffect, useState } from 'react'
import { type Arena, FINISHED, PLAYER } from './arena.ts'
import { solana } from './chain.ts'
import { useFeed } from './feed.ts'
import { money, TIER_NAME, trader, usd } from './format.ts'
import { arenaAddress, crownAddress } from './program.ts'
import { Jacket } from './Scores.tsx'

const arenaKey = arenaAddress(1n)
const MARKET = ['Live SOL', 'Replay: crash', 'Replay: squeeze', 'Replay: chop']

export function Results() {
  const { arena, problem } = useFeed(arenaKey.toBase58())
  const [minted, setMinted] = useState<ReadonlySet<string>>(new Set())
  const rounds = (arena?.history ?? []).filter((r) => r.status === FINISHED).sort((a, b) => Number(b.round - a.round))
  const wins = rounds.filter((r) => r.winnerKind === PLAYER).map((r) => String(r.round)).join()

  useEffect(() => {
    if (!wins) return
    const crowns = wins.split(',').map((n) => crownAddress(arenaKey, BigInt(n)))
    solana.getMultipleAccountsInfo(crowns)
      .then((found) => setMinted(new Set(crowns.filter((_, i) => found[i]).map((c) => c.toBase58()))))
      .catch((e) => console.warn('crowns', e))
  }, [wins])

  if (problem) return <p className="alert" role="alert">{problem}</p>
  if (!arena) return <p className="opening" role="status">Reading the results from the rollup…</p>
  if (!rounds.length) return <p className="opening">No round has finished yet. <Link href="/play">Play the first one</Link></p>
  return (
    <ol className="results">
      {rounds.map((r) => {
        const crown = r.winnerKind === PLAYER ? crownAddress(arenaKey, r.round).toBase58() : undefined
        const who = trader({ owner: r.winner, kind: r.winnerKind, tier: r.tierBps } as Arena['seats'][number], r.winnerSeat, '')
        return (
          <li key={String(r.round)}>
            <Jacket who={who} />
            <div>
              <h2>{who.name}</h2>
              <p>Round {String(r.round)}, {MARKET[r.scenario] ?? 'Replay'}</p>
            </div>
            <p className="score">{money(r.score, true)}</p>
            <p>{usd(r.lo)} to {usd(r.hi)}, {TIER_NAME[r.tierBps as keyof typeof TIER_NAME]} fee</p>
            {crown && minted.has(crown)
              ? <a href={`https://explorer.solana.com/address/${crown}?cluster=devnet`} target="_blank" rel="noreferrer">See the Crown card</a>
              : <span>{crown ? 'Won by a player' : 'Won by the house'}</span>}
          </li>
        )
      })}
    </ol>
  )
}
