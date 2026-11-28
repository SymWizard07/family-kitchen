/** Trash can silhouette in local space (already translated). */
export function drawTrashShape(
  ctx: CanvasRenderingContext2D,
  r: number,
  lidOpen = 0,
): void {
  const stroke = 'rgba(26, 15, 10, 0.55)'
  const open = Math.max(0, Math.min(1, lidOpen))
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // Body
  ctx.beginPath()
  ctx.moveTo(-r * 0.72, -r * 0.35)
  ctx.lineTo(-r * 0.62, r * 0.85)
  ctx.quadraticCurveTo(0, r * 0.98, r * 0.62, r * 0.85)
  ctx.lineTo(r * 0.72, -r * 0.35)
  ctx.closePath()
  ctx.fillStyle = '#5c6b73'
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = Math.max(2, r * 0.08)
  ctx.stroke()

  // Interior (visible when lid lifts)
  if (open > 0.05) {
    ctx.beginPath()
    ctx.ellipse(0, -r * 0.32, r * 0.62, r * 0.16, 0, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(20, 24, 28, ${0.35 + open * 0.45})`
    ctx.fill()
  }

  // Rim
  ctx.beginPath()
  ctx.ellipse(0, -r * 0.38, r * 0.78, r * 0.22, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#78909c'
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = Math.max(2, r * 0.08)
  ctx.stroke()

  // Vertical ribs
  ctx.strokeStyle = 'rgba(26, 15, 10, 0.25)'
  ctx.lineWidth = Math.max(1.5, r * 0.05)
  for (const x of [-0.28, 0, 0.28]) {
    ctx.beginPath()
    ctx.moveTo(r * x, -r * 0.15)
    ctx.lineTo(r * x * 0.85, r * 0.7)
    ctx.stroke()
  }

  // Lid — lifts and tips when an ingredient is in range
  ctx.save()
  const hingeX = -r * 0.72
  const hingeY = -r * 0.42
  ctx.translate(hingeX, hingeY)
  ctx.rotate(-open * 0.55)
  ctx.translate(
    -hingeX + open * r * 0.08,
    -hingeY - open * r * 0.45,
  )

  ctx.beginPath()
  ctx.ellipse(0, -r * 0.42, r * 0.8, r * 0.2, open * 0.15, 0, Math.PI * 2)
  ctx.fillStyle = '#90a4ae'
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = Math.max(2, r * 0.08)
  ctx.stroke()

  // Lid handle
  ctx.beginPath()
  ctx.ellipse(
    open * r * 0.05,
    -r * 0.58 - open * r * 0.02,
    r * 0.28,
    r * 0.12,
    open * 0.2,
    0,
    Math.PI * 2,
  )
  ctx.fillStyle = '#b0bec5'
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
