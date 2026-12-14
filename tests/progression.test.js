import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profile, World, stats, rewards, forgePlan, transact } from '../src/world.js'
import { capacity, equipmentPlan, rollLoot, strength } from '../src/equipment.js'

test('collect all matches individual bounties and unlocked tracks, including late premium', () => {
  const p = { ...profile('a'), kills: 109, bosses: 14, claims: 2, free: 3 }
  const other = structuredClone(p)
  assert.equal(rewards(p).count, 26)
  transact(p, 'claimAll')
  for (let i = 0; i < 21; i++) {
    transact(other, 'claim', 0)
    transact(other, 'pass', 0)
  }
  assert.deepEqual(p, other)
  assert.equal(p.paid, 0)
  transact(p, 'claimAll')
  assert.deepEqual(p, other)
  p.premium = other.premium = true
  assert.equal(rewards(p).count, 10)
  for (let i = 0; i < 10; i++) transact(other, 'pass', 1)
  transact(p, 'claimAll')
  transact(p, 'claimAll')
  assert.deepEqual(p, other)
})

test('forge all spends exact materials, balances ranks, caps at 20 and keeps current damage', () => {
  const w = new World(),
    p = profile('a'),
    a = w.add(1, p)
  a.hp -= 80
  const plan = forgePlan(p)
  assert.deepEqual(plan, { gear: [2, 2, 1], gold: 564, ore: 12, count: 5 })
  w.input(a, { t: 'forgeAll' })
  assert.equal(a.hp, stats(p).max - 80)
  assert.equal(p.gold, 286)
  assert.equal(p.ore, 0)
  assert.equal(p.gems, 120)
  const before = structuredClone(p)
  w.input(a, { t: 'forgeAll' })
  assert.deepEqual(p, before)
  p.ore = p.gold = 1e7
  w.input(a, { t: 'forgeAll' })
  assert.deepEqual(p.gear, [20, 20, 20])
  assert.equal(forgePlan(p).count, 0)
})

test('old saves migrate without resetting upgrades, one touch equips only improvements', () => {
  const p = profile('old')
  delete p.bag
  delete p.outfit
  delete p.summit
  p.gear = [4, 1, 4]
  const w = new World(),
    a = w.add(1, p)
  assert.equal(p.summit, 0)
  assert.deepEqual(p.bag, [])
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
  assert.deepEqual(p.gear, [4, 1, 4])
  assert.equal(stats(p).atk, previous.atk)
  assert.ok(stats(p).max > previous.max && stats(p).crit > previous.crit)
  assert.equal(a.hp, stats(p).max)
  assert.equal(p.outfit[1].level, 14)
  assert.equal(p.bag.length, 0)
  assert.equal(equipmentPlan(p).upgrades, 0)
})

test('first kill, fifth kill, bosses and overflow guarantee appropriate personal drops', () => {
  const p = profile('a')
  const high = () => 0.99
  p.kills = 1
  assert.equal(rollLoot(p, false, 0, high).item.slot, 0)
  p.kills = 2
  assert.equal(rollLoot(p, false, 0, high), undefined)
  p.kills = 5
  assert.equal(rollLoot(p, false, 0, high).item.tier, 0)
  assert.equal(rollLoot(p, true, 0, high).item.tier, 1)
  assert.equal(rollLoot(p, true, 1, high).item.tier, 2)
  while (p.bag.length < capacity) rollLoot(p, false, 0, high)
  const result = rollLoot(p, true, 5, high)
  assert.equal(result.item.tier, 3)
  assert.equal(p.bag.length, capacity)
  assert.equal(p.ore, 12 + result.recycled)
  assert.equal(equipmentPlan(p).outfit[2], result.item)
  assert.ok(equipmentPlan(p).outfit[0])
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
  p.kills = 10
  p.bosses = 2
  p.premium = true
  p.gold = p.ore = 0
  p.outfit[1] = { slot: 1, level: 1, tier: 1 }
  p.bag = [{ slot: 1, level: 4, tier: 2 }]
  const gifts = rewards(p)
  const plan = forgePlan({ ...p, gold: gifts.gold, ore: gifts.ore })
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
