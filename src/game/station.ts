import { nextPrep } from '../content/ingredients'
import { RECIPES } from '../content/recipes'
import {
  collidePolygons,
  localHull,
  pointInPolygon,
  worldHull,
  worldHullInto,
  type Vec2,
} from './collision'
import { PointerMotion } from './pointerMotion'
import { analyticsCookDone, analyticsTrash } from './analytics'
import { playSfx, type SfxId } from './sounds'
import type {
  CookwareKind,
  IngredientId,
  PassableItem,
  PrepKind,
  TicketNeed,
} from './types'

function cookwareSfx(device: CookwareKind): SfxId {
  switch (device) {
    case 'cuttingBoard':
      return 'chop'
    case 'skillet':
      return 'sear'
    case 'boilingPot':
      return 'boil'
    case 'deepFryer':
      return 'fry'
  }
}

export type StationObject = {
  id: string
  kind: 'ingredient' | 'plate' | 'cookware' | 'trash'
  x: number
  y: number
  rotation: number
  vx: number
  vy: number
  /** Angular velocity (radians / sec) */
  omega: number
  radius: number
  ingredient?: IngredientId
  prep?: PrepKind
  recipeId?: string
  stacked?: Array<{ ingredient: IngredientId; prep: PrepKind }>
  expiresAt?: number
  inCookware?: boolean
  cookProgress?: number
  cookwareKind?: CookwareKind
}

export type StationCallbacks = {
  onPass: (edge: 'left' | 'right', y: number, item: PassableItem) => void
  onServe: (points: number, recipeId: string) => void
  /** Plate timer ran out — `points` is the full ticket size. */
  onPlateLost: (points: number, recipeId: string) => void
}

const PLATE_RADIUS = 0.105
const ING_RADIUS = 0.085
const COOKWARE_RADIUS = 0.115
const TRASH_RADIUS = 0.1
const COOK_TAPS = 6
const PLATE_TTL_MS = 45_000
const EDGE = 0.02
/** Bottom-left — clear of pass lanes; above bottom chrome / hint */
const TRASH_X = 0.13
const TRASH_Y = 0.72
/** How close (norm, visual-space) an ingredient must be to open / accept trash */
const TRASH_CATCH_SLACK = 0.06

/** Debug spawn map — one entry per `DEBUG_SPAWN_KEYS` char */
export const DEBUG_SPAWN_INGREDIENTS: IngredientId[] = [
  'bread',
  'cheese',
  'tomato',
  'lettuce',
  'patty',
  'egg',
  'potato',
  'onion',
  'fish',
  'noodles',
  'avocado',
  'chips',
]

/** Digit-row keys for debug spawn (covers every ingredient) */
export const DEBUG_SPAWN_KEYS = '1234567890-='

const COOKWARE_CYCLE: CookwareKind[] = [
  'cuttingBoard',
  'deepFryer',
  'boilingPot',
  'skillet',
]

/** Spring-joint: pull grab point toward finger (Box2D mouse-joint style) */
const SPRING_K = 130
const SPRING_DAMP = 16
const BODY_MASS = 1
const INERTIA_FACTOR = 0.55
const FORCE_MAX = 75
const OMEGA_MAX = 14
const HELD_SPEED_MAX = 2.8
/** Extra drag while held so the spring settles instead of oscillating */
const HELD_LIN_DRAG = 3.0
const HELD_ANG_DRAG = 4.5

/** Free-flight drag (1/s) — heavy so releases don't skate across the table */
const LIN_DRAG = 5.5
const ANG_DRAG = 7
/** Release: mostly body velocity from the spring; light finger blend + clamp */
const RELEASE_BODY = 0.85
const RELEASE_FINGER = 0.15
const RELEASE_SCALE = 0.9
const RELEASE_MAX_SPEED = 1.85
/**
 * Edge restore spring (accel per unit of off-screen penetration).
 * Force grows with how far the object hangs off the edge.
 */
const EDGE_RESTORE = 36
/** Ingredients need at least this outward speed to beat side restore (pass/wrap). */
const SIDE_FLING = 0.45
/** Norm-space move before a cookware press counts as a drag instead of a cook tap */
const COOK_TAP_SLOP = 0.025

function uid(): string {
  return `o-${Math.random().toString(36).slice(2, 10)}`
}

