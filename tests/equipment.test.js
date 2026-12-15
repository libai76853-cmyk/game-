import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profile, stats, transact } from '../src/progression.js'
import { World } from '../src/world.js'
import { skillRules } from '../src/combat.js'
import {
  sets,
  mint,
  affixes,
  affixValue,
  affixesOf,
  gearBonus,
  equipmentPlan,
  rating,
  resonance,
  rerollCost,
  slots,
  setCounts,
  inscribeCost,
} from '../src/equipment.js'

// 可复现的随机数。
function seeded(seed) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
}

test('better quality means more affixes, never the same one twice, within the rolled range', () => {
  const p = profile('a')
  const random = seeded(7)
  for (let n = 0; n < 300; n++) {
    const tier = n % 5,
      item = mint(p, n % slots.length, tier, 40, random)
    assert.equal(affixesOf(item), [1, 2, 3, 4, 4][tier])
    const ids = item.a.filter((_, at) => at % 2 === 0)
    assert.equal(new Set(ids).size, ids.length)
    for (let k = 0; k < affixesOf(item); k++) {
      const def = affixes[item.a[2 * k]],
        grade = item.a[2 * k + 1]
      assert.ok(grade >= (tier === 4 ? 80 : 50) && grade <= 100)
      const top = def.flat ? def.flat(40) : def.max
      assert.ok(affixValue(item, k) > 0 && affixValue(item, k) <= top + 0.5)
      // 攻击百分比只出现在圣剑、星环、护符上。
      if (def.key === 'atkPct') assert.ok([0, 2, 5].includes(item.slot))
    }
    assert.equal(item.set !== undefined, tier === 4 || (tier >= 2 && item.set !== undefined))
    assert.equal(item.id, n + 1)
  }
})

test('level one starts at the v0.3 baseline and every source adds into one sheet', () => {
  const p = profile('a')
  assert.deepEqual(stats(p), {
    atk: 41,
    max: 680,
    crit: 0.1,
    mult: 1.6,
    power: 1066,
    gold: 0,
    xp: 0,
    drop: 0,
    mods: {},
  })
  p.gear = [10, 10, 10, 10, 10, 4]
  assert.equal(resonance(p), 0)
  assert.equal(stats(p).atk, 41 + 90 + 20)
  p.gear[5] = 10
  assert.equal(resonance(p), 2)
  assert.equal(stats(p).atk, Math.round((41 + 90 + 50) * 1.06))
  assert.equal(stats(p).max, Math.round((680 + 1100 + 700 + 500) * 1.06))
  p.outfit[0] = { slot: 0, tier: 3, level: 20, a: [0, 100, 4, 50, 6, 100] }
  const b = gearBonus(p)
  assert.equal(b.atk, 90 + 50 + 45 + 13)
  assert.ok(Math.abs(b.atkPct - (0.06 + 0.108)) < 1e-9)
  assert.equal(stats(p).gold, 0.09)
})

test('set pieces count at two, four and six, and one touch will not break a finished set', () => {
  const p = profile('a')
  p.level = 30
  const piece = (slot, set, level = 30, tier = 2) => ({
    id: 100 + slot + 10 * (set ?? 9),
    slot,
    tier,
    level,
    set,
  })
  p.outfit = slots.map((_, slot) => piece(slot, 0))
  const full = gearBonus(p)
  assert.ok(Math.abs(full.atkPct - 0.08) < 1e-9)
  assert.ok(Math.abs(full.mult - (45 * 0.0013 + 0.3)) < 1e-9)
  assert.ok(Math.abs(full.crit - (45 * 0.0003 + 0.05)) < 1e-9)
  // 六件那一档还改一个技能。它折成 6% 伤害算进战力，少一件就没有了。
  assert.deepEqual(stats(p).mods, { finisherPct: 0.3 })
  assert.equal(full.skill, 0.06)
  p.outfit[5] = piece(5, undefined)
  assert.ok(Math.abs(gearBonus(p).crit - 45 * 0.0003) < 1e-9)
  assert.equal(gearBonus(p).skill, 0)
  assert.deepEqual(stats(p).mods, {})
  // 一件稍强的散件换不掉六件套里的一件；强很多才换。
  p.outfit[5] = piece(5, 0)
  p.bag = [piece(1, undefined, 34)]
  assert.equal(equipmentPlan(p).upgrades, 0)
  p.bag = [piece(1, undefined, 300, 4)]
  assert.equal(equipmentPlan(p).upgrades, 1)
  // 背包里凑得齐一套时，单换哪一件都变弱，整套一起换才变强。
  p.outfit = slots.map((_, slot) => ({ id: 200 + slot, slot, tier: 2, level: 31 }))
  p.bag = slots.map((_, slot) => piece(slot, 2))
  const before = rating(p)
  const plan = equipmentPlan(p)
  assert.equal(plan.upgrades, 6)
  assert.ok(plan.score > before)
  assert.equal(plan.spare.length, 0)
})

