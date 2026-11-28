import { COOKWARE_COLOR, cookwareLabel } from '../content/ingredients'
import type { CookwareKind } from './types'

/** Dev placeholder silhouettes for cookware (local space, already translated). */
export function drawCookwareShape(
  ctx: CanvasRenderingContext2D,
  kind: CookwareKind,
  r: number,
  cookProgress = 0,
  opts?: { label?: boolean },
): void {
  const fill = COOKWARE_COLOR[kind]
  const stroke = 'rgba(26, 15, 10, 0.5)'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  switch (kind) {
    case 'cuttingBoard':
      drawCuttingBoard(ctx, fill, stroke, r)
      break
    case 'deepFryer':
      drawDeepFryer(ctx, fill, stroke, r)
      break
    case 'boilingPot':
      drawBoilingPot(ctx, fill, stroke, r)
      break
    case 'skillet':
      drawSkillet(ctx, fill, stroke, r)
      break
  }

  if (opts?.label !== false) {
    // Tiny label so devices stay distinguishable in playtests
    ctx.fillStyle = 'rgba(26, 15, 10, 0.75)'
    ctx.font = `700 ${Math.max(9, r * 0.22)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const short =
      kind === 'cuttingBoard'
        ? 'BOARD'
        : kind === 'deepFryer'
          ? 'FRYER'
          : kind === 'boilingPot'
            ? 'POT'
            : 'SKILLET'
    ctx.fillText(short, 0, kind === 'cuttingBoard' ? 0 : r * 0.05)
  }
  void cookwareLabel

  if (cookProgress > 0) {
    const prog = Math.min(1, cookProgress / 6)
    ctx.beginPath()
    ctx.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2)
    ctx.strokeStyle = '#f0c040'
    ctx.lineWidth = Math.max(3, r * 0.08)
    ctx.stroke()
  }
}

function drawCuttingBoard(
  ctx: CanvasRenderingContext2D,
  fill: string,
  stroke: string,
  r: number,
): void {
  const hw = r * 1.15
  const hh = r * 0.85
  roundRect(ctx, -hw, -hh, hw * 2, hh * 2, r * 0.12)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 3
  ctx.stroke()
  // Grain lines
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'
  ctx.lineWidth = 2
  for (const y of [-0.35, 0, 0.35]) {
    ctx.beginPath()
    ctx.moveTo(-hw * 0.75, hh * y)
    ctx.lineTo(hw * 0.75, hh * y)
    ctx.stroke()
  }
  // Knife groove
  ctx.strokeStyle = 'rgba(0,0,0,0.2)'
  ctx.beginPath()
  ctx.moveTo(hw * 0.55, -hh * 0.7)
  ctx.lineTo(hw * 0.85, hh * 0.7)
  ctx.stroke()
}

function drawDeepFryer(
  ctx: CanvasRenderingContext2D,
  fill: string,
  stroke: string,
  r: number,
): void {
  // Basket body
  roundRect(ctx, -r * 0.95, -r * 0.55, r * 1.9, r * 1.35, r * 0.15)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 3
  ctx.stroke()
  // Oil surface
  ctx.fillStyle = 'rgba(255, 213, 79, 0.55)'
  roundRect(ctx, -r * 0.75, -r * 0.25, r * 1.5, r * 0.55, r * 0.08)
  ctx.fill()
  // Handle
  ctx.strokeStyle = stroke
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(0, -r * 0.55)
  ctx.lineTo(0, -r * 0.95)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, -r * 1.05, r * 0.18, 0, Math.PI * 2)
  ctx.stroke()
  // Mesh hints
  ctx.strokeStyle = 'rgba(0,0,0,0.15)'
  ctx.lineWidth = 1.5
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath()
    ctx.moveTo(i * r * 0.25, -r * 0.15)
    ctx.lineTo(i * r * 0.25, r * 0.55)
    ctx.stroke()
  }
}

function drawBoilingPot(
  ctx: CanvasRenderingContext2D,
  fill: string,
  stroke: string,
  r: number,
): void {
  ctx.beginPath()
  ctx.ellipse(0, r * 0.1, r * 0.95, r * 0.8, 0, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 3
  ctx.stroke()
  // Rim
  ctx.beginPath()
  ctx.ellipse(0, -r * 0.45, r * 0.95, r * 0.28, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#eee'
  ctx.fill()
  ctx.stroke()
  // Water
  ctx.beginPath()
  ctx.ellipse(0, -r * 0.35, r * 0.7, r * 0.18, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(129, 212, 250, 0.7)'
  ctx.fill()
  // Handles
  ctx.strokeStyle = stroke
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(-r * 1.05, 0, r * 0.22, Math.PI * 0.2, Math.PI * 1.8)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(r * 1.05, 0, r * 0.22, -Math.PI * 0.8, Math.PI * 0.8)
  ctx.stroke()
  // Steam puffs
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 2
  for (const x of [-0.35, 0, 0.35]) {
    ctx.beginPath()
    ctx.moveTo(r * x, -r * 0.7)
    ctx.quadraticCurveTo(r * (x + 0.1), -r * 1.0, r * x, -r * 1.15)
    ctx.stroke()
  }
}

function drawSkillet(
  ctx: CanvasRenderingContext2D,
  fill: string,
  stroke: string,
  r: number,
): void {
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 3
  ctx.stroke()
  // Inner pan
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fill()
  // Handle
  ctx.fillStyle = '#5d4037'
  roundRect(ctx, r * 0.75, -r * 0.14, r * 0.95, r * 0.28, r * 0.1)
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 2
  ctx.stroke()
  // Hot speckles
  ctx.fillStyle = 'rgba(255, 138, 101, 0.35)'
  for (const [x, y] of [
    [-0.2, -0.15],
    [0.15, 0.1],
    [-0.05, 0.25],
  ] as const) {
    ctx.beginPath()
    ctx.arc(r * x, r * y, r * 0.08, 0, Math.PI * 2)
    ctx.fill()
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
  const r = Math.min(rad, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
