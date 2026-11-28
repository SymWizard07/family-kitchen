import type { CookwareKind, IngredientId, PrepKind } from './types'

export type Vec2 = { x: number; y: number }

export type CollisionHit = {
  /** Unit normal from A → B */
  nx: number
  ny: number
  overlap: number
}

const localHullCache = new Map<string, Vec2[]>()

/** Local-space convex hull matching the drawn silhouette (approx). */
export function localHull(
  kind: 'plate' | 'ingredient' | 'cookware' | 'trash',
  ingredient: IngredientId | undefined,
  prep: PrepKind | undefined,
  radius: number,
  cookware?: CookwareKind,
): Vec2[] {
  const key = `${kind}:${ingredient ?? ''}:${prep ?? ''}:${cookware ?? ''}:${radius.toFixed(4)}:v13`
  const cached = localHullCache.get(key)
  if (cached) return cached

  let hull: Vec2[]
  if (kind === 'plate') {
    // Match drawn arc(0,0,r) — denser circle tracks the rim better under SAT
    hull = circlePoly(radius, 24)
  } else if (kind === 'trash') {
    hull = rectPoly(radius * 1.4, radius * 1.7)
  } else if (kind === 'cookware') {
    hull = cookwareHull(cookware ?? 'skillet', radius)
  } else {
    const id = ingredient ?? 'tomato'
    const p = prep ?? 'raw'
    if (p === 'chopped' && id === 'tomato') hull = circlePoly(radius * 0.92, 16)
    else if (p === 'chopped' && id === 'onion') hull = circlePoly(radius * 0.95, 16)
    else if (p === 'chopped') hull = rectPoly(radius * 1.1, radius * 1.0)
    else if (p === 'fried' && id === 'potato') hull = rectPoly(radius * 2.4, radius * 0.7)
    else if (p === 'fried') hull = circlePoly(radius * 1.05, 16)
    else {
      switch (id) {
        case 'bread':
          hull = breadPoly(radius)
          break
        case 'cheese':
          hull = [
            { x: -radius * 0.95, y: radius * 0.75 },
            { x: radius * 0.95, y: radius * 0.75 },
            { x: 0, y: -radius * 0.95 },
          ]
          break
        case 'tomato':
          hull = circlePoly(radius * 0.9, 8)
          break
        case 'onion':
          hull = onionPoly(radius)
          break
        case 'lettuce':
          hull = starishPoly(radius * 0.95, 7, 0.72)
          break
        case 'patty':
          hull = circlePoly(radius * 0.95, 16)
          break
        case 'egg':
          hull =
            p === 'seared'
              ? ellipsePoly(radius * 1.05, radius * 0.8, 10)
              : eggPoly(radius)
          break
        case 'potato':
          hull = potatoPoly(radius)
          break
        case 'fish':
          hull = fishPoly(radius)
          break
        case 'noodles':
          hull =
            p === 'boiled'
              ? circlePoly(radius * 0.95, 12)
              : ellipsePoly(radius * 1.0, radius * 0.75, 8)
          break
        case 'avocado':
          hull = avocadoPoly(radius)
          break
        case 'chips':
          hull = [
            { x: -radius * 0.9, y: radius * 0.55 },
            { x: radius * 0.85, y: radius * 0.65 },
            { x: radius * 0.1, y: -radius * 0.9 },
          ]
          break
        default:
          hull = circlePoly(radius, 8)
      }
    }
  }
  localHullCache.set(key, hull)
  return hull
}

/**
 * Local hulls are authored in visual space (same units as drawn radius, based on
 * min(canvasW, canvasH)). `scaleX/Y = min/dim` map those offsets into 0–1 table
 * coords so circles stay round on a landscape canvas.
 */
export function worldHullInto(
  local: Vec2[],
  x: number,
  y: number,
  rotation: number,
  out: Vec2[],
  scaleX = 1,
  scaleY = 1,
): Vec2[] {
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  for (let i = 0; i < local.length; i++) {
    const p = local[i]!
    const lx = c * p.x - s * p.y
    const ly = s * p.x + c * p.y
    const slot = out[i] ?? (out[i] = { x: 0, y: 0 })
    slot.x = x + lx * scaleX
    slot.y = y + ly * scaleY
  }
  out.length = local.length
  return out
}

export function worldHull(
  local: Vec2[],
  x: number,
  y: number,
  rotation: number,
  scaleX = 1,
  scaleY = 1,
): Vec2[] {
  return worldHullInto(local, x, y, rotation, [], scaleX, scaleY)
}

