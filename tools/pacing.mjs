// 节奏探针：不开浏览器，直接用 src/ 里的战斗模拟回答「一个角色多快会走到哪里」。
//
//   node tools/pacing.mjs            每项 8 次取平均，约一分钟
//   node tools/pacing.mjs --runs 20  更稳的平均值
//
// 机器人只会三件事：开自动战斗、每 20 秒按一次「一键养成」、（可选）完美闪避。
// 它不走位、不手动放技能，所以结果是「几乎不操作」的下限，不是高手的上限。
// 战斗里有随机数（暴击、掉落），每次运行的数字会有小幅波动。

import { World, profile, stats } from '../src/world.js'
import { inMeteor } from '../src/sovereign.js'

const DT = 0.05 // 与服务端一致：每秒 20 次
const GROW_EVERY = 20
const at = process.argv.indexOf('--runs')
const RUNS = at > 0 ? Number(process.argv[at + 1]) : 8
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const repeat = (fn) => Array.from({ length: RUNS }, fn)
const avg = (rows, key, digits = 0) => mean(rows.map((r) => Number(r[key]))).toFixed(digits)

// 蚀月圣坛挂机 seconds 秒。grow = false 时从不养成。
export function altar(p, seconds, { grow = true, t0 = 0 } = {}) {
  const world = new World(0)
  const a = world.add('bot', p)
  world.input(a, { t: 'auto' }, t0)
  let t = t0
  let deaths = 0
  let wasDead = 0
  let next = t0 + GROW_EVERY
  const kills = p.kills
  while (t < t0 + seconds) {
    world.tick(DT, t)
    t += DT
    world.events.length = 0
    if (a.dead && !wasDead) deaths++
    wasDead = a.dead
    if (grow && t >= next) {
      world.input(a, { t: 'grow' }, t)
      next += GROW_EVERY
    }
  }
  return { t, deaths, kills: p.kills - kills, wave: p.best, level: p.level }
}

// 陨星王座打一层。skilled = 在判定前 0.3 秒内闪避（触发完美闪避）。
export function throne(p, skilled, t0 = 0) {
  const world = new World(3)
  const a = world.add('bot', p, true)
  let t = t0
  while (!world.trial.result && t < t0 + 60) {
    if (skilled && !a.cd[4] && !a.dead) {
      const m = world.mobs[0]
      const meteor = world.trial.zones.some((z) => z.left <= 0.3 && inMeteor(z, a))
      const swing = m && m.wind > 0 && m.wind <= 0.3 && Math.hypot(m.tx - a.x, m.tz - a.z) <= m.r
      if (meteor || swing) world.input(a, { t: 'skill', i: 4 }, t)
    }
    world.tick(DT, t)
    t += DT
    world.events.length = 0
  }
  return { ...world.trial.result, t }
}

// 连续讨伐直到失败，每层之间按一次「一键养成」。
export function climb(p, skilled, limit = 1000) {
  let t = 0
  let seconds = 0
  for (let i = 0; i < limit; i++) {
    const lobby = new World(0)
    lobby.input(lobby.add('bot', p), { t: 'grow' }, t)
    const r = throne(p, skilled, t)
    seconds += r.t - t
    t = r.t
    if (!r.win) break
  }
  return { summit: p.summit, minutes: seconds / 60 }
}

// 熔火要塞打一局，自动战斗。
export function fortress(p, t0 = 0) {
  const world = new World(2)
  const a = world.add('bot', p)
  world.input(a, { t: 'auto' }, t0)
  let t = t0
  while (!world.trial.result && t < t0 + 300) {
    world.tick(DT, t)
    t += DT
    world.events.length = 0
  }
  return { ...world.trial.result, seconds: t - t0 }
}

function report() {
  const rows = []
  const row = (question, answer) => rows.push([question, answer])

  for (const grow of [false, true]) {
    const rs = repeat(() => {
      const p = profile('bot')
      const r = altar(p, 600, { grow })
      return { ...r, gems: p.gems, power: stats(p).power }
    })
    row(
      `圣坛挂机 10 分钟，${grow ? '每 20 秒一键养成' : '从不养成'}`,
      `第 ${avg(rs, 'wave')} 波 · Lv.${avg(rs, 'level')} · 死 ${avg(rs, 'deaths', 1)} 次 · 战力 ${avg(rs, 'power')} · 星钻 ${avg(rs, 'gems')}`,
    )
  }

  const maxed = repeat(() => {
    const p = profile('bot')
    let t = 0
    while (Math.min(...p.gear) < 20 && t < 7200) t = altar(p, 30, { t0: t }).t
    return { minutes: t / 60 }
  })
  row('三件装备全部强化到 +20', `${avg(maxed, 'minutes', 1)} 分钟`)

  for (const warm of [0, 3]) {
    const rs = repeat(() => {
      const p = profile('bot')
      if (warm) altar(p, warm * 60)
      return fortress(p, warm * 60)
    })
    const perMinute = (mean(rs.map((r) => r.gems)) / mean(rs.map((r) => r.seconds))) * 60
    row(
      `熔火要塞自动战斗，${warm ? `先挂机 ${warm} 分钟` : '新角色'}`,
      `${avg(rs, 'stars', 1)} 星 · ${avg(rs, 'seconds')} 秒一局 · 每分钟 ${perMinute.toFixed(0)} 星钻`,
    )
  }

  for (const warm of [0, 3, 10]) {
    const cells = [false, true].map((skilled) => {
      const rs = repeat(() => {
        const p = profile('bot')
        if (warm) altar(p, warm * 60)
        return climb(p, skilled)
      })
      return `${skilled ? '加完美闪避' : '纯自动'} ${avg(rs, 'summit')} 层（${avg(rs, 'minutes', 1)} 分钟）`
    })
    row(`连续讨伐，${warm ? `先挂机 ${warm} 分钟` : '新角色'}`, cells.join(' · '))
  }

  console.log(`每项 ${RUNS} 次取平均\n`)
  for (const [question, answer] of rows) console.log(`${question}\n    ${answer}`)
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) report()
