import {
  corridorMode,
  enterCorridor,
  spawnRoom,
  corridorStats,
  corridorDamage,
  clearRoom,
  tickCorridor,
  fallen,
  chooseProphecy,
} from './corridor.js'
import { look } from './companions.js'
import { altarBudget, altarDamage, cooldowns, skillRules } from './combat.js'
import { stats, transact, bulkActions, settle } from './progression.js'
import { ensureGear } from './equipment.js'
import { summon, inMeteor, hurt, meteors } from './sovereign.js'
import { startTrial, gather, besiege, finish } from './trials.js'
// Deterministic clock in seconds. Only input intents cross the trust boundary.
export const realms = ['晨星圣域', '月影王座', '暮光之城']
export const calls = ['集火领主！', '注意躲避红圈！', '一起释放神临！', '干得漂亮！']
export const skills = ['连斩', '霜刃突袭', '星陨', '神临', '闪避']
export { cooldowns }
export * from './progression.js'
export { slots } from './equipment.js'
export const cap = 12
export const radius = 13.5
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function move(a, x, z, d) {
  a.x += x * d
  a.z += z * d
  const scale = radius / Math.hypot(a.x, a.z)
  if (scale < 1) {
    a.x *= scale
    a.z *= scale
  }
}
function towards(a, b, d) {
  const l = distance(a, b)
  if (l < 0.001) return
  a.yaw = Math.atan2(b.x - a.x, b.z - a.z)
  move(a, (b.x - a.x) / l, (b.z - a.z) / l, Math.min(d, l))
}
function nearest(a, all) {
  let best,
    dist = Infinity
  for (let b of all)
    if (b.hp > 0 && distance(a, b) < dist) {
      best = b
      dist = distance(a, b)
    }
  return best
}
function reduce(a, keys, dt) {
  for (const k of keys) a[k] = Math.max(0, a[k] - dt)
}
let serial = 0
export class World {
  constructor(mode = 0) {
    this.mode = mode
    this.trial = startTrial(mode)
    this.players = new Map()
    this.mobs = []
    this.wave = 0
    this.events = []
    this.delay = 0
  }
  attributes(p) {
    return this.mode === corridorMode ? corridorStats(this.trial) : stats(p)
  }
  add(id, p, auto = false, now = p.last) {
    if (this.players.size >= (this.mode ? 1 : cap) || this.players.has(id)) return
    ensureGear(p)
    if (this.mode === corridorMode && !enterCorridor(this.trial, p, now)) return
    const engage = (this.mode === 3 || this.mode === corridorMode) && auto === true
    const a = {
      id,
      p,
      x: (this.players.size % 5) * 1.7,
      z: this.mode === 2 ? 3.8 : 7,
      yaw: Math.PI,
      dx: 0,
      dz: 0,
      auto: engage,
      held: false,
      active: engage,
      hp: this.attributes(p).max,
      mp: 100,
      cd: [0, 0, 0, 0, 0],
      form: 0,
      immune: 0,
      counter: 0,
      dead: 0,
      signal: 0,
      chain: 0,
      span: 0,
      step: 0,
      wind: 0,
      queued: null,
      moving: false,
    }
    this.players.set(id, a)
    if (!this.wave) {
      this.wave = this.mode ? 1 : Math.max(1, p.best - 2)
      this.spawn()
    }
    return a
  }
  spawn() {
    if (this.mode === corridorMode)
      return spawnRoom(this, this.players.values().next().value, () => ++serial)
    if (this.mode === 1) return
    if (this.mode === 3) {
      const a = this.players.values().next().value
      this.mobs = [summon(this.trial, a.p, ++serial)]
      return
    }
    if (this.mode === 2) {
      const p = this.players.values().next().value.p
      const count = this.wave + 2
      this.mobs = Array.from({ length: count }, (_, j) => {
        const yaw = (j * 2 * Math.PI) / count + this.wave * 0.9
        const boss = this.wave === 3 && j === 0,
          runner = !boss && j % 2 === 1
        const max = Math.round((boss ? 1380 : runner ? 146 : 232) * (1 + 0.054 * (p.level - 1)))
        return {
          id: ++serial,
          x: -Math.sin(yaw) * 12,
          z: -Math.cos(yaw) * 12,
          yaw,
          hp: max,
          max,
          boss,
          runner,
          frost: 0,
          wind: 0,
          rest: 0,
          tx: 0,
          tz: 0,
          r: 2.25,
          moving: false,
        }
      })
      return
    }
    const boss = this.wave % 3 === 0,
      n = boss ? 1 : 3 + (this.wave % 3)
    this.mobs = []
    this.budget = altarBudget([...this.players.values()], this.wave)
    for (let i = 0; i < n; i++) {
      const x = i % 2 ? (i + 1) * 1.65 : -i * 1.65
      const max = Math.round((boss ? 95 : 14) * this.budget)
      this.mobs.push({
        id: ++serial,
        x,
        z: boss ? -1 : 1 - Math.abs(x) * 0.75,
        yaw: 0,
        hp: max,
        max,
        boss,
        mage: !boss && i === 2,
        frost: 0,
        wind: 0,
        rest: 1 + i * 0.2,
        tx: 0,
        tz: 0,
        r: boss ? 3.6 : 1.55,
        moving: false,
      })
    }
  }
  remove(id) {
    this.players.delete(id)
    if (!this.mode && this.players.size) this.limitRemainingWave()
  }
  limitRemainingWave() {
    // A stronger teammate leaving must not strand the remaining players. New
    // arrivals never heal enemies or increase difficulty halfway through a wave.
    const budget = altarBudget([...this.players.values()], this.wave)
    if (budget >= this.budget) return
    for (const m of this.mobs) {
      const max = Math.max(1, Math.round((m.max * budget) / this.budget))
      m.hp = Math.ceil((m.hp * max) / m.max)
      m.max = max
    }
    this.budget = budget
  }
  input(a, msg, now) {
    if (!a || !msg) return
    if (this.mode === corridorMode) {
      if (this.trial.result) return
      if (this.trial.offers) {
        if (msg.t === 'prophecy') chooseProphecy(this, msg)
        return
      }
      if (!['auto', 'skill', 'move', 'release'].includes(msg.t)) return
      if (this.delay && msg.t === 'skill') return
    }
    // Result screens may manage loot, but cannot restart combat or pay out twice.
    if (bulkActions.includes(msg.t)) return this.manage(a, msg, now)
    if (this.trial?.result) return
    if (this.mode === 1 && msg.t !== 'move' && !(msg.t === 'skill' && msg.i === 4)) return
    const wasActive = a.active
    const i = msg.i
    if (msg.t === 'signal' && Number.isInteger(i) && calls[i] && !a.signal) {
      a.signal = 3
      this.events.push({ type: 'signal', id: a.id, name: a.p.name, i })
    } else if (msg.t === 'move' && Number.isFinite(msg.x) && Number.isFinite(msg.z)) {
      const l = Math.max(1, Math.hypot(msg.x, msg.z))
      a.dx = msg.x / l
      a.dz = msg.z / l
      if (a.dx || a.dz) {
        a.active = true
        a.auto = false
        if (a.queued === 0) a.queued = null
      }
    } else if (msg.t === 'auto') {
      a.auto = !a.auto
      if (a.auto) a.dx = a.dz = 0
      a.active = true
      a.queued = null
    } else if (msg.t === 'release') {
      a.held = false
    } else if (msg.t === 'skill' && Number.isInteger(i) && i >= 0 && i <= 4 && !a.dead) {
      a.active = true
      if (i === 0) a.held = !!msg.hold
      if (i === 4 && !a.cd[4]) {
        const moving = a.dx || a.dz
        if (
          this.trial?.zones?.some((zone) => zone.left <= 0.32 && inMeteor(zone, a)) ||
          this.mobs.some(
            (m) => m.wind > 0 && m.wind <= 0.32 && Math.hypot(m.tx - a.x, m.tz - a.z) <= m.r,
          )
        ) {
          a.counter = 2.5
          a.cd[1] = 0
          this.events.push({ type: 'perfect', id: a.id })
        }
        move(a, moving ? a.dx : -Math.sin(a.yaw), moving ? a.dz : -Math.cos(a.yaw), 3.8)
        a.immune = 0.48
        a.cd[4] = skillRules(this.attributes(a.p).mods).dodge
        a.queued = null
        this.events.push({ type: 'cast', id: a.id, i, x: a.x, z: a.z })
      } else if (i < 4 && a.cd[i] < 0.3 && (i !== 3 || a.mp >= 100)) {
        if (i || a.queued === null) a.queued = i
      }
    } else if (this.mode !== corridorMode) return this.manage(a, msg, now)
    if (!this.mode && a.active && !wasActive) this.limitRemainingWave()
  }
  manage(a, msg, now) {
    const old = stats(a.p).max
    const message = transact(a.p, msg.t, msg.i, now)
    if (!a.dead) {
      const max = stats(a.p).max
      a.hp = Math.max(1, Math.min(max, a.hp + max - old))
    }
    return message
  }
  cast(a, i, m, now) {
    if (i === 3) {
      a.mp = 0
      a.form = 12
      a.immune = 1
    }
    if (i === 1) towards(a, m, Math.max(0, distance(a, m) - 1))
    else towards(a, m, 0)
    const s = this.attributes(a.p)
    const rules = skillRules(s.mods)
    a.queued = null
    a.step = i === 0 ? (a.step % 4) + 1 : 0
    a.cd[i] =
      i === 1 ? rules.dash : i === 2 ? rules.star : cooldowns[i] * (i === 0 && a.form ? 0.68 : 1)
    a.wind = i === 0 ? 0.22 : 0.35
    const x = i === 2 ? m.x : a.x,
      z = i === 2 ? m.z : a.z
    this.events.push({ type: 'cast', id: a.id, i, x, z, yaw: a.yaw, step: a.step })
    const area = [a.step === 4 ? 4.2 : 2.85, 4.5, 5.2, 10][i]
    for (const b of this.mobs) {
      if (b.hp <= 0 || distance({ x, z }, b) > area) continue
      a.chain++
      a.span = 2
      if (!a.form) a.mp = Math.min(100, a.mp + 7)
      const crit = Math.random() < s.crit
      // Frost belongs to the target. A teammate can detonate it too.
      const shatter = i === 2 && b.frost > 0
      if (i === 1) b.frost = rules.frost
      if (shatter) {
        b.frost = 0
        b.wind = 0
        b.rest = 2.2
      }
      const dmg = Math.round(
        s.atk *
          (a.counter ? 1.8 : 1) *
          (shatter ? rules.shatter : 1) *
          (i === 0 && a.step === 4 ? rules.finisher : 1) *
          [0.94 + a.step ** 2 * 0.085, 2.9, 4.3, 3.5][i] *
          (crit ? s.mult : 1) *
          (a.form ? 1.85 : 1) *
          (1 + Math.min(0.5, a.chain * 0.01)),
      )
      b.hp -= dmg
      this.events.push({ type: 'hit', id: b.id, dmg, crit, shatter, x: b.x, z: b.z })
      if (b.hp <= 0) this.reward(b, now)
      else if (!b.boss && (a.step === 4 || shatter)) {
        const d = distance(a, b) || 1
        move(b, (b.x - a.x) / d, (b.z - a.z) / d, 1.35)
      }
    }
    a.counter = 0
  }
  reward(b, now) {
    if (this.mode === corridorMode) return
    for (const a of this.players.values()) {
      if (!a.active) continue
      const p = a.p
      // 金币、经验、锻晶、升级、掉落都由 progression.js 的 settle 结算，这里只管回血和事件。
      const { gold, xp, ore, level, drop } = settle(a, b, this, now)
      if (!a.dead) {
        const max = stats(p).max
        a.hp = level ? max : Math.min(max, a.hp + Math.round(0.06 * max))
      }
      if (b.sovereign) this.trial.drop = drop.item
      this.events.push({
        type: 'loot',
        id: a.id,
        gold,
        xp,
        ore,
        level,
        boss: b.boss,
        drop,
        x: b.x,
        z: b.z,
      })
    }
  }
  tick(dt, now) {
    const all = [...this.players.values()]
    if (!all.length || this.trial?.result) return
    if (this.mode === corridorMode && !tickCorridor(this, all[0], dt, now)) return
    if (this.mode === 3 && all[0].active) {
      meteors(this, all[0], dt)
      if (!this.trial.time || all[0].dead) return finish(this, false)
    }
    if (this.mode === 1) return gather(this, all[0], dt, move)
    if (this.delay) {
      this.delay = Math.max(0, this.delay - dt)
      if (!this.delay) {
        this.wave++
        this.spawn()
      }
    }
    for (const a of all) {
      a.moving = false
      reduce(a, ['immune', 'counter', 'form', 'span', 'wind', 'signal'], dt)
      reduce(a.cd, [0, 1, 2, 3, 4], dt)
      if (!a.span) {
        a.chain = 0
        a.step = 0
      }
      if (a.dead) {
        a.dead = Math.max(0, a.dead - dt)
        if (!a.dead) {
          a.hp = stats(a.p).max
          a.x = 0
          a.z = 7
          a.immune = 3
        }
        continue
      }
      if (a.dx || a.dz) {
        a.moving = true
        move(a, a.dx, a.dz, dt * 6.3)
        if (!a.wind) a.yaw = Math.atan2(a.dx, a.dz)
      }
      const m = nearest(a, this.mobs)
      if (!m || a.wind) continue
      let i = a.queued
      if (i === null && a.auto) i = a.mp >= 100 && !a.cd[3] ? 3 : !a.cd[1] ? 1 : !a.cd[2] ? 2 : 0
      if (i === null && a.held) i = 0
      if (i === null || a.cd[i]) continue
      if (distance(a, m) > [2.6, 10, 14, 9][i]) {
        if (!a.moving) {
          towards(a, m, 6.8 * dt)
          a.moving = true
        }
      } else this.cast(a, i, m, now)
    }
    this.mobs = this.mobs.filter((m) => m.hp > 0)
    if (!this.mobs.length && !this.delay) {
      if (this.mode === corridorMode) return clearRoom(this, all[0])
      if (this.mode === 3) return finish(this, true)
      if (this.mode === 2 && this.wave === 3) return finish(this, true)
      this.delay = 2.8
      for (const a of all)
        if (a.active) {
          if (!this.mode) a.p.best = Math.max(a.p.best, this.wave)
          if (!a.dead) a.hp = stats(a.p).max
        }
    }
    const targets = all.filter((a) => a.active && !a.dead)
    if (this.mode === 2) {
      if (targets.length) besiege(this, dt)
      return
    }
    for (const m of this.mobs) {
      m.moving = false
      m.frost = Math.max(0, m.frost - dt)
      const a = nearest(m, targets)
      if (m.wind > 0) {
        m.wind = Math.max(0, m.wind - dt)
        if (!m.wind) {
          this.events.push({ type: 'burst', x: m.tx, z: m.tz, r: m.r })
          for (const b of targets) {
            if (b.immune || b.hp <= 0 || Math.hypot(b.x - m.tx, b.z - m.tz) > m.r) continue
            const dmg =
              this.mode === corridorMode
                ? corridorDamage(this.wave, m)
                : m.sovereign
                  ? 95 + this.trial.floor * 22
                  : altarDamage(b, m)
            hurt(this, b, dmg)
            if (this.mode === corridorMode && b.dead) return fallen(this, b)
            if (m.sovereign && b.dead) return finish(this, false)
          }
          m.rest = m.boss ? (m.hp < m.max * 0.5 ? 0.85 : 1.5) : 2
        }
      } else if (a) {
        m.rest = Math.max(0, m.rest - dt)
        if (distance(m, a) > (m.boss ? 3.2 : m.mage ? 8.5 : 1.6)) {
          towards(m, a, dt * (m.boss ? 2.4 : 1.8))
          m.moving = true
        } else if (!m.rest) {
          const enraged = m.boss && m.hp <= m.max * 0.5
          m.r = m.boss ? (enraged ? 4.4 : 3.6) : m.mage ? 2.12 : 1.55
          m.wind = m.boss ? (enraged ? 0.85 : 1.15) : 0.75
          m.tx = a.x
          m.tz = a.z
        }
        for (const b of this.mobs)
          if (b !== m && distance(m, b) < 1.35) move(m, m.x - b.x, m.z - b.z, dt * 2)
      }
    }
  }
  snapshot() {
    const players = Array.from(this.players.values(), (a) => ({
      id: a.id,
      name: a.p.name,
      level: a.p.level,
      look: look(a.p),
      tiers: a.p.outfit.map((item) => item?.tier ?? -1),
      x: a.x,
      z: a.z,
      yaw: a.yaw,
      hp: a.hp,
      max: this.attributes(a.p).max,
      form: a.form,
      moving: a.moving,
      dead: a.dead,
      auto: a.auto,
      active: a.active,
      mp: a.mp,
      cd: a.cd,
      chain: a.chain,
      immune: a.immune,
      counter: a.counter,
      signal: a.signal,
    }))
    return {
      players,
      mode: this.mode,
      trial: this.trial,
      mobs: this.mobs,
      wave: this.wave,
      delay: this.delay,
      events: this.events.splice(0),
    }
  }
}
