// 装备规则：部位、品质、词条、套装、评分。不依赖其他模块。
// 强化和套装印记属于部位，词条属于装备本身：换装不丢强化和印记，但词条要重新养。
export const slots = ['圣剑', '胸甲', '星环', '头冠', '战靴', '护符']
export const slotStat = ['攻击', '生命', '暴击', '生命', '生命', '攻击']
export const qualities = [
  { label: '精良', prefix: '青岚', color: '#70efb1', base: 3 },
  { label: '稀有', prefix: '霜月', color: '#79caff', base: 8 },
  { label: '史诗', prefix: '星蚀', color: '#db99ff', base: 15 },
  { label: '传说', prefix: '曜日', color: '#ffbf55', base: 25 },
  { label: '神话', prefix: '永夜', color: '#ff7a8a', base: 38 },
]
export const capacity = 24
export const room = (p) => capacity + 6 * (p.packs || 0)
export const strength = (item) => (item ? qualities[item.tier].base + item.level : 0)
export const salvageValue = (item) => [1, 2, 5, 10, 20][item.tier]
const salvageStone = (item) => [0, 0, 0, 1, 2][item.tier]

// 属性包。装备、伙伴都产出同样的形状，由 progression.js 的 stats 汇总后交给 attributes。
export const bundle = () => ({
  atk: 0,
  hp: 0,
  crit: 0,
  mult: 0,
  atkPct: 0,
  hpPct: 0,
  gold: 0,
  xp: 0,
  drop: 0,
  skill: 0, // 技能效果折成的伤害比例。只进战力和装备评分，战斗里实际生效的是 stats(p).mods
})
export function merge(into, part, times = 1) {
  for (const key in part) into[key] += part[key] * times
  return into
}
// 等级 1、没有任何加成时：攻击 41、生命 680、暴击 10%、暴伤 1.6 倍。
export function attributes(level, b) {
  const atk = Math.round((35 + 6 * level + b.atk) * (1 + b.atkPct))
  const max = Math.round((600 + 80 * level + b.hp) * (1 + b.hpPct))
  const crit = Math.min(0.75, 0.1 + b.crit)
  const mult = 1.6 + b.mult
  const hit = atk * (1 + crit * (mult - 1)) * (1 + b.skill)
  return { atk, max, crit, mult, power: Math.round(hit * 12 + max * 0.8) }
}

// 每点装备强度给什么、每级强化给什么。两把攻击、三件生命、一件暴击。
const perStrength = [
  { atk: 1 },
  { hp: 12 },
  { crit: 0.0003, mult: 0.0013 },
  { hp: 8 },
  { hp: 6 },
  { atk: 0.6 },
]
const perRank = [
  { atk: 9 },
  { hp: 110 },
  { crit: 0.003, mult: 0.008 },
  { hp: 70 },
  { hp: 50 },
  { atk: 5 },
]
// 全身强化共鸣：六个部位的最低强化等级每满 5 级，攻击和生命各 +3%。
export const resonance = (p) => Math.floor(Math.min(...slots.map((_, i) => p.gear[i] || 0)) / 5)

