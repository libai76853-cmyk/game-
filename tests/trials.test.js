import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World, profile } from '../src/world.js'
import { actor } from '../src/knight.js'
import { span } from '../src/motion.js'
import { Vector3 } from 'three'

function start(mode) {
  const w = new World(mode),
    a = w.add(1, profile('Tester'))
  function tick(seconds) {
    for (let j = 0; j < Math.round(seconds * 20); j++) w.tick(0.05, j * 0.05)
  }
  return { w, a, tick }
}
test('crystals require movement, refill dodge and only pay once', () => {
  const { w, a, tick } = start(1)
  tick(20)
  assert.equal(w.trial.time, 30)
  assert.equal(w.mobs.length, 0)
  w.input(a, { t: 'auto' })
  assert.equal(a.active, false)
  w.input(a, { t: 'move', x: 1, z: 0 })
  w.input(a, { t: 'move', x: 0, z: 0 })
  for (const g of w.trial.gems) {
    a.x = g.x
    a.z = g.z
    a.cd[4] = 2
    tick(0.05)
    assert.equal(a.cd[4], 0)
  }
  assert.equal(w.trial.found, 8)
  assert.equal(w.trial.result.stars, 3)
  assert.equal(a.p.ore, 21)
  const saved = { ...a.p }
  tick(40)
  assert.deepEqual(a.p, saved)
})
test('timed trap penalty, immunity and timeout', () => {
  const { w, a, tick } = start(1)
  a.active = true
  w.trial.traps = [{ x: a.x, z: a.z, age: 0.74 }]
  a.immune = 0.2
  tick(0.1)
  assert.ok(w.trial.time > 29)
  tick(0.2)
  assert.ok(w.trial.time < 27 && w.trial.time > 26)
  tick(31)
  assert.equal(w.trial.result.win, false)
  assert.equal(a.p.gems, 120)
})
test('an undefended core falls, a defended core clears exactly three waves', () => {
  const { w, a, tick } = start(2)
  tick(18)
  assert.equal(w.trial.core, 100)
  a.active = true
  tick(22)
  assert.equal(w.trial.core, 0)
  assert.equal(w.trial.result.win, false)
  const other = start(2)
  other.a.p.gear = [12, 4, 2]
  other.w.input(other.a, { t: 'auto' })
  other.tick(60)
  assert.equal(other.w.wave, 3)
  assert.equal(other.w.trial.result.win, true)
  assert.equal(other.a.p.guard, other.w.trial.core)
  assert.equal(other.a.p.best, 0)
})
test('timed dodge grants one counter and refreshes dash', () => {
  const { w, a, tick } = start(0)
  a.cd[1] = 3
  Object.assign(w.mobs[0], { tx: a.x, tz: a.z, wind: 0.24 })
  w.input(a, { t: 'skill', i: 4 })
  assert.equal(a.counter, 2.5)
  assert.equal(a.cd[1], 0)
  tick(0.3)
  assert.equal(a.hp, 680)
  w.input(a, { t: 'skill', i: 1 })
  tick(0.2)
  assert.equal(a.counter, 0)
})
test('different combo strokes and foot poses, independent cloth, finite transforms', () => {
  const a = actor('hero'),
    other = actor('hero')
  assert.notEqual(a.bones.cloth.geometry, other.bones.cloth.geometry)
  const tips = []
  for (let step = 1; step <= 4; step++) {
    a.animate(
      0.1,
      {},
      1 / 60,
      { i: 0, step, age: span(0, false) * 0.31, duration: span(0, false) },
      0,
    )
    tips.push(a.bones.blade.localToWorld(new Vector3(0, 0, 1.85)))
  }
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < i; j++) assert.ok(tips[i].distanceTo(tips[j]) > 0.3)
  for (let i = 0; i < 14; i++) a.animate(0.3, { moving: true }, 1 / 60, null)
  assert.notEqual(a.bones['shin-1'].rotation.x, a.bones['shin1'].rotation.x)
  for (let kind of ['hero', 'mage', 'mob', 'hound', 'boss']) {
    const rig = actor(kind)
    for (let j = 0; j < 30; j++) {
      rig.animate(j / 60, { moving: true, form: kind === 'hero' }, 1 / 60, {
        i: 1,
        age: j / 60,
        duration: 0.5,
      })
      rig.root.updateMatrixWorld(true)
      rig.root.traverse((n) => assert.ok(n.matrixWorld.elements.every(Number.isFinite)))
    }
    rig.dispose()
  }
})
