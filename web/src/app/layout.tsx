import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/archivo/wdth.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Ysen: play the market maker',
  description:
    'Pick a price range on live SOL, earn trading fees while the price stays inside, and beat the other ranges before the bell.',
}

export const viewport: Viewport = { themeColor: '#0f3431' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
