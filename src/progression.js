// 成长与结算。把装备、伙伴、经济三块拼成战斗和界面要用的那几个函数：
//   stats(p)                       战斗属性
//   settle(a, mob, world, now)     一次击杀结算什么
//   trialReward(p, mode, …)        一次秘境通关结算什么
//   transact(p, type, i, now)      玩家的每一个养成操作
import {
  ensureGear,
  gearBonus,
  attributes,
  merge,
  putOnBest,
  salvage,
  slots,
  rollLoot,
  wear,
  toggleLock,
  reroll,
  inscribe,
  itemName,
  skillMods,
} from './equipment.js'
import {
  ensureCompanions,
  companionBonus,
  feedPet,
  pickPet,
  feedMount,
  feedWing,
  nurture,
  pets,
} from './companions.js'
import {
  ensureEconomy,
  touch,
  perks,
  grant,
  describe,
  purchase,
  chests,
  chestReady,
  chestReward,
  chestPoints,
  openChest,
  chestOpened,
  openWeekChest,
  corridorReward,
  pickBoonMat,
  passTier,
  passReward,
  claimPass,
  sweep,
} from './economy.js'
import { ensureStory, claimChapter, claimGift, pickBoonGear } from './story.js'
import { starBonus } from './guild.js'
export { offers, tierReward, corridorReward } from './economy.js'

export const levelCap = 100
export const rerollLevel = 18
// 四次方项只在高等级起作用，用来把满级推到重度玩家的两个月以后。探针给出每一天的实际等级。
export const xpGoal = (l) => Math.round(40 + 6 * l * l + 0.001 * l ** 4)
const ensure = (p) => ensureStory(ensureCompanions(ensureEconomy(ensureGear(p))))
export function stats(p) {
  if (!p.daily || p.gifts === undefined) ensure(p) // 旧存档第一次被读到时补齐新字段
  // 星图是星盟里唯一进战斗的东西。不在星盟里的人 p.starmap 全是 0。
  const b = merge(merge(gearBonus(p), companionBonus(p)), starBonus(p))
  // mods 是给战斗用的技能修正，现在只有六件套会给。战斗端会把越界的值截回合法范围。
  return { ...attributes(p.level, b), gold: b.gold, xp: b.xp, drop: b.drop, mods: skillMods(p) }
}
// 强化上限跟着角色等级走。第一周缺锻晶，之后缺金币。
export const forgeCap = (p) => Math.min(levelCap + 10, p.level + 10)
export function cost(rank) {
  return {
    gold: Math.round(60 + 0.6 * (rank + 1) ** 3),
    ore: 2 + Math.floor(rank / 2 + (rank * rank) / 40),
  }
}
export function profile(name) {
  return ensure({
    name,
    level: 1,
    xp: 0,
    gold: 850,
    ore: 12,
    gems: 120,
    gear: [0, 0, 0, 0, 0, 0],
    kills: 0,
    bosses: 0,
    claims: 0,
    premium: false,
    bonus: 0,
    free: 0,
    paid: 0,
    best: 0,
    last: 0,
  })
}
export function away(p, now) {
  ensure(p)
  const minutes = p.last ? Math.min(perks(p).away, Math.max(0, Math.floor((now - p.last) / 60))) : 0
  p.last = now
  touch(p, now)
  if (minutes < 1) return
  const gold = minutes * (6 + p.level),
    ore = Math.floor(minutes / 6)
  p.gold += gold
  p.ore += ore
  return { gold, ore, minutes }
}