export class StationSim {
  objects: StationObject[] = []
  cookware: CookwareKind | null = null
  ticketNeeds: TicketNeed[] = []
  recipeId: string | null = null
  private dragId: string | null = null
  private dragPointer: number | null = null
  /** Grab point in object-local space (relative to CoM, unrotated) */
  private localGrabX = 0
  private localGrabY = 0
  /** Current finger target for the spring joint */
  private fingerX = 0
  private fingerY = 0
  /** Short press on occupied cookware → cook tap; drag if finger moves */
  private pendingCookTap = false
  private cookTapX = 0
  private cookTapY = 0
  private motion = new PointerMotion()
  private callbacks: StationCallbacks
  private clutterCap = 14
  /** Solo test: fling off a side re-enters the opposite side */
  wrapSides = false
  /** Debug: freeze plate expiry */
  timersPaused = false
  /**
   * Visual→norm scales: drawn radius uses min(canvasW,canvasH), so local hull
   * offsets must be scaled by min/w and min/h to stay circular on landscape.
   */
  scaleX = 1
  scaleY = 1
  /** 0–1 lid open amount for trash hover feedback */
  trashLidOpen = 0

  constructor(callbacks: StationCallbacks) {
    this.callbacks = callbacks
    this.ensureTrash()
  }

  setWrapSides(wrap: boolean): void {
    this.wrapSides = wrap
  }

  setViewSize(canvasW: number, canvasH: number): void {
    if (canvasW <= 0 || canvasH <= 0) return
    const m = Math.min(canvasW, canvasH)
    this.scaleX = m / canvasW
    this.scaleY = m / canvasH
  }

  setTicket(recipeId: string, needs: TicketNeed[]): void {
    this.recipeId = recipeId
    this.ticketNeeds = needs.map((n) => ({ ...n }))
    this.ensureTrash()
    if (!this.objects.some((o) => o.kind === 'plate')) {
      this.spawnPlate(recipeId)
    } else {
      for (const o of this.objects) {
        if (o.kind === 'plate') {
          o.recipeId = recipeId
          o.stacked = []
          o.expiresAt = Date.now() + PLATE_TTL_MS
        }
      }
    }
  }

  setCookware(device: CookwareKind | null): void {
    this.cookware = device
    const existing = this.objects.find((o) => o.kind === 'cookware')
    if (!device) {
      if (existing) {
        // Eject anything cooking
        for (const o of this.objects) {
          if (o.inCookware) {
            o.inCookware = false
            o.cookProgress = 0
            o.vy = -0.15
          }
        }
        this.objects = this.objects.filter((o) => o.id !== existing.id)
      }
      return
    }
    if (existing) {
      existing.cookwareKind = device
      return
    }
    this.spawnCookware(device)
  }

  getCookwareObject(): StationObject | null {
    return this.objects.find((o) => o.kind === 'cookware') ?? null
  }

  /** Debug: remove all free/cooking ingredients (keep plate + cookware + trash). */
  clearIngredients(): void {
    if (this.dragId) {
      const drag = this.objects.find((o) => o.id === this.dragId)
      if (drag?.kind === 'ingredient') {
        this.dragId = null
        this.dragPointer = null
        this.motion.clear()
      }
    }
    this.objects = this.objects.filter((o) => o.kind !== 'ingredient')
  }

  getTrashObject(): StationObject | null {
    return this.objects.find((o) => o.kind === 'trash') ?? null
  }

  /** Debug: spawn ingredient by DEBUG_SPAWN_KEYS index (0-based). */
  spawnDebugIngredient(index: number): IngredientId | null {
    const id = DEBUG_SPAWN_INGREDIENTS[index]
    if (!id) return null
    // Temporarily allow past clutter cap for debug
    const prev = this.clutterCap
    this.clutterCap = Math.max(this.clutterCap, this.objects.length + 1)
    this.spawnIngredient(id, 'raw')
    this.clutterCap = prev
    return id
  }

  /** Debug: cycle cookware device; returns the new kind. */
  cycleCookware(): CookwareKind {
    const cur = this.cookware
    const i = cur ? COOKWARE_CYCLE.indexOf(cur) : -1
    const next = COOKWARE_CYCLE[(i + 1) % COOKWARE_CYCLE.length]!
    this.setCookware(next)
    return next
  }

  spawnIngredient(ingredient: IngredientId, prep: PrepKind, x?: number, y?: number): void {
    if (this.objects.length >= this.clutterCap) return
    const fromTop = x === undefined && y === undefined
    this.objects.push({
      id: uid(),
      kind: 'ingredient',
      ingredient,
      prep,
      x: x ?? 0.15 + Math.random() * 0.55,
      y: y ?? (fromTop ? -ING_RADIUS * 1.2 : 0.25),
      rotation: Math.random() * Math.PI * 2,
      vx: fromTop ? (Math.random() - 0.5) * 0.25 : 0,
      vy: fromTop ? 1.15 + Math.random() * 0.45 : 0,
      omega: fromTop ? (Math.random() - 0.5) * 5 : 0,
      radius: ING_RADIUS,
    })
  }

