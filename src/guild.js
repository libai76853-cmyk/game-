// 星盟（公会）的规则。这里全是纯函数加几个照着计划改内存对象的小函数：
// 不存东西，不读时钟，不认识数据库。公会、成员、个人三份数据由服务端保存，
// 这里只回答「这一步行不行、要花什么、能得什么」，服务端在一个事务里照着写。
//
// 字段沿用 docs/rounds/05-codex.md 的草案：
//   guild    { id, name, leaderId, xp, createdAt, week, weeklyXp, version }
//   member   { guildId, playerId, joinedAt, week, weeklyContribution, participated }
//   personal { playerId, contribution, research[5], rejoinAt, day, donations }
//
// 写进角色存档的只有一个字段：p.starmap，五条星图线当前生效的等级。
// stats(p) 和 perks(p) 只读它，不认识公会。不在星盟里的人，这五个数是 0。

export const guildOpen = 20 // 角色几级可以加入或创建
export const guildSize = 30 // 人数上限
export const guildPrice = 200 // 创建花的星钻
export const rejoinWait = 86400 // 退会后多久才能再加入，秒
export const donationsPerDay = 3
export const guildCap = 10 // 星盟最高等级，也是每条星图线的上限

// ── 等级 ─────────────────────────────────────────────────────────
// 升到第 L 级累计要 500 × L × (L − 1) 经验：2 级 1,000，5 级 10,000，10 级 45,000。
// 十个人每天捐满锻晶，一周 2,100 经验，五个月到 10 级；三十个人七周。
export const guildFloor = (level) => 500 * level * (level - 1)
export function guildLevel(xp = 0) {
  let level = 1
  while (level < guildCap && xp >= guildFloor(level + 1)) level++
  return level
}

// ── 加入和创建 ───────────────────────────────────────────────────
// size 是这个星盟现在的人数。now 和存档里的时间一样，是整数秒。
export function joinPlan(p, personal, size, now) {
  if (p.level < guildOpen) return { error: '角色 ' + guildOpen + ' 级开放星盟' }
  const wait = (personal?.rejoinAt ?? 0) - now
  if (wait > 0)
    return { error: '退会后 24 小时内不能加入，还要等 ' + Math.ceil(wait / 3600) + ' 小时' }
  if (size >= guildSize) return { error: '这个星盟已经满员' }
  return {}
}
export function foundPlan(p, personal, now) {
  const plan = joinPlan(p, personal, 0, now)
  if (plan.error) return plan
  if (p.gems < guildPrice) return { error: '创建星盟需要 ' + guildPrice + ' 星钻' }
  return { cost: { gems: guildPrice } }
}
// 离开或被请离时，personal.rejoinAt 该写成多少。
export const rejoinAt = (now) => now + rejoinWait

// 星钻花出去照常算特权点，和商店一个规矩。
export function pay(p, cost) {
  for (const key in cost) p[key] -= cost[key]
  if (cost.gems) p.vip = (p.vip || 0) + cost.gems
}

// ── 捐献 ─────────────────────────────────────────────────────────
// 每天三次，三种里随便挑。锻晶和金币是给多出来的资源一个去处，星钻是想快一点的人的选择。
export const donations = [
  { name: '锻晶', cost: { ore: 100 }, contribution: 10, guildXp: 10 },
  { name: '金币', cost: { gold: 20000 }, contribution: 10, guildXp: 10 },
  { name: '星钻', cost: { gems: 20 }, contribution: 30, guildXp: 30 },
]
// 今天已经捐了几次。personal.day 记的是上次捐献那天的 p.day，所以调用前要先 touch(p, now)。
export const donated = (p, personal) => (personal?.day === p.day ? personal.donations : 0)
export function donationPlan(p, guild, member, personal, i) {
  if (!guild || !member || !personal) return { error: '还没有加入星盟' }
  const gift = donations[i]
  if (!gift) return { error: '没有这种捐献' }
  const used = donated(p, personal)
  if (used >= donationsPerDay) return { error: '今天的 ' + donationsPerDay + ' 次捐献已经用完' }
  for (const key in gift.cost) if (!(p[key] >= gift.cost[key])) return { error: gift.name + '不足' }
  return {
    cost: gift.cost,
    contribution: gift.contribution,
    guildXp: gift.guildXp,
    day: p.day, // 写回 personal.day
    donations: used + 1, // 写回 personal.donations
    text: '捐献' + gift.name + ' · 贡献 +' + gift.contribution + '　星盟经验 +' + gift.guildXp,
  }
}
// 照计划改四个对象。服务端也可以只用 donationPlan，自己在事务里写。
// week 是 weekOf(now)：成员这一周的计数如果还是上周的，先清掉再记。
export function donate(p, guild, member, personal, i, week = guild?.week) {
  const plan = donationPlan(p, guild, member, personal, i)
  if (plan.error) return plan
  pay(p, plan.cost)
  personal.contribution += plan.contribution
  personal.day = plan.day
  personal.donations = plan.donations
  if (guild.week !== week) Object.assign(guild, { week, weeklyXp: 0 })
  if (member.week !== week) Object.assign(member, { week, weeklyContribution: 0 })
  member.weeklyContribution += plan.contribution
  member.participated = true
  guild.xp += plan.guildXp
  guild.weeklyXp += plan.guildXp
  return plan
}

