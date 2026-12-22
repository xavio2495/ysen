// Plays on the devnet rollup with a guest key made in this browser.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Connection, Keypair, PublicKey, Transaction, type TransactionInstruction } from '@solana/web3.js'
import { type Arena, decodeScenario, FINISHED, LIVE, type Scenario, STARTING } from './arena.ts'
import { ER_HTTP, useFeed } from './feed.ts'
import type { Crown, Game } from './game.ts'
import { arenaAddress, crownAddress, joinFree, nextRound, rebalance, scenarioAddress, settle, start } from './program.ts'

const rollup = new Connection(ER_HTTP, 'confirmed')
export const solana = new Connection('https://api.devnet.solana.com', 'confirmed')
const SCENARIO_IDS = [1, 2, 3, 4, 5, 6, 7, 8]

export const txUrl = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(ER_HTTP)}`

/** The guest key signs rollup transactions only and never holds funds. */
export function guestKey(): Keypair {
  const slot = 'ysen.guest'
  try {
    const saved = localStorage.getItem(slot)
    if (saved) return Keypair.fromSecretKey(Buffer.from(saved, 'base64'))
  } catch {
    // Blocked storage or a damaged entry: play with a fresh key.
  }
  const fresh = Keypair.generate()
  try {
    localStorage.setItem(slot, Buffer.from(fresh.secretKey).toString('base64'))
  } catch {
    // The key lasts until the tab closes.
  }
  return fresh
}

function explain(e: unknown): string {
  const { logs, message } = e as { logs?: string[]; message?: string }
  const programError = logs?.join('\n').match(/Error Message: ([^\n]+?)\.?(\n|$)/)?.[1]
  return programError ?? message?.split('\n')[0] ?? String(e)
}

async function send(guest: Keypair, instruction: TransactionInstruction) {
  // Blockhashes are per ledger: one from Solana would be unknown to the rollup.
  const { blockhash } = await rollup.getLatestBlockhash()
  const tx = new Transaction({ feePayer: guest.publicKey, recentBlockhash: blockhash }).add(instruction)
  tx.sign(guest)
  const signature = await rollup.sendRawTransaction(tx.serialize())
  for (let i = 0; i < 40; i++) {
    const status = (await rollup.getSignatureStatuses([signature])).value[0]
    if (status?.err) throw new Error(`The rollup rejected the transaction: ${JSON.stringify(status.err)}`)
    if (status) return
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('The rollup did not confirm the transaction within 10 seconds.')
}

export const isDone = (a: Arena) => a.status === LIVE && a.tickCount === a.ticksTotal
/** When the program lets anyone void a stalled round, in ms. */
const overdueAt = (a: Arena) =>
  (Number(a.requestedAt) + ((a.ticksTotal * 1.25 + 50) * Number(a.intervalSlots) + 6_000) / 100 + 2) * 1000
export const isOverdue = (a: Arena) => (a.status === LIVE || a.status === STARTING) && Date.now() > overdueAt(a)

export function useChain(arenaId: bigint): Game {
  const guest = useMemo(() => guestKey(), [])
  const address = useMemo(() => arenaAddress(arenaId), [arenaId])
  const feed = useFeed(address.toBase58())
  const { arena } = feed
  const me = guest.publicKey.toBase58()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const [crown, setCrown] = useState<Crown>()

  useEffect(() => {
    solana
      .getMultipleAccountsInfo(SCENARIO_IDS.map(scenarioAddress))
      .then((found) => setScenarios(found.flatMap((a) => (a ? [decodeScenario(a.data)] : []))))
      .catch(() => setError('Could not load the recorded prices from Solana devnet. Live rounds still work.'))
  }, [])

  const act = useCallback(async (label: string, instruction: TransactionInstruction) => {
    setBusy(label)
    setError(undefined)
    try {
      await send(guest, instruction)
    } catch (e) {
      setError(`${label} failed: ${explain(e)}`)
    } finally {
      setBusy(undefined)
    }
  }, [guest])

  // Any seated browser closes the round; the program accepts the first one and refuses the rest.
  const closing = useRef<bigint>(undefined)
  const seated = arena?.seats.some((s) => s.owner === me)
  useEffect(() => {
    if (!arena || !seated || !isDone(arena) || closing.current === arena.round) return
    closing.current = arena.round
    send(guest, settle(address, arena.crank)).catch((e) => console.warn('settle', explain(e)))
  }, [arena, seated, guest, address])

  const result = arena?.status === FINISHED ? arena.history.find((h) => h.round === arena.round && h.status === FINISHED) : undefined
  const crownFor = result?.winnerKind === 1 ? crownAddress(address, result.round).toBase58() : undefined
  useEffect(() => {
    setCrown(undefined)
    if (!crownFor) return
    const url = `https://explorer.solana.com/address/${crownFor}?cluster=devnet`
    let timer = 0
    let stopped = false
    const look = async () => {
      const minted = await solana.getAccountInfo(new PublicKey(crownFor)).then(Boolean, () => false)
      if (stopped) return
      setCrown({ address: crownFor, url, minted })
      if (!minted) timer = window.setTimeout(look, 4_000)
    }
    void look()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [crownFor])

  return {
    feed, me, scenarios, busy, error, crown,
    join: (range) => void act('Taking a seat', joinFree(guest.publicKey, address, range)),
    start: (scenario) => arena && void act('Starting the round', start(guest.publicKey, address, arena.round, scenario)),
    rebalance: (loBps, hiBps) => void act('Moving your range', rebalance(guest.publicKey, address, loBps, hiBps)),
    settle: () => arena && void act('Closing the round', settle(address, arena.crank)),
    next: () => void act('Opening the next round', nextRound(address)),
  }
}