const AXIS_BUF: Vec2[] = Array.from({ length: 64 }, () => ({ x: 0, y: 0 }))

export function collidePolygons(a: Vec2[], b: Vec2[]): CollisionHit | null {
  let minOverlap = Infinity
  let nx = 0
  let ny = 0
  let axisCount = 0

  axisCount = writeEdgeNormals(a, AXIS_BUF, axisCount)
  axisCount = writeEdgeNormals(b, AXIS_BUF, axisCount)

  for (let i = 0; i < axisCount; i++) {
    const axis = AXIS_BUF[i]!
    const pa = projectInto(a, axis, PROJ_A)
    const pb = projectInto(b, axis, PROJ_B)
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min)
    if (overlap <= 0) return null
    if (overlap < minOverlap) {
      minOverlap = overlap
      nx = axis.x
      ny = axis.y
    }
  }

  const ca = centroidInto(a)
  const cax = ca.x
  const cay = ca.y
  const cb = centroidInto(b)
  if ((cb.x - cax) * nx + (cb.y - cay) * ny < 0) {
    nx = -nx
    ny = -ny
  }

  return { nx, ny, overlap: minOverlap }
}

function writeEdgeNormals(poly: Vec2[], into: Vec2[], start: number): number {
  let n = start
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i]!
    const p1 = poly[(i + 1) % poly.length]!
    const ex = p1.x - p0.x
    const ey = p1.y - p0.y
    const len = Math.hypot(ex, ey)
    // Skip degenerate edges — a zero normal collapses SAT (overlap always 0)
    if (len < 1e-10) continue
    const slot = into[n] ?? (into[n] = { x: 0, y: 0 })
    slot.x = -ey / len
    slot.y = ex / len
    n++
  }
  return n
}

export function pointInPolygon(px: number, py: number, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x
    const yi = poly[i]!.y
    const xj = poly[j]!.x
    const yj = poly[j]!.y
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const PROJ_A = { min: 0, max: 0 }
const PROJ_B = { min: 0, max: 0 }
const CENTROID = { x: 0, y: 0 }

function projectInto(
  poly: Vec2[],
  axis: Vec2,
  out: { min: number; max: number },
): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!
    const d = p.x * axis.x + p.y * axis.y
    if (d < min) min = d
    if (d > max) max = d
  }
  out.min = min
  out.max = max
  return out
}

function centroidInto(poly: Vec2[]): Vec2 {
  let x = 0
  let y = 0
  for (let i = 0; i < poly.length; i++) {
    x += poly[i]!.x
    y += poly[i]!.y
  }
  const n = poly.length || 1
  CENTROID.x = x / n
  CENTROID.y = y / n
  return CENTROID
}

function cookwareHull(kind: CookwareKind, r: number): Vec2[] {
  switch (kind) {
    case 'cuttingBoard':
      return roundRectPoly(r * 2.3, r * 1.7, 8)
    case 'deepFryer':
      return roundRectPoly(r * 1.9, r * 1.5, 8)
    case 'boilingPot':
      return ellipsePoly(r * 1.05, r * 0.95, 16)
    case 'skillet':
      // Pan + handle as a stretched ellipse (convex stand-in)
      return ellipsePoly(r * 1.35, r * 0.95, 16)
    default:
      return circlePoly(r, 16)
  }
}

function circlePoly(r: number, n: number): Vec2[] {
  const pts: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r })
  }
  return pts
}

function ellipsePoly(rx: number, ry: number, n: number): Vec2[] {
  const pts: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    pts.push({ x: Math.cos(a) * rx, y: Math.sin(a) * ry })
  }
  return pts
}

function rectPoly(w: number, h: number): Vec2[] {
  const hw = w / 2
  const hh = h / 2
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ]
}

function roundRectPoly(w: number, h: number, _segments: number): Vec2[] {
  // Convex stand-in for rounded loaf
  const hw = w / 2
  const hh = h / 2
  const inset = Math.min(hw, hh) * 0.25
  return [
    { x: -hw + inset, y: -hh },
    { x: hw - inset, y: -hh },
    { x: hw, y: -hh + inset },
    { x: hw, y: hh - inset },
    { x: hw - inset, y: hh },
    { x: -hw + inset, y: hh },
    { x: -hw, y: hh - inset },
    { x: -hw, y: -hh + inset },
  ]
}

