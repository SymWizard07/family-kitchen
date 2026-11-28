import type { CookwareKind, IngredientId, PrepKind } from '../game/types'

export type PrepTransform = {
  from: PrepKind
  cookware: CookwareKind
  to: PrepKind
}

export type IngredientDef = {
  id: IngredientId
  label: string
  color: string
  /** Directed prep graph: drop on cookware while in `from` to become `to`. */
  transforms?: PrepTransform[]
}

/**
 * Prep rules (culinary / game feel):
 * - Ready-to-serve: bread, cheese, chips — never refined.
 * - Cut only: tomato (burger slice), lettuce, avocado.
 * - Cut then cook: onion (ring → sear or fry), potato (dice → fries).
 * - Direct cook: egg, patty, fish, noodles.
 * - Fish is seared or fried only (no boil — doesn't fit this kitchen).
 */
export const INGREDIENTS: Record<IngredientId, IngredientDef> = {
  bread: { id: 'bread', label: 'Bread', color: '#f3ead2' },
  cheese: { id: 'cheese', label: 'Cheese', color: '#f0c040' },
  chips: { id: 'chips', label: 'Chips', color: '#ffb74d' },

  tomato: {
    id: 'tomato',
    label: 'Tomato',
    color: '#e74c3c',
    transforms: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  },
  lettuce: {
    id: 'lettuce',
    label: 'Lettuce',
    color: '#7cb342',
    transforms: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  },
  avocado: {
    id: 'avocado',
    label: 'Avocado',
    color: '#558b2f',
    transforms: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  },

  onion: {
    id: 'onion',
    label: 'Onion',
    color: '#f5e6c8',
    transforms: [
      { from: 'raw', cookware: 'cuttingBoard', to: 'chopped' },
      { from: 'chopped', cookware: 'skillet', to: 'seared' },
      { from: 'chopped', cookware: 'deepFryer', to: 'fried' },
    ],
  },
  potato: {
    id: 'potato',
    label: 'Potato',
    color: '#c9a66b',
    transforms: [
      { from: 'raw', cookware: 'cuttingBoard', to: 'chopped' },
      { from: 'raw', cookware: 'boilingPot', to: 'boiled' },
      { from: 'chopped', cookware: 'deepFryer', to: 'fried' },
    ],
  },

  egg: {
    id: 'egg',
    label: 'Egg',
    color: '#fff8e1',
    transforms: [
      { from: 'raw', cookware: 'skillet', to: 'seared' },
      { from: 'raw', cookware: 'boilingPot', to: 'boiled' },
    ],
  },
  patty: {
    id: 'patty',
    label: 'Patty',
    color: '#6d4c41',
    transforms: [
      { from: 'raw', cookware: 'skillet', to: 'seared' },
      { from: 'raw', cookware: 'deepFryer', to: 'fried' },
    ],
  },
  fish: {
    id: 'fish',
    label: 'Fish',
    color: '#90caf9',
    transforms: [
      { from: 'raw', cookware: 'skillet', to: 'seared' },
      { from: 'raw', cookware: 'deepFryer', to: 'fried' },
    ],
  },
  noodles: {
    id: 'noodles',
    label: 'Noodles',
    color: '#ffe082',
    transforms: [{ from: 'raw', cookware: 'boilingPot', to: 'boiled' }],
  },
}

export const PREP_LABEL: Record<PrepKind, string> = {
  raw: '',
  chopped: 'Chopped',
  fried: 'Fried',
  boiled: 'Boiled',
  seared: 'Seared',
}

export function ingredientLabel(id: IngredientId, prep: PrepKind): string {
  const base = INGREDIENTS[id].label
  // Friendlier labels for distinctive cut forms
  if (id === 'tomato' && prep === 'chopped') return 'Tomato Slice'
  if (id === 'onion' && prep === 'chopped') return 'Onion Ring'
  if (id === 'onion' && prep === 'fried') return 'Fried Onion Ring'
  if (id === 'potato' && prep === 'fried') return 'Fries'
  if (id === 'avocado' && prep === 'chopped') return 'Guac'
  const prefix = PREP_LABEL[prep]
  return prefix ? `${prefix} ${base}` : base
}

export function cookwareLabel(kind: CookwareKind): string {
  switch (kind) {
    case 'cuttingBoard':
      return 'Cutting Board'
    case 'deepFryer':
      return 'Deep Fryer'
    case 'boilingPot':
      return 'Boiling Pot'
    case 'skillet':
      return 'Skillet'
  }
}

export const COOKWARE_COLOR: Record<CookwareKind, string> = {
  cuttingBoard: '#a1887f',
  deepFryer: '#ff8a65',
  boilingPot: '#4fc3f7',
  skillet: '#78909c',
}

/** Next prep if this ingredient in `fromPrep` is processed on `cookware`. */
export function nextPrep(
  ingredient: IngredientId,
  fromPrep: PrepKind,
  cookware: CookwareKind,
): PrepKind | null {
  const edges = INGREDIENTS[ingredient]?.transforms
  if (!edges) return null
  for (const e of edges) {
    if (e.from === fromPrep && e.cookware === cookware) return e.to
  }
  return null
}

/**
 * Shortest number of cookware steps from raw to `target` (0 if already raw).
 * Returns Infinity if unreachable.
 */
export function prepStepCost(
  ingredient: IngredientId,
  target: PrepKind,
): number {
  if (target === 'raw') return 0
  const edges = INGREDIENTS[ingredient]?.transforms
  if (!edges?.length) return Number.POSITIVE_INFINITY

  const q: Array<{ prep: PrepKind; dist: number }> = [{ prep: 'raw', dist: 0 }]
  const seen = new Set<PrepKind>(['raw'])
  while (q.length) {
    const cur = q.shift()!
    for (const e of edges) {
      if (e.from !== cur.prep) continue
      if (seen.has(e.to)) continue
      const dist = cur.dist + 1
      if (e.to === target) return dist
      seen.add(e.to)
      q.push({ prep: e.to, dist })
    }
  }
  return Number.POSITIVE_INFINITY
}

/**
 * True if `target` can be reached from raw using only cookware present in
 * `available` (union across the table — players can pass between stations).
 */
export function prepReachableWithCookware(
  ingredient: IngredientId,
  target: PrepKind,
  available: ReadonlySet<CookwareKind>,
): boolean {
  if (target === 'raw') return true
  const edges = INGREDIENTS[ingredient]?.transforms
  if (!edges?.length) return false

  const q: PrepKind[] = ['raw']
  const seen = new Set<PrepKind>(['raw'])
  while (q.length) {
    const cur = q.shift()!
    for (const e of edges) {
      if (e.from !== cur) continue
      if (!available.has(e.cookware)) continue
      if (seen.has(e.to)) continue
      if (e.to === target) return true
      seen.add(e.to)
      q.push(e.to)
    }
  }
  return false
}
