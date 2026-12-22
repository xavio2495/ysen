import { useMemo, useState } from 'react'
import { sq, TIERS } from '@ysen/scorer'
import { type Arena, FINISHED, VOID } from './arena.ts'
import { dollars, NOTIONAL, trader, usd } from './format.ts'
import { type Check, compare, replay } from './replay.ts'

const f = (n: number) => (n === 0 ? '0' : Math.abs(n) >= 0.001 ? n.toLocaleString('en', { maximumSignificantDigits: 5 }) : n.toExponential(3))

type Report = { ok: boolean; same: number; of: number; text: string; wrong: Check[] }

export function Verify({ arena, me, snapshots, demo, brief }: { arena: Arena; me: string; snapshots: ReadonlyMap<number, Arena>; demo: boolean; brief?: boolean }) {
  const r = useMemo(() => replay(arena), [arena])
  const last = r.ticks.length - 1
  const [picked, setPicked] = useState<number>()
  const [seat, setSeat] = useState(() => Math.max(0, arena.seats.findIndex((s) => s.owner === me)))
  const [report, setReport] = useState<Report>()
  const tick = Math.min(picked ?? last, last)
  if (last < 1) return <p className="note">The first tick has not been scored yet.</p>

  const t = r.ticks[tick]
  const s = t.seats[seat]
  const tier = arena.seats[seat].tier
  const poolFee = t.flow.fee[TIERS.indexOf(tier)]
  const inside = (p: bigint) => (p < s.lo ? s.lo : p > s.hi ? s.hi : p)
  const [a, b] = [inside(t.prev), inside(t.cur)]
  const move = (2 * Number(b - a)) / Number(a + b)
  const source = demo ? 'local simulation' : 'Arena account'
  const over = arena.status === FINISHED || arena.status === VOID
  const state = tick === last ? arena : snapshots.get(tick + 1)
  const checks = state && compare(state, r).filter((c) => !c.label.startsWith('Seat') || c.label.startsWith(`Seat ${seat + 1} `))

  function verifyMany() {
    const seen = [...snapshots.keys()].filter((n) => n <= arena.tickCount)
    for (let i = seen.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[seen[i], seen[j]] = [seen[j], seen[i]]
    }
    const sample = seen.slice(0, 100)
    const states = [...sample.map((n) => snapshots.get(n)!), arena]
    const all = states.flatMap((x) => compare(x, r))
    const wrong = all.filter((c) => c.account !== c.recomputed)
    const totals = `the ${over ? 'final' : 'latest'} totals`
    const against = demo ? "the local simulation’s own states, not a chain" : 'states received live from the rollup'
    const what = sample.length
      ? `${sample.length} random ${sample.length === 1 ? 'tick' : 'ticks'} and ${totals}, against ${against}`
      : `All ${last} ticks recomputed, then ${totals} compared with the ${source}`
    setReport({ ok: !wrong.length, wrong, same: all.length - wrong.length, of: all.length, text: what })
  }

  return (
    <div className="verify">
      {report ? (
        <div className="verdict" role="status" data-ok={report.ok}>
          <strong>{report.same.toLocaleString('en')} of {report.of.toLocaleString('en')}</strong>
          <p>numbers match exactly</p>
          <small>{report.text}</small>
          {report.wrong.slice(0, 5).map((c, i) => <p key={i}>{c.label}: {demo ? 'simulation' : 'account'} {String(c.account)}, recomputed {String(c.recomputed)}</p>)}
        </div>
      ) : (
        <button className="primary" type="button" onClick={verifyMany}>Recompute the round</button>
      )}

      {!brief && <details className="ticks">
      <summary>Look at one tick</summary>
      <div className="pick">
        <label>
          Tick <output>{tick}</output> of {last}
          <input type="range" min={1} max={last} value={tick} onChange={(e) => setPicked(Number(e.target.value))} />
        </label>
        <label>
          Position
          <select value={seat} onChange={(e) => setSeat(Number(e.target.value))}>
            {arena.seats.map((x, i) => <option key={i} value={i}>{trader(x, i, me).name}</option>)}
          </select>
        </label>
      </div>

      <p className="note">On a {NOTIONAL} position. L is liquidity, P price, r the price move.</p>
      <dl className="working">
        <dt>Price move</dt>
        <dd>
          {usd(t.prev)} to {usd(t.cur)}
          {a === b && t.prev !== t.cur ? ', all outside the range' : (a !== t.prev || b !== t.cur) && `, of which ${usd(a)} to ${usd(b)} is inside the range`}
        </dd>
        <dt>Arbitrage loss</dt>
        <dd>
          <span className="formula">L × √P × r² ÷ 4</span>
          <span>= {f(Number(s.liquidity) / 1e10)} × {f(Number(sq(b)) / 2 ** 32)} × ({f(move)})² ÷ 4</span>
          <b>= ${f(dollars(s.lvrDelta))}</b> <small>exact: {String(s.lvrDelta)}</small>
        </dd>
        <dt>Fees</dt>
        <dd>
          {s.active ? (
            <>
              <span className="formula">pool fees × L ÷ all liquidity in range</span>
              <span>= ${f(dollars(poolFee))} × {f(Number(s.liquidity) / 1e10)} ÷ {f(Number(t.depth) / 1e10)}</span>
              <b>= ${f(dollars(s.feeDelta))}</b> <small>exact: {String(s.feeDelta)}</small>
            </>
          ) : 'Outside the range, so nothing.'}
          {t.flow.whale && <span>A whale traded on this tick.</span>}
        </dd>
      </dl>

      {checks ? (
        <div className="scroll">
          <table>
            <caption>Totals after tick {tick}, in units of 10⁻¹⁵ of the stake</caption>
            <thead><tr><th>Number</th><th>{demo ? 'Simulation' : 'Account'}</th><th>Recomputed</th><th>Match</th></tr></thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.label} data-ok={c.account === c.recomputed}>
                  <th scope="row">{c.label}</th><td>{String(c.account)}</td><td>{String(c.recomputed)}</td>
                  <td>{c.account === c.recomputed ? 'Exact' : 'Differs'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="note">
          This browser has no {source} state for tick {tick}, so only the recomputed numbers are shown. Tick {last} can be compared with
          the {over ? 'final' : 'latest'} totals.
        </p>
      )}

      </details>}
    </div>
  )
}
