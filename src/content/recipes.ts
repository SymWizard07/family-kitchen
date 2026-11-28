import {
  prepReachableWithCookware,
  prepStepCost,
} from './ingredients'
import type { CookwareKind, IngredientId, PrepKind, TicketNeed } from '../game/types'

export type RecipeDef = {
  id: string
  name: string
  /** Min round (1-based) before this recipe can appear */
  minRound: number
  /** Sum of shortest prep-path lengths from raw for each need */
  effort: number
  needs: TicketNeed[]
}

function need(ingredient: IngredientId, prep: PrepKind = 'raw'): TicketNeed {
  return { ingredient, prep }
}

function withEffort(def: Omit<RecipeDef, 'effort'>): RecipeDef {
  const effort = def.needs.reduce(
    (sum, n) => sum + prepStepCost(n.ingredient, n.prep),
    0,
  )
  return { ...def, effort }
}

/**
 * Catalog tuned to the prep graph:
 * - Easy: stackable ready items / whole produce (teach passing & plating)
 * - Medium: single-step cuts & cooks (board, skillet, pot)
 * - Hard: multi-need plates + fries (2-step potato)
 * - Expert: 2-step onion chains (sear/fry) stacked with other cooks
 */
export const RECIPES: RecipeDef[] = [
  // --- Easy (round 1+, effort 0–1) ---
  withEffort({
    id: 'chips-cheese',
    name: 'Nacho Chips',
    minRound: 1,
    needs: [need('chips'), need('cheese')],
  }),
  withEffort({
    id: 'cheese-sandwich',
    name: 'Cheese Sandwich',
    minRound: 1,
    needs: [need('bread'), need('cheese')],
  }),
  withEffort({
    id: 'avocado-toast',
    name: 'Avocado Toast',
    minRound: 1,
    needs: [need('bread'), need('avocado')],
  }),
  withEffort({
    id: 'simple-salad',
    name: 'Garden Salad',
    minRound: 1,
    needs: [need('lettuce'), need('tomato')],
  }),

  // --- Medium (round 2+, one prep each) ---
  withEffort({
    id: 'guac-toast',
    name: 'Guac Toast',
    minRound: 3, // needs cutting board (unlocks round 3)
    needs: [need('bread'), need('avocado', 'chopped')],
  }),
  withEffort({
    id: 'chopped-salsa',
    name: 'Fresh Salsa',
    minRound: 3,
    needs: [
      need('tomato', 'chopped'),
      need('onion', 'chopped'),
      need('chips'),
    ],
  }),
  withEffort({
    id: 'boiled-egg-toast',
    name: 'Egg Toast',
    minRound: 4, // needs boiling pot
    needs: [need('bread'), need('egg', 'boiled')],
  }),
  withEffort({
    id: 'burger',
    name: 'Burger',
    minRound: 3,
    needs: [
      need('bread'),
      need('patty', 'seared'),
      need('lettuce', 'chopped'),
      need('tomato', 'chopped'),
    ],
  }),
  withEffort({
    id: 'seared-egg',
    name: 'Sunny Plate',
    minRound: 3,
    needs: [
      need('egg', 'seared'),
      need('bread'),
      need('avocado', 'chopped'),
    ],
  }),
  withEffort({
    id: 'boiled-potato-plate',
    name: 'Boiled Potatoes',
    minRound: 4, // needs boiling pot
    needs: [need('potato', 'boiled'), need('cheese')],
  }),

  // --- Hard (round 4–5+, pot / multi-cook; fryer from round 5) ---
  withEffort({
    id: 'fried-fish',
    name: 'Fish Fry',
    minRound: 5, // fries need board + fryer
    needs: [need('fish', 'fried'), need('potato', 'fried')],
  }),
  withEffort({
    id: 'noodle-bowl',
    name: 'Noodle Bowl',
    minRound: 4,
    needs: [
      need('noodles', 'boiled'),
      need('egg', 'boiled'),
      need('onion', 'chopped'),
    ],
  }),
  withEffort({
    id: 'chef-salad',
    name: 'Chef Salad',
    minRound: 4,
    needs: [
      need('lettuce', 'chopped'),
      need('tomato', 'chopped'),
      need('egg', 'boiled'),
      need('cheese'),
    ],
  }),
  withEffort({
    id: 'loaded-nachos',
    name: 'Loaded Nachos',
    minRound: 4,
    needs: [
      need('chips'),
      need('cheese'),
      need('tomato', 'chopped'),
      need('avocado', 'chopped'),
    ],
  }),
  withEffort({
    id: 'fish-skillet',
    name: 'Skillet Fish',
    minRound: 4,
    needs: [
      need('fish', 'seared'),
      need('potato', 'boiled'),
      need('onion', 'chopped'),
    ],
  }),
  withEffort({
    id: 'cheeseburger',
    name: 'Cheeseburger',
    minRound: 4,
    needs: [
      need('bread'),
      need('patty', 'seared'),
      need('cheese'),
      need('tomato', 'chopped'),
      need('lettuce', 'chopped'),
    ],
  }),

  // --- Expert (round 5+, 2-step onion / stacked cooks) ---
  withEffort({
    id: 'onion-burger',
    name: 'Onion Burger',
    minRound: 5,
    needs: [
      need('bread'),
      need('patty', 'seared'),
      need('onion', 'seared'),
      need('cheese'),
      need('tomato', 'chopped'),
    ],
  }),
  withEffort({
    id: 'fried-patty-plate',
    name: 'Crispy Patty',
    minRound: 5,
    needs: [
      need('patty', 'fried'),
      need('potato', 'fried'),
      need('tomato', 'chopped'),
    ],
  }),
  withEffort({
    id: 'fish-chips-deluxe',
    name: 'Fish & Chips Deluxe',
    minRound: 5,
    needs: [
      need('fish', 'fried'),
      need('potato', 'fried'),
      need('lettuce', 'chopped'),
      need('tomato', 'chopped'),
    ],
  }),
  withEffort({
    id: 'onion-ring-fish',
    name: 'Fish & Onion Rings',
    minRound: 5,
    needs: [
      need('fish', 'fried'),
      need('onion', 'fried'),
      need('lettuce', 'chopped'),
    ],
  }),
]

