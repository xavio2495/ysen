import type { Arena } from './arena.ts'
import { money, NOTIONAL, TIER_NAME, trader, type Trader, usd } from './format.ts'
import { ranking } from './replay.ts'

export const Jacket = ({ who }: { who: Pick<Trader, 'code' | 'colour'> }) => (
  <span className="jacket" style={{ background: who.colour }} aria-hidden="true">{who.code}</span>
)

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
          Dollars on a notional {NOTIONAL} position. <span className="key loss">Arbitrage loss and costs</span>{' '}
          <span className="key fee">Fees earned</span>
        </p>
      </header>
      <ol>
        {order.map((i, place) => {
          const s = seats[i]
          const who = trader(s, i, me)
          const inside = s.lo <= lastPrice && lastPrice <= s.hi
          return (
            <li key={i} className={who.mine ? 'row mine' : 'row'}>
              <Jacket who={who} />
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
                <span>{money(s.lvr)} arbitrage loss{s.cost > 0n && `, ${money(s.cost)} to move`}</span>
              </div>
              <output className="total">{money(s.score, true)}</output>
              {!final && <span className="inside" data-in={inside}>{inside ? 'In range' : 'Out of range'}</span>}
            </li>
          )
        })}
        <li className="row bench">
          <span className="jacket" aria-hidden="true">0</span>
          <div className="who">
            <strong>Passive benchmark</strong>
            <span>Same money across every price</span>
          </div>
          <div className="bar" aria-hidden="true">
            <i className="loss" style={{ width: width(benchLvr) }} />
            <i className="fee" style={{ width: width(benchFees) }} />
          </div>
          <div className="split">
            <span>{money(benchFees)} fees</span>
            <span>{money(benchLvr)} arbitrage loss</span>
          </div>
          <span className="total">Zero line</span>
        </li>
      </ol>
      <p className="note">
        Score = fees − arbitrage loss − moving cost, minus the same sum for the passive benchmark.
      </p>
    </section>
  )
}

