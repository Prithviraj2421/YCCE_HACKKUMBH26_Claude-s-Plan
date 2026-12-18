import { Html } from '@/components/three/SafeHtml'
import { heartParts, type HeartPart } from '@/data/heart'
import { HEART_PARTS } from './heartGeometry'
import { PALETTE } from './specimenMaterials'

type Props = {
  selected: HeartPart | null
  hovered: HeartPart | null
  isolate: boolean
}

const LEADER = 34

/**
 * Museum-style annotations: a hollow node on the specimen, a hairline leader,
 * then a mono code + label. Purely decorative for pointer events (the button
 * list in the consuming section is the accessible control), so aria-hidden.
 * On narrow screens only the 2-letter code is shown to avoid crowding.
 */
export function HeartLabels({ selected, hovered, isolate }: Props) {
  return (
    <group name="heart-labels">
      {HEART_PARTS.map((spec) => {
        const info = heartParts[spec.part]
        const active = spec.part === selected || spec.part === hovered
        const dimmed = isolate && selected !== null && spec.part !== selected
        const tone = active ? PALETTE.accent : PALETTE.stone
        const left = spec.side === 'left'
        return (
          <Html
            key={spec.part}
            position={spec.anchor}
            zIndexRange={[20, 0]}
            occlude={false}
            pointerEvents="none"
            style={{ pointerEvents: 'none' }}
          >
            <div
              aria-hidden="true"
              style={{
                transform: left ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
                opacity: dimmed ? 0.22 : 1,
                transition: 'opacity 600ms cubic-bezier(0.16,1,0.3,1), color 400ms',
                display: 'flex',
                flexDirection: left ? 'row-reverse' : 'row',
                alignItems: 'center',
                whiteSpace: 'nowrap',
                userSelect: 'none',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                lineHeight: 1,
                color: tone,
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 9999,
                  border: `1px solid ${active ? PALETTE.accent : PALETTE.porcelain}`,
                  background: active ? PALETTE.accent : 'transparent',
                  flex: 'none',
                }}
              />
              <span
                style={{
                  width: LEADER,
                  height: 1,
                  // ink hairline (a pure #DAD6CC hairline vanishes over paper)
                  background: active ? PALETTE.accent : 'rgba(22,24,26,0.3)',
                  flex: 'none',
                }}
              />
              <span style={{ padding: '2px 6px', display: 'inline-flex', gap: 6, background: 'rgba(245,243,238,0.86)', borderRadius: 3 }}>
                <span style={{ color: active ? PALETTE.accent : PALETTE.porcelain }}>{info.code}</span>
                <span className="hidden md:inline">{info.label}</span>
              </span>
            </div>
          </Html>
        )
      })}
    </group>
  )
}
