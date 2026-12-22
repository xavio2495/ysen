export type Candle = { x0: number; x1: number; open: number; close: number; high: number; low: number; size: number; whale: boolean }

export function candles(line: { x: number; y: number }[], group: (i: number) => number, volume?: { size: number; whale: boolean }[]): Candle[] {
  const out: Candle[] = []
  line.forEach(({ x, y }, i) => {
    const { size = 0, whale = false } = volume?.[i] ?? {}
    const c = out.at(-1)
    if (c && group(i) === group(i - 1)) {
      Object.assign(c, { x1: x, close: y, high: Math.max(c.high, y), low: Math.min(c.low, y), size: c.size + size, whale: c.whale || whale })
    } else {
      // Each candle opens where the last one closed, so no move falls between two of them.
      const open = c?.close ?? y
      out.push({ x0: x, x1: x, open, close: y, high: Math.max(open, y), low: Math.min(open, y), size, whale })
    }
  })
  return out
}
