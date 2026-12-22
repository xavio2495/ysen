// One websocket to the rollup: price feed, Arena account and the Arena's transactions.
import { useEffect, useRef, useState } from 'react'
import { type Arena, decodeArena, decodeOracle } from './arena.ts'

export const ER_HTTP = 'https://devnet-as.magicblock.app'
const ER_WS = 'wss://devnet-as.magicblock.app'
export const ORACLE = 'ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu'

export type Price = { at: number; price: bigint }
export type Tx = { signature: string; name: string; ok: boolean; at: number }
export type Connection = 'connecting' | 'live' | 'down'
export type Feed = {
  connection: Connection
  prices: Price[]
  /** undefined = not read yet, null = the account does not exist. */
  arena: Arena | null | undefined
  txs: Tx[]
  /** Account states by tick count, as pushed by the rollup during this round. */
  snapshots: ReadonlyMap<number, Arena>
  problem?: string
}

const SAMPLE_MS = 250
const WINDOW_MS = 90_000
const SILENT_MS = 8_000
const STALE_S = 30
const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

type Account = { data: [string, string] } | null

export function useFeed(arenaKey: string | null): Feed {
  const [feed, setFeed] = useState<Feed>({ connection: 'connecting', prices: [], arena: undefined, txs: [], snapshots: new Map() })
  // Mutated by the socket at up to 20 Hz, copied into React state on a timer.
  const live = useRef(feed)

  useEffect(() => {
    let socket: WebSocket | undefined
    let retry = 0
    let retryTimer = 0
    let lastMessage = 0
    let dirty = false
    let closed = false
    const slots: Record<string, number> = {}
    const snapshots = new Map<number, Arena>()
    live.current = { connection: 'connecting', prices: [], arena: undefined, txs: [], snapshots }

    const patch = (p: Partial<Feed>) => {
      live.current = { ...live.current, ...p }
      dirty = true
    }

    function onAccount(kind: 'oracle' | 'arena', slot: number, account: Account) {
      if (slot < (slots[kind] ?? 0)) return
      slots[kind] = slot
      if (kind === 'oracle') {
        if (!account) return patch({ problem: 'The SOL price feed is missing on the rollup.' })
        const { price, publishedAt } = decodeOracle(bytes(account.data[0]))
        const { prices } = live.current
        const at = Date.now()
        if (prices.length && at - prices[prices.length - 1].at < SAMPLE_MS) return
        return patch({ prices: [...prices.filter((q) => q.at > at - WINDOW_MS), { at, price }], problem: at / 1000 - publishedAt > STALE_S ? 'The SOL price feed has stopped updating. Live rounds wait for it; replays still work.' : undefined })
      }
      if (!account) return patch({ arena: null })
      try {
        const arena = decodeArena(bytes(account.data[0]))
        if (arena.round !== live.current.arena?.round) snapshots.clear()
        // The first state seen for a tick; the path is dropped because the latest state has it all.
        if (arena.tickCount > 1 && !snapshots.has(arena.tickCount)) snapshots.set(arena.tickCount, { ...arena, path: [] })
        patch({ arena, problem: undefined })
      } catch (e) {
        patch({ problem: `Can't read this arena: ${(e as Error).message}` })
      }
    }

    /** Subscriptions only push changes, so the current state is fetched once per connection. */
    async function fetchNow() {
      const keys = arenaKey ? [ORACLE, arenaKey] : [ORACLE]
      try {
        const res = await fetch(ER_HTTP, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [keys, { encoding: 'base64', commitment: 'confirmed' }] }),
        })
        const { result, error } = await res.json()
        if (error) throw new Error(error.message)
        if (closed) return
        onAccount('oracle', result.context.slot, result.value[0])
        if (arenaKey) onAccount('arena', result.context.slot, result.value[1])
      } catch (e) {
        if (!closed) patch({ problem: `The rollup did not answer: ${(e as Error).message}` })
      }
    }

    function connect() {
      const ws = new WebSocket(ER_WS)
      socket = ws
      const kinds: Record<number, 'oracle' | 'arena' | 'logs'> = {}
      const wanted = ['oracle', 'arena', 'logs'] as const
      ws.onopen = () => {
        lastMessage = Date.now()
        const send = (id: number, method: string, params: unknown[]) => ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
        send(0, 'accountSubscribe', [ORACLE, { encoding: 'base64', commitment: 'confirmed' }])
        if (arenaKey) {
          send(1, 'accountSubscribe', [arenaKey, { encoding: 'base64', commitment: 'confirmed' }])
          send(2, 'logsSubscribe', [{ mentions: [arenaKey] }, { commitment: 'confirmed' }])
        }
        void fetchNow()
      }
      ws.onmessage = (event) => {
        lastMessage = Date.now()
        const m = JSON.parse(event.data)
        if (m.id !== undefined) {
          if (m.error) return patch({ problem: `The rollup refused a subscription: ${m.error.message}` })
          kinds[m.result] = wanted[m.id]
          retry = 0
          return patch({ connection: 'live' })
        }
        const kind = kinds[m.params?.subscription]
        const result = m.params?.result
        if (!kind || !result) return
        if (kind !== 'logs') return onAccount(kind, result.context.slot, result.value)
        const { signature, err, logs } = result.value
        const name = (logs as string[]).map((l) => l.match(/^Program log: Instruction: (\w+)/)?.[1]).find(Boolean)
        // The crank runner retries a few times after `settle` cancels the crank; those never reach the program.
        if (!name) return
        patch({ txs: [{ signature, name, ok: !err, at: Date.now() }, ...live.current.txs].slice(0, 12) })
      }
      ws.onclose = () => {
        if (closed) return
        patch({ connection: 'down' })
        retryTimer = window.setTimeout(connect, Math.min(8_000, 500 * 2 ** retry++))
      }
    }

    connect()
    const flush = window.setInterval(() => {
      if (!dirty) return
      dirty = false
      setFeed(live.current)
    }, 150)
    const watch = window.setInterval(() => {
      // A dead network can leave the socket open, so silence counts as a disconnect.
      if (socket?.readyState === WebSocket.OPEN && Date.now() - lastMessage > SILENT_MS) socket.close()
      else if (arenaKey && !live.current.arena) void fetchNow()
    }, 5_000)
    return () => {
      closed = true
      clearInterval(flush)
      clearInterval(watch)
      clearTimeout(retryTimer)
      socket?.close()
    }
  }, [arenaKey])

  return feed
}
