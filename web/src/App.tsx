import { useMemo, useRef, useState } from 'react'
import { HOUSE, liq, NOISE_WEIGHT, range as rangeAt, rebalanceCost, type Tier, TIERS, WHALE_MULT } from '@ysen/scorer'
import { type Arena, FINISHED, HOUSE_SEAT, LIVE, LOBBY, MAX_SEATS, STARTING, VOID } from './arena.ts'
import { isDone, isOverdue, txUrl, useChain } from './chain.ts'
import { type Band, Chart } from './Chart.tsx'
import { useDemo } from './demo.ts'
import { money, NOTIONAL, percent, TIER_NAME, trader, usd } from './format.ts'
import type { Game } from './game.ts'
import { ranking, type Replay, replay, strength } from './replay.ts'
import { Jacket, Scores } from './Scores.tsx'
import { Verify } from './Verify.tsx'

const params = new URLSearchParams(location.search)
const wanted = params.get('arena') ?? '1'
const arenaId = /^\d{1,18}$/.test(wanted) ? BigInt(wanted) : 1n
const demo = params.has('demo')

const Demo = () => <Floor game={useDemo()} />
const Chain = () => <Floor game={useChain(arenaId)} />
export const App = () => (demo ? <Demo /> : <Chain />)

const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n]
const NOISE_TOTAL = Number(NOISE_WEIGHT.reduce((a, b) => a + b))
const list = new Intl.ListFormat('en')

const TIER_HELP: Record<Tier, string> = {
  5: 'Busiest pool, smallest cut per trade. Arbitrage traders start paying you after a 0.05% move.',
  30: 'Fewer trades, bigger cut. Arbitrage traders stay away until the price has moved 0.30%.',
  100: 'Few trades, biggest cut. It takes a 1% move before arbitrage traders pay you.',
}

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

  return (
    <>
      <header className="top">
        <a className="logo" href={location.pathname + location.search}>Ysen</a>
        <p className="link" data-state={feed.connection}>
          {{ live: 'Live SOL price connected', connecting: 'Connecting to the live price', down: 'Connection lost, reconnecting' }[feed.connection]}
        </p>
        <p className="me">
          <Jacket who={{ code: 'YOU', colour: '#ffc83d' }} />
          {demo ? 'Local player' : <span title={me}>Guest {me.slice(0, 4)}…{me.slice(-4)}</span>}
        </p>
      </header>

      {demo && (
        <p className="banner">
          <strong>Local simulation.</strong> This round runs only in your browser, with the same scoring code. Nothing is sent to a
          blockchain. <a href={location.pathname}>Play on devnet</a>
        </p>
      )}

      <main>
        <Headline arena={arena} seat={seat} recording={recording?.name} />
        {(game.error ?? feed.problem) && <p className="alert" role="alert">{game.error ?? feed.problem}</p>}
        {recording && (
          <p className="replay">
            <strong>Replay of recorded prices:</strong> {recording.name}. SOL prices recorded on {date(recording.recordedAt)}, not the live market.
          </p>
        )}

        <div className="desk">
          <div className="board">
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
        {(!arena || arena.status === LOBBY) && <HowItWorks />}
      </main>

      <footer>
        <p>Solana devnet. Real SOL prices, with order flow drawn by verifiable randomness.</p>
        <p>
          Scoring uses loss-versus-rebalancing, from the paper by{' '}
          <a href="https://arxiv.org/abs/2208.06046">Milionis, Moallemi, Roughgarden and Zhang</a>.
          {!demo && <> <a href="?demo">Practise in a local simulation</a></>}
        </p>
      </footer>
    </>
  )
}

function Headline({ arena, seat, recording }: { arena?: Arena | null; seat: number; recording?: string }) {
  if (arena?.status === VOID)
    return <div className="headline"><h1>Round voided</h1><p>Prices or the random draw stopped arriving, so nobody won. Nothing was lost.</p></div>
  if (arena?.status === FINISHED) {
    const order = ranking(arena.seats)
    const best = trader(arena.seats[order[0]], order[0], arena.seats[seat]?.owner ?? '')
    const place = order.indexOf(seat)
    return (
      <div className="headline">
        <h1>{place === 0 ? 'You win the round' : `${best.name} wins the round`}</h1>
        {place > 0 && <p>You finished {ordinal(place)} of {order.length} with {money(arena.seats[seat].score, true)} against the benchmark.</p>}
        {place === 0 && <p>Your range beat every other trader with {money(arena.seats[seat].score, true)} against the benchmark.</p>}
      </div>
    )
  }
  if (arena?.status === LIVE || arena?.status === STARTING)
    return <div className="headline small"><h1>Round {String(arena.round)}{recording ? `: ${recording}` : ': live SOL'}</h1></div>
  return (
    <div className="headline">
      <h1>Pick a price range. Earn while SOL stays inside.</h1>
      <p>
        You are the market maker. Trades inside your range pay you fees; price moves cost you money to faster traders. The best
        range at the bell wins.
      </p>
    </div>
  )
}

