import { HOUSE } from '@ysen/scorer'
import { type Band, Chart } from './Chart.tsx'
import { useFeed } from './feed.ts'
import { usd } from './format.ts'

const WINDOW_MS = 60_000
const COLOURS = ['#b7e36a', '#ff9f5a', '#ff7566']
const CODES = ['TNA', 'WLT', 'TAX']

/** The last minute of SOL with the house traders' ranges around the current price. */
export function LiveBoard() {
  const { prices, problem } = useFeed(null)
  const now = prices.at(-1)
  if (!now) return <p className="opening" role="status">{problem ?? 'Connecting to the live SOL price…'}</p>
  const p = Number(now.price) / 1e8
  const at = (bps: number) => p * (1 + bps / 10_000)
  const bands = HOUSE.map((h, i): Band => ({
    name: h.name, code: CODES[i], colour: COLOURS[i], mine: false, from: 0.6, to: 1, lo: at(h.loBps), hi: at(h.hiBps), inRange: true, label: true,
  }))
  const line = prices
    .filter((q) => q.at > now.at - WINDOW_MS)
    .map((q) => ({ x: 0.6 * (1 - (now.at - q.at) / WINDOW_MS), y: Number(q.price) / 1e8 }))
  return <Chart label={`Live SOL price ${usd(p)} with the three house traders' ranges`} line={line} bands={bands} centre={p} span={50} />
}
