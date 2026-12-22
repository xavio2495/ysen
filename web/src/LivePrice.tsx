import { useEffect } from 'react'
import { useFeed } from './feed.ts'

export type Live = { now?: bigint; offline?: boolean }

/** Only the socket is left to the browser, so the landing page itself is drawn by the server and its intro starts at once. */
export function LivePrice({ onChange }: { onChange: (live: Live) => void }) {
  const { prices, problem } = useFeed(null)
  const now = prices.at(-1)?.price
  const offline = !!problem
  useEffect(() => onChange({ now, offline }), [now, offline, onChange])
  return null
}
