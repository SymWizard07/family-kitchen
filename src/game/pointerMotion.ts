/** Ring-buffer pointer samples for smoothed fling velocity. */

export type PointerSample = { t: number; x: number; y: number }

const CAP = 16
/** Window used for least-squares / EMA velocity (ms). */
const WINDOW_MS = 100
/** If newest sample is older than this, treat as a place (no throw). */
const IDLE_MS = 60

export class PointerMotion {
  private samples: PointerSample[] = []
  private head = 0
  private count = 0

  constructor() {
    this.samples = Array.from({ length: CAP }, () => ({ t: 0, x: 0, y: 0 }))
  }

  clear(): void {
    this.count = 0
    this.head = 0
  }

  push(t: number, x: number, y: number): void {
    const i = (this.head + this.count) % CAP
    const slot = this.samples[i]!
    slot.t = t
    slot.x = x
    slot.y = y
    if (this.count < CAP) {
      this.count++
    } else {
      this.head = (this.head + 1) % CAP
    }
  }

  /** Linear velocity in units/sec from the last ~100ms of samples. */
  estimateVelocity(now: number): { vx: number; vy: number } {
    if (this.count < 2) return { vx: 0, vy: 0 }

    const newest = this.at(this.count - 1)!
    if (now - newest.t > IDLE_MS) return { vx: 0, vy: 0 }

    const tMin = newest.t - WINDOW_MS
    // Collect samples in window
    let n = 0
    let sumT = 0
    let sumX = 0
    let sumY = 0
    let sumTT = 0
    let sumTX = 0
    let sumTY = 0

    for (let i = 0; i < this.count; i++) {
      const s = this.at(i)!
      if (s.t < tMin) continue
      // Work in seconds relative to newest for numerical stability
      const t = (s.t - newest.t) / 1000
      sumT += t
      sumX += s.x
      sumY += s.y
      sumTT += t * t
      sumTX += t * s.x
      sumTY += t * s.y
      n++
    }

    if (n < 2) return { vx: 0, vy: 0 }

    const denom = n * sumTT - sumT * sumT
    if (Math.abs(denom) < 1e-12) return { vx: 0, vy: 0 }

    // Least-squares slope: x = vx * t + b  (t in seconds)
    const vx = (n * sumTX - sumT * sumX) / denom
    const vy = (n * sumTY - sumT * sumY) / denom
    return { vx, vy }
  }

  /**
   * Angular velocity estimate from finger motion around a lever arm.
   * `getLever(x, y)` returns world-space CoM→grab for that finger sample.
   */
  estimateAngular(
    now: number,
    getLever: (x: number, y: number) => { rx: number; ry: number },
  ): number {
    if (this.count < 2) return 0

    const newest = this.at(this.count - 1)!
    if (now - newest.t > IDLE_MS) return 0

    const tMin = newest.t - WINDOW_MS
    let sumOmega = 0
    let sumW = 0

    for (let i = 1; i < this.count; i++) {
      const a = this.at(i - 1)!
      const b = this.at(i)!
      if (b.t < tMin) continue
      const dt = (b.t - a.t) / 1000
      if (dt < 1e-4) continue

      const midX = (a.x + b.x) * 0.5
      const midY = (a.y + b.y) * 0.5
      const { rx, ry } = getLever(midX, midY)
      const r2 = rx * rx + ry * ry
      if (r2 < 1e-8) continue

      const vfx = (b.x - a.x) / dt
      const vfy = (b.y - a.y) / dt
      const omega = (rx * vfy - ry * vfx) / r2
      // Weight newer samples more
      const age = (newest.t - b.t) / WINDOW_MS
      const w = 1 - Math.min(1, Math.max(0, age))
      sumOmega += omega * (0.35 + 0.65 * w)
      sumW += 0.35 + 0.65 * w
    }

    if (sumW < 1e-6) return 0
    return sumOmega / sumW
  }

  private at(i: number): PointerSample | undefined {
    if (i < 0 || i >= this.count) return undefined
    return this.samples[(this.head + i) % CAP]
  }
}
