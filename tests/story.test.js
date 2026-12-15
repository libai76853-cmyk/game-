import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profile, transact, stats, actions } from '../src/progression.js'
import { chapters, chapterDone, gifts, weakest } from '../src/story.js'
import { setCounts, slots, room } from '../src/equipment.js'
import { DAY, touch, corridorReward, weeklyDone, mythPages } from '../src/economy.js'

// 把第一章的四个目标摆好。
function ready(p) {
  p.level = 10
  p.summit = 5
  p.gear[2] = 5
  p.outfit[0] = { id: 900, slot: 0, level: 5, tier: 1, a: [] }
  return p
}

test('every chapter has four goals and a reward, and the six marks cover the six slots', () => {
  assert.equal(chapters.length, 10)
  for (const c of chapters) {
    assert.equal(c.goals.length, 4)
    assert.ok(c.reward.gems > 0)
  }
  assert.deepEqual(
    chapters.filter((c) => c.sigil !== undefined).map((c) => c.sigil),
    [0, 1, 2, 3, 4, 5],
  )
  assert.ok(actions.includes('chapter') && actions.includes('gift') && actions.includes('weekly'))
})

test('a chapter pays once, only when all four goals are met, and marks the slot', () => {
  const p = profile('a')
  assert.equal(chapterDone(p), false)
  assert.equal(transact(p, 'chapter', 0, 0), '本章目标尚未完成')
  ready(p)
  p.level = 9
  assert.equal(chapterDone(p), false)
  p.level = 10
  assert.equal(chapterDone(p), true)
  // 发印记的章节必须选一套，选不存在的套装什么都不发生。
  const before = structuredClone(p)
  assert.equal(transact(p, 'chapter', 4, 0), undefined)
  assert.deepEqual(p, before)
  assert.match(
    transact(p, 'chapter', 2, 0),
    /第 1 章「启程」完成 · 星钻 \+50　圣剑铭刻猎影印记（1 \/ 6）/,
  )
  assert.equal(p.chapter, 1)
  assert.equal(p.gems, 170)
  assert.deepEqual(p.sigil, [2, null, null, null, null, null])
  // 第二章的目标还没做，再领一次没有用。
  assert.equal(transact(p, 'chapter', 2, 0), '本章目标尚未完成')
  assert.equal(p.gems, 170)
})

test('marks stay on the slot when the gear changes and count toward the set', () => {
  const p = ready(profile('a'))
  const plain = stats(p).atk
  p.sigil = [0, 0, null, null, null, null]
  assert.deepEqual(setCounts(p), [2, 0, 0, 0])
  const marked = stats(p).atk
  assert.ok(marked > plain * 1.07)
  // 换一把没有套装的剑，两件套还在。
  p.outfit[0] = { id: 901, slot: 0, level: 5, tier: 1, a: [] }
  assert.equal(stats(p).atk, marked)
  // 印记优先于装备自带的套装；没有印记的部位才看装备。
  p.outfit[0] = { id: 902, slot: 0, level: 5, tier: 1, a: [], set: 3 }
  p.outfit[2] = { id: 903, slot: 2, level: 5, tier: 1, a: [], set: 3 }
  assert.deepEqual(setCounts(p), [2, 0, 0, 1])
})