// 词条。百分比词条的上限随品质走，数值词条的上限随装备等级走。
// item.a 是扁平数组 [词条编号, 成色, 词条编号, 成色…]，成色 50–100。
export const affixes = [
  { key: 'atkPct', name: '攻击', max: 0.12 },
  { key: 'hpPct', name: '生命', max: 0.15 },
  { key: 'crit', name: '暴击率', max: 0.05 },
  { key: 'mult', name: '暴击伤害', max: 0.2 },
  { key: 'atk', name: '攻击', flat: (level) => 10 + 0.8 * level },
  { key: 'hp', name: '生命', flat: (level) => 120 + 10 * level },
  { key: 'gold', name: '金币获取', max: 0.1 },
  { key: 'xp', name: '经验获取', max: 0.08 },
  { key: 'drop', name: '装备掉落', max: 0.1 },
]
// 各部位能出哪些词条、有多常见。攻击百分比只在圣剑、星环、护符上出现。
const pools = [
  [3, 0, 2, 2, 3, 0, 1, 1, 1],
  [0, 3, 0, 0, 0, 3, 1, 1, 1],
  [1, 0, 3, 3, 1, 0, 1, 1, 1],
  [0, 3, 1, 0, 0, 3, 1, 2, 1],
  [0, 2, 0, 0, 0, 2, 2, 1, 2],
  [2, 1, 1, 2, 2, 1, 1, 1, 1],
]
const affixCount = [1, 2, 3, 4, 4]
const tierScale = [0.6, 0.7, 0.8, 0.9, 1]
export const affixesOf = (item) => (item?.a ? item.a.length / 2 : 0)
export function affixValue(item, k) {
  const def = affixes[item.a[2 * k]],
    q = item.a[2 * k + 1] / 100
  if (def.flat) return Math.round(def.flat(item.level) * q)
  return Math.round(def.max * tierScale[item.tier] * q * 1000) / 1000
}
export function affixText(item, k) {
  const def = affixes[item.a[2 * k]],
    value = affixValue(item, k)
  return def.name + ' +' + (def.flat ? value : (value * 100).toFixed(1) + '%')
}
function pick(slot, taken, random) {
  const weights = pools[slot].map((w, id) => (taken.includes(id) ? 0 : w))
  let roll = random() * weights.reduce((a, b) => a + b, 0)
  for (let id = 0; id < weights.length; id++) {
    roll -= weights[id]
    if (weights[id] && roll < 0) return id
  }
  return weights.findLastIndex(Boolean)
}
const grade = (tier, random) => {
  const low = tier === 4 ? 80 : 50
  return Math.min(100, low + Math.floor(random() * (101 - low)))
}

// 套装：史诗以上的装备有机会带套装标记。2 / 4 / 6 件各生效一档，效果累加。
// 六件那一档除了属性还可以改一个技能（skill）。mods 的键和取值范围由 src/combat.js 的 skillRules 规定。
// worth 是这个效果在自动战斗里大约值多少总伤害，只用来算战力和装备评分，好让一键穿戴知道六件套值得留。
// 裁决和猎影的数是战斗那边用固定输入量出来的（scripts/combat-bench.mjs，第 5 轮）。
// 壁垒的效果要手动闪避才有，自动战斗里是 0；整场王座里熟练的人约 +3%，见 02-equipment.md。
export const sets = [
  {
    name: '裁决',
    bonus: [{ atkPct: 0.08 }, { mult: 0.3 }, { crit: 0.05 }],
    skill: { text: '连斩第四段伤害 +30%', mods: { finisherPct: 0.3 }, worth: 0.06 },
  },
  {
    name: '壁垒',
    bonus: [{ hpPct: 0.12 }, { hpPct: 0.18, atkPct: 0.05 }, { hpPct: 0.25, atkPct: 0.08 }],
    skill: { text: '闪避冷却 −0.5 秒', mods: { dodgeCooldown: -0.5 }, worth: 0 },
  },
  {
    name: '猎影',
    bonus: [{ crit: 0.04 }, { mult: 0.25 }, { crit: 0.06 }],
    skill: { text: '碎冰伤害 +35%', mods: { shatterPct: 0.35 }, worth: 0.055 },
  },
  { name: '丰饶', bonus: [{ gold: 0.1 }, { xp: 0.08 }, { drop: 0.2, gold: 0.1 }] },
]
const setChance = [0, 0, 0.25, 0.4, 1]
export const itemName = (item) =>
  (item.set === undefined ? qualities[item.tier].prefix : sets[item.set].name) + slots[item.slot]
// 套装按部位数。部位上铭刻了印记就按印记算，没有就看穿着的那件自带的套装。
export const setAt = (p, i, outfit = p.outfit) => p.sigil?.[i] ?? outfit[i]?.set
export function setCounts(p, outfit = p.outfit) {
  const counts = sets.map(() => 0)
  for (let i = 0; i < slots.length; i++) {
    const id = setAt(p, i, outfit)
    if (id !== undefined) counts[id]++
  }
  return counts
}
// 凑齐六件的那一套给的技能修正。一共六个部位，所以最多只有一套生效。
export function skillMods(p) {
  const id = setCounts(p).findIndex((n) => n >= slots.length)
  return { ...sets[id]?.skill?.mods }
}

