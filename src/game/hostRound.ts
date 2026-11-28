import { INGREDIENTS } from '../content/ingredients'
import { pickRecipe, needKey } from '../content/recipes'
import { JOIN_PAD } from '../utils/joinCode'
import type {
  CookwareKind,
  IngredientId,
  PrepKind,
  RoundOutcome,
  RoundSnapshot,
  SpawnEvent,
  TicketAssignment,
  TicketNeed,
} from './types'

const COOKWARE_POOL: CookwareKind[] = [
  'cuttingBoard',
  'deepFryer',
  'boilingPot',
  'skillet',
]

/** —— Spawn tuning (feel-test knobs) —— */
const SPAWN_INTERVAL_START = 2.0
const SPAWN_INTERVAL_FLOOR = 0.7
const SPAWN_INTERVAL_ROUND_STEP = 0.12
const PACK_SIZE_CAP = 4
const WRONG_SEAT_BASE = 0.4
const WRONG_SEAT_PER_ROUND = 0.09
const WRONG_SEAT_CAP = 0.85
const WRONG_SEAT_TIME_BONUS = 0.12 // after ~90s in round
const ROUND_TIME_FOR_FULL_CHAOS = 90
const STALL_SECS = 3.5
const NOISE_CHANCE_CAP = 0.2
const BURST_CHANCE = 0.12 // chance to enqueue a second pack
const SEED_SPAWNS_PER_SEAT = 2

export type HostRoundConfig = {
  playerCount: number
  seats: number[]
}

export class HostRoundController {
  private seq = 0
  private round = 1
  private bar = 0.5
  private outcome: RoundOutcome = 'playing'
  private tickets: TicketAssignment[] = []
  private cookware: Array<{ seat: number; device: CookwareKind | null }> = []
  private pendingSpawns: SpawnEvent[] = []
  private spawnAcc = 0
  private seats: number[] = []
  private playerCount = 2
  private lastTs = 0
  private roundStartTs = 0
  /** Host-side last spawn time per seat (anti-stall). */
  private lastSpawnAt = new Map<number, number>()
  /** Debug: freeze bar decay and auto-spawns */
  timersPaused = false
  /** Per-run shuffle — which types unlock first as rounds climb */
  private unlockOrder: CookwareKind[] = [...COOKWARE_POOL]

  start(config: HostRoundConfig): RoundSnapshot {
    this.seats = [...config.seats].sort((a, b) => a - b)
    this.playerCount = config.playerCount
    this.round = 1
    this.unlockOrder = [...COOKWARE_POOL].sort(() => Math.random() - 0.5)
    this.beginRound()
    return this.snapshot()
  }

