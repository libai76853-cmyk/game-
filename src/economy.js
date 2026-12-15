// 长线经济的日历和表：换日、每日计数、特权、每日和周常任务、赛季契约、商店、扫荡。
// 这里不碰等级和战斗属性，那些在 progression.js。所有时间都是「秒」，由调用方传入。
import { starAway } from './guild.js'
export const DAY = 86400
const SHIFT = 3 * 3600 // UTC 21:00，也就是北京时间 05:00 换日
export const dayOf = (now) => Math.floor((now + SHIFT) / DAY)
export const seasonDays = 28
export const seasonOf = (day) => Math.floor(day / seasonDays)

const labels = {
  gold: '金币',
  gems: '星钻',
  ore: '锻晶',
  xp: '经验',
  stone: '洗炼石',
  soul: '灵魄',
  crest: '驭印',
  plume: '光羽',
}
export const describe = (r) =>
  Object.keys(labels)
    .filter((key) => r[key])
    .map((key) => labels[key] + ' +' + r[key].toLocaleString('en-US'))
    .join('　')
// 金币、星钻、锻晶在角色上，四种养成材料在 p.bank 里。经验不走这里（要处理升级）。
export function grant(p, r) {
  for (const key in r) {
    if (key in p.bank) p.bank[key] += r[key]
    else if (key !== 'xp') p[key] += r[key]
  }
  return r
}

// ── 特权（星辉等级）───────────────────────────────────────────────
// 点数来自消费星钻（1 星钻 = 1 点）和每天登录（10 点）。游戏里没有任何付费入口：
// 特权买的是时间和次数，不直接给战斗属性。
export const vipSteps = [0, 300, 1000, 3000, 8000, 20000, 50000]
export const vipLevel = (p) => vipSteps.findLastIndex((n) => (p.vip || 0) >= n)
export function perks(p) {
  const v = vipLevel(p)
  return {
    level: v,
    bless: 1200 + 120 * v, // 每日神佑秒数
    away: 480 + 60 * v + starAway(p), // 离线收益上限，分钟。星图的「离线上限」加在这里
    runs: 3 + (v >= 2) + (v >= 5), // 林海、要塞每日有奖励的次数
    blessBuys: 1 + (v >= 3) + (v >= 6), // 丰饶祝福每日限购
    sweeps: 1 + (v >= 4), // 王座扫荡次数
  }
}
export const perkText = [
  '每日神佑 20 分钟 · 离线收益 8 小时',
  '神佑 +2 分钟 · 离线 +1 小时',
  '神佑 +2 分钟 · 离线 +1 小时 · 秘境奖励次数 +1',
  '神佑 +2 分钟 · 离线 +1 小时 · 丰饶祝福限购 +1',
  '神佑 +2 分钟 · 离线 +1 小时 · 王座扫荡 +1',
  '神佑 +2 分钟 · 离线 +1 小时 · 秘境奖励次数 +1',
  '神佑 +2 分钟 · 离线 +1 小时 · 丰饶祝福限购 +1',
]