export function ensureGear(p) {
  p.outfit ??= []
  p.gear ??= []
  p.sigil ??= []
  for (let i = 0; i < slots.length; i++) {
    p.outfit[i] ??= null
    p.gear[i] ??= 0
    p.sigil[i] ??= null
  }
  p.bag ??= []
  p.summit ??= 0
  p.firstBlade ??= false
  if (p.minted === undefined) {
    // v0.3 的装备没有编号也没有词条。补上编号，穿戴和上锁才认得它们。
    p.minted = 0
    for (const item of [...p.outfit, ...p.bag])
      if (item) {
        item.id = ++p.minted
        item.a ??= []
      }
  }
  return p
}

export function gearBonus(p, outfit = p.outfit) {
  const b = bundle()
  for (let i = 0; i < slots.length; i++) {
    const item = outfit[i]
    merge(b, perRank[i], p.gear[i] || 0)
    merge(b, perStrength[i], strength(item))
    for (let k = 0; k < affixesOf(item); k++) b[affixes[item.a[2 * k]].key] += affixValue(item, k)
  }
  setCounts(p, outfit).forEach((n, id) => {
    for (let t = 0; t < 3; t++) if (n >= 2 + 2 * t) merge(b, sets[id].bonus[t])
    if (n >= slots.length) b.skill += sets[id].skill?.worth ?? 0
  })
  const r = resonance(p)
  b.atkPct += 0.03 * r
  b.hpPct += 0.03 * r
  return b
}
// 装备评分：只看装备和强化能换来多少战力。收益类词条按一半折算，否则一键穿戴永远不会选它们。
export function rating(p, outfit = p.outfit) {
  const b = gearBonus(p, outfit)
  return Math.round(attributes(p.level, b).power * (1 + 0.5 * (b.gold + b.xp + b.drop)))
}

export function equipmentPlan(p) {
  const pool = [...p.bag, ...p.outfit.filter(Boolean)]
  let outfit = p.outfit.slice()
  let best = rating(p, outfit)
  const swap = (base, item) => {
    if (base[item.slot] === item || base[item.slot]?.lock) return base
    const next = base.slice()
    next[item.slot] = item
    return next
  }
  const attempt = (next) => {
    if (next === outfit) return false
    const score = rating(p, next)
    // 平分保留当前装备。
    if (score <= best) return false
    best = score
    outfit = next
    return true
  }
  for (let pass = 0, moved = true; moved && pass < 6; pass++) {
    moved = false
    for (const item of pool) if (attempt(swap(outfit, item))) moved = true
    // 整套一起试：单换一件会变弱、凑够件数才变强的情况。
    for (let id = 0; id < sets.length; id++) {
      let next = outfit
      for (const item of pool) {
        const worn = next[item.slot]
        if (item.set === id && (worn?.set !== id || strength(item) > strength(worn)))
          next = swap(next, item)
      }
      if (attempt(next)) moved = true
    }
  }
  const upgrades = outfit.filter((item, i) => item !== p.outfit[i]).length
  const spare = p.bag.filter((item) => !item.lock && !outfit.includes(item))
  const ore = spare.reduce((sum, item) => sum + salvageValue(item), 0)
  const stone = spare.reduce((sum, item) => sum + salvageStone(item), 0)
  return { outfit, upgrades, spare, ore, stone, score: best }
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
  const { spare, ore, stone } = equipmentPlan(p)
  p.bag = p.bag.filter((item) => !spare.includes(item))
  p.ore += ore
  if (stone) p.bank.stone += stone
  return { count: spare.length, ore, stone }
}

// 手动穿戴会顺手上锁：一键穿戴不替换上锁的部位，一键分解不碰上锁的装备。
export function wear(p, id) {
  const at = p.bag.findIndex((item) => item.id === id)
  if (at < 0) return
  const [item] = p.bag.splice(at, 1)
  if (p.outfit[item.slot]) p.bag.push(p.outfit[item.slot])
  p.outfit[item.slot] = item
  item.lock = 1
  return item
}
export function toggleLock(p, id) {
  const item = [...p.outfit, ...p.bag].find((item) => item?.id === id)
  if (!item) return
  if (item.lock) delete item.lock
  else item.lock = 1
  return item
}

