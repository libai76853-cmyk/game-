// 节奏探针：不开浏览器，直接用 src/ 里的战斗模拟回答「一个角色多快会走到哪里」。
//
//   node tools/pacing.mjs             第一次上线 + 两种玩家各 90 天，约一分半
//   node tools/pacing.mjs --days 30   只看前 30 天
//   node tools/pacing.mjs --runs 5    每项多跑几次取平均（默认 2）
//   node tools/pacing.mjs --sources   再打印最后一天的攻击和生命各来自哪里
//   node tools/pacing.mjs --income    再打印整段时间里金币、经验、锻晶、星钻和四种材料各从哪个渠道来
//   node tools/pacing.mjs --focus 2   自选的伙伴材料全投一条线（0 灵魄 1 驭印 2 光羽），默认补最低的那条
//   node tools/pacing.mjs --no-corridor  不打神谕回廊，用来看回廊的奖励带来多少
//   node tools/pacing.mjs --seed 7    换一组随机数（默认 1）；--seed 0 每次都不一样
//
// 机器人只会这几件事：开自动战斗、每 20 秒按一次「一键养成」、按固定策略花星钻、
// 领主线和周常奖励（自选套装一律选裁决）、为了完成任务洗几次词条、（可选）完美闪避、
// 每周打三次神谕回廊（预言随便选），挑回廊给的自选奖励。
// 它不走位、不手动放技能、不挑词条，所以结果是「几乎不操作」的下限。
// 翡翠林海是纯操作的小游戏，和数值无关，探针不模拟，直接按设定的星数结算。
// 战斗里有随机数（暴击、掉落、词条）。种子固定时，同一份代码每次跑出的数字完全一样；
// 但只要规则改了一处，随机数的消耗顺序就变了，所以改动前后的差别里仍然混着随机波动。
// 等级和强化在不同种子之间相差一两级是正常的，要看清更小的差别就加 --runs。

import { World, profile, stats, transact, away } from '../src/world.js'
import { trialReward, blessLeft } from '../src/progression.js'
import { inMeteor } from '../src/sovereign.js'
import { corridorMode, corridorProgress, weeklyLimit } from '../src/corridor.js'
import { DAY, perks, stock, offers, weekChestReady, weeklyDone, mythPages } from '../src/economy.js'
import { chapterDone, weakest } from '../src/story.js'
import { petLevel, activePet, companionBonus } from '../src/companions.js'
import { gearBonus, resonance, setAt, slots, sets } from '../src/equipment.js'

const DT = 0.05 // 与服务端一致：每秒 20 次
const GROW_EVERY = 20
const arg = (name, fallback) => {
  const at = process.argv.indexOf('--' + name)
  return at > 0 ? Number(process.argv[at + 1]) : fallback
}
const RUNS = arg('runs', 2)
const SOURCES = process.argv.includes('--sources')
const INCOME = process.argv.includes('--income')
const DAYS = arg('days', 90)
const SEED = arg('seed', 1)
const FOCUS = arg('focus', -1)
const CORRIDOR = !process.argv.includes('--no-corridor')
// mulberry32。模拟里所有的随机数都来自 Math.random，换掉它就能重放同一局。
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const repeat = (fn) => Array.from({ length: RUNS }, fn)
const avg = (rows, key, digits = 0) => mean(rows.map((r) => Number(r[key]))).toFixed(digits)
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : 0)

// 收入账本：给资源字段装上存取器，每次增加都记到「当前渠道」名下。只在 --income 时启用，
// 不碰 src/ 里的任何代码。减少的一律记作花费（经验的减少是升级，不记）。
let channel = '其他'
function during(name, fn) {
  const outer = channel
  channel = name
  try {
    return fn()
  } finally {
    channel = outer
  }
}
const wallet = ['gold', 'xp', 'ore', 'gems']
const pouch = ['stone', 'soul', 'crest', 'plume']
function ledger(p) {
  const book = { spent: {} }
  const watch = (owner, key) => {
    let value = owner[key]
    Object.defineProperty(owner, key, {
      enumerable: true,
      get: () => value,
      set(next) {
        const d = next - value
        value = next
        if (d > 0) {
          book[channel] ??= {}
          book[channel][key] = (book[channel][key] || 0) + d
        } else if (key !== 'xp') book.spent[key] = (book.spent[key] || 0) - d
      },
    })
  }
  for (const key of wallet) watch(p, key)
  for (const key of pouch) watch(p.bank, key)
  return book
}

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
  // 领主波从刷出来到打完用了多久。挂机的人感觉到的「卡不卡」主要是这个数。
  const lords = []
  let wave = world.wave
  let since = t
  while (t < t0 + seconds && !(untilBlessed && !blessLeft(p))) {
    world.tick(DT, t)
    t += DT
    world.events.length = 0
    if (world.wave !== wave) {
      if (wave % 3 === 0) lords.push(t - since)
      wave = world.wave
      since = t
    }
    if (a.dead && !wasDead) deaths++
    wasDead = a.dead
    if (grow && t >= next) {
      during('领取', () => world.input(a, { t: 'grow' }, t))
      next += GROW_EVERY
    }
  }
  const minutes = (t - t0) / 60
  return {
    t,
    deaths,
    lords,
    minutes,
    kills: p.kills - kills,
    pace: minutes ? (p.kills - kills) / minutes : 0,
    wave: p.best,
    level: p.level,
  }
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