// ── 星图 ─────────────────────────────────────────────────────────
// 五条线各十级，用个人贡献点。能点到几级看星盟等级；点过的跟人走，换一个星盟照样生效。
// 攻击和生命各 +5% 是星盟里唯一直接进战斗的东西，不超过两周的养成。
export const starmap = [
  { name: '金币获取', each: '+1%', bonus: { gold: 0.01 } },
  { name: '经验获取', each: '+0.5%', bonus: { xp: 0.005 } },
  { name: '攻击', each: '+0.5%', bonus: { atkPct: 0.005 } },
  { name: '生命', each: '+0.5%', bonus: { hpPct: 0.005 } },
  { name: '离线上限', each: '+10 分钟', away: 10 },
]
export const researchCost = (level) => 30 * level // 升到第 level 级花多少贡献
const clamp = (n) => Math.min(guildCap, Math.max(0, Math.floor(Number(n) || 0)))
export const starLevels = (p) => starmap.map((_, i) => clamp(p.starmap?.[i]))
// 攻击、生命、金币、经验的加成，形状和装备、伙伴的属性包一样。
export function starBonus(p) {
  const out = {}
  starLevels(p).forEach((level, i) => {
    for (const key in starmap[i].bonus) out[key] = starmap[i].bonus[key] * level
  })
  return out
}
// 离线收益上限多出来的分钟数。
export const starAway = (p) =>
  starLevels(p).reduce((sum, level, i) => sum + (starmap[i].away || 0) * level, 0)
export function researchPlan(guild, member, personal, i) {
  if (!guild || !member || !personal) return { error: '还没有加入星盟' }
  if (!starmap[i]) return { error: '没有这条星图' }
  const level = clamp(personal.research[i]) + 1
  if (level > guildCap) return { error: starmap[i].name + '已经点满' }
  if (level > guildLevel(guild.xp)) return { error: '星盟要先升到 ' + level + ' 级' }
  const cost = researchCost(level)
  if (!(personal.contribution >= cost))
    return { error: '贡献不足，还差 ' + (cost - (personal.contribution || 0)) }
  return { cost, level, text: '星图 · ' + starmap[i].name + ' ' + level + ' 级' }
}
// 把个人的星图抄到角色存档上。登录时、加入或离开星盟后、点了星图后各调一次。
// member 为空表示不在任何星盟里：星图保留在 personal 上，但不生效。
export function syncStarmap(p, personal, member) {
  p.starmap = starmap.map((_, i) => (member ? clamp(personal?.research?.[i]) : 0))
  return p.starmap
}
export function research(p, guild, member, personal, i) {
  const plan = researchPlan(guild, member, personal, i)
  if (plan.error) return plan
  personal.contribution -= plan.cost
  personal.research[i] = plan.level
  syncStarmap(p, personal, member)
  return plan
}

// ── 周结 ─────────────────────────────────────────────────────────
// 全会这一周的经验到线，本周捐过的成员人人有份，不看捐了多少。
// 五个人每天捐满锻晶正好到第三档；一个人撑不到第一档，除非捐星钻。
// 只发给结算时还在会里的成员：中途换星盟的人，这一周只在新的那边领。
export const weekGoals = [
  { xp: 300, contribution: 20 },
  { xp: 600, contribution: 20, reward: { stone: 2 } },
  { xp: 1000, contribution: 20, reward: { gems: 30, stone: 3 } },
]
// 返回 { tier, contribution, reward }。reward 交给 grant(p, reward)，contribution 加到 personal 上。
// member.week 和 guild.week 对不上，说明这位成员本周没有动过，participated 是上周留下的。
export function weeklyGrant(guild, member) {
  const out = { tier: 0, contribution: 0, reward: {} }
  if (!guild || !member?.participated || member.week !== guild.week) return out
  for (const goal of weekGoals) {
    if (!(guild.weeklyXp >= goal.xp)) break
    out.tier++
    out.contribution += goal.contribution
    for (const key in goal.reward) out.reward[key] = (out.reward[key] || 0) + goal.reward[key]
  }
  return out
}
