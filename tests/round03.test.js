import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { World, profile, stats } from '../src/world.js'
import { altarBudget, altarDamage, skillRules } from '../src/combat.js'
import { blessing } from '../src/blessing.js'
import { look } from '../src/companions.js'
import { profileStream } from '../src/sync.js'
import { actor } from '../src/knight.js'
import { entourage } from '../src/entourage.js'

test('a high altar record no longer traps an under-equipped returning player', () => {
  const p = profile('visitor')
  p.level = 90
  p.best = 90000
  const w = new World(),
    a = w.add(1, p)
  const regular = w.mobs[0]
  assert.equal(altarBudget([a], 90000), altarBudget([a], 12))
  assert.ok(altarDamage(a, regular) < a.hp * 0.07)
  w.input(a, { t: 'auto' })
  let deaths = 0
  for (let tick = 0; tick < 12000; tick++) {
    w.tick(0.05, tick * 0.05)
    if (a.dead) deaths++
    w.events.length = 0
  }
  assert.equal(deaths, 0)
  assert.ok(p.best > 90000)
  assert.ok(p.kills > 130)
  assert.ok(p.bosses > 10)
})
test('inactive spectators do not inflate the next wave and leaving preserves damage dealt', () => {
  const w = new World()
  const high = profile('high')
  high.level = 92
  high.gear.fill(78)
  const strong = w.add(1, high),
    small = w.add(2, profile('low'))
  strong.active = small.active = true
  const budget = altarBudget([...w.players.values()], 50)
  w.add(3, profile('spectator'))
  assert.equal(altarBudget([...w.players.values()], 50), budget)
  w.wave = 54
  w.spawn()
  const m = w.mobs[0]
  const max = m.max
  m.hp = Math.floor(m.max * 0.36)
  w.remove(1)
  assert.ok(m.max < max / 10)
  assert.ok(Math.abs(m.hp / m.max - 0.36) < 0.001)
  assert.ok(m.hp > 0)
})
test('skill modifier values are bounded; skill messages cannot change combat parameters', () => {
  assert.equal(skillRules().frost, 4)
  assert.equal(skillRules({ frostSeconds: 1 }).frost, 5)
  assert.equal(skillRules({ shatterPct: 0.5 }).shatter, 2.7)
  assert.equal(skillRules({ dodgeCooldown: -10 }).dodge, 1.25)
  assert.equal(skillRules({ starCooldown: NaN }).star, 8)
  const w = new World(),
    a = w.add(1, profile('A'))
  w.input(a, { t: 'skill', i: 1, mods: { frostSeconds: 4, dashCooldown: -2 } })
  w.tick(0.05, 1)
  assert.equal(a.cd[1], 4)
  assert.ok(w.mobs[0].frost <= 4 && w.mobs[0].frost > 3)
})
test('HUD reflects extended blessing, dusk and post-dusk income', () => {
  const p = profile('A')
  assert.equal(blessing(p).text, '神佑 20:00')
  p.daily.extra = 600
  p.daily.bless = 1799.6
  assert.equal(blessing(p).text, '神佑 0:01')
  p.daily.bless = 1800
  p.daily.dusk = 10
  assert.equal(blessing(p).text, '余晖 119:50')
  p.daily.dusk = 7200
  assert.equal(blessing(p).state, 'spent')
})
test('profiles are stream-local and nested changes are sent even with the same object', () => {
  const p = profile('A'),
    changed = profileStream()
  assert.equal(changed(p), p)
  p.last = 999
  assert.equal(changed(p), undefined)
  p.bag.push({ slot: 1, level: 1, tier: 1 })
  assert.equal(changed(p), p)
  p.bag[0].lock = true
  assert.equal(changed(p), p)
  assert.equal(profileStream()(p), p)
})
test('all pet and mount shapes, wings and riding pose switch without leaking scene nodes', () => {
  const w = new World()
  const p = profile('A')
  Object.assign(p, { level: 90, days: 7, summit: 180, wing: 95, mount: 90, pet: 5 })
  p.wins[2] = 20
  w.add(1, p)
  const remote = w.snapshot().players[0]
  assert.deepEqual(remote.look, { pet: 5, mount: 9, wing: 10 })
  const scene = new Scene(),
    hero = actor('hero')
  scene.add(hero.root)
  const rig = entourage(scene, hero)
  const initial = hero.bones.chest.children.length
  for (let i = 1; i <= 10; i++) {
    p.pet = i % 6
    p.mount = p.wing = i * 10
    const state = { moving: true, look: look(p) }
    rig.sync(state.look, 1)
    assert.equal(scene.children.length, 3)
    assert.equal(hero.bones.blade.visible, false)
    for (let frame = 0; frame < 4; frame++) {
      hero.animate(frame * 0.05, state, 0.05, null)
      rig.move(frame * 0.05, 0.05, state, null)
      scene.updateMatrixWorld(true)
      scene.traverse((n) => assert.ok(n.matrixWorld.elements.every(Number.isFinite)))
    }
    rig.sync(state.look, 0)
    assert.equal(scene.children.length, 2)
    assert.equal(hero.bones.blade.visible, true)
  }
  rig.dispose()
  assert.equal(scene.children.length, 1)
  assert.equal(hero.bones.chest.children.length, initial)
  hero.dispose()
})
