// Downloads the recorded SOL paths: 450 consecutive one-second closes each.
import { writeFileSync } from 'node:fs'

const PATHS = [
  { file: 'crash', name: '6 Feb 2026 crash', start: '2026-02-06T00:12:00Z' },
  { file: 'squeeze', name: '4 Dec 2026 squeeze', start: '2026-12-04T23:10:00Z' },
  { file: 'chop', name: '31 Jan 2026 chop', start: '2026-01-31T18:40:00Z' },
]

for (const { file, name, start } of PATHS) {
  const t0 = Date.parse(start)
  const source = `https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=1s&startTime=${t0}&limit=450`
  const res = await fetch(source)
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  const rows: [number, string, string, string, string][] = await res.json()
  if (rows.length !== 450 || rows.some((r, i) => r[0] !== t0 + i * 1000)) throw new Error(`${file}: gap in the data`)
  const prices = rows.map((r) => Number(BigInt(r[4].replace('.', ''))))
  writeFileSync(
    new URL(`../scenarios/${file}.json`, import.meta.url),
    JSON.stringify({ name, symbol: 'SOLUSDT', source, start, recordedAt: t0 / 1000, intervalMs: 1000, prices }) + '\n',
  )
  const pct = (x: number) => ((x / prices[0] - 1) * 100).toFixed(2) + '%'
  console.log(name, 'end', pct(prices[449]), 'low', pct(Math.min(...prices)), 'high', pct(Math.max(...prices)))
}