test('the whole story can be walked, and the mythic reward lands on the weakest slot', () => {
  const p = profile('a')
  // 一个什么都满了的角色，一章一章领过去。
  p.level = 100
  p.summit = 300
  p.gear = slots.map(() => 100)
  p.rerolls = 10
  p.wins = [0, 5, 20, 300]
  p.stars = [0, 3, 3, 3]
  p.days = 30
  p.mount = 60
  p.wing = 60
  p.pets[0] = 5
  p.outfit = slots.map((_, slot) => ({
    id: 800 + slot,
    slot,
    level: slot === 4 ? 10 : 200,
    tier: slot === 0 ? 4 : 3,
    a: [0, 95, 1, 95],
  }))
  p.minted = 900
  assert.equal(weakest(p), 4)
  for (let n = 0; n < 10; n++) {
    assert.equal(chapterDone(p), true, '第 ' + (n + 1) + ' 章')
    assert.match(transact(p, 'chapter', 1, 0), /完成/)
  }
  assert.equal(p.chapter, 10)
  assert.deepEqual(p.sigil, [1, 1, 1, 1, 1, 1])
  assert.equal(p.gems, 120 + 500)
  assert.equal(p.bank.stone, 25)
  // 两件神话装备都进了背包，第一件补的是最弱的战靴，等级按领取时算。
  assert.equal(p.bag.length, 2)
  assert.deepEqual(
    p.bag.map((item) => [item.slot, item.tier, item.level]),
    [
      [4, 4, 250],
      [4, 4, 250],
    ],
  )
  assert.equal(transact(p, 'chapter', 0, 0), '主线已全部完成')
})

test('a full bag of locked gear holds the mythic reward back instead of losing it', () => {
  const p = profile('a')
  p.chapter = 8
  p.level = 85
  p.summit = 200
  p.wing = 55
  p.outfit = slots.map((_, slot) => ({
    id: 700 + slot,
    slot,
    level: 100,
    tier: 3,
    a: [0, 95, 1, 95],
  }))
  p.bag = Array.from({ length: room(p) }, (_, n) => ({
    id: 600 + n,
    slot: n % 6,
    level: 1,
    tier: 0,
    a: [],
    lock: 1,
  }))
  assert.equal(transact(p, 'chapter', 0, 0), '背包已满，先分解或解锁几件装备')
  assert.equal(p.chapter, 8)
  assert.equal(p.gems, 120)
  // 解锁一件，奖励就发得下来：那件被回收，背包还是满的。
  delete p.bag[0].lock
  assert.match(transact(p, 'chapter', 0, 0), /第 9 章「长夜」完成 · 星钻 \+50　神话/)
  assert.equal(p.bag.length, room(p))
  assert.equal(p.bag.at(-1).tier, 4)
})

test('seven-day gifts follow login days, do not expire and cannot be taken twice', () => {
  const p = profile('a')
  const noon = 20000 * DAY + 12 * 3600
  assert.match(transact(p, 'gift', 0, noon), /七日礼第 1 天 · 星钻 \+50/)
  assert.equal(transact(p, 'gift', 0, noon), '明天再来领下一份')
  // 隔了三天才回来：累计登录是第 2 天，只能领第 2 份。
  assert.match(transact(p, 'gift', 0, noon + 3 * DAY), /七日礼第 2 天 · 洗炼石 \+5/)
  assert.equal(transact(p, 'gift', 0, noon + 3 * DAY), '明天再来领下一份')
  for (let d = 4; d < 9; d++) assert.match(transact(p, 'gift', 0, noon + d * DAY), /七日礼/)
  assert.equal(p.gifts, gifts.length)
  assert.equal(p.gems, 120 + 50 + 150)
  assert.deepEqual(p.bank, { stone: 15, soul: 20, crest: 20, plume: 20 })
  assert.equal(transact(p, 'gift', 0, noon + 20 * DAY), '七日礼已全部领取')
})

// 周四下午。回廊的次数和成绩由战斗那边写进 p.weekly.corridor，这里照它的写法摆。
const thursday = 1000 * 7 * DAY + 4 * DAY + 3600