  /**
   * Slide an item in from a screen edge.
   * `enterFrom` = side of *this* table the object should come from.
   */
  receivePass(enterFrom: 'left' | 'right', y: number, item: PassableItem): void {
    const radius = item.kind === 'plate' ? PLATE_RADIUS : ING_RADIUS
    // Start fully off-screen so the entry reads as a slide, not a pop
    const x = enterFrom === 'left' ? -radius - EDGE : 1 + radius + EDGE
    // Strong enough to travel ~0.25 onto the table against LIN_DRAG
    const inboundVx = enterFrom === 'left' ? 1.4 : -1.4
    const yy = clamp(y, 0.08, 0.92)
    if (item.kind === 'ingredient') {
      this.objects.push({
        id: uid(),
        kind: 'ingredient',
        ingredient: item.ingredient,
        prep: item.prep,
        x,
        y: yy,
        rotation: Math.random() * Math.PI * 2,
        vx: inboundVx,
        vy: 0,
        omega: (Math.random() - 0.5) * 4,
        radius: ING_RADIUS,
      })
      return
    }
    this.objects.push({
      id: uid(),
      kind: 'plate',
      recipeId: item.recipeId,
      stacked: item.stacked.map((s) => ({ ...s })),
      expiresAt: item.expiresAt,
      x,
      y: yy,
      rotation: 0,
      vx: inboundVx,
      vy: 0,
      omega: 0,
      radius: PLATE_RADIUS,
    })
  }

  pointerDown(pointerId: number, x: number, y: number): void {
    let hit = this.hitTest(x, y)
    if (!hit) return

    const cw = this.getCookwareObject()
    const hasCooking = this.objects.some((o) => o.inCookware)
    // Occupied device: short click cooks; dragging still moves the cookware
    if (
      hasCooking &&
      cw &&
      (hit.inCookware || hit.kind === 'cookware' || hit.id === cw.id)
    ) {
      this.pendingCookTap = true
      this.cookTapX = x
      this.cookTapY = y
      hit = cw
    } else {
      this.pendingCookTap = false
    }

    this.dragId = hit.id
    this.dragPointer = pointerId
    // Grab in visual-local space (matches drawn silhouette / collision hull)
    const c = Math.cos(-hit.rotation)
    const s = Math.sin(-hit.rotation)
    const wx = (x - hit.x) / this.scaleX
    const wy = (y - hit.y) / this.scaleY
    this.localGrabX = c * wx - s * wy
    this.localGrabY = s * wx + c * wy
    this.fingerX = x
    this.fingerY = y
    const now = performance.now()
    this.motion.clear()
    this.motion.push(now, x, y)
    hit.vx = 0
    hit.vy = 0
    hit.omega = 0
    this.objects = [...this.objects.filter((o) => o.id !== hit.id), hit]
  }

  pointerMove(pointerId: number, x: number, y: number): void {
    if (this.dragPointer !== pointerId || !this.dragId) return
    if (this.pendingCookTap) {
      const dist = Math.hypot(x - this.cookTapX, y - this.cookTapY)
      if (dist > COOK_TAP_SLOP) this.pendingCookTap = false
    }
    this.fingerX = x
    this.fingerY = y
    this.motion.push(performance.now(), x, y)
  }

  pointerUp(pointerId: number): void {
    if (this.dragPointer !== pointerId || !this.dragId) return
    const obj = this.objects.find((o) => o.id === this.dragId)
    const cookTap = this.pendingCookTap
    this.pendingCookTap = false
    this.dragPointer = null
    if (!obj) {
      this.dragId = null
      this.trashLidOpen = 0
      return
    }

    // Short press on occupied cookware → advance prep (don't fling)
    if (cookTap && obj.kind === 'cookware') {
      this.dragId = null
      obj.vx = 0
      obj.vy = 0
      obj.omega = 0
      this.motion.clear()
      this.tapCookware()
      return
    }

    // Absorb while dragId is still set (plate / cookware / trash)
    if (obj.kind === 'ingredient') {
      if (this.absorbIfValidPlateHit(obj)) {
        this.trashLidOpen = 0
        return
      }
      if (this.tryInsertIntoCookware(obj)) {
        this.trashLidOpen = 0
        return
      }
      if (this.absorbIfTrashHit(obj)) {
        this.trashLidOpen = 0
        return
      }
    }

    this.dragId = null
    this.trashLidOpen = 0

    const now = performance.now()
    const finger = this.motion.estimateVelocity(now)
    // Coast from spring-imparted body velocity, lightly blended with finger flick
    let releaseVx =
      (obj.vx * RELEASE_BODY + finger.vx * RELEASE_FINGER) * RELEASE_SCALE
    let releaseVy =
      (obj.vy * RELEASE_BODY + finger.vy * RELEASE_FINGER) * RELEASE_SCALE
    const speed = Math.hypot(releaseVx, releaseVy)
    if (speed > RELEASE_MAX_SPEED) {
      const s = RELEASE_MAX_SPEED / speed
      releaseVx *= s
      releaseVy *= s
    }
    // Idle place (no recent finger motion) → drop where it is
    if (finger.vx === 0 && finger.vy === 0 && speed < 0.35) {
      releaseVx = 0
      releaseVy = 0
      obj.omega *= 0.35
    }

    obj.vx = releaseVx
    obj.vy = releaseVy
    obj.omega = clamp(obj.omega, -OMEGA_MAX, OMEGA_MAX)
    this.motion.clear()
  }

