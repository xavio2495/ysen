export const STAR = 'M50 0C51.5 37 63 48.5 100 50C63 51.5 51.5 63 50 100C48.5 63 37 51.5 0 50C37 48.5 48.5 37 50 0Z'

/** Opens once when a page of settled results appears. */
export const StarWipe = () => (
  <svg className="wipe" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <radialGradient id="wipe"><stop stopColor="#8fb4ff" /><stop offset="0.45" stopColor="#4d63ff" /><stop offset="1" stopColor="#f08bf5" /></radialGradient>
    </defs>
    <path d={STAR} fill="url(#wipe)" />
  </svg>
)
