import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World, profile, stats } from '../src/world.js'
import { corridorProgress, corridorMode, prophecies, withProphecy } from '../src/corridor.js'
import { skillRules } from '../src/combat.js'
import { inMeteor } from '../src/sovereign.js'
import { dayOf, weekOf } from '../src/economy.js'

// Sunday 20:59 UTC is one minute before the Beijing Monday reset.
const sunday = Date.parse('2026-12-13T20:59:00Z') / 1000
const launch = (p = profile('行者'), now = sunday, auto = true) => {
  const w = new World(corridorMode)
  const a = w.add(1, p, auto, now)
  return { w, a, t: w.trial, p }
}
function advance(w, n = 1, now = sunday) {
  for (let step = 0; step < n; step++) w.tick(0.05, now)
}
function clear(w) {
  if (w.delay) advance(w, 25)
  w.mobs.forEach((m) => (m.hp = 0))
  advance(w)
}
test('entrants use the same attack, health and skill modifiers, with cosmetics preserved', () => {
  const veteran = profile('old')
  Object.assign(veteran, { level: 100, wing: 45, gear: Array(6).fill(95), sigil: Array(6).fill(1) })
  assert.equal(stats(veteran).mods.dodgeCooldown, -0.5)
  const high = launch(veteran),
    low = launch()
  assert.deepEqual(high.w.attributes(veteran), low.w.attributes(low.p))
  assert.equal(high.a.hp, 1000)
  assert.equal(high.w.snapshot().players[0].look.wing, 5)
  for (const { w, a, p } of [high, low]) {
    w.input(a, { t: 'skill', i: 4 })
    assert.equal(a.cd[4], 2)
    const before = structuredClone(p)
    for (const t of [
      'forgeAll',
      'grow',
      'equipAll',
      'sweep',
      'claimAll',
      'buy',
      'inscribe',
      'chapter',
      'gift',
    ])
      w.input(a, { t, i: 0 }, sunday)
    assert.deepEqual(p, before)
  }
  assert.equal(new World().add(1, veteran).hp, stats(veteran).max)
})
test('weekly attempts and personal best survive travel, block a fourth entry and reset on Monday', () => {
  const { w, p, t } = launch()
  clear(w)
  clear(w)
  assert.equal(t.offers.length, 3)
  assert.deepEqual(corridorProgress(p), { runs: 1, best: 2 })
  const saved = JSON.parse(JSON.stringify(p))
  clear(launch(saved).w)
  launch(saved)
  assert.equal(launch(saved).a, undefined)
  assert.deepEqual(corridorProgress(saved), { runs: 3, best: 2 })
  assert.ok(weekOf(dayOf(sunday)) < weekOf(dayOf(sunday + 60)))
  advance(w, 1, sunday + 60)
  assert.equal(t.result.reason, '本周已结束')
  assert.deepEqual(corridorProgress(p), { runs: 0, best: 0 })
  assert.ok(launch(saved, sunday + 60).a)
  assert.deepEqual(corridorProgress(saved), { runs: 1, best: 0 })
})
test('only a valid choice advances a paused room and the skill changes expire on leaving', () => {
  const { w, a, t, p } = launch()
  clear(w)
  clear(w)
  const offered = [...t.offers]
  const before = structuredClone(t)
  advance(w, 2000)
  for (const msg of [
    { t: 'skill', i: 4 },
    { t: 'auto' },
    { t: 'move', x: 1, z: 0 },
    ...[-1, 6, null, '1', offered[0] ^ 1].map((i) => ({ t: 'prophecy', room: 2, i })),
    { t: 'prophecy', room: 4, i: offered[0] },
  ])
    w.input(a, msg)
  assert.deepEqual(t, before)
  const choice = { t: 'prophecy', room: 2, i: offered[0] }
  w.input(a, choice)
  w.input(a, choice)
  assert.deepEqual(t.picks, [choice.i])
  assert.deepEqual(skillRules(w.attributes(p).mods), skillRules(prophecies[choice.i].mods))
  assert.deepEqual(stats(p).mods, {})
  advance(w, 25)
  assert.equal(w.wave, 3)
  assert.equal(a.hp, 1000)
  assert.equal(a.mp, 100)
  clear(w)
  clear(w)
  w.input(a, choice)
  assert.equal(t.picks.length, 1)
  assert.equal(t.offers.length, 3)
})
test('five choices, three distinct guardians and twelve rooms yield a record without loot or income', () => {
  const { w, a, t, p } = launch()
  const before = structuredClone(p)
  const guardians = []
  for (let room = 1; room <= 12; room++) {
    if (w.delay) advance(w, 25)
    if (w.mobs[0].boss) guardians.push(w.mobs[0].name)
    // Resolve through real combat, including the kill and its settlement path.
    for (const m of w.mobs) {
      m.hp = 1
      m.x = a.x
      m.z = a.z
    }
    advance(w)
    assert.equal(t.cleared, room)
    if (room % 2 === 0 && room < 12) {
      assert.equal(new Set(t.offers).size, 3)
      for (const i of t.offers) {
        const { bonus, cost } = prophecies[i]
        const old = skillRules(t.mods),
          next = skillRules(withProphecy(t.mods, i))
        assert.notEqual(old[bonus], next[bonus])
        assert.notEqual(old[cost], next[cost])
      }
      w.input(a, { t: 'prophecy', i: t.offers[(room / 2) % 3], room })
    }
  }
  assert.equal(new Set(guardians).size, 3)
  assert.equal(t.picks.length, 5)
  assert.equal(t.result.win, true)
  assert.equal(t.offers, null)
  assert.equal(t.result.score, 12)
  advance(w, 200)
  assert.equal(w.events.filter((e) => e.type === 'finish').length, 1)
  assert.equal(w.events.filter((e) => e.type === 'loot').length, 0)
  before.weekly.corridor.best = 12
  assert.deepEqual(p, before)
})
test('manual entrance waits for input, and the time limit and lethal hits both end the trial', () => {
  for (const timeout of [true, false]) {
    const { w, a, t } = launch(profile('hero'), sunday, false)
    advance(w, 1000)
    assert.equal(t.time, 30)
    w.input(a, { t: 'move', x: 0, z: 0.2 })
    if (timeout) t.time = 0.02
    else {
      a.hp = 1
      Object.assign(w.mobs[0], { wind: 0.02, tx: a.x, tz: a.z })
    }
    advance(w, 50)
    assert.equal(t.result.reason, timeout ? '时间耗尽' : '角色倒下')
    assert.equal(t.result.score, 0)
  }
})
test('all three skill sets apply outside the corridor and six-piece Bulwark still needs a timed dodge', () => {
  for (const [id, expected] of [
    [0, { finisherPct: 0.3 }],
    [1, { dodgeCooldown: -0.5 }],
    [2, { shatterPct: 0.35 }],
  ]) {
    const w = new World(3),
      p = profile('A')
    p.sigil = Array(6).fill(id)
    const a = w.add(1, p, true),
      m = w.mobs[0]
    assert.deepEqual(w.attributes(p).mods, expected)
    w.input(a, { t: 'skill', i: 4 })
    assert.equal(a.counter, 0)
    assert.equal(a.cd[4], id === 1 ? 1.5 : 2)
    w.input(a, { t: 'skill', i: 4 })
    assert.equal(w.events.filter((e) => e.type === 'cast').length, 1)
    a.cd[4] = 0
    const zone = { x: a.x, z: a.z, r: 2, left: 0.25 }
    w.trial.zones = [zone]
    assert.ok(inMeteor(zone, a))
    w.input(a, { t: 'skill', i: 4 })
    assert.ok(a.counter > 0)
  }
})

test('actual fourth stroke and shatter apply the equipment multiplier outside and only prophecies inside', () => {
  for (const [set, cast, mod] of [
    [0, 0, 1.3],
    [2, 2, 1.35],
  ]) {
    for (const mode of [3, 4]) {
      const w = new World(mode),
        p = profile('sim')
      p.sigil.fill(set)
      const a = w.add(1, p, true, sunday)
      const m = w.mobs[0]
      m.x = a.x
      m.z = a.z
      m.frost = 3
      if (cast === 0) a.step = 3
      const s = w.attributes(p)
      w.cast(a, cast, m, sunday)
      const hit = w.events.find((e) => e.type === 'hit' && e.id === m.id)
      const base = cast === 0 ? 0.94 + 16 * 0.085 : 4.3 * 1.8
      const expected = s.atk * base * (mode === 4 ? 1 : mod) * (hit.crit ? s.mult : 1) * 1.01
      assert.equal(hit.dmg, Math.round(expected))
    }
  }
})
