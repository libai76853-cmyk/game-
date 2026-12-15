// Fixed input traces for comparing combat changes. No browser, database or live accounts.
import { World, profile, stats } from '../src/world.js'
import { inMeteor } from '../src/sovereign.js'
import { corridorMode } from '../src/corridor.js'
import { profileStream } from '../src/sync.js'

function seedRandom(seed) {
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
function dodge(w, a, time) {
  if (a.cd[4] || w.delay) return
  const meteor = w.trial.zones.some((z) => z.left <= 0.3 && inMeteor(z, a))
  const melee = w.mobs.some(
    (m) => m.wind > 0 && m.wind <= 0.3 && Math.hypot(m.tx - a.x, m.tz - a.z) <= m.r,
  )
  if (meteor || melee) w.input(a, { t: 'skill', i: 4 }, time)
}
function runCorridor(skill) {
  const histogram = {}
  for (let run = 0; run < 100; run++) {
    const w = new World(corridorMode),
      a = w.add(1, profile('sim'), true, 100),
      t = w.trial
    for (let i = 0; i < 12000 && !t.result; i++) {
      const time = 100 + i * 0.05
      if (t.offers) {
        // One third of runs favour the finisher/dodge pair. Others choose randomly.
        const choice = run % 3 === 0 ? 2 : Math.floor(Math.random() * 3)
        w.input(a, { t: 'prophecy', i: t.offers[choice], room: t.cleared }, time)
      }
      if (skill) dodge(w, a, time)
      w.tick(0.05, time)
      w.events.length = 0
    }
    if (!t.result) throw Error('回廊未结算')
    histogram[t.cleared] = (histogram[t.cleared] || 0) + 1
  }
  console.log(skill ? '回廊自动加完美闪避' : '回廊纯自动', '100 局通过间数分布', histogram)
}

// Isolate skill effects from permanent set stats. Hold both health pools high
// enough to see 45 seconds of the same boss phase. No random critical hits.
function throne(skill, enraged, set) {
  const w = new World(3),
    p = profile('sim')
  p.sigil.fill(set)
  const a = w.add(1, p, true),
    m = w.mobs[0]
  const { mods } = stats(p)
  w.attributes = () => ({ atk: 100, crit: 0, mult: 1, max: 1e7, mods })
  a.hp = 1e7
  m.max = 1e8
  m.hp = m.max * (enraged ? 0.45 : 1)
  const out = { dmg: 0, perfect: 0, hits: 0, finisher: 0, shatter: 0 }
  for (let step = 0; step < 900; step++) {
    const t = step * 0.05
    if (skill) dodge(w, a, t)
    w.tick(0.05, t)
    let fourth = false
    for (const e of w.events) {
      if (e.type === 'perfect') out.perfect++
      if (e.type === 'hurt') out.hits++
      if (e.type === 'cast') fourth = e.i === 0 && e.step === 4
      if (e.type === 'hit') {
        out.dmg += e.dmg
        if (fourth) out.finisher += e.dmg
        if (e.shatter) out.shatter += e.dmg
      }
    }
    w.events.length = 0
  }
  return out
}
function skills() {
  for (const enraged of [false, true])
    for (const skill of [false, true]) {
      const base = throne(skill, enraged, null)
      const percent = (ratio) => (ratio * 100).toFixed(1) + '%'
      const increase = (id) => percent(throne(skill, enraged, id).dmg / base.dmg - 1)
      const bulwark = throne(skill, enraged, 1)
      console.log(
        enraged ? '狂暴' : '常态',
        skill ? '自动加完美闪避' : '纯自动',
        '第四段占比',
        percent(base.finisher / base.dmg),
        '碎冰占比',
        percent(base.shatter / base.dmg),
        '裁决增伤',
        increase(0),
        '猎影增伤',
        increase(2),
        '壁垒增伤',
        increase(1),
        '完美闪避',
        base.perfect,
        '→',
        bulwark.perfect,
        '受击',
        base.hits,
        '→',
        bulwark.hits,
      )
    }
}

function snapshots() {
  // 12 players in one altar, full bags. Estimate payload bytes without WebSocket framing.
  const w = new World()
  const streams = []
  for (let i = 0; i < 12; i++) {
    const p = profile('测试' + i)
    p.bag = Array.from({ length: 24 }, (_, n) => ({
      id: n + 1,
      slot: n % 6,
      tier: 2,
      level: 1,
      a: [0, 91, 1, 83],
    }))
    const hero = w.add(i + 1, p)
    w.input(hero, { t: 'auto' }, 1)
    streams.push({ p, changed: profileStream() })
  }
  let bytes = 0,
    total = 0,
    packets = 0,
    updates = 0
  for (let i = 1; i <= 2400; i++) {
    w.tick(0.05, 1 + i * 0.05)
    if (i % 2) continue
    const f = w.snapshot()
    for (const { p, changed } of streams) {
      const part = changed(p)
      const length = Buffer.byteLength(
        JSON.stringify({ ...f, p: part, now: 1 + Math.floor(i * 0.05) }),
      )
      packets++
      bytes += length
      if (part) {
        updates++
        total += length
      } else total += Buffer.byteLength(JSON.stringify({ ...f, p, now: 1 + Math.floor(i * 0.05) }))
    }
  }
  console.log(
    '12 人圣坛 120 秒，快照',
    packets,
    '完整资料',
    updates,
    '全量 / 精简每人每秒 KB',
    (total / 1440000).toFixed(1),
    '/',
    (bytes / 1440000).toFixed(1),
  )
}
seedRandom(1)
runCorridor(false)
runCorridor(true)
skills()
snapshots()
