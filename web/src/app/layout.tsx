import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import '@fontsource-variable/archivo/wdth.css'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Ysen: be the market maker', template: '%s | Ysen' },
  description:
    'Pick a price range on live SOL, earn trading fees while the price stays inside, and beat the other ranges before the bell.',
}

export const viewport: Viewport = { themeColor: '#0b211f' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <div className="shell">
          <header className="site">
            <Link className="logo" href="/">Ysen</Link>
            <nav aria-label="Main">
              <Link href="/how-it-works">How it works</Link>
              <Link href="/crowns">Crowns</Link>
              <Link href="/verify">Verify</Link>
              <Link href="/checks">On chain</Link>
              <a href="https://github.com/xavio2495/ysen">GitHub</a>
            </nav>
            <Link className="button" href="/play">Play</Link>
          </header>
          <div id="content">{children}</div>
          <footer>
            <p>Solana devnet. Real SOL prices, with order flow drawn by verifiable randomness.</p>
            <p>
              Scoring uses loss-versus-rebalancing, from the paper by{' '}
              <a href="https://arxiv.org/abs/2208.06046">Milionis, Moallemi, Roughgarden and Zhang</a>.
            </p>
          </footer>
        </div>
      </body>
    </html>
  )
}
