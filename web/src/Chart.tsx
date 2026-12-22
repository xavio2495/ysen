import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { percent, type Trader, usd } from './format.ts'

/** Prices are plain dollars and `x` runs 0..1 across the board: this file only draws. */
export type Band = Trader & { from: number; to: number; lo: number; hi: number; inRange: boolean; label: boolean }
type Props = {
  label: string
  line: { x: number; y: number }[]
  bands: Band[]
  centre: number
  /** Half of the visible price span, in bps. */
  span: number
  marks?: { x: number; y: number }[]
  /** Present while a range is being picked. */
  handles?: { reference: number; loBps: number; hiBps: number; onChange(loBps: number, hiBps: number): void }
}

const MIN_WIDTH = 10
const LIMIT = 5000
const AXIS = 74

function niceStep(raw: number) {
  const unit = 10 ** Math.floor(Math.log10(raw))
  return unit * ([1, 2, 5].find((m) => m * unit >= raw) ?? 10)
}

export function Chart({ label, line, bands, centre, span, marks = [], handles }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [{ w, h }, setSize] = useState({ w: 800, h: 420 })
  const [dragging, setDragging] = useState<'lo' | 'hi'>()
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const plot = w - AXIS
  const half = (centre * span) / 10_000
  const x = (f: number) => f * plot
  const y = (p: number) => h / 2 - ((p - centre) / half) * (h / 2)
  const step = niceStep((2 * half) / (h / 62))
  const grid: number[] = []
  for (let p = Math.ceil((centre - half) / step) * step; p < centre + half; p += step) grid.push(p)
  const digits = Math.min(4, Math.max(2, Math.ceil(-Math.log10(step))))
  const last = line.at(-1)
  const labelled = bands.filter((b) => b.label)

  function set(which: 'lo' | 'hi', bps: number) {
    const { loBps, hiBps, onChange } = handles!
    const v = Math.round(bps)
    if (which === 'lo') onChange(Math.max(-LIMIT, Math.min(v, hiBps - MIN_WIDTH)), hiBps)
    else onChange(loBps, Math.min(LIMIT, Math.max(v, loBps + MIN_WIDTH)))
  }
  function drag(e: PointerEvent) {
    if (!dragging || !handles) return
    const top = box.current!.getBoundingClientRect().top
    // Stops just short of the edge so the visible span never grows under the pointer.
    const at = Math.max(h * 0.02, Math.min(h * 0.98, e.clientY - top))
    set(dragging, ((centre + (1 - at / (h / 2)) * half) / handles.reference - 1) * 10_000)
  }
  function key(e: KeyboardEvent, which: 'lo' | 'hi', value: number) {
    const move = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]
    if (!move) return
    e.preventDefault()
    set(which, value + move)
  }

  return (
    <div className="chart" ref={box} onPointerMove={drag} onPointerUp={() => setDragging(undefined)} onPointerCancel={() => setDragging(undefined)}>
      <svg width={w} height={h} role="group" aria-label={label}>
        <defs>
          <clipPath id="plot"><rect width={plot} height={h} /></clipPath>
        </defs>
        {grid.map((p) => (
          <g key={p} className="grid">
            <line x1={0} x2={plot} y1={y(p)} y2={y(p)} />
            <text x={plot + 10} y={y(p)} dy="0.35em">{p.toFixed(digits)}</text>
          </g>
        ))}
        <g clipPath="url(#plot)">
          {bands.map((b, i) => {
            const top = y(b.hi)
            const height = Math.max(2, y(b.lo) - top)
            return (
              <g key={i} className={b.mine ? 'band mine' : 'band'} style={{ color: b.colour }} data-in={b.inRange}>
                <rect x={x(b.from)} width={Math.max(0, x(b.to - b.from))} y={top} height={height} className="fill" />
                <line x1={x(b.from)} x2={x(b.to)} y1={top} y2={top} />
                <line x1={x(b.from)} x2={x(b.to)} y1={top + height} y2={top + height} />
                {/* Labels step sideways so nested ranges stay readable. */}
                {b.label && (
                  <text x={x(b.to) - 12 - labelled.indexOf(b) * 42} y={Math.min(h - 8, Math.max(16, top + 15))} textAnchor="end">{b.code}</text>
                )}
              </g>
            )
          })}
          <polyline className="price" points={line.map((p) => `${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')} />
          {marks.map((m) => (
            <path key={m.x} className="whale" d={`M${x(m.x)} ${y(m.y) - 9}l6 -11h-12z`} />
          ))}
          {last && <circle className="now" cx={x(last.x)} cy={y(last.y)} r={5} />}
        </g>
        {last && (
          <g className="tag" transform={`translate(${plot + 2} ${Math.max(12, Math.min(h - 12, y(last.y)))})`}>
            <rect y={-12} width={AXIS - 2} height={24} rx={3} />
            <text x={(AXIS - 2) / 2} dy="0.35em" textAnchor="middle">{last.y.toFixed(3)}</text>
          </g>
        )}
        {handles && (['hi', 'lo'] as const).map((which) => {
          const bps = which === 'lo' ? handles.loBps : handles.hiBps
          const price = handles.reference * (1 + bps / 10_000)
          return (
            <g
              key={which}
              className="handle"
              role="slider"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={which === 'lo' ? 'Bottom of your range' : 'Top of your range'}
              aria-valuemin={which === 'lo' ? -LIMIT : handles.loBps + MIN_WIDTH}
              aria-valuemax={which === 'lo' ? handles.hiBps - MIN_WIDTH : LIMIT}
              aria-valuenow={bps}
              aria-valuetext={`${usd(price)}, ${percent(bps)} from the price`}
              transform={`translate(0 ${y(price)})`}
              onKeyDown={(e) => key(e, which, bps)}
              onPointerDown={(e) => {
                box.current!.setPointerCapture(e.pointerId)
                e.currentTarget.focus()
                setDragging(which)
              }}
            >
              <rect className="hit" y={-22} width={plot} height={44} />
              <line x2={plot} />
              <g transform={`translate(14 ${which === 'hi' ? -14 : 14})`}>
                <rect className="grip" y={-14} width={148} height={28} rx={4} />
                <path d="M12 -2l5 -6l5 6zM12 2l5 6l5 -6z" />
                <text x={32} dy="0.35em">{usd(price)} {percent(bps)}</text>
              </g>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
