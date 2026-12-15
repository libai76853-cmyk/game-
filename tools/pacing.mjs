// 节奏探针：不开浏览器，直接用 src/ 里的战斗模拟回答「一个角色多快会走到哪里」。
//
//   node tools/pacing.mjs             第一次上线 + 两种玩家各 90 天，约一分钟
//   node tools/pacing.mjs --days 30   只看前 30 天
//   node tools/pacing.mjs --runs 5    每项多跑几次取平均（默认 2）
//   node tools/pacing.mjs --sources   再打印最后一天的攻击和生命各来自哪里
//
// 机器人只会这几件事：开自动战斗、每 20 秒按一次「一键养成」、按固定策略花星钻、
// 领主线和周常奖励（自选套装一律选裁决）、为了完成任务洗几次词条、（可选）完美闪避。
// 它不走位、不手动放技能、不挑词条，所以结果是「几乎不操作」的下限。
// 翡翠林海是纯操作的小游戏，和数值无关，探针不模拟，直接按设定的星数结算。
// 战斗里有随机数（暴击、掉落、词条），每次运行的数字会有小幅波动。

import { World, profile, stats, transact, away } from '../src/world.js'
import { trialReward, blessLeft } from '../src/progression.js'
import { inMeteor } from '../src/sovereign.js'
import { DAY, perks, stock, offers, weekChestReady, weeklyDone } from '../src/economy.js'
import { chapterDone } from '../src/story.js'
import { petLevel, activePet, companionBonus } from '../src/companions.js'
import { gearBonus, resonance } from '../src/equipment.js'

const DT = 0.05 // 与服务端一致：每秒 20 次
const GROW_EVERY = 20
const arg = (name, fallback) => {
  const at = process.argv.indexOf('--' + name)
  return at > 0 ? Number(process.argv[at + 1]) : fallback
}
const RUNS = arg('runs', 2)
const SOURCES = process.argv.includes('--sources')
const DAYS = arg('days', 90)
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const repeat = (fn) => Array.from({ length: RUNS }, fn)
const avg = (rows, key, digits = 0) => mean(rows.map((r) => Number(r[key]))).toFixed(digits)