  /** Spring-damper from grab point → finger; off-center pull yields torque. */
  private applySpringJoint(obj: StationObject, dt: number): void {
    const c = Math.cos(obj.rotation)
    const s = Math.sin(obj.rotation)
    const lx = c * this.localGrabX - s * this.localGrabY
    const ly = s * this.localGrabX + c * this.localGrabY
    const rx = lx * this.scaleX
    const ry = ly * this.scaleY
    const grabX = obj.x + rx
    const grabY = obj.y + ry

    // Grab-point world velocity: v_com + ω × r (norm space)
    const gvx = obj.vx - obj.omega * ry
    const gvy = obj.vy + obj.omega * rx

    const now = performance.now()
    const finger = this.motion.estimateVelocity(now)
    const fvx = finger.vx
    const fvy = finger.vy

    let fx = SPRING_K * (this.fingerX - grabX) + SPRING_DAMP * (fvx - gvx)
    let fy = SPRING_K * (this.fingerY - grabY) + SPRING_DAMP * (fvy - gvy)
    const fMag = Math.hypot(fx, fy)
    if (fMag > FORCE_MAX) {
      const sF = FORCE_MAX / fMag
      fx *= sF
      fy *= sF
    }

    obj.vx += (fx / BODY_MASS) * dt
    obj.vy += (fy / BODY_MASS) * dt

    const inertia =
      INERTIA_FACTOR * BODY_MASS * obj.radius * obj.radius || 1e-4
    const torque = rx * fy - ry * fx
    obj.omega += (torque / inertia) * dt
    obj.omega = clamp(obj.omega, -OMEGA_MAX, OMEGA_MAX)

    const spd = Math.hypot(obj.vx, obj.vy)
    if (spd > HELD_SPEED_MAX) {
      const sV = HELD_SPEED_MAX / spd
      obj.vx *= sV
      obj.vy *= sV
    }
  }

  tapCookware(): void {
    const cooking = this.objects.find((o) => o.inCookware)
    const cw = this.getCookwareObject()
    if (!cooking || !cw || !this.cookware || cooking.kind !== 'ingredient') return
    if (!cooking.ingredient) return
    const next = nextPrep(
      cooking.ingredient,
      cooking.prep ?? 'raw',
      this.cookware,
    )
    if (!next) return
    cooking.cookProgress = (cooking.cookProgress ?? 0) + 1
    const done = (cooking.cookProgress ?? 0) >= COOK_TAPS
    playSfx(cookwareSfx(this.cookware), { gain: done ? 1 : 0.65 })
    if (done) {
      cooking.prep = next
      cooking.inCookware = false
      cooking.cookProgress = 0
      cooking.x = cw.x
      cooking.y = cw.y - cw.radius * 1.1
      cooking.vx = (Math.random() - 0.5) * 0.2
      cooking.vy = -0.25
      cooking.omega = (Math.random() - 0.5) * 6
      if (cooking.ingredient) {
        analyticsCookDone(cooking.ingredient, next, this.cookware)
      }
    }
  }

  private canCookIn(
    ing: StationObject,
    cw: StationObject | null = this.getCookwareObject(),
  ): boolean {
    if (!this.cookware || !cw || ing.kind !== 'ingredient') return false
    if (!ing.ingredient) return false
    if (this.objects.some((o) => o.inCookware && o.id !== ing.id)) return false
    return (
      nextPrep(ing.ingredient, ing.prep ?? 'raw', this.cookware) != null
    )
  }

  private tryInsertIntoCookware(obj: StationObject): boolean {
    const cw = this.getCookwareObject()
    if (!this.canCookIn(obj, cw) || !cw) return false
    if (!this.overlapsCookware(obj, cw)) return false
    obj.inCookware = true
    obj.cookProgress = 0
    obj.x = cw.x
    obj.y = cw.y
    obj.vx = 0
    obj.vy = 0
    obj.omega = 0
    if (this.dragId === obj.id) {
      this.dragId = null
      this.dragPointer = null
      this.motion.clear()
    }
    return true
  }

