import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import '@fontsource-variable/geist'
import { Account } from '../browser.tsx'
import { Passage } from '../Passage.tsx'
import { STAR } from '../Star.tsx'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://ysen.xavio.dev'),
  title: { default: 'Ysen: be the market maker', template: '%s | Ysen' },
  description:
    'Pick a price range on live SOL, earn trading fees while the price stays inside, and beat the other ranges before the bell.',
  openGraph: { siteName: 'Ysen', type: 'website' },
}

export const viewport: Viewport = { themeColor: '#000000' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Passage />
        <div className="shell">
          <header className="site">
            <Link className="logo" href="/"><svg viewBox="0 0 100 100" aria-hidden="true"><path d={STAR} /></svg>Ysen</Link>
            <nav aria-label="Main">
              <Link href="/how-it-works">How it works</Link>
              <Link href="/crowns">Crowns</Link>
            </nav>
            <Link className="button" href="/play">Play</Link>
            <Account />
            <button className="burger" type="button" popoverTarget="menu" aria-label="Menu"><i /><i /></button>
            <nav id="menu" className="tray" popover="auto" aria-label="More">
              <Link className="small-only" href="/how-it-works">How it works</Link>
              <Link className="small-only" href="/crowns">Crowns</Link>
              <Link href="/verify">Verify a round</Link>
              <Link href="/pitch">Pitch</Link>
              <a href="/play?demo">Practice mode</a>
              <a href="https://github.com/xavio2495/ysen">GitHub</a>
              <p>Runs on Solana devnet, with real SOL prices. The score uses <a href="https://arxiv.org/abs/2208.06046">loss-versus-rebalancing</a> by Milionis, Moallemi, Roughgarden and Zhang.</p>
            </nav>
          </header>
          <div id="content">{children}</div>
        </div>
      </body>
    </html>
  )
}
