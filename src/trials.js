import { corridorMode, newCorridor } from './corridor.js'
import { huntTime } from './sovereign.js'
import { trialReward } from './progression.js'
export const modes = [
  {
    name: '蚀月圣坛',
    tag: '无尽讨伐',
    goal: '击败魔军，每三波迎战领主',
    prize: '经验 · 金币 · 装备',
  },
  {
    name: '翡翠林海',
    tag: '限时寻晶',
    goal: '30 秒内收集 8 颗灵晶，避开紫色陷阱',
    prize: '驭印 · 锻晶 · 星钻',
  },
  {
    name: '熔火要塞',
    tag: '核心防守',
    goal: '拦下三波入侵者，守住中央圣核',
    prize: '灵魄 · 锻晶 · 星钻',
  },
  {
    name: '陨星王座',
    tag: '首领爬塔',
    goal: '45 秒内击败陨星君王，闪避陨石',
    prize: '光羽 · 史诗以上装备',
  },
  {
    name: '神谕回廊',
    tag: '周常试炼',
    goal: '十二间试炼，每两间选择一条预言',
    prize: '公平属性 · 仅记成绩',
  },
]
export const validMode = (i) => Number.isInteger(i) && i >= 0 && i < modes.length
export function startTrial(mode) {
  if (!mode) return null
  if (mode === corridorMode) return newCorridor()
  if (mode === 3) return { floor: 0, time: huntTime, next: 1.8, zones: [], result: null }
  if (mode === 1) {
    const gems = []
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.random() * 0.32,
        r = i % 2 ? 10.1 : 5.35
      gems.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, found: false })
    }
    return { gems, time: 30, found: 0, elapsed: 0, traps: [], result: null }
  }
  return { core: 100, result: null }
}
export function finish(world, win) {
  const a = world.players.values().next().value
  const trial = world.trial,
    p = a.p,
    race = world.mode === 1
  if (trial.result) return
  const hunt = world.mode === 3
  const score = race || hunt ? +((hunt ? huntTime : 30) - trial.time).toFixed(2) : trial.core
  let stars = 0
  if (win) {
    if (hunt) stars = score <= 15 ? 3 : score <= 30 ? 2 : 1
    else if (race) stars = score <= 14 ? 3 : score <= 21 ? 2 : 1
    else stars = score >= 85 ? 3 : score >= 52 ? 2 : 1
  }
  const record = !hunt && win && (race ? !p.race || p.race > score : !p.guard || p.guard < score)
  if (record) p[race ? 'race' : 'guard'] = score
  if (hunt) {
    trial.zones = []
    if (win) p.summit = trial.floor
  }
  // 通关奖励和每日次数由 progression.js 的 trialReward 结算。text 是给结算界面显示的一行字。
  const { ore, gems, text } = trialReward(p, world.mode, win, stars, trial.floor)
  trial.result = { win, stars, record, score, ore, gems, text }
  a.held = false
  a.moving = false
  a.auto = false
  a.queued = null
  world.events.push({ type: 'finish', id: a.id })
}
// A run starts on the first movement, giving time to read the route.
export function gather(world, a, dt, move) {
  const t = world.trial
  a.moving = !!(a.dx || a.dz)
  if (a.moving) {
    a.yaw = Math.atan2(a.dx, a.dz)
    move(a, a.dx, a.dz, 6.3 * dt)
  }
  a.cd[4] = Math.max(0, a.cd[4] - dt)
  a.immune = Math.max(0, a.immune - dt)
  if (!a.active) return
  t.time = Math.max(0, t.time - dt)
  t.elapsed += dt
  if (!t.time) {
    finish(world, false)
    return
  }
  // Static hazards sweep through the lanes, while telegraphed fields follow the player's path.
  if (!t.traps.length || t.traps.at(-1).age > 0.95) {
    const theta = t.elapsed * 2
    t.traps.push(
      { x: Math.sin(theta) * 7, z: Math.cos(theta) * 7, age: 0 },
      { x: a.x + a.dx * 4.3, z: a.z + a.dz * 4.3, age: 0 },
    )
  }
  for (const trap of t.traps) {
    trap.age += dt
    if (trap.age < 0.72 || trap.spent || a.immune) continue
    if (Math.hypot(a.x - trap.x, a.z - trap.z) < 1.58) {
      trap.spent = true
      t.time = Math.max(0, t.time - 3)
      world.events.push({ type: 'penalty', id: a.id })
    }
  }
  t.traps = t.traps.filter((f) => !f.spent && f.age < 3)
  if (!t.time) {
    finish(world, false)
    return
  }
  for (const g of t.gems) {
    if (!g.found && Math.hypot(a.x - g.x, a.z - g.z) < 1.36) {
      g.found = true
      t.found++
      a.cd[4] = 0
      world.events.push({ type: 'pickup', id: a.id, x: g.x, z: g.z })
    }
  }
  if (t.found === 8) finish(world, true)
}
export function besiege(world, dt) {
  const t = world.trial
  for (const m of world.mobs) {
    m.moving = false
    m.frost = Math.max(0, m.frost - dt)
    m.rest = Math.max(0, m.rest - dt)
    const d = Math.hypot(m.x, m.z)
    if (d > 1.9) {
      const speed = (m.boss ? 1.33 : m.runner ? 2.26 : 1.49) * (m.frost ? 0.4 : 1)
      m.moving = true
      m.x -= (m.x / d) * speed * dt
      m.z -= (m.z / d) * speed * dt
    } else if (m.wind > 0) {
      m.wind = Math.max(0, m.wind - dt)
      if (!m.wind) {
        t.core = Math.max(0, t.core - (m.boss ? 24 : m.runner ? 8 : 12))
        world.events.push({ type: 'burst', x: 0, z: 0, r: 2.25 })
        m.rest = 1.35
        if (!t.core) {
          finish(world, false)
          break
        }
      }
    } else if (!m.rest) m.wind = 0.96
  }
}
