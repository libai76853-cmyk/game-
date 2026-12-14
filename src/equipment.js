// Strengthening belongs to the slot. Loot can be exchanged without losing a rank.
export const slots = ['圣剑', '胸甲', '星环']
export const qualities = [
  { label: '精良', prefix: '青岚', color: '#70efb1', base: 3 },
  { label: '稀有', prefix: '霜月', color: '#79caff', base: 8 },
  { label: '史诗', prefix: '星蚀', color: '#db99ff', base: 15 },
  { label: '传说', prefix: '曜日', color: '#ffbf55', base: 25 },
]
export const capacity = 24
export const itemName = (item) => qualities[item.tier].prefix + slots[item.slot]
export const strength = (item) => (item ? qualities[item.tier].base + item.level : 0)
export const salvageValue = (item) => [1, 2, 5, 10][item.tier]

export function ensureGear(p) {
  p.outfit ??= [null, null, null]
  p.bag ??= []
  p.summit ??= 0
  p.firstBlade ??= false
  return p
}

export function equipmentPlan(p) {
  const outfit = p.outfit.slice()
  // Compare only within a slot. Ties keep the current item.
  for (const item of p.bag) {
    if (strength(item) > strength(outfit[item.slot])) outfit[item.slot] = item
  }
  const upgrades = outfit.filter((item, i) => item !== p.outfit[i]).length
  const spare = p.bag.filter((item) => item !== outfit[item.slot])
  const ore = spare.reduce((sum, item) => sum + salvageValue(item), 0)
  return { outfit, upgrades, spare, ore }
}

export function putOnBest(p) {
  const { outfit, upgrades } = equipmentPlan(p)
  if (upgrades) {
    p.bag = [...p.bag, ...p.outfit].filter((item) => item && !outfit.includes(item))
    p.outfit = outfit
  }
  return upgrades
}

export function salvage(p) {
  const { spare, ore } = equipmentPlan(p)
  p.bag = p.bag.filter((item) => !spare.includes(item))
  p.ore += ore
  return { count: spare.length, ore }
}

// All rolls derive from the combat simulation. A full bag always protects the
// strongest candidate for each slot, even when the new drop is the upgrade.
export function rollLoot(p, boss, floor = 0, random = Math.random) {
  const first = !p.firstBlade && !boss
  if (first) p.firstBlade = true
  if (!first && !boss && p.kills % 5 !== 0 && random() >= 0.22) return
  const roll = random()
  let tier
  if (floor) tier = floor % 5 === 0 || roll < 0.2 ? 3 : 2
  else if (boss) tier = roll < 0.06 ? 3 : roll < 0.4 ? 2 : 1
  else tier = roll < 0.04 ? 2 : roll < 0.28 ? 1 : 0
  const item = {
    slot: first ? 0 : Math.floor(random() * slots.length),
    level: p.level + floor,
    tier,
  }
  p.bag.push(item)
  let recycled = 0
  if (p.bag.length > capacity) {
    const { spare } = equipmentPlan(p)
    const worst = spare.reduce((a, b) => (strength(a) < strength(b) ? a : b))
    p.bag.splice(p.bag.indexOf(worst), 1)
    recycled = salvageValue(worst)
    p.ore += recycled
  }
  return { item, recycled }
}
