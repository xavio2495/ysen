import type { Arena } from './arena.ts'
import { money, NOTIONAL, TIER_NAME, trader, usd } from './format.ts'
import { Solid } from './Solid.tsx'
import { ranking } from './replay.ts'

/** One bar per position: fees to the right of the line, losses to the left. A row dims while its range earns nothing. */
export function Scores({ arena, me, final }: { arena: Arena; me: string; final: boolean }) {
  const { seats, lastPrice } = arena
  const order = final ? ranking(seats) : seats.map((_, i) => i)
  const widest = Math.max(1, ...seats.flatMap((s) => [Number(s.fees), Number(s.lvr + s.cost)]))
  const width = (v: bigint) => `${(Number(v) / widest) * 50}%`
  return (
      <ol className="scores">
        {order.map((i, place) => {
          const s = seats[i]
          const who = trader(s, i, me)
          const inside = s.lo <= lastPrice && lastPrice <= s.hi
          const detail = `${money(s.fees)} fees, ${money(s.lvr + s.cost)} lost, on ${NOTIONAL}`
          return (
            <li key={i} className={who.mine ? 'row mine' : 'row'} data-in={final || inside}>
              <Solid who={who} />
              <div className="who">
                <strong>{final && `${place + 1}. `}{who.name}</strong>
                <span>{usd(s.lo)} to {usd(s.hi)}, {TIER_NAME[s.tier]} fee</span>
              </div>
              <div className="bar" role="img" title={detail} aria-label={detail}>
                <i className="loss" style={{ width: width(s.lvr + s.cost) }} />
                <i className="fee" style={{ width: width(s.fees) }} />
              </div>
              <output className="total">{money(s.score, true)}</output>
            </li>
          )
        })}
      </ol>
  )
}

