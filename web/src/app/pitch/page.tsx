import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { BeamArt } from '../../BeamArt.tsx'
import { Deck } from '../../Deck.tsx'

export const metadata: Metadata = { title: 'Pitch' }

const explorer = (kind: 'address' | 'tx', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`

const PROOF = [
  ['The program', explorer('address', '3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg')],
  ['The arena, handed to the rollup', explorer('tx', '4YPPfXyfgbcY2APQWYwpFL8DSVQX9GrNn3dgAXfNwdEURhZ3n2SCuXCw367eMZ73dJGRoEAgFdkJt5UYQfxp5CaB')],
  ['Crown minted, round 2', explorer('tx', '4Q4QJWrQy3KZYon2yWCBdUPVJrtiPqX5QjJ2JDQHpNeSHc2ZKBJAtcCAeHBQJ2kjoRguPybBg1pebygcpMuUXb9D')],
  ['Crown minted, round 3', explorer('tx', 'U5oV6iuYqhFS3GWhDp2rujF2donwNPdYSBU8v3fYzThAd5st3cRuDWYhqtibvvYyVbxCNsgR2bdmAaWfYqCExyZ')],
]

const Points = ({ items, numbered }: { items: string[][]; numbered?: boolean }) => (
  <ul className="points" style={{ '--n': items.length } as React.CSSProperties}>
    {items.map(([name, text], i) => (
      <li className="tile" key={name} style={{ '--o': i - (items.length - 1) / 2 } as React.CSSProperties}>{numbered && <em>{i + 1}</em>}<strong>{name}</strong><span>{text}</span></li>
    ))}
  </ul>
)

const Slide = ({ title, line, children }: { title: string; line: string; children: React.ReactNode }) => (
  <section className="slide"><header><h2>{title}</h2><p>{line}</p></header>{children}</section>
)

export default function Page() {
  return (
    <main>
      <Deck>
        <section className="slide pair">
          <div><h1><Image src="/wordmark.svg" width={520} height={218} alt="Ysen" unoptimized /></h1><p>A one-minute market-making arena on Solana. Pick a price range, earn fees while SOL stays inside, and beat the house.</p></div>
          <BeamArt width={30} bps={6} crop label="A price inside a lit range" />
        </section>
        <Slide title="Why it matters" line="Every swap needs someone on the other side, quoting the price.">
          <Points items={[
            ['The other half of every swap', 'Liquidity providers decide how good on-chain markets are.'],
            ['Few have tried it', 'Most trading games ask you to bet on the price, not to make the market.'],
            ['A minute teaches it', 'Too narrow, too wide or too cheap a fee is something you see happen.'],
          ]} />
        </Slide>
        <Slide title="Fees are easy to see. Losses are not." line="Each price move lets a faster trader buy from the pool at the old price. The pool pays for it.">
          <div className="scale">
            <p className="fee-bar">Fees earned, on every dashboard</p>
            <p className="loss-bar">Lost to faster traders, rarely shown</p>
          </div>
        </Slide>
        <Slide title="How a round works" line="150 SOL prices in about 60 seconds, up to six seats.">
          <Points numbered items={[
            ['Pick', 'A range around the price, and a fee.'],
            ['Join', 'Three house traders fill free seats.'],
            ['Earn', 'Trades pay you while the price is inside.'],
            ['Move', 'Shift your range once, at a cost.'],
            ['Win', 'The best score takes the Crown.'],
          ]} />
        </Slide>
        <section className="slide pair shot">
          <div><h2>Both sides, live</h2><p>Fees to the right, losses to the left, for your range and every rival’s, at every price.</p></div>
          <Image src="/round-live.jpg" width={1170} height={712} alt="A live round: candles, your range, the timer and the ranking" sizes="(max-width: 760px) 100vw, 60vw" />
        </section>
        <Slide title="The fee is a real choice" line="Random order flow, drawn after the seats are filled, decides which fee pays.">
          <Points items={[
            ['0.05%', 'Takes most everyday trades, and earns little from each.'],
            ['0.30%', 'The middle ground.'],
            ['1.00%', 'Few trades, but each one pays well.'],
            ['Whales', 'One trade of 12 times the usual volume.'],
            ['Snipers', 'Fast traders who hit pools when the price jumps.'],
          ]} />
        </Slide>
        <Slide title="Why MagicBlock" line="A fair score needs an update at every price. The rollup makes that free for the player, with no game server.">
          <Points items={[
            ['Ephemeral Rollup', 'Scores every seat at every price.'],
            ['Hydra crank', 'Fires each tick, about every 400 ms.'],
            ['Price feed', 'Live SOL, read inside the rollup.'],
            ['VRF', 'Seeds the trades, whales included.'],
            ['Magic Action', 'Mints the Crown on Solana.'],
          ]} />
        </Slide>
        <Slide title="No wallet, no SOL, no pop-ups" line="A guest key made in the browser joins, starts and moves. It never holds funds.">
          <div className="counts"><p><strong>0 SOL</strong>needed to play</p><p><strong>60 s</strong>from first price to result</p></div>
        </Slide>
        <Slide title="Don’t trust the score. Recompute it." line="The account keeps every price, the seed and each range. Your browser scores the round again.">
          <div className="counts"><p><strong>2,121 of 2,121</strong>numbers matched in a recomputed round</p></div>
          <Link href="/verify">Verify a round</Link>
        </Slide>
        <Slide title="Live on Solana devnet" line="Open the program and the Crowns on Solana Explorer.">
          <div className="counts"><p><strong>16</strong>rounds settled</p><p><strong>12</strong>Crowns minted</p><p><strong>149 of 149</strong>ticks equal to the reference</p></div>
          <ul className="proof-links">{PROOF.map(([what, url]) => <li key={what}><a href={url} target="_blank" rel="noreferrer">{what}</a></li>)}</ul>
        </Slide>
        <section className="slide last">
          <h2>Be the market maker</h2>
          <Link className="button primary" href="/play">Play now</Link>
        </section>
      </Deck>
    </main>
  )
}