test('locks protect worn and spare gear, wearing by hand locks, salvage pays stones', () => {
  const p = profile('a')
  p.outfit[0] = { id: 1, slot: 0, tier: 0, level: 1 }
  p.bag = [
    { id: 2, slot: 0, tier: 3, level: 30 },
    { id: 3, slot: 1, tier: 2, level: 5 },
    { id: 4, slot: 1, tier: 3, level: 9 },
  ]
  assert.equal(transact(p, 'lock', 1), '已上锁 · 青岚圣剑')
  assert.equal(equipmentPlan(p).upgrades, 1)
  assert.equal(transact(p, 'wear', 3), '已穿戴并上锁 · 星蚀胸甲')
  assert.deepEqual(
    p.outfit.slice(0, 2).map((item) => item.id),
    [1, 3],
  )
  assert.equal(equipmentPlan(p).upgrades, 0)
  transact(p, 'lock', 4)
  transact(p, 'salvageAll')
  assert.deepEqual(
    p.bag.map((item) => item.id),
    [4],
  )
  assert.deepEqual([p.ore, p.bank.stone], [22, 1])
  assert.equal(transact(p, 'lock', 1), '已解锁 · 青岚圣剑')
  assert.equal(transact(p, 'wear', 99), undefined)
  assert.equal(transact(p, 'lock', 99), undefined)
})

test('a reroll changes only the chosen affix, costs stones and gold, and opens at level 18', () => {
  const p = profile('a')
  p.outfit[2] = mint(p, 2, 3, 20, seeded(3))
  const before = p.outfit[2].a.slice()
  assert.equal(transact(p, 'reroll', 2 * 4 + 1), '角色 18 级开放洗炼')
  p.level = 18
  assert.equal(transact(p, 'reroll', 2 * 4 + 1), '洗炼材料不足')
  p.bank.stone = 40
  p.gold = 1e6
  assert.deepEqual(rerollCost(p.outfit[2]), { stone: 4, gold: 1600 })
  for (let n = 0; n < 10; n++) {
    assert.match(transact(p, 'reroll', 2 * 4 + 1), /^洗炼结果/)
    const now = p.outfit[2].a
    assert.deepEqual(
      [now[0], now[1], now[4], now[5], now[6], now[7]],
      [0, 1, 4, 5, 6, 7].map((i) => before[i]),
    )
    assert.equal(new Set([now[0], now[2], now[4], now[6]]).size, 4)
  }
  assert.deepEqual([p.bank.stone, p.gold], [0, 1e6 - 16000])
  assert.equal(transact(p, 'reroll', 0), undefined)
  assert.equal(transact(p, 'reroll', 2 * 4 + 3 + 100), undefined)
  assert.equal(transact(p, 'constructor', 0), undefined)
})
test('a v0.3 save keeps its level and gear, and its items can be worn and locked by hand', () => {
  const p = {
    name: '旧档',
    level: 25,
    xp: 0,
    gold: 5000,
    ore: 300,
    gems: 3000,
    gear: [20, 20, 20],
    outfit: [{ slot: 0, level: 20, tier: 2 }, null, { slot: 2, level: 18, tier: 1 }],
    bag: [
      { slot: 1, level: 22, tier: 3 },
      { slot: 0, level: 9, tier: 0 },
    ],
    kills: 400,
    bosses: 30,
    claims: 12,
    premium: true,
    bonus: 0,
    free: 4,
    paid: 4,
    best: 60,
    last: 0,
    summit: 22,
    firstBlade: true,
  }
  assert.ok(stats(p).power > 0)
  assert.equal(p.level, 25)
  assert.deepEqual(p.gear, [20, 20, 20, 0, 0, 0])
  assert.deepEqual(
    [...p.outfit, ...p.bag].filter(Boolean).map((item) => item.id),
    [1, 2, 3, 4],
  )
  assert.equal(p.minted, 4)
  assert.match(transact(p, 'wear', 4, 0), /已穿戴并上锁/)
  assert.equal(p.outfit[0].id, 4)
  assert.match(transact(p, 'lock', 3, 0), /已上锁/)
  transact(p, 'grow', 0, 0)
  assert.equal(p.outfit[0].id, 4)
  assert.equal(p.outfit[1].id, 3)
  // 新掉落的装备接着旧编号往下排。
  assert.equal(mint(p, 0, 1, 10).id, 5)
})