// ── 商店 ─────────────────────────────────────────────────────────
// 前四项沿用 v0.3 的编号。limit 是每日限购，丰饶祝福、契约、扩容各有自己的上限。
export const offers = [
  {
    name: '星辉宝匣',
    cost: 30,
    icon: 'coin',
    desc: '金币，数量随等级提高',
    limit: 5,
    give: (p) => ({ gold: 2000 + 400 * p.level }),
  },
  {
    name: '熔金矿箱',
    cost: 40,
    icon: 'gem',
    desc: '锻晶，数量随等级提高',
    limit: 5,
    give: (p) => ({ ore: 20 + Math.floor(p.level / 2) }),
  },
  { name: '丰饶祝福', cost: 60, icon: 'sun', desc: '今日神佑时间 +10 分钟' },
  { name: '神谕契约', cost: 480, icon: 'crown', desc: '解锁本赛季契约的进阶奖励' },
  {
    name: '洗炼石 × 5',
    cost: 50,
    icon: 'ring',
    desc: '重掷装备词条',
    limit: 3,
    give: () => ({ stone: 5 }),
  },
  {
    name: '灵魄 × 10',
    cost: 50,
    icon: 'boss',
    desc: '宠物升级材料',
    limit: 3,
    give: () => ({ soul: 10 }),
  },
  {
    name: '驭印 × 10',
    cost: 50,
    icon: 'dash',
    desc: '坐骑升级材料',
    limit: 3,
    give: () => ({ crest: 10 }),
  },
  {
    name: '光羽 × 10',
    cost: 50,
    icon: 'up',
    desc: '翅膀升级材料',
    limit: 3,
    give: () => ({ plume: 10 }),
  },
  { name: '行囊扩容', cost: 100, icon: 'gift', desc: '背包永久 +6 格，最多 4 次' },
]
export function stock(p, i) {
  if (i === 3) return p.premium ? 0 : 1
  if (i === 8) return 4 - p.packs
  return (i === 2 ? perks(p).blessBuys : offers[i].limit) - (p.daily.buys[i] || 0)
}
export function purchase(p, i) {
  const item = offers[i]
  if (!item) return
  if (i === 3 && p.premium) return '契约已生效'
  if (stock(p, i) <= 0) return i === 8 ? '行囊已扩到上限' : '今日已售罄'
  if (item.cost > p.gems) return '星钻不足，完成每日任务可获得星钻'
  p.gems -= item.cost
  p.vip += item.cost
  p.daily.buys[i] = (p.daily.buys[i] || 0) + 1
  const got = item.give ? grant(p, item.give(p)) : null
  if (i === 2) p.daily.extra += 600
  if (i === 3) p.premium = true
  if (i === 8) p.packs++
  return '已兑换 · ' + item.name + (got ? '　' + describe(got) : '')
}

// ── 每日任务与活跃宝箱 ─────────────────────────────────────────────
// 任务进度直接从每日计数里算，不需要逐条领取。活跃度够了开宝箱，宝箱给星钻和材料。
export const quests = [
  { name: '踏入永夜', goal: 1, pts: 10, of: () => 1 },
  { name: '神佑战斗 10 分钟', goal: 600, pts: 20, of: (p) => Math.floor(p.daily.bless) },
  { name: '击败 5 名领主', goal: 5, pts: 15, of: (p) => p.daily.bosses },
  { name: '通关翡翠林海', goal: 1, pts: 15, of: (p) => p.daily.runs[1] },
  { name: '守住熔火要塞', goal: 1, pts: 15, of: (p) => p.daily.runs[2] },
  { name: '陨星王座讨伐或扫荡', goal: 1, pts: 15, of: (p) => p.daily.runs[3] },
  { name: '强化装备 5 次', goal: 5, pts: 10, of: (p) => p.daily.forges },
  { name: '培养伙伴 5 次', goal: 5, pts: 10, of: (p) => p.daily.feeds },
]
export const activity = (p) => quests.reduce((sum, q) => sum + (q.of(p) >= q.goal ? q.pts : 0), 0)
export const chests = [
  { at: 20, gems: 10, gold: 1000 },
  { at: 40, gems: 15, soul: 6 },
  { at: 60, gems: 20, crest: 6 },
  { at: 80, gems: 25, plume: 6 },
  { at: 100, gems: 40, stone: 3 },
]
export const chestPoints = 20
export const chestReward = ({ at, ...reward }) => reward
export const chestReady = (p, i) => activity(p) >= chests[i].at && !((p.daily.chests >> i) & 1)
// 开一个活跃宝箱顺带发生的事：契约点和周常计数。一键领取也走这里。
export function chestOpened(p) {
  p.act += chestPoints
  p.weekly.chests++
}
export function openChest(p, i) {
  if (!chests[i] || !chestReady(p, i)) return
  p.daily.chests |= 1 << i
  chestOpened(p)
  return grant(p, chestReward(chests[i]))
}

