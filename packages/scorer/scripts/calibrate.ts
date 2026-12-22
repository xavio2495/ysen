// Seeded Monte Carlo: which width x tier x skew wins, in calm to violent rounds.
// Seats are drawn at random; a fair strategy wins 1 in 6.
import { readFileSync } from 'node:fs'
import { HOUSE, simulate, TIERS, V, winner, type Strategy } from '../src/index.ts'

let state = 7
function rand(): number {
  state = (state + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]
const seed = () => Uint8Array.from({ length: 32 }, () => Math.floor(rand() * 256))

const WIDTHS = [4, 8, 15, 30, 60, 150, 400]
const SKEWS = [-0.5, 0, 0.5]
const ROUNDS = Number(process.argv[2] ?? 500)

const P0 = 57e8
const gbm = (ticks: number, sdBps: number) => {
  let p = P0
  return Array.from({ length: ticks }, (_, i) => BigInt(Math.round(i ? (p *= Math.exp((gauss() * sdBps) / 1e4)) : p)))
}

// Real closes, interpolated from 1 s to 400 ms.
const res = await fetch('https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=1s&limit=1000')
let end = (await res.json())[0][0]
const closes: number[] = []
for (let i = 0; i < 20; i++) {
  const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=1s&limit=1000&endTime=${end - 1}`)
  const rows = await r.json()
  end = rows[0][0]
  closes.unshift(...rows.map((k: string[]) => Number(k[4]) * 1e8))
}
const sd = Math.sqrt(closes.slice(1).reduce((v, c, i) => v + Math.log(c / closes[i]) ** 2, 0) / (closes.length - 1))
console.log(`${closes.length} real closes, 1 s sd ${(sd * 1e4).toFixed(2)} bp`)
const real = (ticks: number) => {
  const at = Math.floor(rand() * (closes.length - ticks * 0.4 - 2))
  return Array.from({ length: ticks }, (_, i) => {
    const s = at + i * 0.4
    const k = Math.floor(s)
    return BigInt(Math.round(closes[k] + (closes[k + 1] - closes[k]) * (s - k)))
  })
}
const recorded = ['crash', 'squeeze', 'chop'].map((f) =>
  JSON.parse(readFileSync(new URL(`../scenarios/${f}.json`, import.meta.url), 'utf8')).prices.map(BigInt),
)

const SETS: [string, number, () => bigint[]][] = [
  ['real SOL, 150 ticks', ROUNDS, () => real(150)],
  ['real SOL, 450 ticks', ROUNDS, () => real(450)],
  ['GBM 0.4 bp/tick, 150', ROUNDS, () => gbm(150, 0.4)],
  ['GBM 0.7 bp/tick, 150', ROUNDS, () => gbm(150, 0.7)],
  ['GBM 0.7 bp/tick, 450', ROUNDS, () => gbm(450, 0.7)],
  ['GBM 3 bp/tick, 450', ROUNDS / 2, () => gbm(450, 3)],
  ['recorded crash/squeeze/chop', ROUNDS / 2, () => pick(recorded)],
]
const pct = (x: number) => (100 * x).toFixed(0).padStart(4)

for (const [name, rounds, path] of SETS) {
  const wins = new Map<string, [number, number]>()
  const add = (key: string, won: boolean) => {
    const w = wins.get(key) ?? [0, 0]
    wins.set(key, [w[0] + Number(won), w[1] + 1])
  }
  let fees = 0
  let loss = 0
  let edge = 0
  for (let i = 0; i < rounds; i++) {
    const labels: { w: number; tier: number; skew: number }[] = []
    const seats: Strategy[] = Array.from({ length: 6 }, () => {
      const [w, tier, skew] = [pick(WIDTHS), pick(TIERS), pick(SKEWS)]
      labels.push({ w, tier, skew })
      return { loBps: Math.round(w * (skew - 1)), hiBps: Math.round(w * (skew + 1)), tier }
    })
    const r = simulate(path(), seed(), seats)
    const best = winner(r)
    edge += Number(r.seats[best].score) / Number(V)
    labels.forEach(({ w, tier, skew }, s) => {
      const won = s === best
      add(`w${w}`, won)
      add(`t${tier}`, won)
      add(`s${skew}`, won)
      add(`w${w}/t${tier}`, won)
      add(`w${w}/t${tier}/s${skew}`, won)
      fees += Number(r.seats[s].fees)
      loss += Number(r.seats[s].lvr)
    })
  }
  const rate = (k: string) => {
    const [w, n] = wins.get(k) ?? [0, 1]
    return w / n
  }
  const top = [...wins].filter(([k, [, n]]) => k.split('/').length === 3 && n >= 20).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])[0]
  console.log(`\n${name}: fees/LVR ${(fees / loss).toFixed(2)}, mean winning edge ${((1e4 * edge) / rounds).toFixed(2)} bp`)
  console.log('half-width bp   ' + TIERS.map((t) => `${t}bp`.padStart(6)).join('') + '   all   (win %, fair = 17)')
  for (const w of WIDTHS)
    console.log(String(w).padStart(13) + '   ' + TIERS.map((t) => pct(rate(`w${w}/t${t}`)) + '  ').join('') + pct(rate(`w${w}`)))
  console.log('          all   ' + TIERS.map((t) => pct(rate(`t${t}`)) + '  ').join(''))
  console.log('skew ' + SKEWS.map((s) => `${s}:${pct(rate(`s${s}`))}`).join('  ') + `   best single: ${top[0]} ${pct(top[1][0] / top[1][1])}% of ${top[1][1]}`)
}

console.log('\nHouse seats against each other (win %): ' + HOUSE.map((h) => h.name).join(', '))
for (const [name, rounds, path] of SETS) {
  const wins = HOUSE.map(() => 0)
  for (let i = 0; i < rounds; i++) wins[winner(simulate(path(), seed(), HOUSE))]++
  console.log(name.padEnd(28) + wins.map((w) => pct(w / rounds)).join(''))
}