  /** Advance shared clock; returns snapshot when something changed worth broadcasting. */
  tick(now: number): RoundSnapshot | null {
    if (this.outcome !== 'playing') return null
    if (!this.lastTs) this.lastTs = now
    if (!this.roundStartTs) this.roundStartTs = now
    const dt = Math.min(0.05, (now - this.lastTs) / 1000)
    this.lastTs = now

    if (this.timersPaused) {
      return null
    }

    const decay = this.decayRate() * dt
    this.bar = Math.max(0, this.bar - decay)

    this.spawnAcc += dt
    const spawnEvery = this.spawnInterval()
    let spawned = false
    while (this.spawnAcc >= spawnEvery) {
      this.spawnAcc -= spawnEvery
      this.enqueueSpawnPack(now)
      // Occasional chaos burst
      if (Math.random() < this.burstChance()) {
        this.enqueueSpawnPack(now)
      }
      spawned = true
    }

    if (this.bar <= 0) {
      this.bar = 0
      this.outcome = 'lost'
      return this.snapshot()
    }

    if (spawned) return this.snapshot()
    // Periodic bar sync ~4 Hz even without spawns
    if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) {
      return this.snapshot(false)
    }
    return null
  }

  /** Bar delta for an N-ingredient order (serve adds, plate-loss subtracts). */
  orderBarDelta(points: number): number {
    const clamped = Math.max(0, Math.min(8, Math.floor(points)))
    return 0.06 + clamped * 0.045
  }

  applyServe(points: number): RoundSnapshot {
    if (this.outcome !== 'playing') return this.snapshot()
    this.bar = Math.min(1, this.bar + this.orderBarDelta(points))

    if (this.bar >= 1) {
      this.bar = 1
      this.outcome = 'won'
    }
    return this.snapshot()
  }

  /** Plate expired — subtract the full order's serve value from the kitchen bar. */
  applyPlateLost(points: number): RoundSnapshot {
    if (this.outcome !== 'playing') return this.snapshot()
    this.bar = Math.max(0, this.bar - this.orderBarDelta(points))
    if (this.bar <= 0) {
      this.bar = 0
      this.outcome = 'lost'
    }
    return this.snapshot()
  }

  /** Test/debug: fill the bar and win immediately. */
  forceWin(): RoundSnapshot {
    if (this.outcome !== 'playing') return this.snapshot()
    this.bar = 1
    this.outcome = 'won'
    return this.snapshot()
  }

  replaceTicket(seat: number): RoundSnapshot {
    this.tickets = this.tickets.filter((t) => t.seat !== seat)
    this.tickets.push(this.makeTicket(seat))
    return this.snapshot()
  }

  advanceAfterWin(): RoundSnapshot {
    this.round += 1
    this.beginRound()
    return this.snapshot()
  }

  /** Same seats/players — fresh run from round 1 after a loss. */
  retryAfterLoss(): RoundSnapshot {
    this.round = 1
    this.unlockOrder = [...COOKWARE_POOL].sort(() => Math.random() - 0.5)
    this.beginRound()
    return this.snapshot()
  }

  resetToLobbyIdle(): void {
    this.outcome = 'playing'
    this.bar = 0.5
    this.tickets = []
    this.pendingSpawns = []
    this.lastTs = 0
    this.roundStartTs = 0
    this.lastSpawnAt.clear()
  }

  snapshot(clearSpawns = true): RoundSnapshot {
    this.seq += 1
    const snap: RoundSnapshot = {
      seq: this.seq,
      round: this.round,
      bar: this.bar,
      outcome: this.outcome,
      tickets: this.tickets.map((t) => ({ ...t, needs: t.needs.map((n) => ({ ...n })) })),
      cookware: this.cookware.map((c) => ({ ...c })),
      spawns: [...this.pendingSpawns],
      playerCount: this.playerCount,
    }
    if (clearSpawns) this.pendingSpawns = []
    return snap
  }

  private beginRound(): void {
    this.bar = 0.5
    this.outcome = 'playing'
    this.spawnAcc = 0
    this.lastTs = 0
    this.roundStartTs = 0
    this.pendingSpawns = []
    this.lastSpawnAt.clear()
    this.cookware = this.assignCookware()
    this.tickets = this.seats.map((seat) => this.makeTicket(seat))
    const seed = Math.min(
      this.seats.length * SEED_SPAWNS_PER_SEAT,
      Math.max(4, this.seats.length * 2),
    )
    for (let i = 0; i < seed; i++) {
      this.enqueueSpawn(performance.now(), i % this.seats.length)
    }
  }

  private decayRate(): number {
    const base = 0.012 + this.round * 0.0025 + this.playerCount * 0.001
    return base
  }

  private timeInRoundFrac(now = this.lastTs): number {
    if (!this.roundStartTs || now <= this.roundStartTs) return 0
    return Math.min(1, (now - this.roundStartTs) / 1000 / ROUND_TIME_FOR_FULL_CHAOS)
  }

  private spawnInterval(): number {
    const fromRound = SPAWN_INTERVAL_START - (this.round - 1) * SPAWN_INTERVAL_ROUND_STEP
    const fromTime = this.timeInRoundFrac() * 0.35
    return Math.max(SPAWN_INTERVAL_FLOOR, fromRound - fromTime)
  }

  private packSize(): number {
    const n =
      1 +
      Math.floor((this.playerCount - 1) / 2) +
      Math.floor((this.round - 1) / 2)
    return Math.min(PACK_SIZE_CAP, Math.max(1, n))
  }

  private wrongSeatChance(now: number): number {
    const fromRound = WRONG_SEAT_BASE + (this.round - 1) * WRONG_SEAT_PER_ROUND
    const fromTime = this.timeInRoundFrac(now) * WRONG_SEAT_TIME_BONUS
    return Math.min(WRONG_SEAT_CAP, fromRound + fromTime)
  }

  private noiseChance(now: number): number {
    // Starts near 0, ramps with round + time
    const fromRound = Math.max(0, (this.round - 2) * 0.04)
    const fromTime = this.timeInRoundFrac(now) * 0.12
    return Math.min(NOISE_CHANCE_CAP, fromRound + fromTime)
  }

  private burstChance(): number {
    return Math.min(0.28, BURST_CHANCE + (this.round - 1) * 0.03)
  }

  private makeTicket(seat: number): TicketAssignment {
    const recipe = pickRecipe(this.round, Math.random, this.availableCookware())
    return {
      seat,
      recipeId: recipe.id,
      needs: recipe.needs.map((n) => ({ ...n })),
      issuedAt: Date.now(),
    }
  }

  private availableCookware(): Set<CookwareKind> {
    const set = new Set<CookwareKind>()
    for (const c of this.cookware) {
      if (c.device) set.add(c.device)
    }
    return set
  }

  private cookwarePoolForRound(): CookwareKind[] {
    if (this.round <= 2) return []
    const unlocked = Math.min(COOKWARE_POOL.length, this.round - 1)
    return this.unlockOrder.slice(0, unlocked)
  }

  private assignCookware(): Array<{ seat: number; device: CookwareKind | null }> {
    const pool = this.cookwarePoolForRound()
    if (pool.length === 0) {
      return this.seats.map((seat) => ({ seat, device: null }))
    }
    return this.seats.map((seat) => ({
      seat,
      device: pool[Math.floor(Math.random() * pool.length)]!,
    }))
  }

  private deviceForSeat(seat: number): CookwareKind | null {
    return this.cookware.find((c) => c.seat === seat)?.device ?? null
  }

  /** First cookware step from raw toward target (null if raw-only). */
  private firstCookwareFor(need: TicketNeed): CookwareKind | null {
    if (need.prep === 'raw') return null
    const edges = INGREDIENTS[need.ingredient]?.transforms
    if (!edges?.length) return null
    for (const e of edges) {
      if (e.from === 'raw') return e.cookware
    }
    return null
  }

  private seatOwnsNeed(seat: number, need: TicketNeed): boolean {
    return this.tickets.some(
      (t) =>
        t.seat === seat &&
        t.needs.some(
          (n) => n.ingredient === need.ingredient && n.prep === need.prep,
        ),
    )
  }

  /** Seat is a poor home: not the ticket owner, or owner without useful cookware. */
  private isWrongSeat(seat: number, need: TicketNeed): boolean {
    const owns = this.seatOwnsNeed(seat, need)
    const firstCw = this.firstCookwareFor(need)
    if (!owns) return true
    if (firstCw && this.deviceForSeat(seat) !== firstCw) return true
    return false
  }

  private pickWrongSeat(need: TicketNeed): number | null {
    const wrong = this.seats.filter((s) => this.isWrongSeat(s, need))
    if (!wrong.length) return null
    return wrong[Math.floor(Math.random() * wrong.length)]!
  }

  private pickOwnerSeat(need: TicketNeed): number | null {
    const owners = this.tickets
      .filter((t) =>
        t.needs.some(
          (n) => n.ingredient === need.ingredient && n.prep === need.prep,
        ),
      )
      .map((t) => t.seat)
    if (!owners.length) return null
    return owners[Math.floor(Math.random() * owners.length)]!
  }

  private needDebt(): Map<string, { need: TicketNeed; weight: number }> {
    const map = new Map<string, { need: TicketNeed; weight: number }>()
    for (const t of this.tickets) {
      for (const n of t.needs) {
        const key = needKey(n.ingredient, n.prep)
        const prev = map.get(key)
        if (prev) prev.weight += 1
        else map.set(key, { need: { ...n }, weight: 1 })
      }
    }
    return map
  }

  private pickWeightedNeed(): TicketNeed | null {
    const debt = this.needDebt()
    if (debt.size === 0) return null
    const entries = [...debt.values()]
    const total = entries.reduce((a, e) => a + e.weight * e.weight, 0)
    let roll = Math.random() * total
    for (const e of entries) {
      roll -= e.weight * e.weight
      if (roll <= 0) return e.need
    }
    return entries[entries.length - 1]!.need
  }

  private pickNoiseIngredient(): IngredientId {
    const needed = new Set(
      this.tickets.flatMap((t) => t.needs.map((n) => n.ingredient)),
    )
    const noisePool = JOIN_PAD.filter((id) => !needed.has(id))
    const pool = noisePool.length > 0 ? noisePool : JOIN_PAD
    return pool[Math.floor(Math.random() * pool.length)]!
  }

  private starvedSeat(now: number): number | null {
    let worst: number | null = null
    let worstAge = 0
    for (const seat of this.seats) {
      const last = this.lastSpawnAt.get(seat) ?? (this.roundStartTs || 0)
      const age = (now - last) / 1000
      if (age >= STALL_SECS && age > worstAge) {
        worstAge = age
        worst = seat
      }
    }
    return worst
  }

  private enqueueSpawnPack(now: number): void {
    const size = this.packSize()
    const starved = this.starvedSeat(now)
    for (let i = 0; i < size; i++) {
      // First item in pack prefers anti-stall seat when someone is hungry
      this.enqueueSpawn(now, i === 0 ? starved ?? undefined : undefined)
    }
  }

  /**
   * @param forceSeat — optional seat that must receive this spawn (anti-stall)
   */
  private enqueueSpawn(now: number, forceSeat?: number): void {
    if (this.seats.length === 0) return

    const useNoise = Math.random() < this.noiseChance(now)
    let ingredient: IngredientId
    let need: TicketNeed | null = null

    if (useNoise) {
      ingredient = this.pickNoiseIngredient()
    } else {
      need = this.pickWeightedNeed()
      if (!need) {
        ingredient = this.pickNoiseIngredient()
      } else {
        ingredient = need.ingredient
      }
    }

    const prep: PrepKind = 'raw'
    let seat: number

    if (forceSeat != null) {
      seat = forceSeat
    } else if (need && Math.random() < this.wrongSeatChance(now)) {
      seat =
        this.pickWrongSeat(need) ??
        this.pickOwnerSeat(need) ??
        this.seats[Math.floor(Math.random() * this.seats.length)]!
    } else if (need) {
      // Lucky correct drop (minority of the time)
      seat =
        this.pickOwnerSeat(need) ??
        this.seats[Math.floor(Math.random() * this.seats.length)]!
    } else {
      // Noise: any seat
      seat = this.seats[Math.floor(Math.random() * this.seats.length)]!
    }

    this.lastSpawnAt.set(seat, now)
    this.pendingSpawns.push({
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      seat,
      ingredient,
      prep,
    })
  }
}

export function neededIngredientIds(tickets: TicketAssignment[]): IngredientId[] {
  return [...new Set(tickets.flatMap((t) => t.needs.map((n) => n.ingredient)))]
}