// ── 周常任务 ─────────────────────────────────────────────────────
// 每周一 05:00 重置。五个任务，完成两个开第一个周宝箱，完成四个开第二个。
// 第二个宝箱里的伙伴材料由玩家选一种。
export const weekOf = (day) => Math.floor((day + 3) / 7)
export const weeklies = [
  { name: '开启 25 个活跃宝箱', goal: 25, of: (p) => p.weekly.chests },
  { name: '陨星王座推进 5 层', goal: 5, of: (p) => p.weekly.floors },
  { name: '熔火要塞三星通关 5 次', goal: 5, of: (p) => p.weekly.fort },
  { name: '翡翠林海三星通关 5 次', goal: 5, of: (p) => p.weekly.forest },
  { name: '洗炼 5 次', goal: 5, of: (p) => p.weekly.rerolls },
  { name: '神谕回廊通过 6 间', goal: 6, of: (p) => p.weekly.corridor?.best ?? 0 },
]
export const weeklyDone = (p) => weeklies.filter((q) => q.of(p) >= q.goal).length
export const weekChests = [
  { at: 2, gems: 50, stone: 4 },
  { at: 4, gems: 100, stone: 6 },
]
export const weekPick = 30
export const weekPicks = ['soul', 'crest', 'plume']
export const weekChestReady = (p, n) =>
  weeklyDone(p) >= weekChests[n].at && !((p.weekly.got >> n) & 1)
// i = 0 开第一个周宝箱；1、2、3 开第二个，并分别选灵魄、驭印、光羽。
export function openWeekChest(p, i) {
  const n = i ? 1 : 0
  if (i > weekPicks.length || !weekChestReady(p, n)) return
  const { at, ...reward } = weekChests[n]
  if (n) reward[weekPicks[i - 1]] = weekPick
  p.weekly.got |= 1 << n
  return grant(p, reward)
}

// ── 神谕回廊的周奖励 ────────────────────────────────────────────────
// 回廊本身（房间、预言、成绩）在 Codex 的 src/corridor.js。p.weekly.corridor 里的 runs 和 best 归它写，
// 这里只加一个 paid：本周已经发到第几档。按本周最好成绩补发，所以断线不丢、重复调用不多发。
// 要玩家自己选的奖励先记成「待选」（p.boon），离开回廊以后在日常页里选，不过期。
export const corridorTiers = [
  { rooms: 4, stone: 3 },
  { rooms: 8, mats: 1 },
  { rooms: 12, sets: 1, pages: 1 },
]
export const boonPick = 10 // 一份自选伙伴材料给多少
export const mythPages = 4 // 几张预言残页换一件自选神话套装件
export const boonNames = { mats: '自选伙伴材料', sets: '自选传说套装件', pages: '预言残页' }
export const corridorBest = (p) => p.weekly.corridor?.best ?? 0
export const corridorPaid = (p) => p.weekly.corridor?.paid ?? 0
// rooms 是这一局刚通过的间数。它和存档里的本周最好成绩取大的那个。
export function corridorReward(p, rooms = 0) {
  ensureEconomy(p)
  const reached = Math.max(Number.isInteger(rooms) ? rooms : 0, corridorBest(p))
  const from = corridorPaid(p)
  let paid = from
  while (paid < corridorTiers.length && reached >= corridorTiers[paid].rooms) paid++
  if (paid === from) return ''
  p.weekly.corridor ??= { runs: 0, best: 0 }
  p.weekly.corridor.paid = paid
  const parts = []
  for (const { rooms: _, stone, ...boons } of corridorTiers.slice(from, paid)) {
    if (stone) parts.push(describe(grant(p, { stone })))
    for (const key in boons) {
      p.boon[key] += boons[key]
      parts.push(boonNames[key] + ' +' + boons[key])
    }
  }
  return '神谕回廊第 ' + corridorTiers[paid - 1].rooms + ' 间 · ' + parts.join('　')
}
export function pickBoonMat(p, i) {
  if (!weekPicks[i]) return
  if (!p.boon.mats) return '没有待选的伙伴材料'
  p.boon.mats--
  return '神谕之选 · ' + describe(grant(p, { [weekPicks[i]]: boonPick }))
}

