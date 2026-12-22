import { useMemo, useState } from 'react'
import { sq, TIERS } from '@ysen/scorer'
import { type Arena, FINISHED, VOID } from './arena.ts'
import { dollars, NOTIONAL, trader, usd } from './format.ts'
import { type Check, compare, replay } from './replay.ts'

const f = (n: number) => (n === 0 ? '0' : Math.abs(n) >= 0.001 ? n.toLocaleString('en', { maximumSignificantDigits: 5 }) : n.toExponential(3))

type Report = { ok: boolean; text: string; wrong: Check[] }

export function Verify({ arena, me, snapshots, demo }: { arena: Arena; me: string; snapshots: ReadonlyMap<number, Arena>; demo: boolean }) {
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
    const against = demo ? "the local simulation's own states (this checks the replay, not a chain)" : 'account states this browser received from the rollup during the round'
    const what = sample.length
      ? `${sample.length} random ticks against ${against}, plus ${totals}`
      : `${totals} only, after recomputing all ${last} ticks. No per-tick states were captured in this browser, because it was not connected while the round ran`
    setReport({ ok: !wrong.length, wrong, text: `Compared ${what}: ${all.length - wrong.length} of ${all.length} numbers are identical, to the last unit.` })
  }

  return (
    <div className="verify">
      <p>
        The round stores every price, the random seed and each range. This page scores the round again from those, with the
        reference scorer, and compares the result with the {source}.
      </p>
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

      <p className="note">Dollar amounts are for a notional {NOTIONAL} position. L is the liquidity it buys, P the price, r the price move.</p>
      <dl className="working">
        <dt>Price move</dt>
        <dd>
          {usd(t.prev)} to {usd(t.cur)}
          {(a !== t.prev || b !== t.cur) && `, of which ${usd(a)} to ${usd(b)} is inside the range`}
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
          ) : 'The price ended this tick outside the range, so it earned nothing.'}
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

      <button type="button" onClick={verifyMany}>Verify 100 random ticks</button>
      {report && (
        <div className="report" role="status" data-ok={report.ok}>
          <p>{report.text}</p>
          {report.wrong.slice(0, 5).map((c, i) => <p key={i}>{c.label}: {demo ? 'simulation' : 'account'} {String(c.account)}, recomputed {String(c.recomputed)}</p>)}
        </div>
      )}
      <p className="note">
        The loss formula is loss-versus-rebalancing, from “Automated Market Making and Loss-Versus-Rebalancing” by Milionis,
        Moallemi, Roughgarden and Zhang (<a href="https://arxiv.org/abs/2208.06046">arXiv 2208.06046</a>).
      </p>
    </div>
  )
}
