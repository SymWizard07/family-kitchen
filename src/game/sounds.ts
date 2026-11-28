/** Lightweight Web Audio SFX bus (Kenney CC0 clips in /sfx). */

export type SfxId =
  | 'pop'
  | 'chop'
  | 'sear'
  | 'boil'
  | 'fry'
  | 'whoosh'
  | 'bell'
  | 'success'
  | 'round-win'
  | 'tick'

const BASE = import.meta.env.BASE_URL || '/'

const FILES: Record<SfxId, string> = {
  pop: `${BASE}sfx/pop.ogg`,
  chop: `${BASE}sfx/chop.ogg`,
  sear: `${BASE}sfx/sear.ogg`,
  boil: `${BASE}sfx/boil.ogg`,
  fry: `${BASE}sfx/fry.ogg`,
  whoosh: `${BASE}sfx/whoosh.ogg`,
  bell: `${BASE}sfx/bell.ogg`,
  success: `${BASE}sfx/success.ogg`,
  'round-win': `${BASE}sfx/round-win.ogg`,
  tick: `${BASE}sfx/tick.ogg`,
}

const MASTER_GAIN = 0.7
const TICK_INTERVAL_MS = 420

let ctx: AudioContext | null = null
let master: GainNode | null = null
const buffers = new Map<SfxId, AudioBuffer>()
const loading = new Map<SfxId, Promise<void>>()
let unlockBound = false
let preloadStarted = false
let unlocked = false
let tickTimer: number | null = null
const pending: Array<{ id: SfxId; opts?: { rate?: number; gain?: number } }> =
  []

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = MASTER_GAIN
    master.connect(ctx.destination)
  }
  return ctx
}

async function loadOne(id: SfxId): Promise<void> {
  if (buffers.has(id)) return
  const existing = loading.get(id)
  if (existing) return existing

  const work = (async () => {
    const audio = ensureCtx()
    if (!audio) return
    try {
      const res = await fetch(FILES[id])
      if (!res.ok) return
      const raw = await res.arrayBuffer()
      const buf = await audio.decodeAudioData(raw.slice(0))
      buffers.set(id, buf)
    } catch {
      // Ignore missing/decode errors — gameplay continues muted for that cue
    } finally {
      loading.delete(id)
    }
  })()

  loading.set(id, work)
  return work
}

/** Start loading all clips (safe to call multiple times). */
export function preloadSounds(): void {
  if (preloadStarted) return
  preloadStarted = true
  void ensureCtx()
  for (const id of Object.keys(FILES) as SfxId[]) {
    void loadOne(id)
  }
}

function flushPending(): void {
  if (!unlocked) return
  const queue = pending.splice(0, pending.length)
  for (const item of queue) playSfx(item.id, item.opts)
}

/** Resume AudioContext after a user gesture (required by browsers). */
export async function unlockAudio(): Promise<void> {
  const audio = ensureCtx()
  if (!audio) return
  preloadSounds()
  try {
    if (audio.state === 'suspended') await audio.resume()
    // Tiny silent blip helps some browsers fully unlock the graph
    if (!unlocked && master) {
      const blip = audio.createBuffer(1, 1, audio.sampleRate)
      const src = audio.createBufferSource()
      src.buffer = blip
      src.connect(master)
      src.start(0)
    }
    unlocked = audio.state === 'running'
  } catch {
    /* ignore */
  }
  flushPending()
}

/** Bind first pointer/keydown to unlock + preload (call once from UI root). */
export function bindAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockBound) return () => {}
  unlockBound = true
  const once = () => {
    void unlockAudio()
  }
  window.addEventListener('pointerdown', once, { once: true, capture: true })
  window.addEventListener('keydown', once, { once: true, capture: true })
  return () => {
    window.removeEventListener('pointerdown', once, true)
    window.removeEventListener('keydown', once, true)
  }
}

function startBuffer(
  id: SfxId,
  opts?: { rate?: number; gain?: number },
): void {
  const audio = ensureCtx()
  if (!audio || !master) return
  const buf = buffers.get(id)
  if (!buf) return
  try {
    const src = audio.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = opts?.rate ?? 1
    const g = audio.createGain()
    g.gain.value = opts?.gain ?? 1
    src.connect(g)
    g.connect(master)
    src.start(0)
  } catch {
    /* ignore */
  }
}

/** Play a one-shot cue. Queues until audio is unlocked / loaded. */
export function playSfx(id: SfxId, opts?: { rate?: number; gain?: number }): void {
  const audio = ensureCtx()
  if (!audio || !master) return

  if (!unlocked || audio.state === 'suspended') {
    pending.push({ id, opts })
    void unlockAudio()
    return
  }

  const buf = buffers.get(id)
  if (!buf) {
    void loadOne(id).then(() => {
      if (buffers.has(id)) playSfx(id, opts)
    })
    return
  }

  startBuffer(id, opts)
}

export function startTick(): void {
  if (tickTimer != null) return
  playSfx('tick', { gain: 0.7 })
  tickTimer = window.setInterval(() => {
    playSfx('tick', { gain: 0.7 })
  }, TICK_INTERVAL_MS)
}

export function stopTick(): void {
  if (tickTimer == null) return
  window.clearInterval(tickTimer)
  tickTimer = null
}

export function isTicking(): boolean {
  return tickTimer != null
}
