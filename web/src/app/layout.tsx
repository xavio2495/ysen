import type { Metadata, Viewport } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import '@fontsource-variable/geist'
import { Account } from '../browser.tsx'
import { Passage } from '../Passage.tsx'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://ysen.xavio.dev'),
  title: { default: 'Ysen: be the market maker', template: '%s | Ysen' },
  description:
    'Pick a price range on live SOL, earn trading fees while the price stays inside, and beat the other ranges before the bell.',
  icons: '/logo.svg',
  openGraph: { siteName: 'Ysen', type: 'website' },
}

export const viewport: Viewport = { themeColor: '#050405' }

const REPO = 'https://github.com/xavio2495/ysen'
const GitHub = () => <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Passage />
        <div className="shell">
          <header className="site">
            <Link className="logo" href="/"><Image src="/wordmark.svg" width={81} height={34} alt="Ysen home" unoptimized priority /></Link>
            <nav aria-label="Main">
              <Link href="/how-it-works">How it works</Link>
              <Link href="/crowns">Leaderboard</Link>
              <Link href="/verify">Verify</Link>
              <Link href="/pitch">Pitch</Link>
              <a href="/play?demo">Practice</a>
            </nav>
            <a className="github" href={REPO} aria-label="Ysen on GitHub"><GitHub /></a>
            <Link className="button" href="/play">Play</Link>
            <Account />
            <button className="burger" type="button" popoverTarget="menu" aria-label="Menu"><i /><i /></button>
            <nav id="menu" className="tray" popover="auto" aria-label="More">
              <Link href="/how-it-works">How it works</Link>
              <Link href="/crowns">Leaderboard</Link>
              <Link href="/verify">Verify a round</Link>
              <Link href="/pitch">Pitch</Link>
              <a href="/play?demo">Practice mode</a>
              <a className="with-icon" href={REPO}><GitHub />GitHub</a>
              <p>Runs on Solana devnet, with real SOL prices. The score uses <a href="https://arxiv.org/abs/2208.06046">loss-versus-rebalancing</a> by Milionis, Moallemi, Roughgarden and Zhang.</p>
            </nav>
          </header>
          <div id="content">{children}</div>
        </div>
      </body>
    </html>
  )
}
