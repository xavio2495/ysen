import type { Metadata } from 'next'
import Link from 'next/link'
import { RangeLesson } from '../../RangeLesson.tsx'

export const metadata: Metadata = { title: 'How it works' }

export default function Page() {
  return (
    <main className="article">
      <div className="headline">
        <h1>You set the price. Traders come to you.</h1>
        <p>
          A market maker offers to buy and sell at all times. Each trade pays a fee. When the price moves, faster traders
          take the old price first, and that costs the market maker money.
        </p>
      </div>

      <section>
        <h2>Your range decides both</h2>
        <p>A narrow range puts more money behind each price, so it earns more and loses more. Move the slider to see it.</p>
        <RangeLesson />
      </section>

      <section>
        <h2>A round takes one minute</h2>
        <ol className="steps">
          <li><strong>Take a seat.</strong> Choose a range and a fee: 0.05%, 0.30% or 1.00%. A lower fee attracts more trades.</li>
          <li><strong>Start.</strong> House traders fill the free seats, and a random seed for the order flow arrives.</li>
          <li><strong>Watch.</strong> The first price sets the ranges. Each of the next 149 prices scores every seat.</li>
          <li><strong>Move once.</strong> You can centre your range on the current price one time, at a cost.</li>
          <li><strong>Win.</strong> The best score at the end wins, and a winning player receives a Crown card.</li>
        </ol>
      </section>

      <section>
        <h2>The score</h2>
        <p className="formula">score = fees − arbitrage loss − moving cost, minus the same sum for passive liquidity</p>
        <p>
          Passive liquidity spreads the same money over every price and never moves. A score above zero means your choices beat
          it. The arbitrage loss is called loss-versus-rebalancing. Milionis, Moallemi, Roughgarden and Zhang define it in{' '}
          <a href="https://arxiv.org/abs/2208.06046">their paper</a>.
        </p>
      </section>

      <section>
        <h2>Why it runs on a rollup</h2>
        <p>
          A fair score needs an update at every price. A MagicBlock Ephemeral Rollup makes those updates about every 400 ms,
          with no fee for you, and commits the result to Solana when the round ends.
        </p>
      </section>

      <Link className="button primary" href="/play">Play a round</Link>
    </main>
  )
}