const LOBBY_WINDOW = 60_000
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
  const base = zoom ?? (replay ? 200 : 40)
  const edge = pick ? Math.max(-pick.loBps, pick.hiBps) : 0
  const span = Math.max(base, edge * 1.02)
  // Holds still while the price wanders, so the board does not slide under the pointer.
  const held = useRef(0)
  if (reference === undefined) return <p className="empty">Waiting for the first SOL price…</p>
  const p = Number(reference) / 1e8
  if (Math.abs(p / held.current - 1) * 10_000 > span * 0.4 || replay || !held.current) held.current = p
  const now = prices.at(-1)?.at ?? 0
  const line = prices
    .filter((q) => q.at > now - LOBBY_WINDOW)
    .map((q) => ({ x: NOW_AT * (1 - (now - q.at) / LOBBY_WINDOW), y: Number(q.price) / 1e8 }))
  const at = (bps: number) => p * (1 + bps / 10_000)
  const bands: Band[] = (arena?.seats ?? []).map((s, i) => ({
    ...trader(s, i, me), from: NOW_AT, to: 1, lo: at(s.loBps), hi: at(s.hiBps), inRange: true, label: true,
  }))
  if (pick) bands.push({ code: 'YOU', name: 'You', colour: '#ffc83d', mine: true, from: NOW_AT, to: 1, lo: at(pick.loBps), hi: at(pick.hiBps), inRange: true, label: true })
  return (
    <>
      <Chart
        label={`SOL price ${usd(p)} with the ranges for the next round`}
        line={replay ? [{ x: NOW_AT, y: p }] : line}
        bands={bands}
        centre={held.current}
        span={span}
        handles={pick && { reference: p, loBps: pick.loBps, hiBps: pick.hiBps, onChange: (loBps, hiBps) => pick.set({ loBps, hiBps }) }}
      />
      <fieldset className="zoom">
        <legend>Zoom</legend>
        {[40, 200, 1000].map((z) => (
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
  const marks = scored?.ticks.flatMap((t, i) => (t.flow.whale ? [{ x: x(i), y: Number(t.cur) / 1e8 }] : []))
  return <Chart label={`SOL price during the round, now ${usd(lastPrice)}, with every trader's range`} line={line} bands={bands} centre={entry} span={span} marks={marks} />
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
          <optgroup label="Replay of recorded prices">
            {playable.map((s) => <option key={s.id} value={s.id}>Replay: {s.name}</option>)}
          </optgroup>
        </select>
      </label>

      {seated ? (
        <p className="seated">
          Your seat: {percent(arena!.seats[seat].loBps)} to {percent(arena!.seats[seat].hiBps)}, {TIER_NAME[arena!.seats[seat].tier]} fee.
          The range is set around the first price of the round.
        </p>
      ) : (
        <>
          <fieldset className="range">
            <legend>Your range</legend>
            <p>Drag the two yellow handles, or type.</p>
            <Edge label="Bottom" bps={range.loBps} onChange={(loBps) => setRange({ ...range, loBps })} />
            <Edge label="Top" bps={range.hiBps} onChange={(hiBps) => setRange({ ...range, hiBps })} />
            {valid ? (
              <p className="tradeoff">
                Inside this range your money earns <strong>{share.toLocaleString('en', { maximumFractionDigits: 0 })} times</strong> the
                fees of money spread over every price, and loses more to each price move. Outside it, you earn nothing.
              </p>
            ) : (
              <p className="tradeoff bad" role="alert">The top must be at least 0.10% above the bottom, and both within 50% of the price.</p>
            )}
          </fieldset>
          <fieldset className="tiers">
            <legend>Fee you charge</legend>
            {TIERS.map((t, i) => (
              <label key={t}>
                <input type="radio" name="tier" checked={tier === t} onChange={() => setTier(t)} />
                <span><b>{TIER_NAME[t]}</b> {Math.round((100 * Number(NOISE_WEIGHT[i])) / NOISE_TOTAL)}% of everyday trading</span>
              </label>
            ))}
            <p>{TIER_HELP[tier]}</p>
          </fieldset>
        </>
      )}

      {arena === null ? (
        <div className="closed">
          <p>Arena {String(arenaId)} is not open on devnet yet. The price on the board is live.</p>
          <a className="button" href="?demo">Play a local simulation</a>
        </div>
      ) : (
        <>
          <button className="primary" disabled={!arena || !!game.busy || paid || (!seated && (!valid || full)) || (seated && !market && !reference)}>
            {game.busy ?? (seated ? 'Start the round' : 'Take a seat')}
          </button>
          <p className="hint">
            {!arena ? 'Loading the arena…'
              : paid ? 'This arena charges an entry fee. Guests can watch it, but not join.'
              : full && !seated ? 'Every seat is taken. Wait for the next round.'
              : seated ? `${arena.seatCount} of ${MAX_SEATS} seats taken. House traders ${list.format(HOUSE.map((h) => h.name))} fill free seats at the start.`
              : 'No wallet and no sign-up. Your browser makes a guest key that holds no money.'}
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
      <p className="clock" role="timer">
        {closing ? 'Time' : arena.status === STARTING ? 'Get ready' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
      </p>
      <p>{closing ? 'Closing the round and saving the result.'
        : arena.status === STARTING ? 'Drawing the random order flow.'
        : `left to play. ${arena.tickCount} of ${arena.ticksTotal} prices scored.`}</p>
      <progress value={arena.tickCount} max={arena.ticksTotal} aria-label="Round progress" />

      {s && arena.tickCount > 0 && !closing && (
        <>
          <p className="state" data-in={inside} role="status">
            {inside ? 'The price is in your range. You are earning fees.' : 'The price left your range. You earn nothing until it comes back.'}
          </p>
          {s.rebalanceTick ? (
            <p className="hint">You moved your range at price {s.rebalanceTick}. One move per round.</p>
          ) : (
            <>
              <button className="primary" type="button" disabled={!!game.busy} onClick={() => game.rebalance(s.loBps, s.hiBps)}>
                {game.busy ?? `Move my range to ${usd(p)}`}
              </button>
              <p className="hint">Costs about {money(cost)} of your score. You can do this once per round.</p>
            </>
          )}
        </>
      )}
      {!s && <p className="hint">You are watching this round. Take a seat when it ends.</p>}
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
      {winner >= 0 && (
        <div className="podium">
          <Jacket who={trader(arena.seats[winner], winner, game.me)} />
          <p>
            <strong>{trader(arena.seats[winner], winner, game.me).name}</strong>
            {money(arena.seats[winner].score, true)} per {NOTIONAL}
          </p>
        </div>
      )}
      {crown ? (
        <p>
          <a href={crown.url} target="_blank" rel="noreferrer">{crown.minted ? 'See the Crown card on Solana' : 'Crown card address'}</a>
          {crown.minted
            ? seat === winner && '. It belongs to the guest key in this browser.'
            : '. Waiting for it to appear on Solana devnet.'}
        </p>
      ) : winner >= 0 && (
        <p>{demo ? 'A local simulation mints no Crown card.' : arena.seats[winner].kind === HOUSE_SEAT ? 'House traders win no Crown card.' : 'Looking for the Crown card…'}</p>
      )}
      <button className="primary" type="button" disabled={!!game.busy} onClick={game.next}>{game.busy ?? 'Play the next round'}</button>
    </div>
  )
}

function Events({ scored, seat }: { scored?: Replay; seat: number }) {
  // Snipers can strike on every tick of a fast market, so a run of the same strike is one line.
  const events: { tick: number; kind: string; text: string; times: number }[] = []
  scored?.ticks.forEach((t, tick) => {
    if (t.flow.whale) {
      const earned = t.seats[seat]?.feeDelta ? ` You earned ${money(t.seats[seat].feeDelta)}.` : ''
      events.push({ tick, kind: 'whale', times: 1, text: `A whale trades ${WHALE_MULT} times the usual volume.${earned}` })
    }
    const pools = TIERS.filter((_, i) => t.flow.sniped[i]).map((x) => TIER_NAME[x])
    if (!pools.length) return
    const text = `Snipers hit the ${list.format(pools)} ${pools.length > 1 ? 'pools' : 'pool'} after a price jump.`
    const last = events.at(-1)
    if (last?.text === text) Object.assign(last, { tick, times: last.times + 1 })
    else events.push({ tick, kind: 'sniper', times: 1, text })
  })
  return (
    <section>
      <h2>Order flow by tick</h2>
      {events.length ? (
        <ol className="events">
          {events.slice(-7).reverse().map((e) => (
            <li key={e.kind + e.tick} className={e.kind}><span>{e.tick}</span>{e.text}{e.times > 1 && ` ${e.times} times running.`}</li>
          ))}
        </ol>
      ) : <p className="hint">Everyday trades so far. Whales and snipers show up here.</p>}
    </section>
  )
}

function Transactions({ game }: { game: Game }) {
  return (
    <section>
      <h2>Rollup transactions</h2>
      {game.feed.txs.length ? (
        <ul className="txs">
          {game.feed.txs.slice(0, 7).map((t) => (
            <li key={t.signature}>
              <span>{t.name}{!t.ok && ' (failed)'}</span>
              <a href={txUrl(t.signature)} target="_blank" rel="noreferrer">{t.signature.slice(0, 8)}…</a>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Every scored price is a transaction. They appear here as they land.</p>}
    </section>
  )
}

function Proof({ arena, game }: { arena: Arena; game: Game }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="proof" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Verify one tick</summary>
      {open && <Verify arena={arena} me={game.me} snapshots={game.feed.snapshots} demo={demo} />}
    </details>
  )
}

const HowItWorks = () => (
  <section className="how">
    <h2>How a round is scored</h2>
    <dl>
      <div><dt>You earn fees</dt><dd>Every tick, traders swap SOL. If the price is inside your range, you get a share of their fees. A narrower range gets a bigger share.</dd></div>
      <div><dt>You pay for price moves</dt><dd>When SOL moves, faster traders buy from you at the old price. That loss grows with the square of the move, and with how narrow your range is.</dd></div>
      <div><dt>You are measured against doing nothing</dt><dd>Your score is fees minus losses, compared with the same money spread passively over every price.</dd></div>
    </dl>
  </section>
)
