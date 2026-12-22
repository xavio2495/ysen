import { type CSSProperties, useMemo, useRef, useState } from 'react'
import { liq, NOISE_WEIGHT, range as rangeAt, rebalanceCost, type Tier, TIERS, WHALE_MULT } from '@ysen/scorer'
import { type Arena, FINISHED, LIVE, MAX_SEATS, STARTING, VOID } from './arena.ts'
import { isDone, isOverdue, txUrl, useChain } from './chain.ts'
import { type Band, Chart } from './Chart.tsx'
import { useDemo } from './demo.ts'
import { money, percent, TIER_NAME, trader, usd, YOU } from './format.ts'
import type { Game } from './game.ts'
import { ranking, type Replay, replay, strength } from './replay.ts'
import { Scores } from './Scores.tsx'
import { Solid } from './Solid.tsx'
import { STAR, StarWipe } from './Star.tsx'
import { Verify } from './Verify.tsx'

const params = new URLSearchParams(location.search)
const wanted = params.get('arena') ?? '1'
const arenaId = /^\d{1,18}$/.test(wanted) ? BigInt(wanted) : 1n
const demo = params.has('demo')

const Demo = () => <Floor game={useDemo()} />
const Chain = () => <Floor game={useChain(arenaId)} />
export const App = () => (demo ? <Demo /> : <Chain />)

const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n]
const NOISE_TOTAL = Number(NOISE_WEIGHT.reduce((a, b) => a + b))

function Floor({ game }: { game: Game }) {
  const { feed, me, scenarios } = game
  const { arena } = feed
  const [market, setMarket] = useState(0)
  const [range, setRange] = useState({ loBps: -10, hiBps: 10 })
  const [tier, setTier] = useState<Tier>(5)
  const running = arena?.status === STARTING || arena?.status === LIVE
  const over = arena?.status === FINISHED || arena?.status === VOID
  const seat = arena?.seats.findIndex((s) => s.owner === me) ?? -1
  const scored = useMemo(() => (arena && arena.tickCount > 1 ? replay(arena) : undefined), [arena])
  const played = arena && (running || over) ? arena.scenario : market
  const recording = scenarios.find((s) => s.id === played)
  const live = feed.prices.at(-1)?.price
  const reference = market ? scenarios.find((s) => s.id === market)?.prices[0] : live

  const shown = arena && arena.tickCount > 0
    ? { now: arena.lastPrice, from: arena.entryPrice }
    : { now: reference, from: market ? undefined : feed.prices[0]?.price }
  const change = shown.now !== undefined && shown.from ? (Number(shown.now) / Number(shown.from) - 1) * 100 : undefined

  return (
    <div>
      {demo && (
        <p className="banner">
          <strong>Local simulation.</strong> This round runs only in your browser, with the same scoring code. Nothing is sent to a
          blockchain. <a href={location.pathname}>Play on devnet</a>
        </p>
      )}

      <main>
        <Headline arena={arena} seat={seat} recording={recording?.name} />
        {(game.error ?? feed.problem) && <p className="alert" role="alert">{game.error ?? feed.problem}</p>}
        <div className="desk">
          <div className="board">
            <p className="quote">
              <span className="dot" data-state={feed.connection} title={CONNECTION[feed.connection]} />
              <b>SOL/USD</b>
              {shown.now !== undefined && <strong>{usd(shown.now)}</strong>}
              {change !== undefined && <span data-up={change >= 0}>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(2)}%</span>}
              {feed.connection !== 'live' && <em role="status">{CONNECTION[feed.connection]}</em>}
            </p>
            {arena && arena.tickCount > 0 ? (
              <RoundChart arena={arena} me={me} scored={scored} />
            ) : (
              <LobbyChart
                prices={market || running ? [] : feed.prices}
                reference={reference}
                replay={market > 0}
                arena={arena}
                me={me}
                pick={!running && seat < 0 ? { ...range, set: setRange } : undefined}
              />
            )}
          </div>
          <aside className="ticket">
            {running ? (
              <Running arena={arena} seat={seat} game={game} />
            ) : over ? (
              <Over arena={arena} seat={seat} game={game} />
            ) : (
              <Lobby {...{ game, market, setMarket, range, setRange, tier, setTier, reference, seat }} />
            )}
          </aside>
        </div>

        {arena && arena.tickCount > 0 && (
          <>
            <div className="floor">
              <Scores arena={arena} me={me} final={over || isDone(arena)} />
              <div className="tape">
                <Events scored={scored} seat={seat} />
                {!demo && <Transactions game={game} />}
              </div>
            </div>
            <Proof arena={arena} game={game} />
          </>
        )}
      </main>

      {!demo && <p className="note"><a href="?demo">Practise in a local simulation</a></p>}
    </div>
  )
}