test('corridor rewards follow the best run of the week and each tier is paid once', () => {
  const p = profile('a')
  touch(p, thursday)
  assert.equal(corridorReward(p, 3), '')
  assert.equal(p.weekly.corridor, undefined)
  p.weekly.corridor = { runs: 1, best: 4 }
  assert.equal(corridorReward(p, 4), '神谕回廊第 4 间 · 洗炼石 +3')
  assert.equal(corridorReward(p, 4), '')
  assert.equal(p.bank.stone, 3)
  // 再进一次：对方用展开把 runs 写回去，paid 跟着留下。
  p.weekly.corridor = { ...p.weekly.corridor, runs: 2 }
  p.weekly.corridor.best = 12
  assert.equal(
    corridorReward(p, 12),
    '神谕回廊第 12 间 · 自选伙伴材料 +1　自选传说套装件 +1　预言残页 +1',
  )
  assert.deepEqual(p.weekly.corridor, { runs: 2, best: 12, paid: 3 })
  assert.deepEqual(p.boon, { mats: 1, sets: 1, pages: 1 })
  // 第三次打得差，不多发也不收回。手动入口走的是同一条路。
  assert.equal(corridorReward(p, 5), '')
  assert.equal(transact(p, 'oracleClaim', 0, thursday), '没有可以领取的回廊奖励')
  assert.equal(weeklyDone(p), 1)
})

test('a tier reached but never paid is claimed by hand or banked at the weekly reset', () => {
  const p = profile('a')
  touch(p, thursday)
  p.weekly.corridor = { runs: 1, best: 5 }
  assert.equal(transact(p, 'oracleClaim', 1, thursday), undefined)
  assert.equal(transact(p, 'oracleClaim', 0, thursday), '神谕回廊第 4 间 · 洗炼石 +3')
  p.weekly.corridor.best = 9
  touch(p, thursday + 7 * DAY)
  assert.equal(p.weekly.corridor, undefined)
  assert.deepEqual([p.bank.stone, p.boon.mats, p.boon.sets], [3, 1, 0])
  // 待选的奖励不过期。
  touch(p, thursday + 70 * DAY)
  assert.equal(transact(p, 'oracleMat', 3, thursday + 70 * DAY), undefined)
  assert.equal(transact(p, 'oracleMat', 1, thursday + 70 * DAY), '神谕之选 · 驭印 +10')
  assert.equal(transact(p, 'oracleMat', 1, thursday + 70 * DAY), '没有待选的伙伴材料')
  assert.equal(p.bank.crest, 10)
})

test('chosen corridor gear is the slot and set asked for, arrives locked and can be inscribed', () => {
  const p = profile('a')
  Object.assign(p, { level: 40, summit: 61 })
  p.boon = { mats: 0, sets: 1, pages: mythPages - 1 }
  p.bank.stone = 3
  assert.equal(transact(p, 'oracleSet', 24, 0), undefined)
  assert.equal(transact(p, 'oracleSet', 2 * 4 + 2, 0), '神谕之选 · 传说 · 猎影星环　Lv.70')
  assert.equal(transact(p, 'oracleSet', 0, 0), '没有待选的套装件')
  const ring = p.bag.at(-1)
  assert.deepEqual(
    [ring.slot, ring.set, ring.tier, ring.level, ring.lock, ring.a.length],
    [2, 2, 3, 70, true, 8],
  )
  transact(p, 'salvageAll', 0, 0)
  assert.ok(p.bag.includes(ring))
  assert.equal(transact(p, 'inscribe', ring.id, 0), '铭刻完成 · 星环归入猎影套装')
  assert.equal(p.sigil[2], 2)
  // 神话件要四张残页。
  assert.equal(transact(p, 'oracleMyth', 5 * 4 + 1, 0), '预言残页不足 4 张')
  p.boon.pages = mythPages + 1
  assert.match(transact(p, 'oracleMyth', 5 * 4 + 1, 0), /^神谕之选 · 神话 · 壁垒护符　Lv\.70$/)
  const charm = p.bag.at(-1)
  assert.deepEqual([charm.slot, charm.set, charm.tier, p.boon.pages], [5, 1, 4, 1])
  assert.ok(charm.a.every((grade, at) => at % 2 === 0 || grade >= 80))
  // 背包满了而且全是上锁的：不发，待选的也不扣。
  p.boon.sets = 1
  p.bag = Array.from({ length: room(p) }, (_, i) => ({
    id: 500 + i,
    slot: 0,
    level: 1,
    tier: 4,
    lock: true,
  }))
  assert.match(transact(p, 'oracleSet', 0, 0), /背包已满/)
  assert.equal(p.boon.sets, 1)
})
