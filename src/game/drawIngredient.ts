import { INGREDIENTS } from '../content/ingredients'
import type { IngredientId, PrepKind } from './types'

/** Draw a recognisable, asymmetric silhouette in local space (already translated+rotated). */
export function drawIngredientShape(
  ctx: CanvasRenderingContext2D,
  ingredient: IngredientId,
  prep: PrepKind,
  r: number,
): void {
  const baseColor = INGREDIENTS[ingredient]?.color ?? '#fff'
  const stroke = 'rgba(26, 15, 10, 0.45)'

  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  if (prep === 'chopped') {
    drawChopped(ctx, ingredient, baseColor, stroke, r)
    return
  }

  if (prep === 'fried') {
    const batter = '#ef8f3a'
    if (ingredient === 'potato') {
      drawFriedFry(ctx, r, stroke)
    } else {
      // Whole silhouette shifts to fried batter color (no raw color showing through)
      drawFoodBody(ctx, ingredient, batter, stroke, r, prep)
      stipple(ctx, r * 0.95, 'rgba(120,55,10,0.3)', 16, 0.04)
      stipple(ctx, r * 0.85, 'rgba(255,200,120,0.2)', 10, 0.03)
    }
    return
  }

  const color =
    prep === 'boiled' && ingredient !== 'egg'
      ? shade(baseColor, -0.32)
      : baseColor

  drawFoodBody(ctx, ingredient, color, stroke, r, prep)

  if (prep === 'boiled' && ingredient !== 'egg') {
    boiledTexture(ctx, r)
  }

  if (prep === 'seared') {
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.beginPath()
    ctx.moveTo(r * 0.15, -r * 0.85)
    ctx.lineTo(r * 0.55, -r * 0.35)
    ctx.lineTo(r * 0.05, -r * 0.25)
    ctx.closePath()
    ctx.fill()
  }
}

function drawFoodBody(
  ctx: CanvasRenderingContext2D,
  ingredient: IngredientId,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  switch (ingredient) {
    case 'bread':
      drawBread(ctx, color, stroke, r)
      break
    case 'cheese':
      drawCheese(ctx, color, stroke, r)
      break
    case 'tomato':
      drawTomato(ctx, color, stroke, r)
      break
    case 'lettuce':
      drawLettuce(ctx, color, stroke, r)
      break
    case 'patty':
      drawPatty(ctx, color, stroke, r, prep)
      break
    case 'egg':
      drawEgg(ctx, color, stroke, r, prep)
      break
    case 'potato':
      drawPotato(ctx, color, stroke, r, prep)
      break
    case 'onion':
      drawOnion(ctx, color, stroke, r)
      break
    case 'fish':
      drawFish(ctx, color, stroke, r, prep)
      break
    case 'noodles':
      drawNoodles(ctx, color, stroke, r, prep)
      break
    case 'avocado':
      drawAvocado(ctx, color, stroke, r)
      break
    case 'chips':
      drawChips(ctx, color, stroke, r)
      break
    default:
      fillStrokePath(
        ctx,
        () => {
          ctx.arc(0, 0, r, 0, Math.PI * 2)
        },
        color,
        stroke,
      )
  }
}

function fillStrokePath(
  ctx: CanvasRenderingContext2D,
  path: () => void,
  fill: string,
  stroke: string,
  lineWidth = 2.5,
): void {
  ctx.beginPath()
  path()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

/** Darken (neg) or lighten (pos) a hex / rgb color. */
function shade(color: string, amount: number): string {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return color
  let hex = m[1]!
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('')
  }
  const ch = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16)
    return Math.max(0, Math.min(255, Math.round(v + amount * 255)))
  }
  const r = ch(0)
  const g = ch(2)
  const b = ch(4)
  return `rgb(${r},${g},${b})`
}

/** Tiny irregular breadcrumb noise along a circle (deterministic). */
function crumbNoise(i: number, seed = 1): number {
  const n =
    Math.sin(i * 12.9898 * seed + 78.233) * 43758.5453
  return n - Math.floor(n)
}

