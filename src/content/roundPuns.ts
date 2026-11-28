/** On-the-nose food/cooking motivational lines for round-end cards. */

export const WIN_PUNS = [
  'You’re on a roll — keep kneading ahead!',
  'That service was well done.',
  'You really brought home the bacon.',
  'Sous-vide never looked so good — you crushed it!',
  'Hot tip: you’re cooking with gas.',
  'That round was gravy. Pour it on.',
  'You butter believe that was a clean plate.',
  'Michelin who? This kitchen’s rising.',
  'Whisk it took — and you whisked it good.',
  'Order up: one victory, hold the doubt.',
  'You didn’t just pass — you sautéed the curve.',
  'Proof’s in the pudding: you cleared the line.',
  'Thyme well spent. Onto the next course!',
  'That was rare talent, well plated.',
  'You chopped the chaos and served the calm.',
] as const

export const LOSS_PUNS = [
  'Don’t cry over spilled milk — wipe and fire again.',
  'Out of the frying pan… back to the stove.',
  'That one was half-baked. Prove the dough.',
  'Burned? Cool it, then reheat your hustle.',
  'Eggs-cellent effort. Scramble back in.',
  'The kitchen’s toast — but so is giving up.',
  'Too many cooks? Nah. Too little thyme. Retry.',
  'You got grilled. Shake the salt off.',
  'Not the pie in the sky — just a soggy bottom. Again!',
  'This flop was underdone, not undone.',
  'Keep calm and curry on.',
  'When life gives you lemons… plate a comeback.',
  'That collapse was raw. Season and stand up.',
  'Missed the boat? Catch the next steamer.',
  'Flour power: dust yourself off and knead on.',
] as const

export function roundEndPun(
  outcome: 'won' | 'lost',
  round: number,
): string {
  const list = outcome === 'won' ? WIN_PUNS : LOSS_PUNS
  const i = Math.abs(round * 17 + (outcome === 'won' ? 3 : 11)) % list.length
  return list[i]!
}
