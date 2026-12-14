import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World, profile, transact, stats, cap, away, radius } from '../src/world.js'

function game() {
  const w = new World(),
    p = profile('test'),
    a = w.add(1, p)
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 20); i++) w.tick(0.05, i * 0.05)
  }
  const act = (t, i, extra) => w.input(a, { t, i, ...extra }, 0)
  return { w, p, a, run, act }
}
test('spawn safety, normalized movement, arena boundary and dodge', () => {
  const { w, a, run, act } = game()
  run(15)
  assert.equal(a.hp, 680)
  assert.equal(w.mobs[0].z, 1)
  act('move', 0, { x: 300, z: 400 })
  run(1)
  assert.ok(Math.abs(Math.hypot(a.x, a.z - 7) - 6.3) < 0.001)
  run(4)
  assert.ok(Math.hypot(a.x, a.z) <= radius + 0.0001)
  act('skill', 4)
  assert.ok(a.immune > 0)
  act('move', 0, { x: 0, z: 0 })
  const at = [a.x, a.z]
  act('skill', 4)
  assert.deepEqual([a.x, a.z], at)
})
test('four-hit chain, finisher, combo timeout and cooldown', () => {
  const { w, a, act, run } = game()
  w.mobs.length = 1
  w.mobs[0].hp = 2000
  act('skill', 0, { hold: true })
  run(1.9)
  act('release')
  assert.deepEqual(
    w.events
      .filter((e) => e.type === 'cast')
      .slice(0, 4)
      .map((e) => e.step),
    [1, 2, 3, 4],
  )
  assert.ok(a.chain >= 4)
  run(2.2)
  assert.equal(a.chain, 0)
  act('skill', 1)
  run(0.1)
  act('skill', 1)
  run(0.5)
  assert.equal(w.events.filter((e) => e.i === 1).length, 1)
})
test('transformation spends energy, expires, prevents immediate recast', () => {
  const { a, act, run } = game()
  act('skill', 3)
  run(0.05)
  assert.equal(a.form, 12)
  assert.equal(a.mp, 0)
  run(12.1)
  act('skill', 3)
  run(0.2)
  assert.equal(a.form, 0)
})
test('cooperative waves, boss rewards, auto combat, manual takeover', () => {
  const { w, a, act, run, p } = game(),
    b = w.add(2, profile('ally'))
  act('auto')
  w.input(b, { t: 'auto' }, 0)
  run(45)
  assert.ok(p.bosses >= 1 && p.level > 1 && p.best >= 3)
  assert.equal(b.p.kills, p.kills)
  assert.ok(a.auto)
  act('move', 0, { x: 1, z: 0 })
  assert.equal(a.auto, false)
  const events = w.snapshot().events
  assert.ok(events.some((e) => e.type === 'loot' && e.boss))
  assert.equal(w.snapshot().events.length, 0)
})
test('capacity, invalid and forged actions', () => {
  const { w, p, act } = game()
  for (let i = 2; i <= cap; i++) assert.ok(w.add(i, profile('p')))
  assert.equal(w.add(100, profile('extra')), undefined)
  const before = structuredClone(p)
  for (let i of [-1, 0.1, '0', {}, [], null, Infinity, 99])
    for (let t of ['buy', 'forge', 'pass', 'claim']) act(t, i)
  assert.deepEqual(p, before)
})
test('gold, ore, premium, rewards and upgrades are accounted for once', () => {
  const p = profile('test'),
    power = stats(p).power
  transact(p, 'forge', 0, 0)
  assert.equal(p.gold, 789)
  assert.equal(p.ore, 10)
  assert.ok(stats(p).power > power)
  p.kills = 10
  p.act = 80
  p.gems = 600
  for (let i = 0; i < 2; i++) {
    transact(p, 'claim', 0, 0)
    transact(p, 'buy', 3, 0)
    transact(p, 'pass', 1, 0)
    transact(p, 'pass', 0, 0)
  }
  assert.equal(p.gems, 600 + 20 - 480 + 12)
  assert.equal(p.ore, 22)
  assert.equal(p.gold, 789 + 200 + 2000)
  assert.equal(p.bank.crest, 5)
  assert.equal(p.vip, 480)
  transact(p, 'buy', 2, 0)
  transact(p, 'buy', 2, 0)
  assert.equal(p.gems, 92)
  assert.equal(p.daily.extra, 600)
})
test('offline income is capped, nonnegative and cannot be redeemed twice', () => {
  const p = profile('test')
  assert.equal(away(p, 1000), undefined)
  assert.deepEqual(away(p, 100000), { minutes: 480, gold: 3360, ore: 80 })
  assert.equal(away(p, 100000), undefined)
  assert.equal(away(p, 99999), undefined)
})
test('one player marks a target and another interrupts its attack with shatter', () => {
  const { w, act, run } = game()
  const b = w.add(2, profile('friend'))
  w.mobs.length = 1
  const m = w.mobs[0]
  m.hp = m.max = 5000
  act('skill', 1)
  run(0.1)
  assert.ok(m.frost > 0)
  m.wind = 0.8
  w.input(b, { t: 'skill', i: 2 }, 0)
  run(0.1)
  assert.equal(m.wind, 0)
  assert.equal(m.frost, 0)
  assert.ok(w.events.some((e) => e.shatter && e.dmg > 300))
  act('signal', 2)
  act('signal', 2)
  assert.equal(w.events.filter((e) => e.type === 'signal').length, 1)
})
