import { memo, useEffect, useRef, useState } from 'react'
import { drawCookwareShape } from '../game/drawCookware'
import { drawIngredientShape } from '../game/drawIngredient'
import { drawTrashShape } from '../game/drawTrash'
import {
  DEBUG_SPAWN_KEYS,
  StationSim,
  type StationObject,
} from '../game/station'
import { isTicking, playSfx, startTick, stopTick, unlockAudio } from '../game/sounds'
import type { CookwareKind, PassPayload, RoundSnapshot, TicketAssignment } from '../game/types'
import { useGameStore } from '../store/gameStore'

const PLATE_TTL_MS = 45_000
const TICK_FRAC = 0.25

type Props = {
  ticket: TicketAssignment | null
  cookware: CookwareKind | null
  seatCount: number
  mySeat: number
  /** Host round index — table ingredients reset when this changes. */
  roundNumber: number
  onStackedChange: (stacked: StationObject['stacked']) => void
}

export const StationCanvas = memo(function StationCanvas({
  ticket,
  cookware,
  seatCount,
  mySeat,
  roundNumber,
  onStackedChange,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<StationSim | null>(null)
  const seatRef = useRef({ mySeat, seatCount })
  seatRef.current = { mySeat, seatCount }
  const [hint, setHint] = useState(
    'Drag food · cook · stack · trash junk · fling plate up',
  )
  const timersPaused = useGameStore((s) => s.debugTimersPaused)
  const debugOverlay = useGameStore((s) => s.debugOverlay)
  const debugOverlayRef = useRef(debugOverlay)
  debugOverlayRef.current = debugOverlay

  // Test-mode debug keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!useGameStore.getState().isLocal) return
      if (e.repeat) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const sim = simRef.current
      if (!sim) return

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault()
        useGameStore.getState().cheatCompleteRound()
        setHint('Round completed (cheat)')
        return
      }
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault()
        const paused = useGameStore.getState().debugToggleTimers()
        sim.timersPaused = paused
        setHint(paused ? 'Timers paused' : 'Timers running')
        return
      }
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault()
        const on = useGameStore.getState().debugToggleOverlay()
        setHint(on ? 'Debug overlay on' : 'Debug overlay off')
        return
      }
      if (e.key === 'x' || e.key === 'X') {
        e.preventDefault()
        sim.clearIngredients()
        setHint('Cleared ingredients')
        return
      }
      if (e.key === 'v' || e.key === 'V') {
        e.preventDefault()
        const next = sim.cycleCookware()
        useGameStore.getState().debugSetCookware(next)
        setHint(`Cookware → ${next}`)
        return
      }
      const spawnIdx = DEBUG_SPAWN_KEYS.indexOf(e.key)
      if (spawnIdx >= 0) {
        e.preventDefault()
        const id = sim.spawnDebugIngredient(spawnIdx)
        if (id) setHint(`Spawned ${id} (${e.key})`)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (simRef.current) simRef.current.timersPaused = timersPaused
  }, [timersPaused])

  // Init sim once — seat/pass routing read from refs so host bar ticks don't recreate it
  useEffect(() => {
    const sim = new StationSim({
      onPass: (edge, y, item) => {
        const { isLocal } = useGameStore.getState()
        if (isLocal || sim.wrapSides) {
          setHint(`Looped ${edge}`)
          return
        }
        const { mySeat: seat, seatCount: count } = seatRef.current
        const toSeat =
          edge === 'left' ? (seat - 1 + count) % count : (seat + 1) % count
        const payload: PassPayload = {
          toSeat,
          fromEdge: edge,
          y,
          item,
        }
        useGameStore.getState().sendPass(payload)
        setHint(`Passed ${edge} → seat ${toSeat + 1}`)
      },
      onServe: (points, recipeId) => {
        useGameStore.getState().sendServe(points, recipeId)
        setHint(`Served +${points}!`)
      },
      onPlateLost: (points, recipeId) => {
        useGameStore.getState().sendPlateLost(points, recipeId)
        setHint(`Plate lost −${points}`)
      },
    })
    sim.setWrapSides(useGameStore.getState().isLocal)
    simRef.current = sim
    return () => {
      simRef.current = null
    }
  }, [])

  // Keep wrap in sync (test/local mode) even if screen mounts before isLocal flips
  useEffect(() => {
    simRef.current?.setWrapSides(useGameStore.getState().isLocal)
    const unsub = useGameStore.subscribe((s) => {
      simRef.current?.setWrapSides(s.isLocal)
    })
    return unsub
  }, [])

  // New round → wipe leftover ingredients from the previous round
  useEffect(() => {
    const sim = simRef.current
    if (!sim) return
    sim.clearIngredients()
    onStackedChange([])
  }, [roundNumber, onStackedChange])

  // Ticket / cookware updates
  useEffect(() => {
    const sim = simRef.current
    if (!sim || !ticket) return
    sim.setTicket(ticket.recipeId, ticket.needs)
  }, [ticket?.recipeId, ticket?.issuedAt])

  useEffect(() => {
    simRef.current?.setCookware(cookware)
  }, [cookware])

  // Incoming passes
  useEffect(() => {
    const id = window.setInterval(() => {
      const pass = useGameStore.getState().consumePass()
      if (!pass || !simRef.current) return
      // Sender's left edge faces our right — slide in from that side
      const enterFrom = pass.fromEdge === 'left' ? 'right' : 'left'
      playSfx('whoosh')
      simRef.current.receivePass(enterFrom, pass.y, pass.item)
    }, 50)
    return () => window.clearInterval(id)
  }, [])

  // Spawns for my seat
  useEffect(() => {
    const id = window.setInterval(() => {
      const seat = useGameStore.getState().mySeat
      if (seat == null || !simRef.current) return
      const spawns = useGameStore.getState().consumeSpawnsForSeat(seat)
      for (const s of spawns) {
        simRef.current.spawnIngredient(s.ingredient, s.prep)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  const stackedCbRef = useRef(onStackedChange)
  stackedCbRef.current = onStackedChange

  // RAF loop + pointer
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let lastStackKey = ''
    let tableGrad: CanvasGradient | null = null
    let gradH = -1

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = parent.clientWidth
      const h = parent.clientHeight
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      tableGrad = null
      gradH = -1
    }
    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const toNorm = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      }
    }

    const onDown = (e: PointerEvent) => {
      void unlockAudio()
      const sim = simRef.current
      if (!sim) return
      canvas.setPointerCapture(e.pointerId)
      const p = toNorm(e)
      sim.pointerDown(e.pointerId, p.x, p.y)
      e.preventDefault()
    }
    const onMove = (e: PointerEvent) => {
      const sim = simRef.current
      if (!sim) return
      const p = toNorm(e)
      sim.pointerMove(e.pointerId, p.x, p.y)
    }
    const onUp = (e: PointerEvent) => {
      simRef.current?.pointerUp(e.pointerId)
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const sim = simRef.current
      if (sim) {
        sim.tick(dt)
        const plate = sim.objects.find((o) => o.kind === 'plate')
        const stack = plate?.stacked ?? []
        const key = stack.map((s) => `${s.ingredient}:${s.prep}`).join(',')
        if (key !== lastStackKey) {
          lastStackKey = key
          // Clone — sim mutates the same array in place; same ref won't re-render React
          stackedCbRef.current(stack.map((s) => ({ ...s })))
        }
        // Low plate timer or critical kitchen bar → ticking cue
        const expiresAt = plate?.expiresAt
        const plateUrgent =
          !!expiresAt &&
          expiresAt - Date.now() > 0 &&
          (expiresAt - Date.now()) / PLATE_TTL_MS < TICK_FRAC
        const bar = useGameStore.getState().round?.bar ?? 1
        const urgent = plateUrgent || bar < TICK_FRAC
        if (urgent && !isTicking()) startTick()
        else if (!urgent && isTicking()) stopTick()
        const cw = canvas.clientWidth
        const ch = canvas.clientHeight
        sim.setViewSize(cw, ch)
        if (!tableGrad || gradH !== ch) {
          tableGrad = ctx.createLinearGradient(0, 0, 0, ch)
          tableGrad.addColorStop(0, '#4a3220')
          tableGrad.addColorStop(1, '#2e1c12')
          gradH = ch
        }
        drawStation(ctx, cw, ch, sim, tableGrad, debugOverlayRef.current)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      stopTick()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
    }
  }, [])

  return (
    <div className="canvas-wrap">
      <canvas ref={canvasRef} />
      <div className="hint">{hint}</div>
    </div>
  )
}, (prev, next) =>
  prev.ticket?.recipeId === next.ticket?.recipeId &&
  prev.ticket?.issuedAt === next.ticket?.issuedAt &&
  prev.cookware === next.cookware &&
  prev.seatCount === next.seatCount &&
  prev.mySeat === next.mySeat &&
  prev.roundNumber === next.roundNumber &&
  prev.onStackedChange === next.onStackedChange,
)

