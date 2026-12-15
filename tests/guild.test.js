import test from 'node:test'
import assert from 'node:assert/strict'
import { profile, stats } from '../src/progression.js'
import { perks, touch, grant, describe, weekOf, DAY } from '../src/economy.js'
import {
  guildLevel,
  guildFloor,
  guildCap,
  guildPrice,
  joinPlan,
  foundPlan,
  rejoinAt,
  donations,
  donationPlan,
  donate,
  researchCost,
  researchPlan,
  research,
  syncStarmap,
  starLevels,
  weekGoals,
  weeklyGrant,
} from '../src/guild.js'

// 周四下午。服务端保存的三份数据，照第 5 轮的字段草案摆。
const now = 1000 * 7 * DAY + 4 * DAY + 3600
function seat(level = 30) {
  const p = profile('a')
  Object.assign(p, { level, ore: 1000, gold: 100000, gems: 100 })
  touch(p, now)
  const week = weekOf(now)
  const guild = {
    id: 1,
    name: '星盟',
    leaderId: 7,
    xp: 0,
    createdAt: 0,
    week,
    weeklyXp: 0,
    version: 1,
  }
  const member = {
    guildId: 1,
    playerId: 7,
    joinedAt: 0,
    week,
    weeklyContribution: 0,
    participated: false,
  }
  const personal = {
    playerId: 7,
    contribution: 0,
    research: [0, 0, 0, 0, 0],
    rejoinAt: 0,
    day: 0,
    donations: 0,
  }
  return { p, guild, member, personal }
}

test('guild level follows total experience and stops at ten', () => {
  assert.deepEqual(
    [0, 999, 1000, 2999, 3000, 44999, 45000, 9e9].map(guildLevel),
    [1, 1, 2, 2, 3, 9, 10, 10],
  )
  assert.equal(guildFloor(guildCap), 45000)
})

test('joining needs level twenty, a free seat and a day since leaving', () => {
  const { p, personal } = seat(19)
  assert.match(joinPlan(p, personal, 0, now).error, /20 级/)
  p.level = 20
  assert.deepEqual(joinPlan(p, personal, 29, now), {})
  assert.match(joinPlan(p, personal, 30, now).error, /满员/)
  personal.rejoinAt = rejoinAt(now)
  assert.match(joinPlan(p, personal, 0, now + 3600).error, /还要等 23 小时/)
  assert.deepEqual(joinPlan(p, personal, 0, now + DAY), {})
  // 从没进过星盟的人还没有个人记录。
  assert.deepEqual(joinPlan(p, undefined, 0, now), {})
  assert.match(foundPlan(p, personal, now + DAY).error, /200 星钻/)
  p.gems = guildPrice
  assert.deepEqual(foundPlan(p, personal, now + DAY), { cost: { gems: 200 } })
})

test('a donation plan names the price and the gain without touching anything', () => {
  const { p, guild, member, personal } = seat()
  const before = JSON.stringify([p, guild, member, personal])
  const plan = donationPlan(p, guild, member, personal, 0)
  assert.deepEqual(
    { ...plan, text: undefined },
    {
      cost: { ore: 100 },
      contribution: 10,
      guildXp: 10,
      day: p.day,
      donations: 1,
      text: undefined,
    },
  )
  assert.equal(plan.text, '捐献锻晶 · 贡献 +10　星盟经验 +10')
  assert.equal(JSON.stringify([p, guild, member, personal]), before)
  assert.equal(donationPlan(p, guild, member, personal, 3).error, '没有这种捐献')
  assert.equal(donationPlan(p, null, null, personal, 0).error, '还没有加入星盟')
  p.gold = 19999
  assert.equal(donationPlan(p, guild, member, personal, 1).error, '金币不足')
})

test('three donations a day: resources go, contribution and guild experience come', () => {
  const { p, guild, member, personal } = seat()
  assert.equal(donate(p, guild, member, personal, 0).contribution, 10)
  assert.equal(donate(p, guild, member, personal, 1).guildXp, 10)
  assert.equal(donate(p, guild, member, personal, 2).donations, 3)
  assert.deepEqual([p.ore, p.gold, p.gems, p.vip], [900, 80000, 80, 30])
  assert.deepEqual([personal.contribution, personal.donations, personal.day], [50, 3, p.day])
  assert.deepEqual([member.weeklyContribution, member.participated], [50, true])
  assert.deepEqual([guild.xp, guild.weeklyXp], [50, 50])
  assert.match(donate(p, guild, member, personal, 0).error, /已经用完/)
  assert.equal(p.ore, 900)
  // 第二天早上五点以后又是三次。
  touch(p, now + DAY)
  assert.equal(donate(p, guild, member, personal, 0).donations, 1)
  // 跨周：这一周的计数从头算，累计的不动。
  const later = now + 7 * DAY
  touch(p, later)
  donate(p, guild, member, personal, 0, weekOf(later))
  assert.deepEqual(
    [guild.week, guild.weeklyXp, guild.xp, member.week, member.weeklyContribution],
    [weekOf(later), 10, 70, weekOf(later), 10],
  )
  assert.equal(personal.contribution, 70)
})

