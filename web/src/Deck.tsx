'use client'
import { Children, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

/** Slides side by side. Swipe, wheel, arrow keys or the buttons move one slide at a time. */
export function Deck({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const count = Children.count(children)

  const move = useCallback((step: number) => {
    const el = box.current!
    const next = Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth) + step))
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: next * el.clientWidth, behavior: calm ? 'instant' : 'smooth' })
  }, [count])

  useEffect(() => {
    const el = box.current!
    let rest = 0
    const wheel = (e: WheelEvent) => {
      // Sideways wheels and trackpads already scroll the deck.
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.ctrlKey) return
      e.preventDefault()
      if (Date.now() < rest || Math.abs(e.deltaY) < 8) return
      rest = Date.now() + 700
      move(Math.sign(e.deltaY))
    }
    const key = (e: KeyboardEvent) => {
      const step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      move(step)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
    }
  }, [move])

  return (
    <div className="deck">
      <div className="slides" ref={box} tabIndex={0} role="region" aria-label="Slides" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {children}
      </div>
      <nav aria-label="Slides">
        <button type="button" onClick={() => move(-1)} disabled={at === 0} aria-label="Previous slide" />
        <progress value={at + 1} max={count} aria-label={`Slide ${at + 1} of ${count}`} />
        <button type="button" onClick={() => move(1)} disabled={at === count - 1} aria-label="Next slide" />
      </nav>
    </div>
  )
}