function spikyPath(ctx: CanvasRenderingContext2D, r: number, crumbs = 48): void {
  // Fine, irregular breaded rim — amplitude stays within ~3–5% of radius
  for (let i = 0; i <= crumbs; i++) {
    const t = i / crumbs
    const a = t * Math.PI * 2 - Math.PI / 2
    const n1 = crumbNoise(i, 1)
    const n2 = crumbNoise(i, 2.7)
    // Mostly tiny bumps; occasional slightly taller crumb
    const bump = (n1 - 0.45) * 0.045 + (n2 > 0.82 ? (n2 - 0.82) * 0.12 : 0)
    const rad = r * (1 + bump)
    const px = Math.cos(a) * rad
    const py = Math.sin(a) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

/** Battered fry stick — fully orange with fine crumb edges. */
function drawFriedFry(
  ctx: CanvasRenderingContext2D,
  r: number,
  stroke: string,
): void {
  const hw = r * 1.2
  const hh = r * 0.38
  fillStrokePath(
    ctx,
    () => {
      spikyCapsule(ctx, hw, hh, 40)
    },
    '#ef8f3a',
    stroke,
    1.5,
  )
  ctx.fillStyle = '#f0a04a'
  ctx.beginPath()
  spikyCapsule(ctx, hw * 0.88, hh * 0.72, 36)
  ctx.fill()
  stipple(ctx, r, 'rgba(120,55,10,0.3)', 12, 0.03)
  stipple(ctx, r * 0.85, 'rgba(255,200,120,0.22)', 8, 0.025)
}

function spikyCapsule(
  ctx: CanvasRenderingContext2D,
  hw: number,
  hh: number,
  crumbs: number,
): void {
  for (let i = 0; i <= crumbs; i++) {
    const t = i / crumbs
    const a = t * Math.PI * 2 - Math.PI / 2
    const n1 = crumbNoise(i, 3.1)
    const n2 = crumbNoise(i, 5.9)
    const bump = (n1 - 0.45) * 0.05 + (n2 > 0.85 ? (n2 - 0.85) * 0.14 : 0)
    const s = 1 + bump
    const px = Math.cos(a) * hw * s
    const py = Math.sin(a) * hh * s
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

function boiledTexture(ctx: CanvasRenderingContext2D, r: number): void {
  // Soft mottling — cooked / water-darkened surface
  stipple(ctx, r * 0.9, 'rgba(0,0,0,0.18)', 16, 0.05)
  stipple(ctx, r * 0.75, 'rgba(255,255,255,0.1)', 10, 0.04)
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'
  ctx.lineWidth = 1.2
  for (let i = 0; i < 3; i++) {
    const a = -0.6 + i * 0.55
    ctx.beginPath()
    ctx.ellipse(0, 0, r * (0.45 + i * 0.12), r * (0.35 + i * 0.08), a, 0.2, Math.PI * 1.4)
    ctx.stroke()
  }
}

function stipple(
  ctx: CanvasRenderingContext2D,
  r: number,
  color: string,
  count: number,
  size: number,
): void {
  ctx.fillStyle = color
  for (let i = 0; i < count; i++) {
    const a = (i * 2.399) % (Math.PI * 2)
    const d = ((i * 0.37) % 1) * r * 0.85
    const px = Math.cos(a) * d
    const py = Math.sin(a) * d * 0.92
    ctx.beginPath()
    ctx.arc(px, py, r * size * (0.7 + (i % 3) * 0.2), 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Sandwich-slice silhouette: flat bottom, straight sides, domed top. */
function breadOutline(ctx: CanvasRenderingContext2D, r: number): void {
  const w = r * 0.95
  const top = -r * 1.0
  const bot = r * 0.95
  const waist = r * 0.08 // slight pinch under the dome
  // Bottom-left → up left side → dome → down right → bottom
  ctx.moveTo(-w * 0.92, bot)
  ctx.lineTo(-w * 0.95, r * 0.15)
  ctx.bezierCurveTo(-w * 0.98, -r * 0.15, -w * 0.92, -r * 0.35, -w * 0.78, -r * 0.45)
  // Waist into dome shoulder
  ctx.bezierCurveTo(-w * 0.7, -r * 0.55 - waist, -w * 0.55, top + r * 0.12, -w * 0.2, top + r * 0.02)
  ctx.quadraticCurveTo(0, top - r * 0.02, w * 0.2, top + r * 0.02)
  ctx.bezierCurveTo(w * 0.55, top + r * 0.12, w * 0.7, -r * 0.55 - waist, w * 0.78, -r * 0.45)
  ctx.bezierCurveTo(w * 0.92, -r * 0.35, w * 0.98, -r * 0.15, w * 0.95, r * 0.15)
  ctx.lineTo(w * 0.92, bot)
  // Slightly uneven bottom (pan edge)
  ctx.quadraticCurveTo(w * 0.4, bot + r * 0.04, 0, bot + r * 0.02)
  ctx.quadraticCurveTo(-w * 0.4, bot + r * 0.04, -w * 0.92, bot)
  ctx.closePath()
}

function drawBread(
  ctx: CanvasRenderingContext2D,
  _color: string,
  stroke: string,
  r: number,
): void {
  const crust = '#c48a4a'
  const crustDark = '#a56b32'
  const crumb = '#f3ead2'

  // Crust fill (full slice)
  fillStrokePath(ctx, () => breadOutline(ctx, r), crust, stroke, 2)

  // Inner crumb inset
  ctx.save()
  ctx.beginPath()
  breadOutline(ctx, r * 0.97)
  ctx.clip()
  ctx.fillStyle = crumb
  ctx.beginPath()
  breadOutline(ctx, r * 0.86)
  ctx.fill()

  // Soft crumb pores
  ctx.fillStyle = 'rgba(210,185,140,0.35)'
  for (let i = 0; i < 28; i++) {
    const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453
    const u = n - Math.floor(n)
    const v = Math.sin(i * 4.1 + 2.2) * 0.5 + 0.5
    const px = (u - 0.5) * r * 1.5
    const py = (v - 0.45) * r * 1.55
    ctx.beginPath()
    ctx.arc(px, py, r * (0.025 + (i % 3) * 0.012), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // Crust rim emphasis (darker top / bottom)
  ctx.strokeStyle = crustDark
  ctx.lineWidth = Math.max(2, r * 0.07)
  ctx.beginPath()
  breadOutline(ctx, r)
  ctx.stroke()
  // Lighter inner crust edge
  ctx.strokeStyle = 'rgba(232,200,150,0.45)'
  ctx.lineWidth = Math.max(1.2, r * 0.04)
  ctx.beginPath()
  breadOutline(ctx, r * 0.9)
  ctx.stroke()
}

function drawCheese(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  fillStrokePath(
    ctx,
    () => {
      ctx.moveTo(-r * 0.95, r * 0.75)
      ctx.lineTo(r * 0.95, r * 0.75)
      ctx.lineTo(0, -r * 0.95)
      ctx.closePath()
    },
    color,
    stroke,
  )
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  for (const [hx, hy, hr] of [
    [-0.25, 0.25, 0.14],
    [0.28, 0.15, 0.1],
    [0.05, -0.2, 0.12],
  ] as const) {
    ctx.beginPath()
    ctx.arc(hx * r, hy * r, hr * r, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawTomato(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  fillStrokePath(
    ctx,
    () => {
      ctx.arc(0, r * 0.08, r * 0.88, 0, Math.PI * 2)
    },
    color,
    stroke,
  )
  ctx.fillStyle = '#558b2f'
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.55)
  ctx.quadraticCurveTo(r * 0.35, -r * 1.05, r * 0.55, -r * 0.55)
  ctx.quadraticCurveTo(r * 0.15, -r * 0.7, 0, -r * 0.55)
  ctx.moveTo(0, -r * 0.55)
  ctx.quadraticCurveTo(-r * 0.35, -r * 1.05, -r * 0.55, -r * 0.55)
  ctx.quadraticCurveTo(-r * 0.15, -r * 0.7, 0, -r * 0.55)
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.35)
  ctx.lineTo(0, -r * 0.75)
  ctx.stroke()
}

function drawLettuce(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  fillStrokePath(
    ctx,
    () => {
      const lobes = 7
      for (let i = 0; i <= lobes; i++) {
        const a = (i / lobes) * Math.PI * 2 - Math.PI / 2
        const rad = r * (0.7 + 0.3 * Math.sin(i * 2.3))
        const px = Math.cos(a) * rad
        const py = Math.sin(a) * rad * 0.85
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
    },
    color,
    stroke,
  )
  ctx.strokeStyle = 'rgba(40,80,20,0.35)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, r * 0.5)
  ctx.quadraticCurveTo(r * 0.4, 0, 0, -r * 0.55)
  ctx.stroke()
}

function drawPatty(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  const rad = r * 0.95
  const fill =
    prep === 'fried' ? color : prep === 'seared' ? '#4e342e' : '#a63d3d'

  fillStrokePath(
    ctx,
    () => {
      ctx.arc(0, 0, rad, 0, Math.PI * 2)
    },
    fill,
    stroke,
  )

  if (prep === 'fried') {
    // Breadcrumb rim on the circular patty
    ctx.strokeStyle = shade(color, -0.12)
    ctx.lineWidth = 1.5
    ctx.beginPath()
    spikyPath(ctx, rad, 56)
    ctx.stroke()
    return
  }

  if (prep !== 'seared') {
    // Raw beef — mottled grain, no fat streaks
    ctx.fillStyle = 'rgba(90,15,20,0.35)'
    ctx.beginPath()
    ctx.arc(-rad * 0.2, rad * 0.1, rad * 0.55, 0, Math.PI * 2)
    ctx.fill()
    stipple(ctx, rad, 'rgba(60,10,15,0.25)', 12, 0.045)
    ctx.fillStyle = 'rgba(255,180,180,0.12)'
    ctx.beginPath()
    ctx.ellipse(-rad * 0.15, -rad * 0.2, rad * 0.35, rad * 0.22, -0.4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Seared — char rings / grill
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, rad * 0.62, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'
    ctx.lineWidth = Math.max(2, r * 0.07)
    for (const y of [-0.35, 0, 0.35]) {
      ctx.beginPath()
      ctx.moveTo(-rad * 0.7, y * rad)
      ctx.lineTo(rad * 0.7, y * rad)
      ctx.stroke()
    }
    stipple(ctx, rad, 'rgba(0,0,0,0.2)', 10, 0.04)
  }
}

function eggOutline(ctx: CanvasRenderingContext2D, r: number): void {
  // Classic egg: narrow pointed top, wider rounded bottom
  ctx.moveTo(0, -r * 1.05)
  ctx.bezierCurveTo(r * 0.62, -r * 1.0, r * 0.92, -r * 0.15, r * 0.78, r * 0.45)
  ctx.bezierCurveTo(r * 0.62, r * 0.95, r * 0.28, r * 1.08, 0, r * 1.08)
  ctx.bezierCurveTo(-r * 0.28, r * 1.08, -r * 0.62, r * 0.95, -r * 0.78, r * 0.45)
  ctx.bezierCurveTo(-r * 0.92, -r * 0.15, -r * 0.62, -r * 1.0, 0, -r * 1.05)
}

function drawEgg(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  if (prep === 'seared') {
    fillStrokePath(
      ctx,
      () => {
        ctx.ellipse(0, 0, r * 1.05, r * 0.8, 0.15, 0, Math.PI * 2)
      },
      '#fff8e7',
      stroke,
    )
    ctx.fillStyle = '#f9a825'
    ctx.beginPath()
    ctx.arc(r * 0.15, -r * 0.05, r * 0.38, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  const boiled = prep === 'boiled'
  const fill = boiled ? '#fff8e1' : color

  // Matte shell for raw — flat fill, no gloss
  fillStrokePath(ctx, () => eggOutline(ctx, r), fill, stroke)

  if (!boiled) {
    // Soft matte shading (diffuse only)
    ctx.fillStyle = 'rgba(210,190,150,0.28)'
    ctx.beginPath()
    ctx.ellipse(r * 0.12, r * 0.25, r * 0.45, r * 0.55, 0.15, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  // Boiled — glossy hard-boiled shine
  const gloss = ctx.createRadialGradient(
    -r * 0.25,
    -r * 0.35,
    r * 0.05,
    0,
    0,
    r * 1.1,
  )
  gloss.addColorStop(0, 'rgba(255,255,255,0.65)')
  gloss.addColorStop(0.35, 'rgba(255,255,255,0.15)')
  gloss.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gloss
  ctx.beginPath()
  eggOutline(ctx, r)
  ctx.fill()

  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.ellipse(-r * 0.28, -r * 0.4, r * 0.18, r * 0.28, -0.35, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.45)'
  ctx.beginPath()
  ctx.ellipse(r * 0.22, r * 0.15, r * 0.08, r * 0.12, 0.4, 0, Math.PI * 2)
  ctx.fill()
}

function drawPotato(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  if (prep === 'fried') {
    fillStrokePath(
      ctx,
      () => {
        roundRect(ctx, -r * 1.15, -r * 0.28, r * 2.3, r * 0.56, r * 0.18)
      },
      color,
      stroke,
    )
    return
  }
  fillStrokePath(
    ctx,
    () => {
      ctx.moveTo(-r * 0.7, -r * 0.55)
      ctx.bezierCurveTo(r * 0.1, -r * 1.05, r * 0.95, -r * 0.4, r * 0.85, r * 0.35)
      ctx.bezierCurveTo(r * 0.7, r * 0.95, -r * 0.4, r * 0.9, -r * 0.85, r * 0.25)
      ctx.bezierCurveTo(-r * 1.05, -r * 0.15, -r * 0.95, -r * 0.35, -r * 0.7, -r * 0.55)
    },
    color,
    stroke,
  )
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.beginPath()
  ctx.arc(-r * 0.25, -r * 0.15, r * 0.08, 0, Math.PI * 2)
  ctx.arc(r * 0.35, r * 0.1, r * 0.06, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * Half-width of the onion at normalized height y ∈ [-1, 1] (top → bottom).
 * Near-circular bulb; pinched small tip at top, wider root tip at bottom.
 */
function onionHalfW(y: number): number {
  // Shift center slightly down so the round mass sits onion-like
  const yc = (y - 0.06) / 0.94
  const circ = Math.sqrt(Math.max(0, 1 - yc * yc))
  if (y < -0.72) {
    // Small pointed stem tip
    const u = (y + 1) / 0.28
    return circ * Math.pow(Math.max(0, u), 0.55)
  }
  if (y > 0.72) {
    // Larger root tip — slower taper so the point stays wide
    const u = (1 - y) / 0.28
    return Math.max(circ, 0.2) * Math.pow(Math.max(0, u), 0.4)
  }
  return circ
}

function onionOutline(ctx: CanvasRenderingContext2D, r: number): void {
  const steps = 48
  for (let i = 0; i <= steps; i++) {
    const y = -1 + (2 * i) / steps
    const w = onionHalfW(y) * r * 0.98
    const py = y * r
    if (i === 0) ctx.moveTo(w, py)
    else ctx.lineTo(w, py)
  }
  for (let i = steps; i >= 0; i--) {
    const y = -1 + (2 * i) / steps
    const w = onionHalfW(y) * r * 0.98
    ctx.lineTo(-w, y * r)
  }
  ctx.closePath()
}

function drawOnion(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  fillStrokePath(ctx, () => onionOutline(ctx, r), color, stroke)

  // Meridian stripes: x = sin(lon) · halfWidth(y) — evenly spaced longitudes
  const longitudes = [-0.95, -0.55, -0.22, 0.22, 0.55, 0.95]
  const y0 = -0.86
  const y1 = 0.92
  const samples = 36
  ctx.strokeStyle = 'rgba(140,95,45,0.55)'
  ctx.lineWidth = Math.max(1.3, r * 0.05)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const lon of longitudes) {
    ctx.beginPath()
    for (let i = 0; i <= samples; i++) {
      const y = y0 + ((y1 - y0) * i) / samples
      const w = onionHalfW(y) * r * 0.98
      const x = Math.sin(lon) * w
      if (i === 0) ctx.moveTo(x, y * r)
      else ctx.lineTo(x, y * r)
    }
    ctx.stroke()
  }

  // Tiny stem nick on the small tip
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(-r * 0.05, -r * 0.94)
  ctx.lineTo(0, -r * 1.06)
  ctx.lineTo(r * 0.05, -r * 0.94)
  ctx.stroke()

  // Root hairs fan from the larger bottom tip
  ctx.strokeStyle = 'rgba(90,60,30,0.7)'
  ctx.lineWidth = Math.max(1.2, r * 0.045)
  const hairCount = 7
  for (let i = 0; i < hairCount; i++) {
    const t = i / (hairCount - 1)
    const ang = -0.85 + t * 1.7
    const len = r * (0.22 + 0.06 * Math.sin(i * 2.3))
    ctx.beginPath()
    ctx.moveTo(Math.sin(ang * 0.35) * r * 0.08, r * 0.96)
    ctx.quadraticCurveTo(
      Math.sin(ang) * len * 0.45,
      r * (1.05 + 0.08 * Math.cos(ang)),
      Math.sin(ang) * len,
      r + len * 0.85,
    )
    ctx.stroke()
  }
}

function drawFish(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  const fill = prep === 'fried' ? color : prep === 'seared' ? '#64b5f6' : color
  // Elongated body — longer nose-to-tail silhouette
  fillStrokePath(
    ctx,
    () => {
      ctx.moveTo(-r * 1.35, 0)
      ctx.quadraticCurveTo(-r * 0.35, -r * 0.7, r * 0.75, -r * 0.22)
      ctx.lineTo(r * 1.45, -r * 0.5)
      ctx.lineTo(r * 1.05, 0)
      ctx.lineTo(r * 1.45, r * 0.5)
      ctx.lineTo(r * 0.75, r * 0.22)
      ctx.quadraticCurveTo(-r * 0.35, r * 0.7, -r * 1.35, 0)
      ctx.closePath()
    },
    fill,
    stroke,
  )
  ctx.fillStyle = '#1a0f0a'
  ctx.beginPath()
  ctx.arc(-r * 0.85, -r * 0.1, r * 0.09, 0, Math.PI * 2)
  ctx.fill()
}

function drawNoodles(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
  prep: PrepKind,
): void {
  if (prep === 'boiled') {
    // Single spiral nest
    const turns = 3.2
    const steps = 64
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(3.5, r * 0.2)
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const a = t * turns * Math.PI * 2 - Math.PI / 2
      const rad = r * (0.12 + t * 0.82)
      const px = Math.cos(a) * rad
      const py = Math.sin(a) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.4
    ctx.stroke()
    // Inner coil highlight
    ctx.strokeStyle = shade(color, 0.15)
    ctx.lineWidth = Math.max(2, r * 0.1)
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const a = t * turns * Math.PI * 2 - Math.PI / 2 + 0.15
      const rad = r * (0.12 + t * 0.82) * 0.92
      const px = Math.cos(a) * rad
      const py = Math.sin(a) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
    return
  }

  // Raw nest — layered waves
  ctx.strokeStyle = stroke
  ctx.lineWidth = Math.max(3, r * 0.18)
  for (let i = 0; i < 4; i++) {
    const y0 = -r * 0.55 + i * r * 0.35
    ctx.beginPath()
    ctx.moveTo(-r * 0.9, y0)
    ctx.bezierCurveTo(-r * 0.3, y0 - r * 0.35, r * 0.3, y0 + r * 0.35, r * 0.9, y0)
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.lineWidth = Math.max(3, r * 0.18)
  }
}

function drawAvocado(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  fillStrokePath(
    ctx,
    () => {
      ctx.moveTo(0, -r * 1.0)
      ctx.bezierCurveTo(r * 0.75, -r * 0.85, r * 0.85, r * 0.2, r * 0.35, r * 0.9)
      ctx.bezierCurveTo(0, r * 1.05, -r * 0.35, r * 0.9, -r * 0.35, r * 0.9)
      ctx.bezierCurveTo(-r * 0.85, r * 0.2, -r * 0.75, -r * 0.85, 0, -r * 1.0)
    },
    color,
    stroke,
  )
  ctx.fillStyle = '#6d4c41'
  ctx.beginPath()
  ctx.ellipse(r * 0.08, r * 0.15, r * 0.32, r * 0.38, 0.2, 0, Math.PI * 2)
  ctx.fill()
}

function drawChips(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  const polys = [
    [
      [-0.9, 0.55],
      [0.85, 0.65],
      [0.1, -0.9],
    ],
    [
      [-0.7, 0.35],
      [0.95, 0.2],
      [0.35, -0.7],
    ],
  ] as const
  for (const poly of polys) {
    fillStrokePath(
      ctx,
      () => {
        ctx.moveTo(poly[0]![0] * r, poly[0]![1] * r)
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i]![0] * r, poly[i]![1] * r)
        }
        ctx.closePath()
      },
      color,
      stroke,
    )
  }
}

/** Burger-style tomato slice — round cut face with two seeded gel halves. */
function drawTomatoSlice(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  const rad = r * 0.92
  // Outer skin rim
  fillStrokePath(
    ctx,
    () => {
      ctx.arc(0, 0, rad, 0, Math.PI * 2)
    },
    color,
    stroke,
  )
  // Inner flesh ring (slightly darker)
  ctx.fillStyle = shade(color, -0.12)
  ctx.beginPath()
  ctx.arc(0, 0, rad * 0.88, 0, Math.PI * 2)
  ctx.fill()

  // Two lighter gel halves (cut chambers), split vertically
  const gel = shade(color, 0.35)
  const gelEdge = shade(color, 0.18)
  const hr = rad * 0.72
  const gap = rad * 0.06

  for (const side of [-1, 1] as const) {
    ctx.beginPath()
    // Rounded D / half-oval chamber
    const cx = side * (hr * 0.22 + gap * 0.5)
    ctx.moveTo(cx, -hr * 0.92)
    ctx.bezierCurveTo(
      cx + side * hr * 0.85,
      -hr * 0.85,
      cx + side * hr * 0.95,
      hr * 0.85,
      cx,
      hr * 0.92,
    )
    ctx.bezierCurveTo(
      cx + side * hr * 0.08,
      hr * 0.55,
      cx + side * hr * 0.08,
      -hr * 0.55,
      cx,
      -hr * 0.92,
    )
    ctx.closePath()
    ctx.fillStyle = gel
    ctx.fill()
    ctx.strokeStyle = gelEdge
    ctx.lineWidth = 1.2
    ctx.stroke()

    // Seeds sprinkled in each half
    ctx.fillStyle = '#f0e6a8'
    const seeds: Array<[number, number]> = [
      [0.35, -0.45],
      [0.55, -0.15],
      [0.4, 0.2],
      [0.58, 0.4],
      [0.28, 0.55],
      [0.48, -0.55],
      [0.62, 0.05],
      [0.32, 0.05],
    ]
    for (const [sx, sy] of seeds) {
      ctx.beginPath()
      ctx.ellipse(
        cx + side * sx * hr * 0.55,
        sy * hr * 0.75,
        r * 0.045,
        r * 0.03,
        side * 0.4,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
  }

  // Thin center pith / cut line
  ctx.strokeStyle = 'rgba(255,220,200,0.55)'
  ctx.lineWidth = Math.max(1.5, r * 0.06)
  ctx.beginPath()
  ctx.moveTo(0, -hr * 0.85)
  ctx.lineTo(0, hr * 0.85)
  ctx.stroke()
}

/** Irregular onion ring — white flesh, empty center, striped outer edge. */
function drawOnionRing(
  ctx: CanvasRenderingContext2D,
  color: string,
  stroke: string,
  r: number,
): void {
  const outer = r * 0.95
  const inner = r * 0.38
  const steps = 36

  const ringRadius = (base: number, i: number, seed: number): number => {
    const n = Math.sin(i * 12.9898 * seed + 78.233) * 43758.5453
    const u = n - Math.floor(n)
    return base * (0.92 + u * 0.14)
  }

  const traceRing = (base: number, seed: number, reverse = false) => {
    for (let k = 0; k <= steps; k++) {
      const i = reverse ? steps - k : k
      const a = (i / steps) * Math.PI * 2 - Math.PI / 2
      const rad = ringRadius(base, i, seed)
      const px = Math.cos(a) * rad
      const py = Math.sin(a) * rad
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }

  // Ring body (even-odd: outer minus hole)
  ctx.beginPath()
  traceRing(outer, 1.0, false)
  traceRing(inner, 2.3, true)
  ctx.fillStyle = '#f7f2e8'
  ctx.fill('evenodd')

  // Soft onion tint wash on the flesh
  ctx.beginPath()
  traceRing(outer * 0.98, 1.0, false)
  traceRing(inner * 1.05, 2.3, true)
  ctx.fillStyle = `${color}55`
  ctx.fill('evenodd')

  // Outer & inner edge strokes
  ctx.strokeStyle = stroke
  ctx.lineWidth = 2
  ctx.beginPath()
  traceRing(outer, 1.0, false)
  ctx.stroke()
  ctx.beginPath()
  traceRing(inner, 2.3, false)
  ctx.stroke()

  // Layer stripes along the outer rim
  ctx.strokeStyle = 'rgba(160,110,55,0.55)'
  ctx.lineWidth = Math.max(1.2, r * 0.045)
  ctx.lineCap = 'round'
  const stripeCount = 18
  for (let i = 0; i < stripeCount; i++) {
    const a = (i / stripeCount) * Math.PI * 2 - Math.PI / 2
    const n = Math.sin(i * 7.1 + 1.3) * 43758.5453
    const u = n - Math.floor(n)
    if (u < 0.2) continue // irregular gaps
    const ro = ringRadius(outer, Math.round((i / stripeCount) * steps), 1.0)
    const ri = ro - r * (0.12 + u * 0.1)
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * ro * 0.98, Math.sin(a) * ro * 0.98)
    ctx.lineTo(Math.cos(a) * ri, Math.sin(a) * ri)
    ctx.stroke()
  }

  // A couple of concentric layer arcs on the flesh
  ctx.strokeStyle = 'rgba(180,130,70,0.35)'
  ctx.lineWidth = 1.3
  for (const s of [0.72, 0.58]) {
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2 - Math.PI / 2
      const rad = ringRadius(outer * s + inner * (1 - s), i, 1.4 + s)
      const px = Math.cos(a) * rad
      const py = Math.sin(a) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.stroke()
  }
}

function drawChopped(
  ctx: CanvasRenderingContext2D,
  ingredient: IngredientId,
  color: string,
  stroke: string,
  r: number,
): void {
  if (ingredient === 'tomato') {
    drawTomatoSlice(ctx, color, stroke, r)
    return
  }
  if (ingredient === 'onion') {
    drawOnionRing(ctx, color, stroke, r)
    return
  }

  const cubes: Array<[number, number, number]> = [
    [-0.55, -0.35, 0.42],
    [0.15, -0.5, 0.38],
    [-0.25, 0.25, 0.45],
    [0.4, 0.2, 0.4],
  ]
  for (const [cx, cy, s] of cubes) {
    fillStrokePath(
      ctx,
      () => {
        roundRect(
          ctx,
          (cx - s * 0.5) * r,
          (cy - s * 0.5) * r,
          s * r,
          s * r,
          r * 0.06,
        )
      },
      color,
      stroke,
      1.5,
    )
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rad: number,
): void {
  const rr = Math.min(rad, w / 2, h / 2)
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}