// ── 赛季契约 ─────────────────────────────────────────────────────
// 28 天一个赛季，30 阶。每开一个活跃宝箱 +20 契约点，80 点一阶：每天做满正好一阶多一点。
export const passTiers = 30
export const passStep = 80
export const passTier = (p, act = p.act) => Math.min(passTiers, Math.floor(act / passStep))
const passMats = ['soul', 'crest', 'plume', 'stone']
// gold（和逢五的 bonus 星钻）是普通奖励，其余是进阶奖励。
export function tierReward(t) {
  const big = t % 5 === 0
  return {
    gold: 1500 + 500 * t,
    bonus: big ? 15 : 0,
    gems: big ? 60 : 12,
    ore: 10 + 2 * t,
    mat: passMats[t % 4],
    count: big ? 12 : 5,
  }
}
export function passReward(t, paid) {
  const r = tierReward(t)
  if (paid) return { gems: r.gems, ore: r.ore, [r.mat]: r.count }
  return r.bonus ? { gold: r.gold, gems: r.bonus } : { gold: r.gold }
}
export function claimPass(p, paid) {
  const key = paid ? 'paid' : 'free',
    t = p[key] + 1
  if (t > passTier(p) || (paid && !p.premium)) return
  p[key] = t
  return grant(p, passReward(t, paid))
}

// ── 王座扫荡 ─────────────────────────────────────────────────────
export const sweepReward = (p) => ({
  gold: 100 * p.summit,
  ore: 2 + Math.floor(p.summit / 5),
  stone: 1 + Math.floor(p.summit / 50),
  plume: 3 + Math.floor(p.summit / 40),
})
export function sweep(p) {
  if (!p.summit) return '先通过陨星王座第 1 层'
  if (p.daily.sweeps >= perks(p).sweeps) return '今日扫荡次数已用完'
  p.daily.sweeps++
  p.daily.runs[3]++
  return '扫荡第 ' + p.summit + ' 层 · ' + describe(grant(p, sweepReward(p)))
}

// ── 换日 ─────────────────────────────────────────────────────────
export const fresh = () => ({
  bless: 0,
  dusk: 0,
  extra: 0,
  bosses: 0,
  runs: [0, 0, 0, 0],
  forges: 0,
  feeds: 0,
  sweeps: 0,
  buys: offers.map(() => 0),
  chests: 0,
})
export const freshWeek = () => ({ chests: 0, floors: 0, fort: 0, forest: 0, rerolls: 0, got: 0 })
export function ensureEconomy(p) {
  p.day ??= 0
  p.days ??= 0
  p.daily ??= fresh()
  p.week ??= 0
  p.weekly ??= freshWeek()
  p.stars ??= [0, 0, 0, 0]
  p.bank ??= { stone: 0, soul: 0, crest: 0, plume: 0 }
  p.wins ??= [0, 0, 0, 0]
  p.vip ??= 0
  p.act ??= 0
  p.season ??= 0
  p.clock ??= 0
  p.trove ??= 0
  p.packs ??= 0
  p.boon ??= { mats: 0, sets: 0, pages: 0 }
  return p
}
// 每次结算、每次操作、每次上线都会调用。时钟不是有限数（测试里常见）或没跨天时什么都不做。
export function touch(p, now) {
  ensureEconomy(p)
  if (!Number.isFinite(now)) return
  const day = dayOf(now)
  if (day <= p.day) return
  // 昨天没开的活跃宝箱自动入账；周宝箱和赛季结束时没领的契约奖励也一样。
  for (let i = 0; i < chests.length; i++) openChest(p, i)
  if (weekOf(day) !== p.week) {
    openWeekChest(p, 0)
    // 没来得及选材料的，三种平分。
    if (weekChestReady(p, 1)) {
      const { at, ...reward } = weekChests[1]
      for (const key of weekPicks) reward[key] = weekPick / weekPicks.length
      grant(p, reward)
    }
    // 回廊打到了却还没发的档位（比如断线时），换周前补上。
    corridorReward(p)
    p.week = weekOf(day)
    p.weekly = freshWeek()
  }
  if (seasonOf(day) !== p.season) {
    while (claimPass(p, false));
    while (claimPass(p, true));
    p.season = seasonOf(day)
    p.act = p.free = p.paid = 0
    p.premium = false
  }
  p.day = day
  p.days++
  p.vip += 10
  p.daily = fresh()
}
