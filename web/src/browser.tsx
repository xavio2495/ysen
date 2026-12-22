'use client'
import dynamic from 'next/dynamic'

// These need localStorage, the page address or a live socket, so they never render on the server.
const loading = () => <p className="opening" role="status">Connecting to the market…</p>
const ssr = false

export const Play = dynamic(async () => { await import('./polyfill.ts'); return (await import('./App.tsx')).App }, { ssr, loading })
export const Beam = dynamic(async () => { await import('./polyfill.ts'); return (await import('./Beam.tsx')).Beam }, { ssr, loading: () => <div className="beam" /> })
export const VerifyRound = dynamic(async () => { await import('./polyfill.ts'); return (await import('./VerifyRound.tsx')).VerifyRound }, { ssr, loading })
export const Results = dynamic(async () => { await import('./polyfill.ts'); return (await import('./Results.tsx')).Results }, { ssr, loading })
