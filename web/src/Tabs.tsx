import { type KeyboardEvent, type ReactNode, useId, useState } from 'react'

/** Only the open panel is drawn. Arrow keys move between tabs. */
export function Tabs({ label, tabs }: { label: string; tabs: { name: string; body: ReactNode }[] }) {
  const id = useId()
  const [open, setOpen] = useState(0)
  const key = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = (open + step + tabs.length) % tabs.length
    setOpen(next)
    ;(e.currentTarget.children[next] as HTMLElement).focus()
  }
  return (
    <section className="tabs">
      <div role="tablist" aria-label={label} onKeyDown={key}>
        {tabs.map((t, i) => (
          <button key={t.name} type="button" role="tab" id={`${id}t${i}`} aria-controls={`${id}p`} aria-selected={i === open} tabIndex={i === open ? 0 : -1} onClick={() => setOpen(i)}>{t.name}</button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}p`} aria-labelledby={`${id}t${open}`} key={open}>{tabs[open].body}</div>
    </section>
  )
}
