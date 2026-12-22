// The ribbon's three strokes share one head: the faint one is long, the bright one short, so the tail tapers.
const PATH = 'M1340 -60C1640 250 1330 742 800 770C250 800 -40 560 120 320C260 110 760 40 1120 150C1420 240 1590 520 1700 700'

/** A ball flies round the page once, and the page lands in its wake. */
export const Trail = () => (
  <svg className="trail" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="ribbon" x1="1" y1="0.2" x2="0" y2="0.8"><stop stopColor="#ff8a90" /><stop offset="0.5" stopColor="#e8293f" /><stop offset="1" stopColor="#5b48e0" /></linearGradient>
      <radialGradient id="head" cx="0.36" cy="0.3" r="0.75"><stop stopColor="#fff" /><stop offset="0.35" stopColor="#f56d72" /><stop offset="1" stopColor="#b80a30" /></radialGradient>
    </defs>
    {[[420, 5, 0.35], [290, 12, 0.5], [150, 20, 0.95]].map(([length, width, opacity]) => (
      <path key={length} d={PATH} pathLength={1000} stroke="url(#ribbon)" strokeWidth={width} opacity={opacity} strokeDasharray={`${length} 3000`} style={{ '--length': length } as React.CSSProperties} />
    ))}
    <circle r="17" fill="url(#head)" style={{ offsetPath: `path('${PATH}')` }} />
  </svg>
)