  private overlapsCookware(ing: StationObject, cw: StationObject): boolean {
    const dx = (ing.x - cw.x) / this.scaleX
    const dy = (ing.y - cw.y) / this.scaleY
    // Generous center distance — collision is skipped while dragging to insert
    if (Math.hypot(dx, dy) <= cw.radius * 0.95) return true
    return Boolean(collidePolygons(this.hullFor(ing), this.hullFor(cw)))
  }

  tick(dt: number): void {
    this.ensureTrash()
    this.updateTrashLid(dt)
    const now = Date.now()
    for (const obj of [...this.objects]) {
      // Cooking ingredients ride along with the cookware device
      if (obj.inCookware) {
        const cw = this.getCookwareObject()
        if (cw) {
          obj.x = cw.x
          obj.y = cw.y
          obj.vx = 0
          obj.vy = 0
          obj.omega = 0
          obj.rotation = cw.rotation
        }
        continue
      }

      const held = obj.id === this.dragId
      if (held && !this.pendingCookTap) {
        this.applySpringJoint(obj, dt)
      }

      obj.x += obj.vx * dt
      obj.y += obj.vy * dt
      obj.rotation += obj.omega * dt

      const linDecay = Math.exp(-(held ? HELD_LIN_DRAG : LIN_DRAG) * dt)
      const angDecay = Math.exp(-(held ? HELD_ANG_DRAG : ANG_DRAG) * dt)
      obj.vx *= linDecay
      obj.vy *= linDecay
      obj.omega *= angDecay

      if (!held) {
        if (Math.hypot(obj.vx, obj.vy) < 0.02) {
          obj.vx = 0
          obj.vy = 0
        }
        if (Math.abs(obj.omega) < 0.1) obj.omega = 0
      } else if (obj.kind === 'ingredient') {
        if (this.absorbIfValidPlateHit(obj)) continue
        if (this.tryInsertIntoCookware(obj)) continue
      }

      // Solo test: ingredients only — left exit → re-enter from right
      if (this.wrapSides && obj.kind === 'ingredient') {
        if (obj.x + obj.radius < 0) {
          const nx = 1 - obj.x
          const dx = nx - obj.x
          obj.x = nx
          if (held) this.fingerX += dx
          else if (obj.vx > -0.6) obj.vx = -1.2
          const item = toPassable(obj)
          if (item) {
            playSfx('whoosh')
            this.callbacks.onPass('left', obj.y, item)
          }
        } else if (obj.x - obj.radius > 1) {
          const nx = 1 - obj.x
          const dx = nx - obj.x
          obj.x = nx
          if (held) this.fingerX += dx
          else if (obj.vx < 0.6) obj.vx = 1.2
          const item = toPassable(obj)
          if (item) {
            playSfx('whoosh')
            this.callbacks.onPass('right', obj.y, item)
          }
        }
      }

      if (held) continue

      // Fully off top → serve only if the order is complete; otherwise edge restore pulls back
      if (
        obj.kind === 'plate' &&
        obj.y + obj.radius < 0 &&
        this.plateComplete(obj)
      ) {
        this.tryServe(obj)
        continue
      }
      // Fixtures stay put
      if (obj.kind === 'trash') {
        obj.x = TRASH_X
        obj.y = TRASH_Y
        obj.vx = 0
        obj.vy = 0
        obj.omega = 0
        continue
      }
      // Plates & cookware stay on your table — clamp side exits
      if (obj.kind === 'plate' || obj.kind === 'cookware') {
        if (obj.x + obj.radius < 0) {
          obj.x = obj.radius + 0.02
          obj.vx = Math.abs(obj.vx) * 0.35 + 0.2
        } else if (obj.x - obj.radius > 1) {
          obj.x = 1 - obj.radius - 0.02
          obj.vx = -(Math.abs(obj.vx) * 0.35 + 0.2)
        }
      } else if (!this.wrapSides) {
        // Ingredients: fully off a side → pass to neighbor
        if (obj.x + obj.radius < 0 && obj.vx <= 0) {
          this.emitPass(obj, 'left')
          continue
        }
        if (obj.x - obj.radius > 1 && obj.vx >= 0) {
          this.emitPass(obj, 'right')
          continue
        }
      }

      this.applyEdgeRestore(obj, dt)
    }

    this.resolveCollisions()

    // Keep cooking morsels locked to the device after cookware moves/collides
    const cw = this.getCookwareObject()
    if (cw) {
      for (const o of this.objects) {
        if (!o.inCookware) continue
        o.x = cw.x
        o.y = cw.y
        o.rotation = cw.rotation
        o.vx = 0
        o.vy = 0
        o.omega = 0
      }
    }

    if (!this.timersPaused) {
      for (const obj of [...this.objects]) {
        if (obj.kind === 'plate' && obj.expiresAt && now > obj.expiresAt) {
          const points = this.ticketNeeds.length
          const recipeId = obj.recipeId ?? this.recipeId ?? 'unknown'
          this.objects = this.objects.filter((o) => o.id !== obj.id)
          if (points > 0) this.callbacks.onPlateLost(points, recipeId)
          if (this.recipeId) this.spawnPlate(this.recipeId)
        }
      }
    }
  }