// 蚀月圣坛挂机。seconds 是最长时间；untilBlessed 为真时神佑时间用完就停。
export function altar(p, seconds, { grow = true, t0 = 0, untilBlessed = false } = {}) {
  const world = new World(0)
  const a = world.add('bot', p)
  world.input(a, { t: 'auto' }, t0)
  let t = t0
  let deaths = 0
  let wasDead = 0
  let next = t0 + GROW_EVERY
  const kills = p.kills
  while (t < t0 + seconds && !(untilBlessed && !blessLeft(p))) {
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
export function climb(p, skilled, t0 = 0) {
  let t = t0
  for (;;) {
    transact(p, 'grow', 0, t)
    const r = throne(p, skilled, t)
    t = r.t
    if (!r.win) break
  }
  return { summit: p.summit, t, minutes: (t - t0) / 60 }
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
  return { ...world.trial.result, t, seconds: t - t0 }
}

// 花星钻的固定策略：先买契约，时间多的玩家再买神佑时间，剩下的轮流买四种养成材料。
// 始终留 100 星钻不花。
function spend(p, t, persona) {
  const buy = (i) => stock(p, i) > 0 && p.gems - offers[i].cost >= 100 && !!transact(p, 'buy', i, t)
  if (!p.premium) buy(3)
  if (persona.extra) while (buy(2));
  for (let round = 0; round < 3; round++) for (const i of [5, 6, 7, 4]) buy(i)
}

// 主线、七日礼、周宝箱：能领就领。洗炼只为完成任务（主线要 1 次，周常每周 5 次），
// 每次重掷身上成色最低的那一条。周宝箱的材料补给等级最低的那条伙伴线。
function errands(p, t) {
  transact(p, 'gift', 0, t)
  while (p.level >= 18 && (!p.rerolls || p.weekly.rerolls < 5)) {
    let pick = -1,
      low = 101
    p.outfit.forEach((item, slot) => {
      for (let k = 0; item && 2 * k < item.a.length; k++)
        if (item.a[2 * k + 1] < low) [low, pick] = [item.a[2 * k + 1], slot * 4 + k]
    })
    const stones = p.bank.stone
    if (pick < 0) break
    transact(p, 'reroll', pick, t)
    if (p.bank.stone === stones) break
  }
  while (chapterDone(p)) {
    const n = p.chapter
    transact(p, 'chapter', 0, t)
    if (p.chapter === n) break
  }
  transact(p, 'weekly', 0, t)
  if (weekChestReady(p, 1)) {
    const on = activePet(p)
    const lines = [on < 0 ? 0 : petLevel(p, on), p.mount, p.wing]
    transact(p, 'weekly', 1 + lines.indexOf(Math.min(...lines)), t)
  }
  transact(p, 'grow', 0, t)
}

// 一个玩家的一天：上线领离线收益 → 秘境 → 王座扫荡和讨伐 → 圣坛打完神佑时间 → 下线。
export function playDay(p, d, persona) {
  const t0 = d * DAY + 12 * 3600
  let t = t0
  const gems = p.gems
  away(p, t)
  transact(p, 'grow', 0, t)
  errands(p, t)
  spend(p, t, persona)
  for (let i = 0; i < perks(p).runs; i++) {
    p.last = t
    trialReward(p, 1, true, persona.forest)
    t += 30
  }
  for (let i = 0; i < perks(p).runs; i++) {
    p.last = t
    t = fortress(p, t).t
  }
  transact(p, 'sweep', 0, t)
  p.last = t
  t = climb(p, persona.skilled, t).t
  const start = t
  const kills = p.kills
  const fight = altar(p, 3600, { t0: t, untilBlessed: true })
  t = fight.t
  const pace = ((p.kills - kills) / (t - start)) * 60
  if (persona.extra) t = altar(p, persona.extra * 60, { t0: t }).t
  transact(p, 'grow', 0, t)
  errands(p, t)
  p.last = t
  return { minutes: (t - t0) / 60, pace, deaths: fight.deaths, earned: p.gems - gems }
}

const personas = [
  { name: '轻度：每天只打完神佑时间，纯自动，林海 2 星', extra: 0, skilled: false, forest: 2 },
  { name: '重度：每天再多挂 90 分钟，会完美闪避，林海 3 星', extra: 90, skilled: true, forest: 3 },
]
const marks = [1, 2, 3, 5, 7, 14, 21, 30, 45, 60, 90, 120, 180]

// 攻击和生命各来自哪里。做法是逐项拿掉再算一遍：只留强化、只留装备本体、去掉词条、去掉套装……
function sources(p) {
  const none = p.outfit.map(() => null)
  const zero = p.gear.map(() => 0)
  const bare = p.outfit.map((item) => item && { ...item, a: [], set: undefined })
  const plain = p.outfit.map((item) => item && { ...item, set: undefined })
  const minus = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] - b[k]]))
  const blank = { ...p, gear: zero, sigil: [] }
  const forge = gearBonus({ ...p, outfit: none, sigil: [] })
  const echo = 0.03 * resonance(p)
  const body = gearBonus(blank, bare)
  const affix = minus(gearBonus(blank, plain), body)
  const set = minus(gearBonus({ ...p, gear: zero }), gearBonus(blank, plain))
  const pet = companionBonus({ ...p, mount: 0, wing: 0 })
  const mount = minus(companionBonus({ ...p, wing: 0 }), pet)
  const wing = minus(companionBonus({ ...p, mount: 0 }), pet)
  const parts = [
    ['等级', { atk: 35 + 6 * p.level, hp: 600 + 80 * p.level }],
    ['强化', { ...forge, atkPct: 0, hpPct: 0 }],
    ['共鸣', { atkPct: echo, hpPct: echo }],
    ['装备本体', body],
    ['词条', affix],
    ['套装', set],
    ['宠物', pet],
    ['坐骑', mount],
    ['翅膀', wing],
  ]
  const line = (flat, pct, crit) =>
    parts
      .map(([name, b]) => {
        const bits = []
        if (b[flat]) bits.push('+' + Math.round(b[flat]))
        if (b[pct]) bits.push('+' + (b[pct] * 100).toFixed(1) + '%')
        if (crit && b.crit) bits.push('暴击 +' + (b.crit * 100).toFixed(1) + '%')
        if (crit && b.mult) bits.push('暴伤 +' + (b.mult * 100).toFixed(0) + '%')
        return bits.length ? name + ' ' + bits.join(' ') : ''
      })
      .filter(Boolean)
      .join(' · ')
  const s = stats(p)
  return [
    `攻击 ${s.atk}：${line('atk', 'atkPct', true)}`,
    `生命 ${s.max}：${line('hp', 'hpPct', false)}`,
  ]
}