function Headline({ arena, seat, recording }: { arena?: Arena | null; seat: number; recording?: string }) {
  const chip = recording && <span className="chip">Replay: {recording}</span>
  if (arena?.status === VOID)
    return <div className="headline"><h1>Round voided</h1><p>Prices stopped arriving. Nothing was lost.</p></div>
  if (arena?.status === FINISHED) {
    const order = ranking(arena.seats)
    const best = trader(arena.seats[order[0]], order[0], arena.seats[seat]?.owner ?? '')
    const place = order.indexOf(seat)
    return (
      <div className="headline">
        <h1>{place === 0 ? 'You win' : `${best.name} wins`}{place > 0 && `, you came ${ordinal(place)}`}</h1>
        {chip}
      </div>
    )
  }
  const running = arena?.status === LIVE || arena?.status === STARTING
  return <div className="headline"><h1>{running ? `Round ${arena.round}` : 'Pick your range'}</h1>{chip}</div>
}

const CONNECTION = { live: 'Live SOL price connected', connecting: 'Connecting to the live price', down: 'Reconnecting' }
/** Prices per candle in a round. */
const CANDLE = 5
const LOBBY_WINDOW = 60_000
const LOBBY_CANDLE = 2_000
const NOW_AT = 0.6

function LobbyChart({ prices, reference, replay, arena, me, pick }: {
  prices: { at: number; price: bigint }[]
  reference?: bigint
  replay: boolean
  arena?: Arena | null
  me: string
  pick?: { loBps: number; hiBps: number; set(r: { loBps: number; hiBps: number }): void }
}) {
  const [zoom, setZoom] = useState<number>()
  const base = zoom ?? (replay ? 200 : 20)
  const edge = pick ? Math.max(-pick.loBps, pick.hiBps) : 0
  const span = Math.max(base, edge * 1.02)
  // Holds still while the price wanders, so the board does not slide under the pointer.
  const held = useRef(0)
  if (reference === undefined) return <p className="empty">Waiting for the first SOL price…</p>
  const p = Number(reference) / 1e8
  if (Math.abs(p / held.current - 1) * 10_000 > span * 0.4 || replay || !held.current) held.current = p
  const now = prices.at(-1)?.at ?? 0
  const seen = prices.filter((q) => q.at > now - LOBBY_WINDOW)
  const line = seen
    .map((q) => ({ x: NOW_AT * (1 - (now - q.at) / LOBBY_WINDOW), y: Number(q.price) / 1e8 }))
  const at = (bps: number) => p * (1 + bps / 10_000)
  const bands: Band[] = (arena?.seats ?? []).map((s, i) => ({
    ...trader(s, i, me), from: NOW_AT, to: 1, lo: at(s.loBps), hi: at(s.hiBps), inRange: true, label: true,
  }))
  if (pick) bands.push({ ...YOU, from: NOW_AT, to: 1, lo: at(pick.loBps), hi: at(pick.hiBps), inRange: true, label: true })
  return (
    <>
      <Chart
        label={`SOL price ${usd(p)} with the ranges for the next round`}
        line={replay ? [{ x: NOW_AT, y: p }] : line}
        group={(i) => Math.floor((seen[i]?.at ?? 0) / LOBBY_CANDLE)}
        bands={bands}
        centre={held.current}
        span={span}
        handles={pick && { reference: p, loBps: pick.loBps, hiBps: pick.hiBps, onChange: (loBps, hiBps) => pick.set({ loBps, hiBps }) }}
      />
      <fieldset className="zoom">
        <legend>Zoom</legend>
        {[20, 40, 200, 1000].map((z) => (
          <label key={z}><input type="radio" name="zoom" checked={base === z} onChange={() => setZoom(z)} />±{z / 100}%</label>
        ))}
      </fieldset>
    </>
  )
}

