import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World, profile } from '../src/world.js'
import { finish } from '../src/trials.js'

function hunt(auto = false, p = profile('hero')) {
  const w = new World(3),
    a = w.add(1, p, auto)
  const tick = (n) => {
    for (let i = 0; i < n; i++) w.tick(0.05, i * 0.05)
  }
  return { w, a, p, tick }
}

test('manual hunt waits for input, then locks multiple meteor zones in phase two', () => {
  const { w, a, tick } = hunt()
  tick(200)
  assert.equal(w.trial.time, 45)
  assert.equal(w.mobs.length, 1)
  const m = w.mobs[0]
  m.hp = m.max / 2
  m.rest = 100
  w.input(a, { t: 'move', x: 1, z: 0 })
  w.input(a, { t: 'move', x: 0, z: 0 })
  tick(37)
  assert.equal(w.trial.zones.length, 5)
  assert.equal(w.trial.zones[0].x, a.x)
  tick(16)
  w.input(a, { t: 'skill', i: 4 })
  assert.ok(a.counter > 0)
  tick(7)
  assert.equal(w.trial.zones.length, 0)
  assert.equal(a.hp, 680)
  assert.equal(w.events.filter((e) => e.meteor).length, 5)
})

test('defeat and timeout both end a hunt without granting any loot', () => {
  for (const timeout of [true, false]) {
    const { w, a, p, tick } = hunt()
    a.active = true
    if (timeout) w.trial.time = 0.02
    else {
      a.hp = 1
      w.trial.zones.push({ x: a.x, z: a.z, left: 0.02, r: 2, duration: 0.5 })
    }
    tick(2)
    assert.equal(w.trial.result.win, false)
    tick(1100)
    assert.deepEqual(p, profile('hero'))
    assert.equal(w.events.filter((e) => e.type === 'finish').length, 1)
  }
})

test('one touch hunts auto-start, grant a unique tier reward and advance the next run', () => {
  const p = profile('hero')
  p.summit = 4
  p.gear = [14, 14, 14]
  const { a, w, tick } = hunt(true, p)
  assert.equal(w.trial.floor, 5)
  assert.equal(a.auto, true)
  tick(920)
  assert.equal(w.trial.result.win, true)
  assert.equal(w.trial.drop.tier, 3)
  assert.equal(p.bag.length, 1)
  assert.equal(p.bosses, 1)
  assert.equal(p.summit, 5)
  const earned = structuredClone(p)
  finish(w, true)
  tick(300)
  assert.deepEqual(p, earned)
  assert.ok(p.gems > 120 && p.bank.stone === 2 && p.daily.runs[3] === 1)
  w.input(a, { t: 'grow' })
  assert.equal(p.bag.length, 0)
  assert.ok(p.outfit.some(Boolean))
  assert.equal(hunt(false, p).w.trial.floor, 6)
})

test('a forged client payload cannot pick the floor, item, stats or reward', () => {
  const { w, a, p } = hunt()
  for (let t of ['equipAll', 'salvageAll', 'claimAll', 'grow', 'forgeAll', 'drop', 'finish']) {
    w.input(a, { t, i: -1, item: { level: 999, tier: 3 }, floor: 123, ore: 5 })
  }
  assert.equal(w.trial.floor, 1)
  assert.deepEqual(p, profile('hero'))
})
