import Link from 'next/link'
import { useEffect, useState } from 'react'
import { type Arena, FINISHED, PLAYER } from './arena.ts'
import { solana } from './chain.ts'
import { useFeed } from './feed.ts'
import { money, TIER_NAME, trader } from './format.ts'
import { arenaAddress, crownAddress } from './program.ts'
import { Solid } from './Solid.tsx'

const arenaKey = arenaAddress(1n)
const MARKET = ['Live SOL', 'Replay: crash', 'Replay: squeeze', 'Replay: chop']

/** The winners the arena account still holds, best score first. */
export function Results() {
  const { arena, problem } = useFeed(arenaKey.toBase58())
  const [minted, setMinted] = useState<ReadonlySet<string>>(new Set())
  const rounds = (arena?.history ?? []).filter((r) => r.status === FINISHED).sort((a, b) => Number(b.score - a.score))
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
    <div className="tile leaders">
      <table>
        <caption>Winners of the last {rounds.length} rounds, by score</caption>
        <thead><tr><th>Rank</th><th>Trader</th><th>Score</th><th>Market</th><th>Fee</th><th>Round</th><th>Crown</th></tr></thead>
        <tbody>
          {rounds.map((r, i) => {
            const crown = r.winnerKind === PLAYER ? crownAddress(arenaKey, r.round).toBase58() : undefined
            const who = trader({ owner: r.winner, kind: r.winnerKind, tier: r.tierBps } as Arena['seats'][number], r.winnerSeat, '')
            return (
              <tr key={String(r.round)}>
                <td>{i + 1}</td>
                <th scope="row"><span><Solid who={who} />{who.name}</span></th>
                <td data-up={r.score >= 0n}>{money(r.score, true)}</td>
                <td>{MARKET[r.scenario] ?? 'Replay'}</td>
                <td>{TIER_NAME[r.tierBps as keyof typeof TIER_NAME]}</td>
                <td>{String(r.round)}</td>
                <td>{crown && minted.has(crown) ? <a href={`https://explorer.solana.com/address/${crown}?cluster=devnet`} target="_blank" rel="noreferrer">View card</a> : '–'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
