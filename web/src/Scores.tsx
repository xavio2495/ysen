import type { Arena } from './arena.ts'
import { money, NOTIONAL, TIER_NAME, trader, usd } from './format.ts'
import { Solid } from './Solid.tsx'
import { ranking } from './replay.ts'

/** One bar per position: fees to the right of the line, losses to the left. */
export function Scores({ arena, me, final }: { arena: Arena; me: string; final: boolean }) {
  const { seats, benchFees, benchLvr, lastPrice } = arena
  const order = final ? ranking(seats) : seats.map((_, i) => i)
  const widest = Math.max(1, ...seats.flatMap((s) => [Number(s.fees), Number(s.lvr + s.cost)]))
  const width = (v: bigint) => `${(Number(v) / widest) * 50}%`
  return (
    <section className="scores" aria-labelledby="scores-title">
      <header>
        <h2 id="scores-title">{final ? 'Final ranking' : 'Who is ahead'}</h2>
        <p>
          <span className="key loss">Losses</span>{' '}
          <span className="key fee">Fees</span>{' '}
          <span>on {NOTIONAL}</span>
        </p>
      </header>
      <ol>
        {order.map((i, place) => {
          const s = seats[i]
          const who = trader(s, i, me)
          const inside = s.lo <= lastPrice && lastPrice <= s.hi
          return (
            <li key={i} className={who.mine ? 'row mine' : 'row'}>
              <Solid who={who} />
              <div className="who">
                <strong>{final && `${place + 1}. `}{who.name}</strong>
                <span>{usd(s.lo)} to {usd(s.hi)}, {TIER_NAME[s.tier]} fee</span>
              </div>
              <div className="bar" aria-hidden="true">
                <i className="loss" style={{ width: width(s.lvr + s.cost) }} />
                <i className="fee" style={{ width: width(s.fees) }} />
              </div>
              <div className="split">
                <span>{money(s.fees)} fees</span>
                <span>{money(s.lvr + s.cost)} lost</span>
              </div>
              <output className="total">{money(s.score, true)}</output>
              {!final && <span className="inside" data-in={inside}>{inside ? 'In range' : 'Out of range'}</span>}
            </li>
          )
        })}
        <li className="row bench">
          <span className="solid" />
          <div className="who">
            <strong>Baseline</strong>
            <span>Money spread over every price</span>
          </div>
          <div className="bar" aria-hidden="true">
            <i className="loss" style={{ width: width(benchLvr) }} />
            <i className="fee" style={{ width: width(benchFees) }} />
          </div>
          <div className="split">
            <span>{money(benchFees)} fees</span>
            <span>{money(benchLvr)} lost</span>
          </div>
          <span className="total">$0.00</span>
        </li>
      </ol>
    </section>
  )
}