function RoundChart({ arena, me, scored }: { arena: Arena; me: string; scored?: Replay }) {
  const { path, ticksTotal, seats, entryPrice, lastPrice } = arena
  const entry = Number(entryPrice) / 1e8
  const x = (tick: number) => tick / (ticksTotal - 1)
  const line = path.map((p, i) => ({ x: x(i), y: Number(p) / 1e8 }))
  const away = (p: number) => Math.abs(p / entry - 1) * 10_000
  const moved = line.reduce((m, p) => Math.max(m, away(p.y)), 0)
  const mine = seats.find((s) => s.owner === me)
  const edge = mine ? Math.max(away(Number(mine.lo) / 1e8), away(Number(mine.hi) / 1e8)) : 0
  // My range stays visible unless it is so wide that it would flatten the price line.
  const span = Math.max(15, moved * 1.25, Math.min(edge * 1.15, Math.max(60, moved * 4)))
  const bands = seats
    .flatMap((s, i): Band[] => {
      const who = trader(s, i, me)
      const inRange = s.lo <= lastPrice && lastPrice <= s.hi
      const piece = (from: number, to: number, lo: bigint, hi: bigint) => ({ ...who, label: to === 1, inRange, from, to, lo: Number(lo) / 1e8, hi: Number(hi) / 1e8 })
      if (!s.rebalanceTick) return [piece(0, 1, s.lo, s.hi)]
      const at = x(s.rebalanceTick - 1)
      return [piece(0, at, s.prevLo, s.prevHi), piece(at, 1, s.lo, s.hi)]
    })
    .sort((a, b) => Number(a.mine) - Number(b.mine))
  const volume = scored?.ticks.map((t) => ({
    // A pool's fee is its trades times its fee rate.
    size: t.flow.fee.reduce((sum, fee, i) => sum + Number(fee) / TIERS[i], 0),
    whale: t.flow.whale,
  }))
  const seconds = Math.round((ticksTotal * Number(arena.intervalSlots)) / 100)
  const times = [0.25, 0.5, 0.75].map((f) => ({ x: f, text: `0:${String(Math.round(seconds * f)).padStart(2, '0')}` }))
  return (
    <Chart
      label={`SOL price during the round, now ${usd(lastPrice)}, with every trader's range`}
      line={line} group={(i) => Math.floor(i / CANDLE)} volume={volume} times={times} bands={bands} centre={entry} span={span}
    />
  )
}

type LobbyProps = {
  game: Game
  market: number
  setMarket(id: number): void
  range: { loBps: number; hiBps: number }
  setRange(r: { loBps: number; hiBps: number }): void
  tier: Tier
  setTier(t: Tier): void
  reference?: bigint
  seat: number
}

