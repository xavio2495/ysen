'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Trail } from './Trail.tsx'

const PIECES = '#content :is(h1, .chip, .tile, .board, .ticket, .tabs, .beam > .beam-art, .readout > div, .beam > input, .go > *)'
const LEAVE = 300

/**
 * The way from one page to the next: the pieces fade back, then a ball flies round the new page and
 * they land in its wake (the landing half is in the stylesheet).
 */
export function Passage() {
  const path = usePathname()
  const router = useRouter()
  const first = useRef(path)
  const leaving = useRef<{ end: () => void }>(undefined)

  useLayoutEffect(() => {
    leaving.current?.end()
    // The full intro plays once; after that every page builds faster.
    if (path !== first.current) document.documentElement.dataset.seen = ''
  }, [path])

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
      a?.closest<HTMLElement>('[popover]')?.hidePopover()
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return
      if (a.origin !== location.origin || a.pathname === location.pathname || a.search) return
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      e.preventDefault()
      const go = () => router.push(a.pathname + a.search + a.hash)
      // A second press does not wait.
      if (leaving.current) { leaving.current.end(); go(); return }

      const moves = [...document.querySelectorAll<HTMLElement>(PIECES)].map((el, i) =>
        el.animate(
          [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px) scale(0.94)' }],
          { duration: 200, delay: Math.min(i, 8) * 15, easing: 'ease-in', fill: 'forwards' },
        ))
      const push = setTimeout(go, LEAVE)
      // If the next page never comes, this one returns.
      const giveUp = setTimeout(() => leaving.current?.end(), 5000)
      leaving.current = {
        end: () => {
          clearTimeout(push)
          clearTimeout(giveUp)
          for (const m of moves) m.cancel()
          leaving.current = undefined
        },
      }
    }
    // Ahead of the links' own handling, which then sees the click as taken.
    document.addEventListener('click', click, true)
    return () => document.removeEventListener('click', click, true)
  }, [router])

  return path === '/' ? null : <Trail key={path} />
}