function starishPoly(r: number, lobes: number, dent: number): Vec2[] {
  const pts: Vec2[] = []
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 - Math.PI / 2
    const rad = r * (dent + (1 - dent) * (0.55 + 0.45 * Math.sin(i * 1.7)))
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.85 })
  }
  return pts
}

function breadPoly(r: number): Vec2[] {
  // Approximate sandwich-slice tombstone (matches drawIngredient breadOutline)
  const w = r * 0.95
  return [
    { x: -w * 0.92, y: r * 0.95 },
    { x: -w * 0.95, y: r * 0.15 },
    { x: -w * 0.85, y: -r * 0.35 },
    { x: -w * 0.45, y: -r * 0.85 },
    { x: 0, y: -r * 1.0 },
    { x: w * 0.45, y: -r * 0.85 },
    { x: w * 0.85, y: -r * 0.35 },
    { x: w * 0.95, y: r * 0.15 },
    { x: w * 0.92, y: r * 0.95 },
  ]
}

function onionPoly(r: number): Vec2[] {
  // Match drawIngredient onionHalfW (circular bulb + asymmetric tips)
  const onionHalfW = (y: number): number => {
    const yc = (y - 0.06) / 0.94
    const circ = Math.sqrt(Math.max(0, 1 - yc * yc))
    if (y < -0.72) {
      const u = (y + 1) / 0.28
      return circ * Math.pow(Math.max(0, u), 0.55)
    }
    if (y > 0.72) {
      const u = (1 - y) / 0.28
      return Math.max(circ, 0.2) * Math.pow(Math.max(0, u), 0.4)
    }
    return circ
  }
  const pts: Vec2[] = []
  const steps = 12
  // Right edge top→bottom (skip exact tip duplicates that break SAT)
  for (let i = 1; i < steps; i++) {
    const y = -1 + (2 * i) / steps
    const w = Math.max(onionHalfW(y) * r * 0.98, r * 0.04)
    pts.push({ x: w, y: y * r })
  }
  // Bottom tip (single point)
  pts.push({ x: 0, y: r })
  // Left edge bottom→top
  for (let i = steps - 1; i >= 1; i--) {
    const y = -1 + (2 * i) / steps
    const w = Math.max(onionHalfW(y) * r * 0.98, r * 0.04)
    pts.push({ x: -w, y: y * r })
  }
  // Top tip (single point)
  pts.push({ x: 0, y: -r })
  return pts
}

function eggPoly(r: number): Vec2[] {
  // Match drawIngredient eggOutline — narrow top, fuller bottom
  const pts: Vec2[] = []
  for (let i = 0; i < 14; i++) {
    const t = i / 14
    const a = t * Math.PI * 2 - Math.PI / 2
    const ny = Math.sin(a) // -1 top … +1 bottom
    const taper = 0.62 + 0.38 * ((ny + 1) * 0.5) // narrower at top
    const rx = r * 0.82 * taper
    const ry = r * (ny < 0 ? 1.02 : 1.08)
    pts.push({ x: Math.cos(a) * rx, y: Math.sin(a) * ry })
  }
  return pts
}

function potatoPoly(r: number): Vec2[] {
  return [
    { x: -r * 0.7, y: -r * 0.55 },
    { x: r * 0.15, y: -r * 0.95 },
    { x: r * 0.9, y: -r * 0.25 },
    { x: r * 0.85, y: r * 0.4 },
    { x: r * 0.2, y: r * 0.9 },
    { x: -r * 0.55, y: r * 0.7 },
    { x: -r * 0.95, y: r * 0.1 },
    { x: -r * 0.9, y: -r * 0.25 },
  ]
}

function fishPoly(r: number): Vec2[] {
  return [
    { x: -r * 1.35, y: 0 },
    { x: -r * 0.45, y: -r * 0.5 },
    { x: r * 0.65, y: -r * 0.25 },
    { x: r * 1.4, y: -r * 0.5 },
    { x: r * 1.0, y: 0 },
    { x: r * 1.4, y: r * 0.5 },
    { x: r * 0.65, y: r * 0.25 },
    { x: -r * 0.45, y: r * 0.5 },
  ]
}

function avocadoPoly(r: number): Vec2[] {
  return [
    { x: 0, y: -r },
    { x: r * 0.55, y: -r * 0.7 },
    { x: r * 0.75, y: 0.05 * r },
    { x: r * 0.4, y: r * 0.85 },
    { x: 0, y: r },
    { x: -r * 0.4, y: r * 0.85 },
    { x: -r * 0.75, y: 0.05 * r },
    { x: -r * 0.55, y: -r * 0.7 },
  ]
}