// ── 一次击杀结算什么 ───────────────────────────────────────────────
// 收益按战斗时间算，不按击杀数算：两次击杀之间过了多久，就结算多久的金币和经验。
// 这样怪物血量、波次、同场人数怎么改，每天的产出都不变，战斗和经济可以各调各的。
const PULSE = 1.5 // 进场后第一次击杀按 1.5 秒结算
const LULL = 30 // 两次击杀之间最多结算 30 秒，站着不动没有收益
const DUSK = 0.2 // 神佑时间用完以后进入余晖：收益两成
const DUSK_SPAN = 7200 // 余晖每天最多两小时
const SPENT = 0.02 // 余晖也用完以后，只剩一点零头。挂一整天不会比认真玩两小时多多少
const XP_RATE = 16 // 每秒经验
const goldRate = (level) => 8 + 2.5 * level // 每秒金币
const ORE_EVERY = 5 // 每多少秒一颗锻晶
const LOOT_EVERY = 45 // 每多少秒一件装备
const round = (n, digits) => +n.toFixed(digits)
export const blessLeft = (p) => Math.max(0, perks(p).bless + p.daily.extra - p.daily.bless)
function gain(p, xp) {
  p.xp += xp
  let level = false
  while (p.level < levelCap && p.xp >= xpGoal(p.level)) {
    p.xp -= xpGoal(p.level)
    p.level++
    level = true
  }
  if (p.level >= levelCap) p.xp = Math.min(p.xp, xpGoal(p.level) - 1)
  return level
}
export function settle(a, mob, world, now) {
  const p = ensure(a.p)
  touch(p, now)
  const at = Number.isFinite(now) ? now : (a.paid ?? 0) + PULSE
  const elapsed = a.paid === undefined ? PULSE : Math.min(LULL, Math.max(0, at - a.paid))
  a.paid = at
  const blessed = Math.min(elapsed, blessLeft(p))
  const dusk = Math.min(elapsed - blessed, Math.max(0, DUSK_SPAN - p.daily.dusk))
  const worth = blessed + dusk * DUSK + (elapsed - blessed - dusk) * SPENT
  p.daily.bless = round(p.daily.bless + blessed, 2)
  p.daily.dusk = round(p.daily.dusk + dusk, 2)
  const s = stats(p)
  // 同场每多一名参战的玩家 +10%，最多 +30%。站着没出手的人不算，否则挂在场里就能给队友加收益。
  let fighters = 0
  for (const b of world.players.values()) if (b.active) fighters++
  const party = 1 + 0.1 * Math.min(3, Math.max(0, fighters - 1))
  const gold = Math.round(goldRate(p.level) * worth * (1 + s.gold) * party)
  const xp = Math.round(XP_RATE * worth * (1 + s.xp) * party)
  const clock = p.clock + worth
  const ore = Math.floor(clock / ORE_EVERY)
  p.clock = round(clock - ore * ORE_EVERY, 3)
  p.kills++
  if (mob.boss) {
    p.bosses++
    p.daily.bosses++
  }
  p.gold += gold
  p.ore += ore
  const level = gain(p, xp)
  let drop
  if (mob.sovereign) drop = rollLoot(p, true, world.trial.floor)
  else {
    p.trove = round(p.trove + (worth * (1 + s.drop)) / LOOT_EVERY, 4)
    if (!p.firstBlade || p.trove >= 1) {
      if (p.firstBlade) p.trove = round(p.trove - 1, 4)
      drop = rollLoot(p, mob.boss)
    }
  }
  return { gold, xp, ore, level, drop }
}

// ── 一次秘境通关结算什么 ───────────────────────────────────────────
// 王座每层只能打一次，所以全是首通奖励。林海和要塞每天前几次有奖励，之后只记成绩。
// 王座不给经验，金币和锻晶也只给一点：否则爬塔的奖励会直接变成继续爬塔的战力，一口气爬到顶。
export function trialReward(p, mode, win, stars, floor = 0) {
  touch(ensure(p), p.last)
  if (!win) return { ore: 0, gems: 0, text: '' }
  p.wins[mode]++
  p.stars[mode] = Math.max(p.stars[mode], stars)
  if (mode === 3) p.weekly.floors++
  else if (stars >= 3) p.weekly[mode === 1 ? 'forest' : 'fort']++
  const paid = mode === 3 || p.daily.runs[mode] < perks(p).runs
  p.daily.runs[mode]++
  if (!paid) return { ore: 0, gems: 0, text: '今日奖励次数已用完 · 仅记录成绩' }
  const big = floor % 5 === 0
  const r =
    mode === 3
      ? {
          gold: 100 + 20 * floor,
          ore: 2 * stars,
          gems: stars + (big ? 10 : 0),
          stone: big ? 2 : 0,
          plume: big ? 5 : 2,
        }
      : mode === 1
        ? { ore: 3 * stars, gems: stars, crest: 2 + 2 * stars }
        : { ore: 2 * stars, gems: 3 * stars, soul: 2 + 2 * stars }
  grant(p, r)
  return { ...r, text: describe(r) }
}