// 连续讨伐直到失败。游戏里两层之间有 5 秒倒计时，而且连战不会自动花钱；
// grow 为真时机器人在每层之间按一次「一键养成」，为假时全程不碰养成，两种都量。
export function climb(p, skilled, t0 = 0, grow = true) {
  let t = t0
  for (;;) {
    if (grow) during('领取', () => transact(p, 'grow', 0, t))
    const r = throne(p, skilled, t)
    t = r.t + 5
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

// 神谕回廊打一次，真的打。进场属性是统一的，所以走多远只看打法和选牌，和养成无关。
// 预言三选一随便选。成绩由战斗那边记在 p.weekly.corridor 上。
export function corridor(p, skilled, t0 = 0) {
  const world = new World(corridorMode)
  const a = world.add('bot', p, true, t0)
  if (!a) return { t: t0, rooms: 0 }
  const trial = world.trial
  let t = t0
  while (!trial.result && t < t0 + 600) {
    if (trial.offers) {
      const i = trial.offers[Math.floor(Math.random() * trial.offers.length)]
      world.input(a, { t: 'prophecy', i, room: trial.cleared }, t)
    }
    if (skilled && !a.cd[4] && !a.dead && !world.delay) {
      const meteor = trial.zones.some((z) => z.left <= 0.3 && inMeteor(z, a))
      const swing = world.mobs.some(
        (m) => m.wind > 0 && m.wind <= 0.3 && Math.hypot(m.tx - a.x, m.tz - a.z) <= m.r,
      )
      if (meteor || swing) world.input(a, { t: 'skill', i: 4 }, t)
    }
    world.tick(DT, t)
    t += DT
    world.events.length = 0
  }
  return { t, rooms: trial.cleared }
}

// 花星钻的固定策略：先买契约，时间多的玩家再买神佑时间，剩下的轮流买四种养成材料。
// 始终留 100 星钻不花。
function spend(p, t, persona) {
  const buy = (i) =>
    stock(p, i) > 0 &&
    p.gems - offers[i].cost >= 100 &&
    !!during('商店', () => transact(p, 'buy', i, t))
  if (!p.premium) buy(3)
  if (persona.extra) while (buy(2));
  for (let round = 0; round < 3; round++) for (const i of [5, 6, 7, 4]) buy(i)
}

// 主线、七日礼、周宝箱：能领就领。洗炼只为完成任务（主线要 1 次，周常每周 5 次），
// 每次重掷身上成色最低的那一条。周宝箱的材料补给等级最低的那条伙伴线。
function errands(p, t) {
  during('主线·周常·七日', () => tasks(p, t))
  during('领取', () => transact(p, 'grow', 0, t))
}
function tasks(p, t) {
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
  if (weekChestReady(p, 1)) transact(p, 'weekly', 1 + line(p), t)
  during('回廊', () => oracle(p, t))
}
// 自选的伙伴材料给哪条线：默认补等级最低的，--focus 时全投一条。
function line(p) {
  if (FOCUS >= 0) return FOCUS
  const on = activePet(p)
  const lines = [on < 0 ? 0 : petLevel(p, on), p.mount, p.wing]
  return lines.indexOf(Math.min(...lines))
}
// 回廊的奖励。战斗那边接上自动发放以前，机器人自己点「领取」。
// 套装件：哪个部位还不是裁决就要哪个部位的，拿到就铭刻；六个部位都是了，就要最弱的那个部位的，当装备穿。
function oracle(p, t) {
  transact(p, 'oracleClaim', 0, t)
  while (p.boon.mats && transact(p, 'oracleMat', line(p), t));
  const gear = (action) => {
    const open = slots.findIndex((_, slot) => setAt(p, slot) !== 0)
    const slot = open < 0 ? weakest(p) : open
    const before = p.bag.length
    transact(p, action, slot * sets.length, t)
    if (p.bag.length === before) return false
    const item = p.bag.at(-1)
    if (open >= 0 && p.sigil[slot] !== 0 && p.bank.stone >= 3) transact(p, 'inscribe', item.id, t)
    else transact(p, 'lock', item.id, t) // 解锁，交给一键穿戴和一键分解
    return true
  }
  while (p.boon.sets && gear('oracleSet'));
  while (p.boon.pages >= mythPages && gear('oracleMyth'));
}

// 一个玩家的一天：上线领离线收益 → 秘境 → 王座扫荡和讨伐 → 圣坛打完神佑时间 → 下线。
export function playDay(p, d, persona) {
  const t0 = d * DAY + 12 * 3600
  let t = t0
  const gems = p.gems
  during('离线', () => away(p, t))
  during('领取', () => transact(p, 'grow', 0, t))
  errands(p, t)
  spend(p, t, persona)
  during('林海', () => {
    for (let i = 0; i < perks(p).runs; i++) {
      p.last = t
      trialReward(p, 1, true, persona.forest)
      t += 30
    }
  })
  during('要塞', () => {
    for (let i = 0; i < perks(p).runs; i++) {
      p.last = t
      t = fortress(p, t).t
    }
  })
  during('王座', () => {
    transact(p, 'sweep', 0, t)
    p.last = t
    t = climb(p, persona.skilled, t).t
  })
  // 回廊一周三次，机器人在每周头一天打完。
  while (CORRIDOR && corridorProgress(p).runs < weeklyLimit) {
    const run = corridor(p, persona.skilled, t)
    if (run.t === t) break
    t = run.t
  }
  // 圣坛分两段量：神佑时间之内的一段人人都有，之后追加的一段只有时间多的玩家有。
  const fight = during('圣坛（神佑）', () => altar(p, 3600, { t0: t, untilBlessed: true }))
  t = fight.t
  const more = persona.extra
    ? during('圣坛（追加）', () => altar(p, persona.extra * 60, { t0: t }))
    : null
  if (more) t = more.t
  during('领取', () => transact(p, 'grow', 0, t))
  errands(p, t)
  p.last = t
  return {
    minutes: (t - t0) / 60,
    pace: fight.pace,
    deaths: fight.deaths,
    lord: median(fight.lords.concat(more?.lords ?? [])),
    morePace: more?.pace ?? 0,
    moreDeaths: more ? (more.deaths / more.minutes) * 10 : 0,
    earned: p.gems - gems,
    rooms: corridorProgress(p).best,
  }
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
    const book = INCOME && !run ? ledger(p) : null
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
        mult: s.mult * 100,
        // 一次普攻的期望伤害。暴击率和暴伤都折进去，是比「攻击」更诚实的输出指标。
        // 六件套的技能效果不在这个数里；full 是把它按折算比例乘进去以后的。
        hit: s.atk * (1 + s.crit * (s.mult - 1)),
        full: s.atk * (1 + s.crit * (s.mult - 1)) * (1 + gearBonus(p).skill),
        summit: p.summit,
        wave: p.best,
        forge: Math.min(...p.gear),
        pet: on < 0 ? 0 : petLevel(p, on),
        pets: p.pets.filter((_, i) => petLevel(p, i)).length,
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
    if (book) rows.income = income(book, p)
  }
  return rows
}

// 账本打印成「渠道 | 各资源占比」。渠道按金币从多到少排。
function income(book, p) {
  const keys = [...wallet, ...pouch]
  const names = Object.keys(book).filter((name) => name !== 'spent')
  const total = Object.fromEntries(
    keys.map((key) => [key, names.reduce((sum, name) => sum + (book[name][key] || 0), 0)]),
  )
  const share = (name, key) => {
    const part = ((book[name][key] || 0) / (total[key] || 1)) * 100
    return part ? part.toFixed(part < 10 ? 1 : 0) + '%' : '-'
  }
  const lines = names
    .sort((a, b) => (book[b].gold || 0) - (book[a].gold || 0))
    .map((name) => [name, ...keys.map((key) => share(name, key))].join(' | '))
  const sum = (from) => keys.map((key) => Math.round(from[key] || 0)).join(' | ')
  // 悬赏是唯一按击杀数发的奖励，它在「领取」里。单独算出来，看战斗改动能带动多少收入。
  const c = p.claims
  const pct = (part, key) => ((part / (total[key] || 1)) * 100).toFixed(1) + '%'
  return [
    '渠道 | 金币 | 经验 | 锻晶 | 星钻 | 洗炼石 | 灵魄 | 驭印 | 光羽',
    ...lines,
    '合计 | ' + sum(total),
    '花掉 | ' + sum(book.spent),
    `其中按击杀数发的悬赏 ${c} 份：金币 ${pct(200 * c + 50 * c * (c - 1), 'gold')} · 星钻 ${pct(20 * c, 'gems')}`,
  ]
}

function firstSession() {
  const rows = []
  const row = (question, answer) => rows.push([question, answer])
  const rs = repeat(() => {
    const p = profile('bot')
    const r = altar(p, 3600, { untilBlessed: true })
    return { ...r, lord: median(r.lords), power: stats(p).power, forge: Math.min(...p.gear) }
  })
  row(
    '新角色在圣坛打完第一天的神佑时间',
    `${avg(rs, 'minutes', 1)} 分钟 · Lv.${avg(rs, 'level')} · 第 ${avg(rs, 'wave')} 波 · 死 ${avg(rs, 'deaths', 1)} 次 · 领主 ${avg(rs, 'lord', 1)} 秒 · 战力 ${avg(rs, 'power')} · 强化 +${avg(rs, 'forge')}`,
  )
  for (const warm of [0, 5, 20]) {
    const cells = [true, false].map((grow) => {
      const floors = [false, true].map((skilled) => {
        const rs = repeat(() => {
          const p = profile('bot')
          if (warm) altar(p, warm * 60)
          return climb(p, skilled, warm * 60, grow)
        })
        return `${skilled ? '加完美闪避' : '纯自动'} ${avg(rs, 'summit')} 层`
      })
      return (grow ? '每层之间点养成：' : '全程不点养成：') + floors.join(' · ')
    })
    row(`连续讨伐，${warm ? `先在圣坛挂机 ${warm} 分钟` : '新角色直接去'}`, cells.join('\n    '))
  }
  const rf = repeat(() => fortress(profile('bot')))
  row('熔火要塞，新角色自动战斗', `${avg(rf, 'stars', 1)} 星 · ${avg(rf, 'seconds')} 秒一局`)
  return rows
}

// 一张表太宽，拆成两张：角色长成什么样，和每天在圣坛过得怎么样、手里剩多少。
const growth = [
  ['等级', (f) => 'Lv.' + f('level')],
  ['战力', (f) => f('power')],
  ['攻击', (f) => f('atk')],
  ['生命', (f) => f('max')],
  ['暴击', (f) => f('crit') + '%'],
  ['暴伤', (f) => f('mult') + '%'],
  ['期望普攻', (f) => f('hit')],
  ['王座', (f) => f('summit') + ' 层'],
  ['强化', (f) => '+' + f('forge')],
  ['宠/骑/翼', (f) => `${f('pet')}/${f('mount')}/${f('wing')}`],
  ['宠物数', (f) => f('pets', 1)],
  ['特权', (f) => f('vip')],
  ['主线', (f) => f('chapter')],
  ['周常', (f) => f('weekly', 1)],
  ['回廊', (f) => f('rooms', 1) + ' 间'],
]
const daily = [
  ['上线分钟', (f) => f('minutes')],
  ['击杀/分', (f) => f('pace')],
  ['圣坛死亡', (f) => f('deaths', 1)],
  ['领主秒', (f) => f('lord', 1)],
  ['追加击杀/分', (f, extra) => (extra ? f('morePace') : '-')],
  ['追加死亡/10分', (f, extra) => (extra ? f('moreDeaths', 1) : '-')],
  ['圣坛波', (f) => f('wave')],
  ['当日星钻', (f) => f('earned')],
  ['结余星钻', (f) => f('gems')],
  ['结余金币', (f) => f('gold')],
  ['结余锻晶', (f) => f('ore')],
]
function table(rows, columns, extra) {
  console.log('天数 | ' + columns.map(([name]) => name).join(' | '))
  for (const [d, rs] of rows) {
    const f = (key, digits) => avg(rs, key, digits)
    console.log([`第 ${d} 天`, ...columns.map(([, cell]) => cell(f, extra))].join(' | '))
  }
}

function report() {
  if (SEED) Math.random = seeded(SEED)
  console.log(`每项 ${RUNS} 次取平均 · ${SEED ? '种子 ' + SEED : '随机种子'}\n\n== 第一次上线 ==`)
  for (const [question, answer] of firstSession()) console.log(`${question}\n    ${answer}`)
  for (const persona of personas) {
    const rows = journey(persona)
    console.log(`\n== ${persona.name} ==`)
    table(rows, growth, persona.extra)
    console.log('')
    table(rows, daily, persona.extra)
    const first = rows.get(1),
      last = rows.get(DAYS)
    const times = (key) => (avg(last, key) / avg(first, key)).toFixed(1)
    console.log(
      `期望普攻第 1 天到第 ${DAYS} 天：${times('hit')} 倍，算上六件套的技能效果 ${times('full')} 倍`,
    )
    if (rows.sources)
      console.log(`第 ${DAYS} 天的属性来源（第一次运行）\n    ` + rows.sources.join('\n    '))
    if (rows.income)
      console.log(`${DAYS} 天里各渠道的收入占比（第一次运行）\n    ` + rows.income.join('\n    '))
  }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) report()