export function recipesForRound(round: number): RecipeDef[] {
  return RECIPES.filter((r) => r.minRound <= round)
}

/** Every need can be finished with the table's combined cookware (via passing). */
export function recipeFeasibleWithCookware(
  recipe: RecipeDef,
  available: ReadonlySet<CookwareKind>,
): boolean {
  return recipe.needs.every((n) =>
    prepReachableWithCookware(n.ingredient, n.prep, available),
  )
}

/**
 * Prefer recipes whose effort is near `2 + round`, with soft falloff.
 * When `available` is set, only recipes finishable with that cookware set
 * (union across seats) are considered — so someone at the table can do each step.
 */
export function pickRecipe(
  round: number,
  rng: () => number,
  available?: ReadonlySet<CookwareKind>,
): RecipeDef {
  let pool = recipesForRound(round)
  if (available) {
    const feasible = pool.filter((r) => recipeFeasibleWithCookware(r, available))
    if (feasible.length > 0) {
      pool = feasible
    } else {
      // Round pool impossible for this cookware deal — fall back to any feasible,
      // then raw-only plates so the game never soft-locks.
      const anyFeasible = RECIPES.filter((r) =>
        recipeFeasibleWithCookware(r, available),
      )
      pool =
        anyFeasible.length > 0
          ? anyFeasible
          : RECIPES.filter((r) => r.effort === 0)
    }
  }
  const list = pool.length > 0 ? pool : RECIPES
  const target = 2 + round
  const weights = list.map((r) => {
    const d = Math.abs(r.effort - target)
    return 1 / (1 + d * d)
  })
  const total = weights.reduce((a, b) => a + b, 0)
  let roll = rng() * total
  for (let i = 0; i < list.length; i++) {
    roll -= weights[i]!
    if (roll <= 0) return list[i]!
  }
  return list[list.length - 1]!
}

export function needKey(ingredient: IngredientId, prep: PrepKind): string {
  return `${ingredient}:${prep}`
}

/** True if every need is reachable from raw via the transform graph. */
export function recipeNeedsReachable(recipe: RecipeDef): boolean {
  return recipe.needs.every(
    (n) => Number.isFinite(prepStepCost(n.ingredient, n.prep)),
  )
}
