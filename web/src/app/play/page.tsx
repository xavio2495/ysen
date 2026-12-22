import type { Metadata } from 'next'
import { Play } from '../../browser.tsx'

export const metadata: Metadata = { title: 'Play' }

export default function Page() {
  return <Play />
}