// 铭刻：把背包里一件套装装备的套装刻到它的部位上。装备消失，印记留在部位上，以后换装不丢。
// 想换一套，就拿另一套的同部位装备再刻一次。
export const inscribeCost = 3
export const canInscribe = (p, item) => item.set !== undefined && p.sigil[item.slot] !== item.set
export function inscribe(p, id) {
  const at = p.bag.findIndex((item) => item.id === id)
  const item = p.bag[at]
  if (!item || item.set === undefined) return
  if (!canInscribe(p, item)) return slots[item.slot] + '已经铭刻了' + sets[item.set].name + '印记'
  if (p.bank.stone < inscribeCost) return '铭刻需要 ' + inscribeCost + ' 颗洗炼石'
  p.bank.stone -= inscribeCost
  p.bag.splice(at, 1)
  p.ore += salvageValue(item)
  p.sigil[item.slot] = item.set
  return '铭刻完成 · ' + slots[item.slot] + '归入' + sets[item.set].name + '套装'
}

export const rerollCost = (item) => ({ stone: 1 + item.tier, gold: 400 * (1 + item.tier) })
// 洗炼：只重掷选中的那一条，其余不动。新词条不会和这件装备上的其他词条重复。
export function reroll(p, slot, k, random = Math.random) {
  const item = p.outfit[slot]
  if (!item || k >= affixesOf(item)) return
  const price = rerollCost(item)
  if (p.bank.stone < price.stone || p.gold < price.gold) return '洗炼材料不足'
  p.bank.stone -= price.stone
  p.gold -= price.gold
  const taken = item.a.filter((_, at) => at % 2 === 0 && at !== 2 * k)
  item.a[2 * k] = pick(slot, taken, random)
  item.a[2 * k + 1] = grade(item.tier, random)
  return '洗炼结果 · ' + affixText(item, k)
}

export function mint(p, slot, tier, level, random = Math.random) {
  const item = { id: ++p.minted, slot, level, tier, a: [] }
  for (let k = 0; k < affixCount[tier]; k++) {
    const taken = item.a.filter((_, at) => at % 2 === 0)
    item.a.push(pick(slot, taken, random), grade(tier, random))
  }
  if (random() < setChance[tier]) item.set = Math.floor(random() * sets.length)
  return item
}
const worst = (spare) =>
  spare.reduce((a, b) => (strength(a) + 10 * a.tier <= strength(b) + 10 * b.tier ? a : b))
function recycle(p, item) {
  p.bag.splice(p.bag.indexOf(item), 1)
  p.ore += salvageValue(item)
  p.bank.stone += salvageStone(item)
  return salvageValue(item)
}
// 背包满了以后先保住每个部位的最佳候选，回收评分最低的未上锁备用装备。
export function stow(p, item) {
  p.bag.push(item)
  let recycled = 0
  if (p.bag.length > room(p)) {
    const { spare } = equipmentPlan(p)
    recycled = recycle(p, spare.length ? worst(spare) : item)
  }
  return { item, recycled }
}
// 给任务奖励用：发下去的装备不能转眼被回收。背包满了先腾一格，腾不出来就不发。
export function reserve(p) {
  if (p.bag.length < room(p)) return true
  const { spare } = equipmentPlan(p)
  if (!spare.length) return false
  recycle(p, worst(spare))
  return true
}

// 什么时候掉由 progression.js 的 settle 决定，这里只决定掉什么。
// 王座必出史诗以上，每五层传说；五十层起每二十五层必出神话，其余层有 1% 机会。
export function rollLoot(p, boss, floor = 0, random = Math.random) {
  // 第一件掉落一定是圣剑，不管第一刀砍倒的是小怪还是领主（中途加入别人的领主波时会遇到）。
  // 王座的掉落是另一条线，不占这个名额。
  const first = !p.firstBlade && !floor
  if (first) p.firstBlade = true
  const roll = random()
  let tier
  if (floor) {
    const mythic = floor >= 50 && (floor % 25 === 0 || roll < 0.01)
    tier = mythic ? 4 : floor % 5 === 0 || roll < 0.2 ? 3 : 2
  } else if (boss) tier = roll < 0.06 ? 3 : roll < 0.4 ? 2 : 1
  else tier = roll < 0.04 ? 2 : roll < 0.28 ? 1 : 0
  const slot = first ? 0 : Math.floor(random() * slots.length)
  const level = p.level + (floor || Math.floor(p.summit / 2))
  return stow(p, mint(p, slot, tier, level, random))
}