  plateComplete(plate: StationObject): boolean {
    if (!plate.stacked || !this.ticketNeeds.length) return false
    return needsSatisfied(this.ticketNeeds, plate.stacked)
  }

  /** Only while dragging the ingredient onto a plate (never plate-onto-ingredient). */
  private absorbIfValidPlateHit(ing: StationObject): boolean {
    if (ing.kind !== 'ingredient') return false
    if (this.dragId !== ing.id) return false
    const plate = this.findOverlappingPlate(ing)
    if (!plate) return false
    if (!this.canStackOnto(ing, plate)) return false
    plate.stacked!.push({ ingredient: ing.ingredient!, prep: ing.prep! })
    this.objects = this.objects.filter((o) => o.id !== ing.id)
    this.dragId = null
    this.dragPointer = null
    this.motion.clear()
    playSfx('pop')
    return true
  }

  /** Visual-space distance from ingredient center to trash mouth. */
  private trashProximity(ing: StationObject): number {
    const trash = this.getTrashObject()
    if (!trash) return Number.POSITIVE_INFINITY
    const dx = (ing.x - trash.x) / this.scaleX
    const dy = (ing.y - trash.y) / this.scaleY
    return Math.hypot(dx, dy)
  }

  private canDropInTrash(ing: StationObject): boolean {
    if (ing.kind !== 'ingredient' || ing.inCookware) return false
    const trash = this.getTrashObject()
    if (!trash) return false
    return (
      this.trashProximity(ing) <=
      trash.radius + ing.radius + TRASH_CATCH_SLACK
    )
  }

  private updateTrashLid(dt: number): void {
    let want = 0
    if (this.dragId) {
      const drag = this.objects.find((o) => o.id === this.dragId)
      if (drag && this.canDropInTrash(drag)) want = 1
    }
    const rate = 10
    this.trashLidOpen += (want - this.trashLidOpen) * Math.min(1, rate * dt)
    if (Math.abs(this.trashLidOpen - want) < 0.01) this.trashLidOpen = want
  }

  /** Drag-drop ingredient onto trash → dispose (free, local). */
  private absorbIfTrashHit(ing: StationObject): boolean {
    if (ing.kind !== 'ingredient') return false
    if (this.dragId !== ing.id) return false
    if (!this.canDropInTrash(ing)) return false
    this.objects = this.objects.filter((o) => o.id !== ing.id)
    this.dragId = null
    this.dragPointer = null
    this.motion.clear()
    this.trashLidOpen = 0
    analyticsTrash()
    playSfx('whoosh', { gain: 0.7 })
    return true
  }

  /**
   * Mass-weighted overlap resolve. Dragged objects share separation with the
   * pile so crowded tables resist being forced through.
   */
  private worldHullCache: Vec2[][] = []

  private bodyMass(obj: StationObject): number {
    if (obj.kind === 'trash') return 40
    if (obj.kind === 'plate') return 2.8
    if (obj.kind === 'cookware') return 3.2
    return 1
  }

  private resolveCollisions(): void {
    const list = this.objects
    while (this.worldHullCache.length < list.length) this.worldHullCache.push([])
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!
      const local = localHull(
        o.kind,
        o.ingredient,
        o.prep,
        o.radius,
        o.cookwareKind,
      )
      worldHullInto(
        local,
        o.x,
        o.y,
        o.rotation,
        this.worldHullCache[i]!,
        this.scaleX,
        this.scaleY,
      )
    }

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!
        const b = list[j]!
        if (a.inCookware || b.inCookware) continue
        // Trash is a drop target only — never a solid blocker
        if (a.kind === 'trash' || b.kind === 'trash') continue

        // Broad phase in approximate visual space
        const dx = (b.x - a.x) / this.scaleX
        const dy = (b.y - a.y) / this.scaleY
        if (dx * dx + dy * dy > (a.radius + b.radius + 0.04) ** 2) continue

        const stackingDrag =
          (a.kind === 'ingredient' &&
            b.kind === 'plate' &&
            a.id === this.dragId &&
            this.canStackOnto(a, b)) ||
          (b.kind === 'ingredient' &&
            a.kind === 'plate' &&
            b.id === this.dragId &&
            this.canStackOnto(b, a))
        if (stackingDrag) continue