test('star map lines cost contribution, wait for the guild level and stop at ten', () => {
  const { p, guild, member, personal } = seat()
  assert.match(researchPlan(guild, member, personal, 2).error, /贡献不足，还差 30/)
  personal.contribution = 1000
  assert.equal(researchPlan(guild, member, personal, 5).error, '没有这条星图')
  assert.deepEqual(research(p, guild, member, personal, 2), {
    cost: 30,
    level: 1,
    text: '星图 · 攻击 1 级',
  })
  // 星盟 1 级，第二级点不了。
  assert.match(research(p, guild, member, personal, 2).error, /星盟要先升到 2 级/)
  guild.xp = guildFloor(guildCap)
  personal.contribution = 1e6
  let spent = 30
  for (let level = 2; level <= guildCap; level++)
    spent += research(p, guild, member, personal, 2).cost
  assert.equal(spent, 1650)
  assert.equal(researchCost(10), 300)
  assert.match(research(p, guild, member, personal, 2).error, /已经点满/)
  assert.deepEqual(personal.research, [0, 0, 10, 0, 0])
  assert.deepEqual(p.starmap, [0, 0, 10, 0, 0])
})

test('the star map reaches combat only through the profile, and only while in a guild', () => {
  const { p, member, personal } = seat()
  const base = stats(p),
    away = perks(p).away
  personal.research = [10, 10, 10, 10, 10]
  syncStarmap(p, personal, member)
  const s = stats(p)
  // 满级：攻击、生命各 +5%，金币 +10%，经验 +5%，离线上限 +100 分钟。
  // 百分比和装备、伙伴的加在一起，所以实际比 5% 略少，不会更多。
  assert.ok(s.atk / base.atk > 1.04 && s.atk / base.atk <= 1.0501)
  assert.ok(s.max / base.max > 1.04 && s.max / base.max <= 1.0501)
  assert.ok(Math.abs(s.gold - base.gold - 0.1) < 1e-9)
  assert.ok(Math.abs(s.xp - base.xp - 0.05) < 1e-9)
  assert.equal(perks(p).away, away + 100)
  assert.ok(s.power / base.power < 1.06)
  // 离开星盟：个人的星图还在，角色身上不生效。
  syncStarmap(p, personal, null)
  assert.deepEqual(stats(p), base)
  assert.deepEqual(personal.research, [10, 10, 10, 10, 10])
  // 存档里的数被改坏了也不会超过上限。
  p.starmap = [99, -3, 'x', 2.9]
  assert.deepEqual(starLevels(p), [10, 0, 0, 2, 0])
})

test('the weekly grant goes to members who gave this week, by the guild total', () => {
  const { p, guild, member } = seat()
  const idle = weeklyGrant(guild, member)
  assert.deepEqual(idle, { tier: 0, contribution: 0, reward: {} })
  member.participated = true
  guild.weeklyXp = weekGoals[0].xp - 1
  assert.equal(weeklyGrant(guild, member).tier, 0)
  guild.weeklyXp = weekGoals[0].xp
  assert.deepEqual(weeklyGrant(guild, member), { tier: 1, contribution: 20, reward: {} })
  guild.weeklyXp = weekGoals[1].xp
  assert.deepEqual(weeklyGrant(guild, member), { tier: 2, contribution: 40, reward: { stone: 2 } })
  guild.weeklyXp = 99999
  const top = weeklyGrant(guild, member)
  assert.deepEqual(top, { tier: 3, contribution: 60, reward: { gems: 30, stone: 5 } })
  assert.equal(describe(grant(p, top.reward)), '星钻 +30　洗炼石 +5')
  // 上周捐过、这周没动的成员：participated 是旧的，不发。
  member.week = guild.week - 1
  assert.equal(weeklyGrant(guild, member).tier, 0)
  assert.equal(weeklyGrant(null, member).tier, 0)
  // 五个人每天三次锻晶正好够第三档。
  assert.ok(5 * 7 * 3 * donations[0].guildXp >= weekGoals[2].xp)
})
