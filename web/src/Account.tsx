import { useMemo, useState } from 'react'
import { guestKey } from './chain.ts'
import { YOU } from './format.ts'
import { Solid } from './Solid.tsx'

/** The guest key that plays for this browser. Only its public address is shown. */
export function Account() {
  const address = useMemo(() => guestKey().publicKey.toBase58(), [])
  const [copied, setCopied] = useState(false)
  return (
    <>
      <button className="me" type="button" popoverTarget="account" aria-label="Your account"><Solid who={YOU} /></button>
      <div id="account" className="tray" popover="auto" onToggle={() => setCopied(false)}>
        <p>Guest account</p>
        <strong title={address}>{address.slice(0, 6)}…{address.slice(-6)}</strong>
        <button type="button" onClick={() => navigator.clipboard.writeText(address).then(() => setCopied(true), console.warn)}>
          {copied ? 'Copied' : 'Copy address'}
        </button>
      </div>
    </>
  )
}
