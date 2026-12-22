import { STAR } from './Star.tsx'

/** The first thing on the site: a glowing key is pressed and collapses into the star that lights the page. */
export const Preloader = () => (
  <div className="intro" aria-hidden="true">
    <div className="key">
      <i className="plus" />
      <svg className="spark" viewBox="0 0 100 100"><path d={STAR} fill="#fff" /></svg>
    </div>
    <svg className="pointer" viewBox="0 0 100 110">
      <defs>
        <linearGradient id="point" x1="0.5" x2="0.5" y2="1"><stop stopColor="#c4c9fe" /><stop offset="0.45" stopColor="#7d78ff" /><stop offset="1" stopColor="#4a20d0" /></linearGradient>
      </defs>
      <path d="M50 12L98 66L64 62L66 104H36L38 62L4 66Z" fill="#150c44" />
      <path d="M50 2L98 56L64 52L66 94H36L38 52L4 56Z" fill="url(#point)" />
    </svg>
  </div>
)
