'use client'
import dynamic from 'next/dynamic'
import { STAR } from './Star.tsx'

// These need localStorage, the page address or a live socket, so they never render on the server.
const loading = () => <p className="opening" role="status"><svg viewBox="0 0 100 100" aria-hidden="true"><path d={STAR} /></svg>Connecting to the market…</p>
const ssr = false

export const Play = dynamic(async () => { await import('./polyfill.ts'); return (await import('./App.tsx')).App }, { ssr, loading })
export const LivePrice = dynamic(async () => { await import('./polyfill.ts'); return (await import('./LivePrice.tsx')).LivePrice }, { ssr })
export const VerifyRound = dynamic(async () => { await import('./polyfill.ts'); return (await import('./VerifyRound.tsx')).VerifyRound }, { ssr, loading })
export const Results = dynamic(async () => { await import('./polyfill.ts'); return (await import('./Results.tsx')).Results }, { ssr, loading })
export const Account = dynamic(async () => { await import('./polyfill.ts'); return (await import('./Account.tsx')).Account }, { ssr, loading: () => <span className="me" /> })