test('inscribing spends the set piece and three stones, and the mark outlives the gear', () => {
  const p = profile('a')
  p.outfit = slots.map((_, slot) => ({ id: 10 + slot, slot, level: 20, tier: 1, a: [] }))
  p.bag = [
    { id: 30, slot: 1, level: 5, tier: 2, a: [], set: 1 },
    { id: 31, slot: 3, level: 5, tier: 2, a: [], set: 1 },
    { id: 32, slot: 1, level: 5, tier: 2, a: [], set: 1 },
    { id: 33, slot: 1, level: 5, tier: 2, a: [] },
  ]
  assert.equal(transact(p, 'inscribe', 30, 0), '铭刻需要 ' + inscribeCost + ' 颗洗炼石')
  assert.equal(transact(p, 'inscribe', 33, 0), undefined)
  assert.equal(transact(p, 'inscribe', 77, 0), undefined)
  p.bank.stone = 7
  const hp = stats(p).max,
    ore = p.ore
  assert.equal(transact(p, 'inscribe', 30, 0), '铭刻完成 · 胸甲归入壁垒套装')
  assert.equal(transact(p, 'inscribe', 31, 0), '铭刻完成 · 头冠归入壁垒套装')
  assert.deepEqual(p.sigil, [null, 1, null, 1, null, null])
  assert.deepEqual(setCounts(p), [0, 2, 0, 0])
  assert.equal(p.bank.stone, 1)
  assert.equal(p.ore, ore + 10)
  assert.equal(p.bag.length, 2)
  assert.equal(stats(p).max, Math.round(hp * 1.12))
  // 同一个部位同一套不能再刻；换一套可以，旧印记被盖掉。
  p.bank.stone = 3
  assert.equal(transact(p, 'inscribe', 32, 0), '胸甲已经铭刻了壁垒印记')
  assert.equal(p.bank.stone, 3)
  p.bag.push({ id: 34, slot: 1, level: 5, tier: 3, a: [], set: 0 })
  assert.equal(transact(p, 'inscribe', 34, 0), '铭刻完成 · 胸甲归入裁决套装')
  assert.deepEqual(setCounts(p), [1, 1, 0, 0])
  // 换掉胸甲，印记还在。一键穿戴也不受印记影响。
  p.outfit[1] = { id: 40, slot: 1, level: 60, tier: 3, a: [] }
  assert.deepEqual(setCounts(p), [1, 1, 0, 0])
})

test('six-piece skill effects stay inside the ranges combat accepts and reach the fight', () => {
  // 每个效果都真的改了某一条规则。稍微调小一点结果还会变，说明没有被战斗端截断。
  for (const set of sets)
    for (const [key, value] of Object.entries(set.skill?.mods ?? {})) {
      const rules = skillRules({ [key]: value })
      assert.notDeepEqual(rules, skillRules(), set.name)
      assert.notDeepEqual(rules, skillRules({ [key]: value * 0.99 }), set.name)
    }
  // 猎影六件：星陨打在带霜印的目标上，碎冰倍率从 1.8 变成 2.43。
  const p = profile('a')
  p.sigil.fill(2)
  assert.deepEqual(stats(p).mods, { shatterPct: 0.35 })
  assert.ok(Math.abs(skillRules(stats(p).mods).shatter - 2.43) < 1e-9)
  // 壁垒六件：闪避冷却 2 秒变 1.5 秒，世界里按下闪避后读到的就是这个数。
  p.sigil.fill(1)
  const world = new World()
  const a = world.add(1, p)
  world.input(a, { t: 'skill', i: 4 }, 0)
  assert.equal(a.cd[4], 1.5)
  p.sigil[0] = null
  a.cd[4] = 0
  a.immune = 0
  world.input(a, { t: 'skill', i: 4 }, 1)
  assert.equal(a.cd[4], 2)
})