        // Let a dragged cookable ingredient sink into the device
        const cookingDrag =
          (a.kind === 'ingredient' &&
            b.kind === 'cookware' &&
            a.id === this.dragId &&
            this.canCookIn(a, b)) ||
          (b.kind === 'ingredient' &&
            a.kind === 'cookware' &&
            b.id === this.dragId &&
            this.canCookIn(b, a))
        if (cookingDrag) continue

        const hit = collidePolygons(this.worldHullCache[i]!, this.worldHullCache[j]!)
        if (!hit) continue

        const { nx, ny, overlap } = hit
        const aDrag = a.id === this.dragId
        const bDrag = b.id === this.dragId

        // Effective mass: held object is lighter than a true kinematic so the
        // pile can shove back, but still heavier than a free ingredient.
        let mA = this.bodyMass(a)
        let mB = this.bodyMass(b)
        if (aDrag) mA = 1.35
        if (bDrag) mB = 1.35
        const invA = 1 / mA
        const invB = 1 / mB
        const invSum = invA + invB
        const shareA = invA / invSum
        const shareB = invB / invSum

        // Always separate overlap (mass-weighted) — this is what blocks tunneling
        a.x -= nx * overlap * shareA
        a.y -= ny * overlap * shareA
        b.x += nx * overlap * shareB
        b.y += ny * overlap * shareB

        const rvx = b.vx - a.vx
        const rvy = b.vy - a.vy
        const closing = rvx * nx + rvy * ny
        if (closing >= -0.01) continue

        // Velocity impulse along normal (reduced so piles don't skate away)
        const jImp = (-closing * 0.55) / invSum
        a.vx -= nx * jImp * invA
        a.vy -= ny * jImp * invA
        b.vx += nx * jImp * invB
        b.vy += ny * jImp * invB