function drawStation(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sim: StationSim,
  tableGrad: CanvasGradient,
  showDebugOverlay: boolean,
): void {
  ctx.clearRect(0, 0, w, h)

  ctx.fillStyle = tableGrad
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = 'rgba(224, 122, 61, 0.15)'
  ctx.fillRect(0, 0, 10, h)
  ctx.fillRect(w - 10, 0, 10, h)
  ctx.fillStyle = 'rgba(124, 179, 66, 0.12)'
  ctx.fillRect(0, 0, w, 14)

  const drawOrder = [...sim.objects].sort((a, b) => {
    const rank = (o: StationObject) =>
      o.kind === 'trash'
        ? 0
        : o.kind === 'cookware'
          ? 1
          : o.kind === 'plate'
            ? 2
            : o.inCookware
              ? 3
              : 4
    return rank(a) - rank(b)
  })
  for (const obj of drawOrder) {
    drawObject(ctx, w, h, obj, sim)
  }

  // Test mode: collision hull overlay (toggle with H)
  if (sim.wrapSides && showDebugOverlay) {
    ctx.save()
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    for (const hull of sim.debugHulls()) {
      if (hull.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(hull[0]!.x * w, hull[0]!.y * h)
      for (let i = 1; i < hull.length; i++) {
        ctx.lineTo(hull[i]!.x * w, hull[i]!.y * h)
      }
      ctx.closePath()
      ctx.strokeStyle = 'rgba(80, 220, 255, 0.9)'
      ctx.fillStyle = 'rgba(80, 220, 255, 0.12)'
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  obj: StationObject,
  sim: StationSim,
): void {
  const x = obj.x * w
  const y = obj.y * h
  const r = obj.radius * Math.min(w, h)

  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(obj.rotation)

  if (obj.kind === 'trash') {
    drawTrashShape(ctx, r, sim.trashLidOpen)
    ctx.restore()
    return
  }

  if (obj.kind === 'cookware' && obj.cookwareKind) {
    const cooking = sim.objects.find((o) => o.inCookware)
    drawCookwareShape(ctx, obj.cookwareKind, r, cooking?.cookProgress ?? 0)
    ctx.restore()
    return
  }

  if (obj.kind === 'plate') {
    // Outer dish
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fillStyle = '#eceff1'
    ctx.fill()
    ctx.strokeStyle = '#90a4ae'
    ctx.lineWidth = 3
    ctx.stroke()
    // Inner well contour
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(120, 144, 156, 0.55)'
    ctx.lineWidth = Math.max(1.5, r * 0.045)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.fill()
    const stack = obj.stacked ?? []
    const n = stack.length
    stack.forEach((s, i) => {
      // Compact center pile — stack balanced on the plate, slight spiral
      const mid = (n - 1) / 2
      const k = i - mid
      const spiral = i * 1.75
      const spread = Math.min(0.16, 0.04 + n * 0.012)
      const ox = Math.sin(spiral) * r * spread * (0.35 + Math.abs(k) * 0.25)
      const oy = k * r * 0.11 + Math.cos(spiral) * r * spread * 0.35
      ctx.save()
      ctx.translate(ox, oy)
      ctx.rotate(k * 0.14 + Math.sin(spiral) * 0.08)
      const scale = 0.5 + i * 0.012
      ctx.scale(scale, scale)
      drawIngredientShape(ctx, s.ingredient, s.prep, r)
      ctx.restore()
    })
    ctx.restore()
    if (obj.expiresAt) {
      const left = Math.max(0, obj.expiresAt - Date.now())
      const frac = left / 45_000
      ctx.beginPath()
      ctx.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2)
      ctx.strokeStyle = frac < 0.25 ? '#c62828' : '#f0c040'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    return
  }

  if (obj.inCookware) {
    // Show a small cooking morsel on the device
    ctx.scale(0.55, 0.55)
  }
  drawIngredientShape(ctx, obj.ingredient!, obj.prep ?? 'raw', r)
  ctx.restore()
}

/** Helper for GameView ticket sync */
export function ticketFromRound(
  round: RoundSnapshot | null,
  seat: number | null,
): TicketAssignment | null {
  if (!round || seat == null) return null
  return round.tickets.find((t) => t.seat === seat) ?? null
}

export function cookwareFromRound(
  round: RoundSnapshot | null,
  seat: number | null,
): CookwareKind | null {
  if (!round || seat == null) return null
  return round.cookware.find((c) => c.seat === seat)?.device ?? null
}
