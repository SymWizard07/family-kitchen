import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { ingredientLabel } from '../content/ingredients'
import { drawIngredientShape } from '../game/drawIngredient'
import { recipeName } from '../game/station'
import type { IngredientId, PrepKind, TicketAssignment } from '../game/types'

type StackItem = { ingredient: IngredientId; prep: PrepKind }
type Need = { ingredient: IngredientId; prep: PrepKind }

type Props = {
  ticket: TicketAssignment | null
  stacked: StackItem[]
}

type FlyingCard = {
  key: string
  need: Need
  index: number
}

function matchedPrefix(
  needs: Need[],
  stacked: StackItem[],
): number {
  let n = 0
  for (; n < stacked.length && n < needs.length; n++) {
    const a = needs[n]!
    const s = stacked[n]!
    if (s.ingredient !== a.ingredient || s.prep !== a.prep) break
  }
  return n
}

export function TicketCard({ ticket, stacked }: Props) {
  const matched = ticket ? matchedPrefix(ticket.needs, stacked) : 0
  const prevMatched = useRef(0)
  const [flying, setFlying] = useState<FlyingCard[]>([])
  const ticketId = ticket ? `${ticket.recipeId}:${ticket.issuedAt}` : ''

  // Reset when the order changes
  useEffect(() => {
    prevMatched.current = 0
    setFlying([])
  }, [ticketId])

  // When a need is completed, launch that slip upward
  useLayoutEffect(() => {
    if (!ticket) return
    if (matched > prevMatched.current) {
      const launched: FlyingCard[] = []
      for (let i = prevMatched.current; i < matched; i++) {
        const need = ticket.needs[i]
        if (!need) continue
        launched.push({
          key: `fly-${ticketId}-${i}-${Date.now()}`,
          need,
          index: i,
        })
      }
      if (launched.length) {
        setFlying((f) => [...f, ...launched])
      }
    }
    prevMatched.current = matched
  }, [matched, ticket, ticketId])

  if (!ticket) {
    return (
      <div className="ticket-rail">
        <div className="ticket-slip ticket-slip--empty">
          <p>Waiting for an order…</p>
        </div>
      </div>
    )
  }

  const remaining = ticket.needs.slice(matched)
  const title = recipeName(ticket.recipeId)

  return (
    <div className="ticket-rail" aria-label={`Order: ${title}`}>
      <div className="ticket-recipe-tag">{title}</div>
      <div className="ticket-stack">
        {/* Back → front so the next need sits on top */}
        {remaining.map((need, depthFromTop) => {
          const absoluteIndex = matched + depthFromTop
          const seed = `${ticketId}-need-${absoluteIndex}`
          return (
            <TicketSlip
              key={seed}
              need={need}
              depth={depthFromTop}
              total={remaining.length}
              seed={seed}
              next={depthFromTop === 0}
            />
          )
        })}
        {flying.map((f) => (
          <TicketSlip
            key={f.key}
            need={f.need}
            depth={0}
            total={1}
            seed={f.key}
            next
            flying
            onFlyEnd={() =>
              setFlying((list) => list.filter((x) => x.key !== f.key))
            }
          />
        ))}
        {remaining.length === 0 && flying.length === 0 && (
          <div className="ticket-slip ticket-slip--done">
            <p>Ready to serve!</p>
          </div>
        )}
      </div>
    </div>
  )
}

function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Torn-paper clip path; each seed gets a unique jagged silhouette. */
function jaggedClipPath(rng: () => number): string {
  const steps = 9
  const pts: string[] = []
  const jag = () => 0.6 + rng() * 2.8

  for (let i = 0; i <= steps; i++) {
    pts.push(`${(i / steps) * 100}% ${jag()}%`)
  }
  for (let i = 1; i <= steps; i++) {
    pts.push(`${100 - jag()}% ${(i / steps) * 100}%`)
  }
  for (let i = 1; i <= steps; i++) {
    pts.push(`${100 - (i / steps) * 100}% ${100 - jag()}%`)
  }
  for (let i = 1; i < steps; i++) {
    pts.push(`${jag()}% ${100 - (i / steps) * 100}%`)
  }
  return `polygon(${pts.join(', ')})`
}

type SlipProps = {
  need: Need
  depth: number
  total: number
  seed: string
  next?: boolean
  flying?: boolean
  onFlyEnd?: () => void
}

function TicketSlip({
  need,
  depth,
  total,
  seed,
  next,
  flying,
  onFlyEnd,
}: SlipProps) {
  const jitter = useRef<{
    rot: number
    y: number
    clip: string
  } | null>(null)
  if (!jitter.current) {
    const rng = mulberry32(hashSeed(seed))
    jitter.current = {
      rot: (rng() - 0.5) * 7,
      y: (rng() - 0.5) * 10,
      clip: jaggedClipPath(rng),
    }
  }
  const { rot, y, clip } = jitter.current

  const [lifted, setLifted] = useState(false)

  useEffect(() => {
    if (!flying) return
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setLifted(true))
    })
    return () => cancelAnimationFrame(id)
  }, [flying])

  // Slight edge overlap — step ~72% of slip width
  const style: CSSProperties = flying
    ? {
        zIndex: 40,
        left: 0,
        clipPath: clip,
        transform: lifted
          ? `translate(0, -150%) rotate(${rot - 10}deg)`
          : `translate(0, ${y}px) rotate(${rot}deg)`,
        opacity: lifted ? 0 : 1,
      }
    : {
        zIndex: total - depth,
        left: `calc(${Math.min(depth, 3)} * var(--ticket-w) * var(--ticket-fan, 0.55))`,
        clipPath: clip,
        transform: `translate(0, ${Math.min(depth, 3) * 2.5 + y}px) rotate(${rot}deg)`,
        opacity: 1,
      }

  return (
    <div
      className={`ticket-slip${next && !flying ? ' ticket-slip--next' : ''}${
        flying ? ' ticket-slip--flying' : ''
      }`}
      style={style}
      onTransitionEnd={(e) => {
        if (flying && lifted && e.propertyName === 'transform') onFlyEnd?.()
      }}
    >
      <div className="ticket-slip-pins" aria-hidden />
      <IngredientThumb ingredient={need.ingredient} prep={need.prep} />
      <span className="ticket-slip-label">
        {ingredientLabel(need.ingredient, need.prep)}
      </span>
    </div>
  )
}

function IngredientThumb({
  ingredient,
  prep,
}: {
  ingredient: IngredientId
  prep: PrepKind
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    const paint = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cssSize = canvas.clientWidth || 72
      canvas.width = Math.floor(cssSize * dpr)
      canvas.height = Math.floor(cssSize * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssSize, cssSize)
      ctx.translate(cssSize / 2, cssSize / 2)
      drawIngredientShape(ctx, ingredient, prep, cssSize * 0.38)
    }

    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [ingredient, prep])

  return <canvas ref={ref} className="ticket-slip-art" aria-hidden />
}
