import { touch } from './economy.js'
import { skillRules } from './combat.js'
import { meteors } from './sovereign.js'

export const corridorMode = 4
export const roomCount = 12
export const weeklyLimit = 3
export const guardians = ['寒星守望者', '暮光裁决者', '永夜司命']
export const prophecies = [
  { name: '霜月', bonus: 'frost', cost: 'dash', mods: { frostSeconds: 4, dashCooldown: 2 } },
  { name: '疾风', bonus: 'dash', cost: 'frost', mods: { dashCooldown: -2, frostSeconds: -2 } },
  { name: '碎星', bonus: 'shatter', cost: 'star', mods: { shatterPct: 0.5, starCooldown: 4 } },
  { name: '星雨', bonus: 'star', cost: 'shatter', mods: { starCooldown: -4, shatterPct: -0.5 } },
  { name: '断罪', bonus: 'finisher', cost: 'dodge', mods: { finisherPct: 1, dodgeCooldown: 2 } },
  {
    name: '轻身',
    bonus: 'dodge',
    cost: 'finisher',
    mods: { dodgeCooldown: -0.75, finisherPct: -0.5 },
  },
]

// Clamp after each choice, so a later penalty always changes the visible value.
export function withProphecy(mods, id) {
  const next = { ...mods }
  for (const [key, value] of Object.entries(prophecies[id].mods))
    next[key] = (next[key] || 0) + value
  const rules = skillRules(next)
  return {
    frostSeconds: rules.frost - 4,
    dashCooldown: rules.dash - 4,
    shatterPct: rules.shatter / 1.8 - 1,
    starCooldown: rules.star - 8,
    finisherPct: rules.finisher - 1,
    dodgeCooldown: rules.dodge - 2,
  }
}

function draw(mods) {
  const current = skillRules(mods)
  // One offer per pair. Don't present a capped bonus or a free upgrade.
  return [0, 2, 4].map((first) => {
    const viable = [first, first + 1].filter((i) => {
      const after = skillRules(withProphecy(mods, i))
      const { bonus, cost } = prophecies[i]
      return current[bonus] !== after[bonus] && current[cost] !== after[cost]
    })
    return viable[Math.floor(Math.random() * viable.length)]
  })
}

export function corridorProgress(p) {
  return p.weekly?.corridor ?? { runs: 0, best: 0 }
}
export function newCorridor() {
  return { cleared: 0, picks: [], offers: null, mods: {}, zones: [], result: null }
}
export function enterCorridor(t, p, now) {
  touch(p, now)
  const progress = corridorProgress(p)
  if (progress.runs >= weeklyLimit) return false
  t.week = p.week
  t.previous = progress.best
  p.weekly.corridor = { ...progress, runs: progress.runs + 1 }
  return true
}

// Use identical stats and no random critical hits for every entrant. Only
// the current run can change skills. No gear or companion stats carry over.
export function corridorStats(t) {
  return { max: 1000, atk: 100, crit: 0, mult: 1, mods: t.mods }
}

export function chooseProphecy(world, msg) {
  const t = world.trial
  if (!t.offers || msg.room !== t.cleared || !t.offers.includes(msg.i)) return
  t.mods = withProphecy(t.mods, msg.i)
  t.picks.push(msg.i)
  t.offers = null
  world.delay = 1.25
}

export function spawnRoom(world, a, nextId) {
  const t = world.trial,
    room = world.wave
  const boss = room % 4 === 0
  t.time = boss ? 40 : 30
  t.next = 2.5
  Object.assign(a, {
    x: 0,
    z: 5,
    yaw: Math.PI,
    wind: 0,
    cd: [0, 0, 0, 0, 0],
    immune: 0,
    form: 0,
    counter: 0,
    step: 0,
    span: 0,
    chain: 0,
    mp: 100,
    hp: corridorStats(t).max,
  })
  // Melee groups, ranged ambushes, mixed packs and a guardian in each wing.
  const pattern = room % 4
  const count = boss ? 1 : pattern === 1 ? 3 : pattern === 2 ? 4 : 5
  world.mobs = Array.from({ length: count }, (_, i) => {
    const mage = pattern === 2 ? i % 2 === 0 : pattern === 3 && i === 2
    const angle = (i * 2 * Math.PI) / count
    const max = boss ? [14900, 20200, 28500][room / 4 - 1] : 1850 + room * 350
    return {
      id: nextId(),
      boss,
      mage,
      name: boss ? guardians[room / 4 - 1] : undefined,
      x: boss ? 0 : Math.sin(angle) * (mage ? 5.7 : 3.2),
      z: boss ? -2 : Math.cos(angle) * 3 - 1.5,
      yaw: 0,
      hp: max,
      max,
      frost: 0,
      wind: 0,
      rest: 1 + i * 0.24,
      tx: 0,
      tz: 0,
      r: boss ? 3.6 : 1.55,
      moving: false,
    }
  })
}

export function corridorDamage(room, m) {
  return m.boss ? 98 + room * 6 : (m.mage ? 48 : 36) + room * 4
}
function finish(world, a, reason) {
  const t = world.trial
  t.offers = null
  t.zones = []
  t.result = {
    win: t.cleared === roomCount,
    score: t.cleared,
    reason,
    record: t.cleared > t.previous,
  }
  a.auto = a.moving = a.held = false
  a.queued = null
  world.events.push({ type: 'finish', id: a.id })
}
export function clearRoom(world, a) {
  const t = world.trial
  t.cleared = world.wave
  const progress = a.p.weekly.corridor
  progress.best = Math.max(progress.best, t.cleared)
  world.events.push({ type: 'checkpoint', id: a.id })
  t.zones = []
  a.moving = false
  a.queued = null
  if (t.cleared === roomCount) return finish(world, a, '通关')
  if (t.cleared % 2 === 0) {
    a.dx = a.dz = 0
    a.held = false
    t.offers = draw(t.mods)
  } else world.delay = 1.25
}
export function tickCorridor(world, a, dt, now) {
  const t = world.trial
  touch(a.p, now)
  if (t.week !== a.p.week) return finish(world, a, '本周已结束')
  if (t.offers) return
  if (world.delay) {
    world.delay = Math.max(0, world.delay - dt)
    if (!world.delay) {
      world.wave++
      world.spawn()
    }
    return
  }
  if (!a.active) return
  if (world.wave % 4 === 0) meteors(world, a, dt, 82 + world.wave * 6)
  else t.time = Math.max(0, t.time - dt)
  if (a.dead || !t.time) return finish(world, a, a.dead ? '角色倒下' : '时间耗尽')
  return true
}
export function fallen(world, a) {
  finish(world, a, '角色倒下')
}