        const spin = Math.min(3.5, Math.abs(jImp) * 0.35)
        if (!aDrag) a.omega += (Math.random() - 0.5) * spin
        if (!bDrag) b.omega += (Math.random() - 0.5) * spin
      }
    }
  }

  private hullFor(obj: StationObject) {
    return worldHull(
      localHull(
        obj.kind,
        obj.ingredient,
        obj.prep,
        obj.radius,
        obj.cookwareKind,
      ),
      obj.x,
      obj.y,
      obj.rotation,
      this.scaleX,
      this.scaleY,
    )
  }

  private spawnCookware(device: CookwareKind): void {
    this.objects.push({
      id: uid(),
      kind: 'cookware',
      cookwareKind: device,
      x: 0.72 + Math.random() * 0.12,
      y: 0.68 + Math.random() * 0.12,
      rotation: (Math.random() - 0.5) * 0.4,
      vx: 0,
      vy: 0,
      omega: 0,
      radius: COOKWARE_RADIUS,
    })
  }

  private ensureTrash(): void {
    if (this.objects.some((o) => o.kind === 'trash')) return
    this.objects.push({
      id: uid(),
      kind: 'trash',
      x: TRASH_X,
      y: TRASH_Y,
      rotation: 0,
      vx: 0,
      vy: 0,
      omega: 0,
      radius: TRASH_RADIUS,
    })
  }

  /** World-space collision polygons for debug overlay (norm coords). */
  debugHulls(): Vec2[][] {
    return this.objects.filter((o) => !o.inCookware).map((o) => this.hullFor(o))
  }

  private spawnPlate(recipeId: string): void {
    // Drop in from a random spot along the top, same feel as ingredients
    this.objects.push({
      id: uid(),
      kind: 'plate',
      recipeId,
      stacked: [],
      expiresAt: Date.now() + PLATE_TTL_MS,
      x: 0.18 + Math.random() * 0.64,
      y: -PLATE_RADIUS * 1.2,
      rotation: (Math.random() - 0.5) * 0.6,
      vx: (Math.random() - 0.5) * 0.25,
      vy: 1.15 + Math.random() * 0.45,
      omega: (Math.random() - 0.5) * 3,
      radius: PLATE_RADIUS,
    })
  }

  private hitTest(x: number, y: number): StationObject | null {
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const o = this.objects[i]!
      if (o.kind === 'trash') continue // fixture — not draggable
      const dx = (o.x - x) / this.scaleX
      const dy = (o.y - y) / this.scaleY
      if (Math.hypot(dx, dy) > o.radius * 1.35) continue
      if (pointInPolygon(x, y, this.hullFor(o))) return o
    }
    return null
  }

  private findOverlappingPlate(ing: StationObject): StationObject | null {
    const ingHull = this.hullFor(ing)
    for (let i = this.objects.length - 1; i >= 0; i--) {
      const o = this.objects[i]!
      if (o.kind !== 'plate' || o.id === ing.id) continue
      const dx = (o.x - ing.x) / this.scaleX
      const dy = (o.y - ing.y) / this.scaleY
      if (Math.hypot(dx, dy) > o.radius + ing.radius + 0.02) continue
      if (collidePolygons(ingHull, this.hullFor(o))) return o
    }
    return null
  }

  /** Only the next ingredient in recipe order may stack. */
  private canStackOnto(ing: StationObject, plate: StationObject): boolean {
    if (!ing.ingredient || !ing.prep || !plate.stacked) return false
    const next = this.ticketNeeds[plate.stacked.length]
    if (!next) return false
    return next.ingredient === ing.ingredient && next.prep === ing.prep
  }

  /**
   * Off-screen restore ∝ penetration depth (including fully past the edge).
   * Finished plates at the top / flinging ingredients at the sides get the
   * force reversed — sucked the rest of the way out.
   * Cookware never gets pulled off (always restored).
   */
  private applyEdgeRestore(obj: StationObject, dt: number): void {
    if (obj.kind === 'trash') return
    const r = obj.radius

    // Top — overhang or fully above
    if (obj.y - r < 0) {
      const pen = r - obj.y
      if (obj.kind === 'plate' && this.plateComplete(obj)) {
        obj.vy -= EDGE_RESTORE * pen * dt
      } else {
        obj.vy += EDGE_RESTORE * pen * dt
      }
    }
    // Bottom — overhang or fully below
    if (obj.y + r > 1) {
      obj.vy -= EDGE_RESTORE * (obj.y + r - 1) * dt
    }
    // Left
    if (obj.x - r < 0) {
      const pen = r - obj.x
      if (obj.kind === 'ingredient' && obj.vx < -SIDE_FLING) {
        obj.vx -= EDGE_RESTORE * pen * dt
      } else {
        obj.vx += EDGE_RESTORE * pen * dt
      }
    }
    // Right
    if (obj.x + r > 1) {
      const pen = obj.x + r - 1
      if (obj.kind === 'ingredient' && obj.vx > SIDE_FLING) {
        obj.vx += EDGE_RESTORE * pen * dt
      } else {
        obj.vx -= EDGE_RESTORE * pen * dt
      }
    }
  }

  private tryServe(obj: StationObject): void {
    if (obj.kind !== 'plate' || !this.plateComplete(obj)) return
    const points = obj.stacked?.length ?? 0
    const recipeId = obj.recipeId ?? 'unknown'
    this.objects = this.objects.filter((o) => o.id !== obj.id)
    playSfx('success')
    this.callbacks.onServe(points, recipeId)
    if (this.recipeId) this.spawnPlate(this.recipeId)
  }

  private emitPass(obj: StationObject, edge: 'left' | 'right'): void {
    // Plates & cookware stay on your table — only ingredients pass sideways
    if (obj.kind !== 'ingredient') return
    const item = toPassable(obj)
    if (!item) return
    const y = obj.y
    this.objects = this.objects.filter((o) => o.id !== obj.id)
    playSfx('whoosh')
    this.callbacks.onPass(edge, y, item)
  }
}

function toPassable(obj: StationObject): PassableItem | null {
  if (obj.kind === 'ingredient' && obj.ingredient && obj.prep) {
    return { kind: 'ingredient', ingredient: obj.ingredient, prep: obj.prep }
  }
  if (obj.kind === 'plate' && obj.recipeId && obj.stacked) {
    return {
      kind: 'plate',
      recipeId: obj.recipeId,
      stacked: obj.stacked.map((s) => ({ ...s })),
      expiresAt: obj.expiresAt ?? Date.now() + PLATE_TTL_MS,
    }
  }
  return null
}

export function needsSatisfied(
  needs: TicketNeed[],
  stacked: Array<{ ingredient: IngredientId; prep: PrepKind }>,
): boolean {
  if (stacked.length !== needs.length) return false
  return needs.every(
    (n, i) => stacked[i]?.ingredient === n.ingredient && stacked[i]?.prep === n.prep,
  )
}

/** Remaining needs in order (prefix of recipe after correctly stacked items). */
export function remainingNeeds(
  needs: TicketNeed[],
  stacked: Array<{ ingredient: IngredientId; prep: PrepKind }>,
): TicketNeed[] {
  let matched = 0
  for (; matched < stacked.length && matched < needs.length; matched++) {
    const n = needs[matched]!
    const s = stacked[matched]!
    if (s.ingredient !== n.ingredient || s.prep !== n.prep) {
      // Invalid order — treat as nothing stacked for remaining UI
      return needs.map((x) => ({ ...x }))
    }
  }
  return needs.slice(matched).map((n) => ({ ...n }))
}

export function recipeName(id: string): string {
  return RECIPES.find((r) => r.id === id)?.name ?? id
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}
