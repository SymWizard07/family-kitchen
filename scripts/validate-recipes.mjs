/** Sanity-check transform graph + recipe efforts (mirrors content files). */

const transforms = {
  tomato: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  lettuce: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  avocado: [{ from: 'raw', cookware: 'cuttingBoard', to: 'chopped' }],
  onion: [
    { from: 'raw', cookware: 'cuttingBoard', to: 'chopped' },
    { from: 'chopped', cookware: 'skillet', to: 'seared' },
    { from: 'chopped', cookware: 'deepFryer', to: 'fried' },
  ],
  egg: [
    { from: 'raw', cookware: 'skillet', to: 'seared' },
    { from: 'raw', cookware: 'boilingPot', to: 'boiled' },
  ],
  noodles: [{ from: 'raw', cookware: 'boilingPot', to: 'boiled' }],
  patty: [
    { from: 'raw', cookware: 'skillet', to: 'seared' },
    { from: 'raw', cookware: 'deepFryer', to: 'fried' },
  ],
  fish: [
    { from: 'raw', cookware: 'skillet', to: 'seared' },
    { from: 'raw', cookware: 'deepFryer', to: 'fried' },
  ],
  potato: [
    { from: 'raw', cookware: 'cuttingBoard', to: 'chopped' },
    { from: 'raw', cookware: 'boilingPot', to: 'boiled' },
    { from: 'chopped', cookware: 'deepFryer', to: 'fried' },
  ],
  bread: [],
  cheese: [],
  chips: [],
}

function nextPrep(id, from, cookware) {
  for (const e of transforms[id] ?? []) {
    if (e.from === from && e.cookware === cookware) return e.to
  }
  return null
}

function prepStepCost(id, target) {
  if (target === 'raw') return 0
  const edges = transforms[id] ?? []
  const q = [{ prep: 'raw', dist: 0 }]
  const seen = new Set(['raw'])
  while (q.length) {
    const cur = q.shift()
    for (const e of edges) {
      if (e.from !== cur.prep || seen.has(e.to)) continue
      const dist = cur.dist + 1
      if (e.to === target) return dist
      seen.add(e.to)
      q.push({ prep: e.to, dist })
    }
  }
  return Infinity
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

assert(prepStepCost('potato', 'fried') === 2, 'potato fried should be 2 steps')
assert(prepStepCost('onion', 'seared') === 2, 'onion seared should be 2 steps')
assert(prepStepCost('onion', 'fried') === 2, 'onion fried should be 2 steps')
assert(nextPrep('potato', 'raw', 'deepFryer') === null, 'no raw→fry potato')
assert(nextPrep('potato', 'chopped', 'deepFryer') === 'fried', 'chop→fry potato')
assert(nextPrep('onion', 'chopped', 'skillet') === 'seared', 'chop→sear onion')
assert(nextPrep('onion', 'chopped', 'deepFryer') === 'fried', 'chop→fry onion')
assert(nextPrep('fish', 'raw', 'boilingPot') === null, 'no boiled fish')

const recipes = [
  { id: 'chips-cheese', needs: [['chips', 'raw'], ['cheese', 'raw']] },
  { id: 'guac-toast', needs: [['bread', 'raw'], ['avocado', 'chopped']] },
  { id: 'fried-fish', needs: [['fish', 'fried'], ['potato', 'fried']] },
  {
    id: 'onion-burger',
    needs: [
      ['bread', 'raw'],
      ['patty', 'seared'],
      ['onion', 'seared'],
      ['cheese', 'raw'],
      ['tomato', 'chopped'],
    ],
  },
  {
    id: 'fish-chips-deluxe',
    needs: [
      ['fish', 'fried'],
      ['potato', 'fried'],
      ['lettuce', 'chopped'],
      ['tomato', 'chopped'],
    ],
  },
  {
    id: 'crispy-patty',
    needs: [
      ['patty', 'fried'],
      ['potato', 'fried'],
      ['tomato', 'chopped'],
    ],
  },
  {
    id: 'noodle-bowl',
    needs: [
      ['noodles', 'boiled'],
      ['egg', 'boiled'],
      ['onion', 'chopped'],
    ],
  },
  {
    id: 'chef-salad',
    needs: [
      ['lettuce', 'chopped'],
      ['tomato', 'chopped'],
      ['egg', 'boiled'],
      ['cheese', 'raw'],
    ],
  },
  {
    id: 'loaded-nachos',
    needs: [
      ['chips', 'raw'],
      ['cheese', 'raw'],
      ['tomato', 'chopped'],
      ['avocado', 'chopped'],
    ],
  },
  {
    id: 'fish-skillet',
    needs: [
      ['fish', 'seared'],
      ['potato', 'boiled'],
      ['onion', 'chopped'],
    ],
  },
  {
    id: 'burger',
    needs: [
      ['bread', 'raw'],
      ['patty', 'seared'],
      ['lettuce', 'chopped'],
      ['tomato', 'chopped'],
    ],
  },
  {
    id: 'cheeseburger',
    needs: [
      ['bread', 'raw'],
      ['patty', 'seared'],
      ['cheese', 'raw'],
      ['tomato', 'chopped'],
      ['lettuce', 'chopped'],
    ],
  },
  {
    id: 'onion-ring-fish',
    needs: [
      ['fish', 'fried'],
      ['onion', 'fried'],
      ['lettuce', 'chopped'],
    ],
  },
  {
    id: 'sunny',
    needs: [
      ['egg', 'seared'],
      ['bread', 'raw'],
      ['avocado', 'chopped'],
    ],
  },
  {
    id: 'salsa',
    needs: [
      ['tomato', 'chopped'],
      ['onion', 'chopped'],
      ['chips', 'raw'],
    ],
  },
  { id: 'egg-toast', needs: [['bread', 'raw'], ['egg', 'boiled']] },
  { id: 'avocado-toast', needs: [['bread', 'raw'], ['avocado', 'raw']] },
  { id: 'salad', needs: [['lettuce', 'raw'], ['tomato', 'raw']] },
  { id: 'cheese-sandwich', needs: [['bread', 'raw'], ['cheese', 'raw']] },
  {
    id: 'boiled-potato-plate',
    needs: [['potato', 'boiled'], ['cheese', 'raw']],
  },
]

for (const r of recipes) {
  for (const [ing, prep] of r.needs) {
    const cost = prepStepCost(ing, prep)
    assert(Number.isFinite(cost), `${r.id}: unreachable ${ing}:${prep}`)
  }
  const effort = r.needs.reduce((s, [i, p]) => s + prepStepCost(i, p), 0)
  console.log(`${r.id}: effort=${effort}`)
}

assert(prepStepCost('potato', 'fried') === 2)
const fishFryEffort =
  prepStepCost('fish', 'fried') + prepStepCost('potato', 'fried')
assert(fishFryEffort === 3, `fish fry effort ${fishFryEffort}`)

console.log('all recipe path checks passed')
