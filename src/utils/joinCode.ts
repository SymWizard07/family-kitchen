import type { IngredientId } from '../game/types'
import { ingredientLabel } from '../content/ingredients'

/** Fixed 3×3 pad — most readable silhouettes for a kitchen passcode. */
export const JOIN_PAD: readonly IngredientId[] = [
  'tomato',
  'egg',
  'cheese',
  'bread',
  'lettuce',
  'onion',
  'potato',
  'fish',
  'patty',
] as const

export const JOIN_CODE_LENGTH = 6

const CODE_PREFIX = 'FK-'

export function joinIngredientLabel(id: IngredientId): string {
  return ingredientLabel(id, 'raw')
}

export function generateJoinSequence(): IngredientId[] {
  const seq: IngredientId[] = []
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
    seq.push(JOIN_PAD[Math.floor(Math.random() * JOIN_PAD.length)]!)
  }
  return seq
}

/** Behind-the-scenes Trystero room id from six pad picks (repeats allowed). */
export function encodeJoinCode(sequence: IngredientId[]): string {
  if (sequence.length !== JOIN_CODE_LENGTH) {
    throw new Error(`Join code needs ${JOIN_CODE_LENGTH} ingredients`)
  }
  let digits = ''
  for (const id of sequence) {
    const idx = JOIN_PAD.indexOf(id)
    if (idx < 0) throw new Error(`Ingredient not on join pad: ${id}`)
    digits += String(idx)
  }
  return `${CODE_PREFIX}${digits}`
}

export function decodeJoinCode(code: string): IngredientId[] | null {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '')
  if (!normalized.startsWith(CODE_PREFIX)) return null
  const digits = normalized.slice(CODE_PREFIX.length)
  if (!/^[0-8]{6}$/.test(digits)) return null
  return [...digits].map((d) => JOIN_PAD[Number(d)]!)
}

export function generateRoomCode(): string {
  return encodeJoinCode(generateJoinSequence())
}

/** Assign a unique pad ingredient to each peer, preserving prior tokens when possible. */
export function assignUniqueTokens(
  peerIds: string[],
  previous: ReadonlyMap<string, IngredientId>,
): Map<string, IngredientId> {
  const next = new Map<string, IngredientId>()
  const used = new Set<IngredientId>()

  for (const peerId of peerIds) {
    const kept = previous.get(peerId)
    if (kept && JOIN_PAD.indexOf(kept) >= 0 && !used.has(kept)) {
      next.set(peerId, kept)
      used.add(kept)
    }
  }

  let padIndex = 0
  for (const peerId of peerIds) {
    if (next.has(peerId)) continue
    while (padIndex < JOIN_PAD.length && used.has(JOIN_PAD[padIndex]!)) {
      padIndex++
    }
    const token = JOIN_PAD[padIndex]
    if (!token) break
    next.set(peerId, token)
    used.add(token)
    padIndex++
  }

  return next
}