function Lobby({ game, market, setMarket, range, setRange, tier, setTier, reference, seat }: LobbyProps) {
  const { arena } = game.feed
  const seated = seat >= 0
  const full = !!arena && arena.seatCount >= MAX_SEATS
  const paid = !!arena && arena.entry > 0n
  const valid = range.loBps >= -5000 && range.hiBps <= 5000 && range.hiBps - range.loBps >= 10
  const share = reference && valid ? strength(reference, ...rangeAt(reference, range.loBps, range.hiBps)) : 0
  const playable = scenariosFor(game, arena)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (seated) game.start(market)
        else game.join({ ...range, tier })
      }}
    >
      <label className="market">
        Market
        <select value={market} onChange={(e) => setMarket(Number(e.target.value))}>
          <option value={0}>Live SOL price</option>
          <optgroup label="Replays">
            {playable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </optgroup>
        </select>
      </label>

      {seated ? (
        <p className="seated">
          <strong>{percent(arena!.seats[seat].loBps)} to {percent(arena!.seats[seat].hiBps)}</strong> {TIER_NAME[arena!.seats[seat].tier]} fee
        </p>
      ) : (
        <>
          <fieldset className="range">
            <legend>Your range</legend>
            <Edge label="Bottom" bps={range.loBps} onChange={(loBps) => setRange({ ...range, loBps })} />
            <Edge label="Top" bps={range.hiBps} onChange={(hiBps) => setRange({ ...range, hiBps })} />
            {valid ? (
              <p className="power"><strong>{share.toLocaleString('en', { maximumFractionDigits: 0 })}×</strong> fee power, and as much risk</p>
            ) : (
              <p className="power bad" role="alert">Leave at least 0.10% between them, within 50% of the price.</p>
            )}
          </fieldset>
          <fieldset className="tiers">
            <legend>Your fee</legend>
            {TIERS.map((t, i) => {
              const trades = Math.round((100 * Number(NOISE_WEIGHT[i])) / NOISE_TOTAL)
              return (
                <label key={t}>
                  <input type="radio" name="tier" checked={tier === t} onChange={() => setTier(t)} />
                  <b>{TIER_NAME[t]}</b>
                  <span className="flow"><i style={{ width: `${trades}%` }} /></span>
                  <span>{trades}% of trades</span>
                </label>
              )
            })}
          </fieldset>
        </>
      )}

      {arena === null ? (
        <div className="closed">
          <p>Arena {String(arenaId)} is not open yet.</p>
          <a className="button" href="?demo">Play a local simulation</a>
        </div>
      ) : (
        <>
          <button className="primary" disabled={!arena || !!game.busy || paid || (!seated && (!valid || full)) || (seated && !market && !reference)}>
            {game.busy ?? (seated ? 'Start the round' : 'Take a seat')}
          </button>
          <p className="hint">
            {!arena ? 'Loading the arena…'
              : paid ? 'This arena has an entry fee. Guests can watch.'
              : full && !seated ? 'Every seat is taken. Wait for the next round.'
              : seated ? 'Tina, Walt and Tax join when you start.'
              : 'No wallet needed'}
          </p>
        </>
      )}
    </form>
  )
}

const scenariosFor = (game: Game, arena?: Arena | null) => game.scenarios.filter((s) => s.prices.length >= (arena?.ticksTotal ?? 0))

/** Percent field that keeps what is typed until it is a number. */
function Edge({ label, bps, onChange }: { label: string; bps: number; onChange(bps: number): void }) {
  const [text, setText] = useState<string>()
  return (
    <label className="edge">
      {label}
      <input
        type="number"
        step={0.01}
        min={-50}
        max={50}
        value={text ?? (bps / 100).toFixed(2)}
        onChange={(e) => {
          setText(e.target.value)
          if (Number.isFinite(e.target.valueAsNumber)) onChange(Math.round(e.target.valueAsNumber * 100))
        }}
        onBlur={() => setText(undefined)}
      />
      %
    </label>
  )
}

