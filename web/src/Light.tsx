'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef } from 'react'

const PIECES = '#content :is(h1, .link, .me, .board, .ticket, .beam-art, .readout > div, .beam > input, .go > *, .scenes li, .lesson, .sum > *, .chain li, .facts > div, .article h2, .note, .results li, .row, .tape section, .proof, .article > .button)'
const LEAVE = 420

/**
 * The way from one page to the next: the page is pulled into the logo's star, then the star's light
 * sweeps the new page and each piece lands where it passes (the landing half is in the stylesheet).
 */
export function Light() {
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
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return
      if (a.origin !== location.origin || a.pathname === location.pathname) return
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      e.preventDefault()
      const go = () => router.push(a.pathname + a.search + a.hash)
      // A second press does not wait.
      if (leaving.current) { leaving.current.end(); go(); return }

      const star = document.querySelector('.logo svg')!.getBoundingClientRect()
      const moves = [...document.querySelectorAll<HTMLElement>(PIECES)].flatMap((el) => {
        const box = el.getBoundingClientRect()
        if (!box.width || box.bottom < 0 || box.top > innerHeight) return []
        const [dx, dy] = [star.left - box.left - box.width / 2, star.top - box.top - box.height / 2]
        return el.animate(
          [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate(${dx * 0.6}px, ${dy * 0.6}px) scale(0.3)` }],
          { duration: 300, delay: Math.min(120, Math.hypot(dx, dy) / 10), easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
        )
      })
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

  return path === '/' ? null : <div className="sweep" key={path} aria-hidden="true"><i /></div>
}
