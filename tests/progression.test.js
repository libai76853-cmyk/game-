import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profile, World, stats, rewards, forgePlan, transact } from '../src/world.js'
import { equipmentPlan, rollLoot, room, strength } from '../src/equipment.js'

test('collect all matches individual bounties, chests and unlocked tracks, including late premium', () => {
  const p = { ...profile('a'), kills: 110, claims: 1, act: 230, free: 1 }
  p.daily.bosses = 5
  const other = structuredClone(p)
  // 三次悬赏、一个活跃宝箱；宝箱的 20 点把契约从第 2 阶推到第 3 阶。
  assert.equal(rewards(p).count, 6)
  transact(p, 'claimAll')
  for (let i = 0; i < 3; i++) transact(other, 'claim', 0)
  transact(other, 'chest', 0)
  for (let i = 0; i < 3; i++) transact(other, 'pass', 0)
  assert.deepEqual(p, other)
  assert.deepEqual([p.claims, p.free, p.paid, p.act], [4, 3, 0, 250])
  transact(p, 'claimAll')
  assert.deepEqual(p, other)
  p.premium = other.premium = true
  assert.equal(rewards(p).count, 3)
  for (let i = 0; i < 4; i++) transact(other, 'pass', 1)
  transact(p, 'claimAll')
  transact(p, 'claimAll')
  assert.deepEqual(p, other)
})

test('forge all spends exact materials, balances ranks, stops at the level cap and keeps current damage', () => {
  const w = new World(),
    p = profile('a'),
    a = w.add(1, p)
  a.hp -= 80
  const plan = forgePlan(p)
  assert.deepEqual(plan, { gear: [1, 1, 1, 1, 1, 1], gold: 366, ore: 12, count: 6 })
  w.input(a, { t: 'forgeAll' })
  assert.equal(a.hp, stats(p).max - 80)
  assert.equal(p.gold, 484)
  assert.equal(p.ore, 0)
  assert.equal(p.gems, 120)
  assert.equal(p.daily.forges, 6)
  const before = structuredClone(p)
  w.input(a, { t: 'forgeAll' })
  assert.deepEqual(p, before)
  p.ore = p.gold = 1e9
  w.input(a, { t: 'forgeAll' })
  assert.deepEqual(p.gear, [11, 11, 11, 11, 11, 11])
  assert.equal(forgePlan(p).count, 0)
  w.input(a, { t: 'forge', i: 0 })
  assert.equal(p.gear[0], 11)
  p.level = 30
  assert.equal(forgePlan(p).gear[5], 40)
})

test('old saves migrate without resetting upgrades, one touch equips only improvements', () => {
  const p = profile('old')
  for (const key of ['bag', 'outfit', 'summit', 'daily', 'bank', 'pets', 'day', 'minted'])
    delete p[key]
  p.gear = [4, 1, 4]
  const w = new World(),
    a = w.add(1, p)
  assert.equal(p.summit, 0)
  assert.deepEqual(p.bag, [])
  assert.deepEqual(p.bank, { stone: 0, soul: 0, crest: 0, plume: 0 })
  p.outfit[0] = { tier: 2, slot: 0, level: 5 }
  const previous = stats(p)
  p.bag = [
    { tier: 0, slot: 0, level: 3 },
    { tier: 1, slot: 1, level: 14 },
    { tier: 2, slot: 1, level: 1 },
    { tier: 2, slot: 2, level: 5 },
  ]
  assert.equal(equipmentPlan(p).upgrades, 2)
  w.input(a, { t: 'salvageAll' })
  assert.equal(p.bag.length, 2)
  assert.equal(p.ore, 18)
  w.input(a, { t: 'equipAll' })
  assert.deepEqual(p.gear, [4, 1, 4, 0, 0, 0])
  assert.equal(stats(p).atk, previous.atk)
  assert.ok(stats(p).max > previous.max && stats(p).crit > previous.crit)
  assert.equal(a.hp, stats(p).max)
  assert.equal(p.outfit[1].level, 14)
  assert.equal(p.bag.length, 0)
  assert.equal(equipmentPlan(p).upgrades, 0)
})

test('first drop is a blade, sources set the quality, overflow recycles, drops are personal', () => {
  const p = profile('a')
  const high = () => 0.99
  assert.equal(rollLoot(p, false, 0, high).item.slot, 0)
  assert.equal(rollLoot(p, false, 0, high).item.tier, 0)
  assert.equal(rollLoot(p, true, 0, high).item.tier, 1)
  assert.equal(rollLoot(p, true, 1, high).item.tier, 2)
  assert.equal(rollLoot(p, true, 5, high).item.tier, 3)
  assert.equal(rollLoot(p, true, 39, high).item.tier, 2)
  const mythic = rollLoot(p, true, 50, high).item
  assert.deepEqual([mythic.tier, mythic.level, mythic.set, mythic.a.length], [4, 51, 3, 8])
  assert.deepEqual(
    p.bag.map((item) => item.id),
    [1, 2, 3, 4, 5, 6, 7],
  )
  while (p.bag.length < room(p)) rollLoot(p, false, 0, high)
  const ore = p.ore
  const result = rollLoot(p, true, 5, high)
  assert.equal(result.item.tier, 3)
  assert.equal(p.bag.length, room(p))
  assert.equal(p.ore, ore + result.recycled)
  assert.ok(result.recycled > 0 && p.bag.includes(result.item))
  const w = new World(),
    a = w.add(1, profile('p1')),
    b = w.add(2, profile('p2')),
    c = w.add(3, profile('p3'))
  a.active = b.active = true
  w.reward(w.mobs[0], 0)
  assert.equal(a.p.bag.length, 1)
  assert.equal(b.p.bag.length, 1)
  assert.notEqual(a.p.bag[0], b.p.bag[0])
  assert.equal(c.p.bag.length, 0)
})

test('one-touch growth collects before forging without spending gems or dismantling', () => {
  const p = profile('a')
  p.kills = 30
  p.act = 160
  p.premium = true
  p.gold = p.ore = 0
  p.daily.chests = 1
  p.outfit[1] = { slot: 1, level: 1, tier: 1 }
  p.bag = [{ slot: 1, level: 4, tier: 2 }]
  const gifts = rewards(p)
  const plan = forgePlan({ ...p, gold: gifts.gold, ore: gifts.ore })
  assert.ok(plan.count > 0)
  transact(p, 'grow')
  assert.equal(p.gems, 120 + gifts.gems)
  assert.deepEqual(p.gear, plan.gear)
  assert.equal(p.ore, gifts.ore - plan.ore)
  assert.equal(p.bag.length, 1)
  assert.ok(strength(p.outfit[1]) > strength(p.bag[0]))
  const after = structuredClone(p)
  transact(p, 'grow')
  assert.deepEqual(p, after)
})