function Running({ arena, seat, game }: { arena: Arena; seat: number; game: Game }) {
  const left = Math.ceil(((arena.ticksTotal - arena.tickCount) * Number(arena.intervalSlots)) / 100)
  const s = arena.seats[seat]
  const closing = isDone(arena)
  const stuck = !demo && isOverdue(arena)
  const p = arena.lastPrice
  const inside = s && s.lo <= p && p <= s.hi
  let cost = 0n
  if (s && p > 0n && !s.rebalanceTick) {
    const [lo, hi] = rangeAt(p, s.loBps, s.hiBps)
    cost = rebalanceCost(s.liquidity, s.lo, s.hi, liq(p, lo, hi), lo, hi, p)
  }
  return (
    <div className="running">
      <p className="clock" role="timer" style={{ '--turn': `${arena.tickCount / arena.ticksTotal}turn` } as CSSProperties}><span>
        {closing ? 'Time' : arena.status === STARTING ? 'Get ready' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
      </span></p>
      {(closing || arena.status === STARTING) && <p className="hint">{closing ? 'Saving the result' : 'Drawing the order flow'}</p>}

      {s && arena.tickCount > 0 && !closing && (
        <>
          <p className="state" data-in={inside} role="status">
            {inside ? 'Earning fees' : 'Out of range'}
          </p>
          {s.rebalanceTick ? (
            <p className="hint">Range moved</p>
          ) : (
            <>
              <button className="primary" type="button" disabled={!!game.busy} onClick={() => game.rebalance(s.loBps, s.hiBps)}>
                {game.busy ?? `Move range to ${usd(p)}`}
              </button>
              <p className="hint">Once per round, costs {money(cost)}</p>
            </>
          )}
        </>
      )}
      {!s && <p className="hint">Watching. Seats open when it ends.</p>}
      {!demo && (closing || stuck) && (
        <button className="primary" type="button" disabled={!!game.busy} onClick={game.settle}>
          {game.busy ?? (stuck && !closing ? 'Void this stalled round' : 'Close the round')}
        </button>
      )}
    </div>
  )
}

function Over({ arena, seat, game }: { arena: Arena; seat: number; game: Game }) {
  const { crown } = game
  const order = ranking(arena.seats)
  const winner = arena.status === FINISHED ? order[0] : -1
  return (
    <div className="over">
      <StarWipe />
      {winner >= 0 && (
        <div className="podium">
          <Solid who={trader(arena.seats[winner], winner, game.me)} />
          <p>
            <strong>{trader(arena.seats[winner], winner, game.me).name}</strong>
            {money(arena.seats[winner].score, true)}
          </p>
        </div>
      )}
      {crown && (
        <a className="crown" href={crown.url} target="_blank" rel="noreferrer">
          <svg viewBox="0 0 100 100" aria-hidden="true"><path d={STAR} /></svg>
          <strong>{crown.minted ? 'Crown card' : 'Minting the Crown…'}</strong>
          <span>{usd(arena.seats[winner].lo)} to {usd(arena.seats[winner].hi)}</span>
          {seat === winner && <small>Saved to this browser’s key</small>}
        </a>
      )}
      <button className="primary" type="button" disabled={!!game.busy} onClick={game.next}>{game.busy ?? 'Play the next round'}</button>
    </div>
  )
}

function Events({ scored, seat }: { scored?: Replay; seat: number }) {
  // Snipers can strike on every tick of a fast market, so a run of the same strike is one line.
  const events: { tick: number; whale: boolean; pools: string[]; earned?: string; times: number }[] = []
  scored?.ticks.forEach((t, tick) => {
    if (t.flow.whale) events.push({ tick, whale: true, pools: [], times: 1, earned: t.seats[seat]?.feeDelta ? money(t.seats[seat].feeDelta, true) : undefined })
    const pools = TIERS.filter((_, i) => t.flow.sniped[i]).map((x) => TIER_NAME[x])
    if (!pools.length) return
    const last = events.at(-1)
    if (last && !last.whale && last.pools.join() === pools.join()) Object.assign(last, { tick, times: last.times + 1 })
    else events.push({ tick, whale: false, pools, times: 1 })
  })
  return (
    <section>
      <h2>Order flow</h2>
      {events.length ? (
        <ol className="events">
          {events.slice(-6).reverse().map((e) => (
            <li key={`${e.tick}${e.whale}`} data-whale={e.whale}>
              <span>{e.tick}</span>
              <strong>{e.whale ? `Whale, ${WHALE_MULT}× volume` : `Snipers${e.times > 1 ? `, ${e.times} times` : ''}`}</strong>
              <span>{e.whale ? e.earned : e.pools.map((x) => <b key={x} className="chip">{x}</b>)}</span>
            </li>
          ))}
        </ol>
      ) : <p className="hint">Everyday trades so far</p>}
    </section>
  )
}

function Transactions({ game }: { game: Game }) {
  if (!game.feed.txs.length) return null
  return (
    <section>
      <h2>Rollup transactions</h2>
      <ul className="txs">
          {game.feed.txs.slice(0, 4).map((t) => (
            <li key={t.signature}>
              <span>{t.name}{!t.ok && ' (failed)'}</span>
              <a href={txUrl(t.signature)} target="_blank" rel="noreferrer">{t.signature.slice(0, 8)}…</a>
            </li>
          ))}
      </ul>
    </section>
  )
}

function Proof({ arena, game }: { arena: Arena; game: Game }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="proof" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Verify this round</summary>
      {open && <Verify arena={arena} me={game.me} snapshots={game.feed.snapshots} demo={demo} />}
    </details>
  )
}