// ── 悬赏、契约、宝箱：可领取的东西 ──────────────────────────────────
// 悬赏按累计击杀走，间隔越来越长：第 n 次需要累计 5·n·(n+1)·(1 + n/40) 次击杀（10、32、65、110…）。
// 它是唯一按击杀数发的奖励，所以要钝：后段是三次方，击杀速度变三成，悬赏的份数只变一成。
// 探针 --income 的最后一行是它占星钻收入的比例，战斗那边改了击杀节奏以后看一眼。
const bountyAt = (n) => Math.round(5 * n * (n + 1) * (1 + n / 40))
const bounty = (n) => ({ gold: 200 + 100 * n, gems: 20 })
export const mission = (p) => {
  const r = bounty(p.claims)
  return { target: bountyAt(p.claims + 1), gem: r.gems, gold: r.gold }
}
// 界面和服务端用同一份投影。服务端每次都从当前角色重新计算，不信任客户端。
export function rewards(p) {
  const gifts = []
  let claims = p.claims
  while (p.kills >= bountyAt(claims + 1)) gifts.push(bounty(claims++))
  let boxes = 0
  for (let i = 0; i < chests.length; i++)
    if (chestReady(p, i)) {
      boxes |= 1 << i
      gifts.push(chestReward(chests[i]))
    }
  // 开宝箱会涨契约点，所以先算宝箱，再算契约能领到第几阶。
  const tier = passTier(p, p.act + chestPoints * (gifts.length - (claims - p.claims)))
  const free = Math.max(p.free, tier)
  const paid = p.premium ? Math.max(p.paid, tier) : p.paid
  for (let t = p.free + 1; t <= free; t++) gifts.push(passReward(t, false))
  for (let t = p.paid + 1; t <= paid; t++) gifts.push(passReward(t, true))
  const total = { gold: 0, gems: 0, ore: 0, stone: 0, soul: 0, crest: 0, plume: 0 }
  for (const gift of gifts) for (const key in gift) total[key] += gift[key]
  return { ...total, claims, free, paid, boxes, count: gifts.length }
}
function claimAll(p) {
  const r = rewards(p)
  const { claims, free, paid, boxes, count, ...total } = r
  grant(p, total)
  p.claims = claims
  p.free = free
  p.paid = paid
  for (let i = 0; i < chests.length; i++) if ((boxes >> i) & 1) chestOpened(p)
  p.daily.chests |= boxes
  return { count, text: describe(total) }
}

export function forgePlan(p) {
  const gear = slots.map((_, i) => p.gear[i] || 0)
  const top = forgeCap(p)
  let gold = 0,
    ore = 0,
    count = 0
  while (Math.min(...gear) < top) {
    const i = gear.indexOf(Math.min(...gear))
    const price = cost(gear[i])
    if (gold + price.gold > p.gold || ore + price.ore > p.ore) break
    gold += price.gold
    ore += price.ore
    gear[i]++
    count++
  }
  return { gear, count, gold, ore }
}
function forgeAll(p) {
  const f = forgePlan(p)
  p.gear = f.gear
  p.gold -= f.gold
  p.ore -= f.ore
  p.daily.forges += f.count
  return f.count
}

// 不带参数的一键操作。结算界面上也允许使用，客户端按这个名单直接转发。
export const bulkActions = [
  'claimAll',
  'forgeAll',
  'equipAll',
  'salvageAll',
  'grow',
  'nurture',
  'sweep',
]
function bulk(p, type) {
  if (type === 'claimAll') {
    const r = claimAll(p)
    return r.count ? '领取 ' + r.count + ' 份 · ' + r.text : '暂无可领取的奖励'
  }
  if (type === 'salvageAll') {
    const { count, ore, stone } = salvage(p)
    if (!count) return '没有可分解的备用装备'
    return '分解 ' + count + ' 件 · 锻晶 +' + ore + (stone ? '　洗炼石 +' + stone : '')
  }
  if (type === 'sweep') return sweep(p)
  if (type === 'nurture') {
    const before = stats(p).power
    const fed = nurture(p)
    return fed ? '培养 ' + fed + ' 次 · 战力 +' + (stats(p).power - before) : '培养材料不足'
  }
  const before = stats(p).power
  let gifts = 0,
    worn = 0,
    ranks = 0,
    fed = 0
  // 强化和培养本身会完成每日任务、开出新的宝箱，所以一键养成要多转几圈，直到没有东西可做。
  for (let round = 0; round < 4; round++) {
    const done = [
      type === 'grow' ? claimAll(p).count : 0,
      type !== 'forgeAll' ? putOnBest(p) : 0,
      type !== 'equipAll' ? forgeAll(p) : 0,
      type === 'grow' ? nurture(p) : 0,
    ]
    gifts += done[0]
    worn += done[1]
    ranks += done[2]
    fed += done[3]
    if (type !== 'grow' || !done.some(Boolean)) break
  }
  const parts = []
  if (gifts) parts.push('领取 ' + gifts + ' 份')
  if (worn) parts.push('穿戴 ' + worn + ' 件')
  if (ranks) parts.push('强化 ' + ranks + ' 次')
  if (fed) parts.push('培养 ' + fed + ' 次')
  if (worn || ranks || fed) parts.push('战力 +' + (stats(p).power - before))
  if (parts.length) return parts.join(' · ')
  if (type === 'equipAll') return '已穿戴最强装备'
  return slots.every((_, i) => p.gear[i] >= forgeCap(p)) ? '强化已到当前等级上限' : '强化材料不足'
}