function journey(persona) {
  const rows = new Map()
  for (let run = 0; run < RUNS; run++) {
    const p = profile('bot')
    for (let d = 1; d <= DAYS; d++) {
      const today = playDay(p, d, persona)
      if (!marks.includes(d) && d !== DAYS) continue
      const s = stats(p)
      const on = activePet(p)
      if (!rows.has(d)) rows.set(d, [])
      rows.get(d).push({
        ...today,
        level: p.level,
        power: s.power,
        atk: s.atk,
        max: s.max,
        crit: s.crit * 100,
        summit: p.summit,
        wave: p.best,
        forge: Math.min(...p.gear),
        pet: on < 0 ? 0 : petLevel(p, on),
        mount: p.mount,
        wing: p.wing,
        vip: perks(p).level,
        chapter: p.chapter,
        weekly: weeklyDone(p),
        gems: p.gems,
        gold: p.gold,
        ore: p.ore,
      })
    }
    if (SOURCES && !run) rows.sources = sources(p)
  }
  return rows
}

function firstSession() {
  const rows = []
  const row = (question, answer) => rows.push([question, answer])
  const rs = repeat(() => {
    const p = profile('bot')
    const r = altar(p, 3600, { untilBlessed: true })
    return { ...r, minutes: r.t / 60, power: stats(p).power, forge: Math.min(...p.gear) }
  })
  row(
    '新角色在圣坛打完第一天的神佑时间',
    `${avg(rs, 'minutes', 1)} 分钟 · Lv.${avg(rs, 'level')} · 第 ${avg(rs, 'wave')} 波 · 死 ${avg(rs, 'deaths', 1)} 次 · 战力 ${avg(rs, 'power')} · 强化 +${avg(rs, 'forge')}`,
  )
  for (const warm of [0, 5, 20]) {
    const cells = [false, true].map((skilled) => {
      const rs = repeat(() => {
        const p = profile('bot')
        if (warm) altar(p, warm * 60)
        return climb(p, skilled, warm * 60)
      })
      return `${skilled ? '加完美闪避' : '纯自动'} ${avg(rs, 'summit')} 层`
    })
    row(`连续讨伐，${warm ? `先在圣坛挂机 ${warm} 分钟` : '新角色直接去'}`, cells.join(' · '))
  }
  const rf = repeat(() => fortress(profile('bot')))
  row('熔火要塞，新角色自动战斗', `${avg(rf, 'stars', 1)} 星 · ${avg(rf, 'seconds')} 秒一局`)
  return rows
}

function report() {
  console.log(`每项 ${RUNS} 次取平均\n\n== 第一次上线 ==`)
  for (const [question, answer] of firstSession()) console.log(`${question}\n    ${answer}`)
  for (const persona of personas) {
    console.log(`\n== ${persona.name} ==`)
    console.log(
      '天数 | 等级 | 战力 | 攻击 | 生命 | 暴击 | 王座 | 圣坛波 | 强化 | 宠/骑/翼 | 特权 | 主线 | 周常 | 上线分钟 | 击杀/分 | 圣坛死亡 | 当日星钻 | 结余星钻 | 结余金币 | 结余锻晶',
    )
    const rows = journey(persona)
    for (const [d, rs] of rows) {
      const f = (key, digits) => avg(rs, key, digits)
      console.log(
        [
          `第 ${d} 天`,
          'Lv.' + f('level'),
          f('power'),
          f('atk'),
          f('max'),
          f('crit') + '%',
          f('summit') + ' 层',
          f('wave'),
          '+' + f('forge'),
          `${f('pet')}/${f('mount')}/${f('wing')}`,
          f('vip'),
          f('chapter'),
          f('weekly', 1),
          f('minutes'),
          f('pace'),
          f('deaths'),
          f('earned'),
          f('gems'),
          f('gold'),
          f('ore'),
        ].join(' | '),
      )
    }
    if (rows.sources)
      console.log(`第 ${DAYS} 天的属性来源（第一次运行）\n    ` + rows.sources.join('\n    '))
  }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) report()
