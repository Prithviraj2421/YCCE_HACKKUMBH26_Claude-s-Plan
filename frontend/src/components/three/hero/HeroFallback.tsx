import { useMemo } from 'react'

/** Deterministic wobbly closed contour, like an iso-line on a terrain map. */
function contourPath(cx: number, cy: number, r: number, seed: number, wobble: number) {
  const steps = 160
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const k =
      1 +
      wobble *
        (Math.sin(a * 3 + seed) * 0.5 + Math.sin(a * 5 - seed * 1.7) * 0.28 + Math.sin(a * 2 + seed * 0.6) * 0.4)
    const x = cx + Math.cos(a) * r * k
    const y = cy + Math.sin(a) * r * k
    d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2)
  }
  return d + 'Z'
}

/**
 * Static composition for devices without WebGL: concentric topographic
 * ink contours on a paper-stock disc, a bronze precision ring with ticks and
 * two hairline orbits.
 * Same placement as the live specimen.
 */
export function HeroFallback({ className }: { className?: string }) {
  const { contours, ticks } = useMemo(() => {
    const contours = Array.from({ length: 22 }, (_, i) => {
      const r = 18 + i * 7.4
      return { d: contourPath(300, 300, r, i * 0.37, 0.035 + i * 0.0035), major: i % 5 === 0 }
    })
    const ticks = Array.from({ length: 120 }, (_, i) => {
      const a = (i / 120) * Math.PI * 2
      const len = i % 10 === 0 ? 10 : i % 5 === 0 ? 6 : 3
      const r = 238
      return {
        x1: 300 + Math.cos(a) * r,
        y1: 300 + Math.sin(a) * r,
        x2: 300 + Math.cos(a) * (r + len),
        y2: 300 + Math.sin(a) * (r + len),
      }
    })
    return { contours, ticks }
  }, [])

  return (
    <div className={className ?? 'absolute inset-0'} aria-hidden>
      <div className="absolute left-1/2 top-[38%] aspect-square w-[min(118vw,640px)] -translate-x-1/2 -translate-y-1/2 md:left-[66%] md:top-1/2 md:w-[min(62vw,820px)]">
        <div className="absolute inset-[18%] rounded-full bg-[radial-gradient(circle,rgba(22,24,26,0.06),transparent_70%)]" />
        <svg viewBox="0 0 600 600" className="absolute inset-0 h-full w-full" fill="none">
          <defs>
            <radialGradient id="hero-fb-body" cx="42%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#efece5" />
              <stop offset="100%" stopColor="#d8d3c8" />
            </radialGradient>
            <clipPath id="hero-fb-clip">
              <circle cx="300" cy="300" r="178" />
            </clipPath>
          </defs>
          <circle cx="300" cy="300" r="178" fill="url(#hero-fb-body)" />
          <g clipPath="url(#hero-fb-clip)">
            {contours.map((c, i) => (
              <path
                key={i}
                d={c.d}
                stroke="#16181a"
                strokeOpacity={c.major ? 0.6 : 0.24}
                strokeWidth={c.major ? 0.9 : 0.6}
              />
            ))}
          </g>
          <circle cx="300" cy="300" r="178" stroke="#a39780" strokeOpacity="0.6" strokeWidth="1" />
          <circle cx="300" cy="300" r="238" stroke="#8c6d32" strokeOpacity="0.7" strokeWidth="0.8" />
          {ticks.map((t, i) => (
            <line key={i} {...t} stroke="#8c6d32" strokeOpacity="0.5" strokeWidth="0.7" />
          ))}
          <ellipse cx="300" cy="300" rx="272" ry="96" stroke="#16181a" strokeOpacity="0.2" transform="rotate(-18 300 300)" />
          <ellipse cx="300" cy="300" rx="292" ry="150" stroke="#16181a" strokeOpacity="0.13" transform="rotate(32 300 300)" />
          <circle cx={300 + 238 * Math.cos(-0.9)} cy={300 + 238 * Math.sin(-0.9)} r="2.6" fill="#8c6d32" />
        </svg>
      </div>
    </div>
  )
}
