import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  profile,
  settle,
  trialReward,
  transact,
  away,
  blessLeft,
  xpGoal,
  levelCap,
  mission,
} from '../src/progression.js'
import { DAY, dayOf, perks, vipLevel, activity, stock, touch, passTier } from '../src/economy.js'

const solo = (p) => ({ a: { p }, world: { players: new Map([[1, 0]]) } })
// 每隔 gap 秒击杀一次，持续 seconds 秒。
function fight(p, seconds, gap, t0 = 0, mob = {}) {
  const { a, world } = solo(p)
  settle(a, mob, world, t0)
  for (let t = gap; t <= seconds; t += gap) settle(a, mob, world, t0 + t)
  return p
}

test('income follows fighting time, not the number of kills', () => {
  const fast = fight(profile('a'), 300, 1)
  const slow = fight(profile('b'), 300, 10)
  assert.equal(fast.kills, 301)
  assert.equal(slow.kills, 31)
  assert.equal(fast.level, slow.level)
  assert.ok(Math.abs(fast.gold - slow.gold) / slow.gold < 0.02)
  assert.equal(fast.ore, slow.ore)
  assert.equal(fast.daily.bless, 301.5)
  assert.equal(fast.bag.length, slow.bag.length)
  assert.equal(fast.bag.length, 1 + Math.floor(301.5 / 45))
})

test('a pause pays at most thirty seconds and every arena entry starts a new clock', () => {
  const p = profile('a')
  const { a, world } = solo(p)
  assert.equal(settle(a, {}, world, 1000).xp, 24)
  assert.equal(settle(a, {}, world, 5000).xp, 480)
  assert.equal(p.daily.bless, 31.5)
  // 换一个场景重新进来：不会把离开的时间算成战斗时间。
  assert.equal(settle({ p }, {}, world, 9000).xp, 24)
  assert.equal(settle({ p }, {}, { players: new Map([[1], [2], [3], [4], [5]]) }, 0).xp, 31)
})

test('blessing runs out into dusk, dusk runs out into a trickle, and a new day restores both', () => {
  const p = profile('a')
  p.level = 50
  p.daily.bless = 1190
  const { a, world } = solo(p)
  settle(a, {}, world, 100)
  assert.equal(blessLeft(p), 8.5)
  const mixed = settle(a, {}, world, 120)
  assert.equal(mixed.xp, Math.round(16 * (8.5 + 11.5 * 0.2)))
  assert.equal(blessLeft(p), 0)
  assert.equal(p.daily.dusk, 11.5)
  assert.equal(settle(a, {}, world, 130).xp, 32)
  p.daily.dusk = 7200
  assert.equal(settle(a, {}, world, 140).xp, 3)
  transact(p, 'buy', 2, 140)
  assert.equal(blessLeft(p), 600)
  assert.equal(settle(a, {}, world, 150).xp, 160)
  settle(a, {}, world, 150 + DAY)
  assert.deepEqual([p.day, p.days, p.daily.extra, p.daily.dusk], [1, 1, 0, 0])
  assert.equal(blessLeft(p), 1200 - 30)
})

test('levels stop at the cap and bounties thin out with total kills', () => {
  const p = profile('a')
  p.level = levelCap - 1
  p.xp = xpGoal(p.level) - 1
  fight(p, 60, 5)
  assert.equal(p.level, levelCap)
  assert.ok(p.xp < xpGoal(levelCap))
  assert.deepEqual(
    [0, 1, 2, 9].map((claims) => mission({ claims }).target),
    [10, 30, 60, 550],
  )
})

test('the day rolls over at 05:00 Beijing time, banks unopened chests and settles the season', () => {
  assert.equal(dayOf(21 * 3600 - 1), 0)
  assert.equal(dayOf(21 * 3600), 1)
  const p = profile('a')
  p.daily.bosses = 5
  p.daily.forges = 5
  p.daily.runs = [0, 1, 1, 1]
  assert.equal(activity(p), 80)
  touch(p, 2 * DAY)
  // 昨天攒下的四个宝箱在换日时自动入账，各算 20 契约点。
  assert.deepEqual([p.day, p.days, p.vip, p.act], [2, 1, 10, 80])
  assert.equal(activity(p), 10)
  assert.equal(p.gems, 120 + 10 + 15 + 20 + 25)
  assert.deepEqual(p.bank, { stone: 0, soul: 6, crest: 6, plume: 6 })
  p.act = 170
  p.premium = true
  touch(p, 2 * DAY + 3600)
  assert.equal(p.act, 170)
  assert.equal(passTier(p), 2)
  // 赛季结束：没领的两阶契约奖励自动入账，然后清零。
  touch(p, 28 * DAY)
  assert.deepEqual([p.season, p.act, p.free, p.paid, p.premium], [1, 0, 0, 0, false])
  assert.equal(p.gold, 850 + 1000 + 2000 + 2500)
  assert.equal(p.gems, 190 + 12 + 12)
  touch(p, 5 * DAY)
  assert.equal(p.day, 28)
})

test('trials pay a few times a day, the throne always pays, a sweep needs a cleared floor', () => {
  const p = profile('a')
  for (let i = 0; i < 4; i++) trialReward(p, 2, true, 3)
  assert.deepEqual([p.gems, p.ore, p.bank.soul], [120 + 27, 12 + 18, 24])
  assert.deepEqual([p.daily.runs[2], p.wins[2]], [4, 4])
  assert.equal(trialReward(p, 1, false, 0).text, '')
  assert.deepEqual(p.daily.runs, [0, 0, 4, 0])
  assert.match(trialReward(p, 1, true, 2).text, /驭印 \+6/)
  assert.equal(transact(p, 'sweep'), '先通过陨星王座第 1 层')
  for (let floor = 1; floor <= 10; floor++) trialReward(p, 3, true, 3, floor)
  assert.deepEqual([p.bank.stone, p.bank.plume], [4, 26])
  assert.equal(p.gems, 147 + 2 + 30 + 20)
  p.summit = 10
  const gold = p.gold
  assert.match(transact(p, 'sweep'), /^扫荡第 10 层/)
  assert.equal(p.gold, gold + 1000)
  assert.equal(transact(p, 'sweep'), '今日扫荡次数已用完')
  p.last = DAY
  assert.equal(trialReward(p, 2, true, 1).gems, 3)
})

test('the shop has daily limits, spending raises privilege, privilege only buys time', () => {
  const p = profile('a')
  p.gems = 5000
  for (let i = 0; i < 7; i++) transact(p, 'buy', 0, 0)
  assert.equal(p.gold, 850 + 5 * 2400)
  assert.equal(stock(p, 0), 0)
  for (let i = 0; i < 6; i++) transact(p, 'buy', 8, 0)
  assert.equal(p.packs, 4)
  for (let i = 0; i < 4; i++) transact(p, 'buy', 4 + i, 0)
  assert.deepEqual(p.bank, { stone: 5, soul: 10, crest: 10, plume: 10 })
  assert.equal(p.vip, 150 + 400 + 200)
  assert.equal(vipLevel(p), 1)
  assert.deepEqual(perks(p), { level: 1, bless: 1320, away: 540, runs: 3, blessBuys: 1, sweeps: 1 })
  p.vip = 50000
  assert.deepEqual(perks(p), { level: 6, bless: 1920, away: 840, runs: 5, blessBuys: 3, sweeps: 2 })
  p.last = 1
  assert.deepEqual(away(p, 1e6), { minutes: 840, gold: 840 * 7, ore: 140 })
  assert.equal(stock(p, 0), 5)
})