// 带一个整数参数的操作。名字就是消息类型，客户端按 actions 名单转发 { t, i }。
const single = {
  forge(p, i) {
    if (i >= slots.length) return
    const rank = p.gear[i] || 0
    if (rank >= forgeCap(p)) return '强化不能超过角色等级 + 10'
    const { gold, ore } = cost(rank)
    if (p.gold < gold || p.ore < ore) return '锻造材料不足'
    p.gold -= gold
    p.ore -= ore
    p.gear[i] = rank + 1
    p.daily.forges++
    return slots[i] + '强化至 +' + p.gear[i]
  },
  buy: purchase,
  claim(p) {
    const m = mission(p)
    if (p.kills < m.target) return '悬赏尚未完成'
    p.claims++
    p.gems += m.gem
    p.gold += m.gold
    return '悬赏完成 · 星钻 +' + m.gem + ' 金币 +' + m.gold
  },
  pass(p, i) {
    if (i > 1) return
    const t = p[i ? 'paid' : 'free'] + 1
    const got = claimPass(p, !!i)
    return got ? '契约第 ' + t + ' 阶 · ' + describe(got) : '奖励尚未解锁'
  },
  chest(p, i) {
    if (i >= chests.length) return
    const got = openChest(p, i)
    return got ? '活跃宝箱 · ' + describe(got) : '活跃度不足或已领取'
  },
  // i = 部位 × 4 + 第几条词条
  reroll(p, i) {
    if (i >= slots.length * 4) return
    if (p.level < rerollLevel) return '角色 ' + rerollLevel + ' 级开放洗炼'
    const stones = p.bank.stone
    const note = reroll(p, i >> 2, i & 3)
    if (p.bank.stone < stones) {
      p.rerolls++
      p.weekly.rerolls++
    }
    return note
  },
  // i = 装备编号
  wear(p, i) {
    const item = wear(p, i)
    return item && '已穿戴并上锁 · ' + itemName(item)
  },
  lock(p, i) {
    const item = toggleLock(p, i)
    return item && (item.lock ? '已上锁 · ' : '已解锁 · ') + itemName(item)
  },
  // i = 背包里那件套装装备的编号
  inscribe: (p, i) => inscribe(p, i),
  petFeed: (p, i) => (i < pets.length ? feedPet(p, i) : undefined),
  petPick: (p, i) => (i < pets.length ? pickPet(p, i) : undefined),
  mountFeed: (p, i) => (i ? undefined : feedMount(p)),
  wingFeed: (p, i) => (i ? undefined : feedWing(p)),
  // i = 选哪一套
  chapter: (p, i) => claimChapter(p, i),
  gift: (p, i) => (i ? undefined : claimGift(p)),
  // i = 0 第一个周宝箱；1–3 第二个周宝箱并选材料
  weekly(p, i) {
    const got = openWeekChest(p, i)
    return i > 3 ? undefined : got ? '周常宝箱 · ' + describe(got) : '周常任务完成数不足或已领取'
  },
  // 神谕回廊。奖励平时由战斗那边在通过第 4、8、12 间时调 corridorReward 发；
  // oracleClaim 是同一件事的手动入口，按本周最好成绩补发，发过的不会再发。
  oracleClaim: (p, i) => (i ? undefined : corridorReward(p) || '没有可以领取的回廊奖励'),
  // i = 0、1、2：灵魄、驭印、光羽
  oracleMat: (p, i) => pickBoonMat(p, i),
  // i = 部位 × 4 + 套装
  oracleSet: (p, i) => pickBoonGear(p, i, false),
  oracleMyth: (p, i) => pickBoonGear(p, i, true),
}
export const actions = Object.keys(single)
export function transact(p, type, i, now) {
  if (bulkActions.includes(type) && (i === undefined || i === 0)) {
    touch(ensure(p), now)
    return bulk(p, type)
  }
  if (!Number.isInteger(i) || i < 0 || !Object.hasOwn(single, type)) return
  touch(ensure(p), now)
  return single[type](p, i)
}
