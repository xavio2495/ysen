'use client'
import dynamic from 'next/dynamic'

// The game needs localStorage, the page address and a live socket, so it never renders on the server.
export const Play = dynamic(
  async () => {
    await import('./polyfill.ts')
    return (await import('./App.tsx')).App
  },
  { ssr: false, loading: () => <p className="headline">Opening the arena…</p> },
)
