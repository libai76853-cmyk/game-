import { ensureGear, strength, putOnBest, salvage, slots } from './equipment.js'

export const offers = [
  { name: '星辉宝匣', cost: 25, desc: '金币 × 1,500', icon: 'coin' },
  { name: '熔金矿箱', cost: 40, desc: '锻晶 × 25', icon: 'gem' },
  { name: '丰饶祝福', cost: 60, desc: '战斗金币和经验翻倍，持续 30 分钟', icon: 'sun' },
  { name: '神谕契约', cost: 120, desc: '永久解锁本角色的契约进阶奖励', icon: 'crown' },
]
export const xpGoal = (l) => 75 + 25 * l
export function stats(p) {
  const [s, a, r] = p.gear
  const [blade, armor, ring] = (p.outfit || [null, null, null]).map(strength)
  const atk = Math.round((35 + 6 * p.level + 9 * s + blade) * (1 + 0.12 * Math.floor(s / 5)))
  const max = Math.round(
    (600 + 80 * p.level + 110 * a + armor * 12) * (1 + 0.12 * Math.floor(a / 5)),
  )
  const crit = Math.min(0.75, 0.1 + r * 0.025 + ring * 0.002)
  const mult = 1.6 + 0.08 * r + ring * 0.018
  return { atk, max, crit, mult, power: Math.round(atk * 12 * (1 + crit * (mult - 1)) + max * 0.8) }
}
export function cost(rank) {
  return { gold: Math.round(100 * 1.32 ** rank), ore: 2 + Math.floor(rank * 1.5) }
}
export function profile(name) {
  return ensureGear({
    name,
    level: 1,
    xp: 0,
    gold: 850,
    ore: 12,
    gems: 120,
    gear: [0, 0, 0],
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
  const minutes = p.last ? Math.min(480, Math.max(0, Math.floor((now - p.last) / 60))) : 0
  p.last = now
  if (minutes < 1) return
  const gold = minutes * (6 + p.level),
    ore = Math.floor(minutes / 6)
  p.gold += gold
  p.ore += ore
  return { gold, ore, minutes }
}
export const mission = (p) => ({
  target: (p.claims + 1) * 5,
  gem: 15 + 5 * Math.min(5, p.claims),
  gold: 200 + p.claims * 50,
})
export const tierReward = (t) => ({ gold: 300 * t, gems: 10 + 2 * t, ore: 8 + t * 4 })
// The interface and the server use the same projections. The server recomputes
// each projection from the current profile, never from client-provided costs.
export function rewards(p) {
  const claims = Math.max(p.claims, Math.floor(p.kills / 5))
  const free = Math.min(10, p.bosses)
  const paid = p.premium ? free : p.paid
  const bounties = claims - p.claims
  const count = bounties + free - p.free + paid - p.paid
  // Bounty gold is an arithmetic series. Gem growth stops at the sixth bounty.
  let gold = bounties * (200 + 25 * (claims + p.claims - 1))
  let gems = bounties * 40
  let ore = 0
  for (let i = p.claims; i < Math.min(5, claims); i++) gems -= 25 - i * 5
  for (let t = p.free + 1; t <= free; t++) gold += tierReward(t).gold
  for (let t = p.paid + 1; t <= paid; t++) {
    const reward = tierReward(t)
    ore += reward.ore
    gems += reward.gems
  }
  return { claims, free, paid, count, gold, gems, ore }
}
function claimAll(p) {
  const r = rewards(p)
  p.gold += r.gold
  p.gems += r.gems
  p.ore += r.ore
  p.claims = r.claims
  p.free = r.free
  p.paid = r.paid
  return r
}
export function forgePlan(p) {
  const gear = p.gear.slice()
  let gold = 0,
    ore = 0,
    count = 0
  while (Math.min(...gear) < 20) {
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
  return f.count
}

export const bulkActions = ['claimAll', 'forgeAll', 'equipAll', 'salvageAll', 'grow']
function bulk(p, type) {
  if (type === 'claimAll') {
    const r = claimAll(p)
    if (!r.count) return '暂无可领取的奖励'
    return (
      '领取 ' +
      r.count +
      ' 份 · 金币 +' +
      r.gold +
      ' 星钻 +' +
      r.gems +
      (r.ore ? ' 锻晶 +' + r.ore : '')
    )
  }
  if (type === 'salvageAll') {
    const { count, ore } = salvage(p)
    return count ? '分解 ' + count + ' 件 · 锻晶 +' + ore : '没有可分解的备用装备'
  }
  const before = stats(p).power
  const gifts = type === 'grow' ? claimAll(p).count : 0
  const worn = type !== 'forgeAll' ? putOnBest(p) : 0
  const ranks = type !== 'equipAll' ? forgeAll(p) : 0
  const parts = []
  if (gifts) parts.push('领取 ' + gifts + ' 份')
  if (worn) parts.push('穿戴 ' + worn + ' 件')
  if (ranks) parts.push('强化 ' + ranks + ' 次')
  if (worn || ranks) parts.push('战力 +' + (stats(p).power - before))
  if (parts.length) return parts.join(' · ')
  if (type === 'equipAll') return '已穿戴最强装备'
  return p.gear.every((rank) => rank === 20) ? '全部部位已满级' : '强化材料不足'
}
export function transact(p, type, i, now) {
  if (bulkActions.includes(type) && (i === undefined || i === 0)) return bulk(p, type)
  if (!Number.isInteger(i) || i < 0) return
  if (type === 'forge' && i < 3 && p.gear[i] < 20) {
    let { gold, ore } = cost(p.gear[i])
    if (p.gold < gold || p.ore < ore) return '锻造材料不足'
    p.gold -= gold
    p.ore -= ore
    p.gear[i]++
    return slots[i] + '强化至 +' + p.gear[i]
  }
  if (type === 'buy' && i < offers.length) {
    const item = offers[i]
    if (i === 3 && p.premium) return '契约已生效'
    if (item.cost > p.gems) return '星钻不足，完成悬赏可获得星钻'
    p.gems -= item.cost
    if (i === 0) p.gold += 1500
    if (i === 1) p.ore += 25
    if (i === 2) p.bonus = Math.max(now, p.bonus) + 1800
    if (i === 3) p.premium = true
    return '已兑换 · ' + item.name
  }
  if (type === 'claim') {
    const m = mission(p)
    if (p.kills < m.target) return '悬赏尚未完成'
    p.claims++
    p.gems += m.gem
    p.gold += m.gold
    return '悬赏完成 · 星钻 +' + m.gem + ' 金币 +' + m.gold
  }
  if (type === 'pass' && i <= 1) {
    const key = i ? 'paid' : 'free',
      t = p[key] + 1
    if (t > 10 || t > p.bosses || (i && !p.premium)) return '奖励尚未解锁'
    const r = tierReward(t)
    if (i) {
      p.ore += r.ore
      p.gems += r.gems
    } else p.gold += r.gold
    p[key] = t
    return '已领取契约第 ' + t + ' 阶奖励'
  }
}
