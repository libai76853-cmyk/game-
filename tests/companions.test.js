import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profile, stats, transact } from '../src/progression.js'
import {
  petLevel,
  activePet,
  companionBonus,
  look,
  wingCap,
  nurturePlan,
  petCost,
  mountCost,
} from '../src/companions.js'

test('pets are met through milestones, fed with souls, and only the active one lends its talent', () => {
  const p = profile('a')
  assert.equal(activePet(p), -1)
  assert.equal(transact(p, 'petFeed', 0), '尚未结识 · 角色达到 12 级')
  p.level = 12
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((i) => petLevel(p, i)),
    [1, 0, 0, 0, 0, 0],
  )
  assert.equal(stats(p).atk, Math.round((35 + 72 + 0.5) * (1 + 0.04 + 0.0026)))
  assert.equal(transact(p, 'petFeed', 0), '灵魄或金币不足')
  p.bank.soul = 1000
  p.gold = 1e6
  for (let n = 0; n < 20; n++) transact(p, 'petFeed', 0)
  assert.equal(petLevel(p, 0), 12)
  assert.equal(transact(p, 'petFeed', 0), '宠物等级不能超过角色等级')
  assert.equal(p.daily.feeds, 11)
  assert.equal(transact(p, 'petPick', 1), '尚未结识 · 累计登录 3 天')
  p.days = 7
  p.wins[2] = 10
  p.summit = 100
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((i) => petLevel(p, i)),
    [12, 1, 1, 1, 1, 1],
  )
  assert.equal(transact(p, 'petPick', 1), '星羽夜枭 出战')
  const b = companionBonus(p)
  assert.equal(b.atkPct, 0)
  assert.ok(Math.abs(b.xp - 0.0312) < 1e-9)
  // 图鉴：没出战的也给基础属性。
  assert.equal(b.atk, 0.5 * 17)
  assert.equal(b.hp, 6 * 17)
  assert.equal(transact(p, 'petPick', 6), undefined)
})

test('mounts open at 25, wings at 30 and only as high as the throne allows', () => {
  const p = profile('a')
  p.bank.crest = p.bank.plume = 1e5
  assert.equal(transact(p, 'mountFeed', 0), '角色 25 级开放坐骑')
  assert.equal(transact(p, 'wingFeed', 0), '角色 30 级开放翅膀')
  p.level = 30
  assert.deepEqual(look(p), { pet: 0, mount: 0, wing: 0 })
  for (let n = 0; n < 15; n++) transact(p, 'mountFeed', 0)
  for (let n = 0; n < 15; n++) transact(p, 'wingFeed', 0)
  assert.deepEqual([p.mount, p.wing, wingCap(p)], [15, 10, 10])
  assert.equal(transact(p, 'wingFeed', 0), '下一阶需要陨星王座再进 15 层')
  p.summit = 15
  assert.equal(transact(p, 'wingFeed', 0), '霜晶之翼 · 11 级')
  assert.deepEqual(look(p), { pet: 0, mount: 2, wing: 2 })
  const b = companionBonus(p)
  assert.ok(Math.abs(b.hpPct - (0.004 * 15 + 0.0015 * 11)) < 1e-9)
  assert.ok(Math.abs(b.mult - 0.055) < 1e-9)
  assert.equal(transact(p, 'mountFeed', 1), undefined)
})

test('one touch spends every companion material it can and reports what it will do', () => {
  const p = profile('a')
  p.level = 40
  p.summit = 200
  p.gold = 1e6
  p.bank = {
    stone: 0,
    soul: petCost(1).soul + petCost(2).soul + 1,
    crest: mountCost(0).crest,
    plume: 5,
  }
  assert.deepEqual(nurturePlan(p), { pet: 2, mount: 1, wing: 0, count: 3 })
  const power = stats(p).power
  assert.match(transact(p, 'nurture'), /^培养 3 次 · 战力 \+\d+/)
  assert.ok(stats(p).power > power)
  assert.deepEqual(p.bank, { stone: 0, soul: 1, crest: 0, plume: 5 })
  assert.deepEqual([petLevel(p, 0), p.mount, p.wing, p.daily.feeds], [3, 1, 0, 3])
  assert.equal(transact(p, 'nurture'), '培养材料不足')
  p.bank.plume = 6
  assert.match(transact(p, 'grow'), /培养 1 次/)
})
