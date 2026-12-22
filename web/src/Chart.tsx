import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { candles } from './candles.ts'
import { percent, type Trader, usd } from './format.ts'

/** Prices are plain dollars and `x` runs 0..1 across the board: this file only draws. */
export type Band = Trader & { from: number; to: number; lo: number; hi: number; inRange: boolean; label: boolean }
type Props = {
  label: string
  line: { x: number; y: number }[]
  /** Joins the points of `line` that share a number into one candle. */
  group(i: number): number
  /** Dollars traded at each point of `line`. */
  volume?: { size: number; whale: boolean }[]
  /** Labels along the time axis. */
  times?: { x: number; text: string }[]
  bands: Band[]
  centre: number
  /** Half of the visible price span, in bps. */
  span: number
  /** Present while a range is being picked. */
  handles?: { reference: number; loBps: number; hiBps: number; onChange(loBps: number, hiBps: number): void }
}

const MIN_WIDTH = 10
const LIMIT = 5000
const AXIS = 74
/** One trader's bracket beside the plot. */
const LANE = 20

function niceStep(raw: number) {
  const unit = 10 ** Math.floor(Math.log10(raw))
  return unit * ([1, 2, 5].find((m) => m * unit >= raw) ?? 10)
}

export function Chart({ label, line, bands, centre, span, group, volume, times = [], handles }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [{ w, h }, setSize] = useState({ w: 800, h: 420 })
  const [dragging, setDragging] = useState<'lo' | 'hi'>()
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const others = bands.filter((b) => b.label && !b.mine)
  const plot = w - AXIS - others.length * LANE
  const foot = times.length ? 22 : 0
  const strip = volume ? Math.min(64, h * 0.16) : 0
  const ph = h - strip - foot
  const half = (centre * span) / 10_000
  const x = (f: number) => f * plot
  const y = (p: number) => ph / 2 - ((p - centre) / half) * (ph / 2)
  const step = niceStep((2 * half) / (ph / 62))
  const grid: number[] = []
  for (let p = Math.ceil((centre - half) / step) * step; p < centre + half; p += step) grid.push(p)
  const digits = Math.min(4, Math.max(2, Math.ceil(-Math.log10(step))))
  const last = line.at(-1)
  const bars = candles(line, group, volume)
  const biggest = Math.max(...bars.map((c) => c.size), 1)
  // As wide as a full candle, also while the newest one is still filling.
  const pitch = Math.max(0, ...bars.slice(1).map((c, i) => c.x0 - bars[i].x0))
  const wide = pitch ? Math.max(3, Math.min(16, x(pitch) * 0.62)) : 8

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
    const at = Math.max(ph * 0.02, Math.min(ph * 0.98, e.clientY - top))
    set(dragging, ((centre + (1 - at / (ph / 2)) * half) / handles.reference - 1) * 10_000)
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
          <clipPath id="plot"><rect width={plot} height={ph} /></clipPath>
          <clipPath id="lanes"><rect x={plot} width={others.length * LANE} height={ph} /></clipPath>
        </defs>
        {grid.map((p) => (
          <g key={p} className="grid">
            <line x1={0} x2={plot} y1={y(p)} y2={y(p)} />
            <text x={w - AXIS + 10} y={y(p)} dy="0.35em">{p.toFixed(digits)}</text>
          </g>
        ))}
        <g clipPath="url(#plot)">
          {bands.filter((b) => b.mine).map((b, i) => {
            const top = y(b.hi)
            const height = Math.max(2, y(b.lo) - top)
            return (
              <g key={i} className="band" data-in={b.inRange}>
                <rect x={x(b.from)} width={Math.max(0, x(b.to - b.from))} y={top} height={height} className="fill" />
                <line x1={x(b.from)} x2={x(b.to)} y1={top} y2={top} />
                <line x1={x(b.from)} x2={x(b.to)} y1={top + height} y2={top + height} />
                {b.label && !handles && <text x={x(b.to) - 12} y={Math.min(ph - 8, Math.max(18, top + 18))} textAnchor="end">Your range</text>}
              </g>
            )
          })}
          {last && <line className="level" x2={plot} y1={y(last.y)} y2={y(last.y)} />}
          {bars.map((c) => {
            const cx = x((c.x0 + c.x1) / 2)
            const top = y(Math.max(c.open, c.close))
            return (
              <g key={c.x0} className="candle" data-up={c.close >= c.open}>
                <line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} />
                <rect x={cx - wide / 2} width={wide} y={top} height={Math.max(1.5, y(Math.min(c.open, c.close)) - top)} rx={1} />
              </g>
            )
          })}
        </g>
        {volume && bars.map((c) => {
          const cx = x((c.x0 + c.x1) / 2)
          const tall = Math.max(1, (c.size / biggest) * (strip - 16))
          return (
            <g key={c.x0} className="volume" data-up={c.close >= c.open} data-whale={c.whale}>
              <rect x={Math.max(0, cx - wide / 2)} width={wide} y={ph + strip - tall} height={tall} rx={1} />
              {c.whale && plot > 420 && <text x={Math.max(18, cx)} y={ph + strip - tall - 4} textAnchor="middle">Whale</text>}
            </g>
          )
        })}
        {times.map((t) => <text key={t.x} className="time" x={x(t.x)} y={h - 6} textAnchor="middle">{t.text}</text>)}
        <g clipPath="url(#lanes)">
          {others.map((b, i) => {
            const top = Math.max(2, y(b.hi))
            const bottom = Math.min(ph - 2, y(b.lo))
            const cx = plot + (i + 0.5) * LANE
            const fits = bottom - top > 40
            // A short bracket carries its name above it, or below when there is no room.
            const at = fits ? (top + bottom) / 2 : top > 44 ? top - 22 : bottom + 22
            return (
              <g key={i} className="lane" style={{ color: b.colour }} data-in={b.inRange}>
                <title>{`${b.name}: ${usd(b.lo)} to ${usd(b.hi)}`}</title>
                <rect x={cx - 7} width={14} y={top} height={Math.max(3, bottom - top)} rx={4} />
                <text transform={`translate(${cx} ${at}) rotate(-90)`} dy="0.35em" textAnchor="middle">{b.code}</text>
              </g>
            )
          })}
        </g>
        {last && (
          <g className="tag" transform={`translate(${w - AXIS + 2} ${Math.max(12, Math.min(ph - 12, y(last.y)))})`}>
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
