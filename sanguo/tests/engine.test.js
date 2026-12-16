import test from 'node:test'
import assert from 'node:assert/strict'
import { fight, formed, synergies, statsOf, MAX_ROUNDS } from '../src/engine/battle.js'
import { generals, pool } from '../src/data/generals.js'
import { formations } from '../src/data/formations.js'
import { bonds } from '../src/data/bonds.js'
import { stratagems } from '../src/data/stratagems.js'
import { encounters, battles } from '../src/data/campaign.js'

const u = (key, cell, star = 1) => ({ key, cell, star })
const army = (units, more = {}) => ({
  chief: null,
  lord: null,
  formation: null,
  stratagem: null,
  units,
  ...more,
})
const hits = (log, src) => log.filter((e) => e.t === 'hit' && e.src === src)
const acts = (log, id) => log.filter((e) => e.t === 'act' && e.id === id).map((e) => e.kind)

test('枪打头：打本路最前的敌人', () => {
  const r = fight(army([u('xl_spear', 0)]), army([u('xl_spear', 0), u('xl_archer', 6)]))
  assert.equal(hits(r.log, 0)[0].dst, 10)
})
test('骑打尾：打本路最后的敌人', () => {
  const r = fight(army([u('xl_rider', 0)]), army([u('xl_spear', 0), u('xl_archer', 6)]))
  assert.equal(hits(r.log, 0)[0].dst, 11)
})
test('弓打弱：打兵力最少的敌人，不管在哪一路', () => {
  const r = fight(army([u('xl_archer', 0)]), army([u('xl_spear', 0), u('xl_sage', 8)]))
  assert.equal(hits(r.log, 0)[0].dst, 11)
})
test('本路没人：去最近的一路', () => {
  const r = fight(army([u('xl_spear', 0)]), army([u('xl_spear', 2), u('xl_archer', 5)]))
  assert.equal(hits(r.log, 0)[0].dst, 10)
})
test('克制加伤 25%：枪克骑、骑克弓、弓克枪', () => {
  const spear = statsOf('xl_spear').wu
  const a = fight(army([u('xl_spear', 0)]), army([u('xl_rider', 0)]))
  assert.equal(hits(a.log, 0)[0].n, Math.round(spear * 1.8 * 1.25))
  assert.equal(hits(a.log, 0)[0].edge, true)
  const b = fight(army([u('xl_spear', 0)]), army([u('xl_spear', 0)]))
  assert.equal(hits(b.log, 0)[0].n, Math.round(spear * 1.8))
  const c = fight(army([u('xl_rider', 0)]), army([u('xl_archer', 0)]))
  assert.equal(hits(c.log, 0)[0].edge, true)
  const d = fight(army([u('xl_archer', 0)]), army([u('xl_spear', 0)]))
  assert.equal(hits(d.log, 0)[0].edge, true)
})
test('计策伤害按目标的智力减免：100 / (100 + 智力)', () => {
  const sage = statsOf('xl_sage')
  const foe = statsOf('xl_spear')
  const r = fight(army([u('xl_sage', 0)]), army([u('xl_spear', 0)]))
  assert.equal(hits(r.log, 0)[0].n, Math.round((sage.zhi * 1.5 * 100) / (100 + foe.zhi)))
})
test('蓄力：每到第 N 次行动放绝技；谋士开战自带一点', () => {
  const r = fight(army([u('xl_spear', 0)]), army([u('xl_spear', 0)]))
  assert.deepEqual(acts(r.log, 0).slice(0, 4), ['attack', 'attack', 'attack', 'skill'])
  const s = fight(army([u('xl_sage', 0)]), army([u('xl_spear', 0, 3)]))
  assert.deepEqual(acts(s.log, 0).slice(0, 2), ['attack', 'skill'])
})
test('升星 ×1.5，品级每高一品 +20%', () => {
  assert.equal(statsOf('xl_spear', 2).max, Math.round(1200 * 0.8 * 1.5))
  assert.equal(statsOf('guanyu', 1).wu, Math.round(100 * 1.4))
  assert.equal(statsOf('guanyu', 3).max, Math.round(1200 * 1.4 * 2.25))
})
test('阵法：格子站满才成；锋矢的箭头伤害 +30%', () => {
  const on = army([u('zhoucang', 1), u('xiahoudun', 3), u('xuhuang', 5)], { formation: 'fengshi' })
  const off = army([u('zhoucang', 1), u('xiahoudun', 3), u('xuhuang', 4)], { formation: 'fengshi' })
  assert.equal(formed(on), true)
  assert.equal(formed(off), false)
  const foe = army([u('xl_spear', 1, 3)])
  const wu = statsOf('zhoucang').wu
  assert.equal(hits(fight(on, foe).log, 0)[0].n, Math.round(wu * 1.8 * 1.3))
  assert.equal(hits(fight(off, foe).log, 0)[0].n, Math.round(wu * 1.8))
})
test('阵营档位：两人一档，四人二档', () => {
  const s = synergies(
    army([u('liubei', 1), u('zhoucang', 0), u('mizhu', 7), u('zhangfei', 2), u('xuchu', 4)]),
  )
  assert.equal(s.tiers.shu, 2)
  assert.equal(s.tiers.wei, 0)
  assert.equal(synergies(army([u('liubei', 1), u('zhoucang', 0)])).tiers.shu, 1)
})
test('蜀 2：回合结束给兵力比例最低的蜀将回血', () => {
  const r = fight(army([u('zhoucang', 1), u('zhangfei', 0)]), army([u('xl_spear', 1)]))
  assert.ok(r.log.some((e) => e.t === 'heal' && e.name === '蜀'))
})
test('名将羁绊：人齐了才生效', () => {
  const three = army([u('liubei', 1), u('guanyu', 0), u('zhangfei', 2)], { chief: 'liubei' })
  assert.ok(synergies(three).bonds.includes('taoyuan'))
  assert.ok(!synergies(army([u('liubei', 1), u('guanyu', 0)])).bonds.includes('taoyuan'))
  const wei = army([u('caocao', 4), u('xuchu', 1), u('dianwei', 3)], { chief: 'caocao' })
  assert.ok(synergies(wei).bonds.includes('huwei'))
  const liao = army([u('zhangliao', 0)])
  assert.ok(synergies(liao, army([u('huanggai', 0)])).bonds.includes('xiaoyao'))
  assert.ok(!synergies(liao, army([u('xl_spear', 0)])).bonds.includes('xiaoyao'))
})
test('连环计：貂蝉在场、董卓不到半血时，吕布转头打董卓', () => {
  const foe = army([u('dongzhuo', 1), u('lvbu', 0), u('diaochan', 7)], { chief: 'dongzhuo' })
  const r = fight(army([u('guanyu', 1, 3)]), foe)
  const lvbu = r.start.find((x) => x.key === 'lvbu').id
  const zhuo = r.start.find((x) => x.key === 'dongzhuo').id
  assert.ok(r.log.some((e) => e.t === 'act' && e.id === lvbu && e.kind === 'betray'))
  assert.ok(hits(r.log, lvbu).some((e) => e.dst === zhuo))
})
test('主将阵亡：全军武力 −30%', () => {
  const foe = army([u('huzhen', 1), u('xl_spear', 0)], { chief: 'huzhen' })
  const r = fight(army([u('guanyu', 1, 3)]), foe)
  const spear = statsOf('xl_spear').wu
  const mine = hits(r.log, 11)
  assert.equal(mine[0].n, Math.round(spear * 1.8))
  // 胡轸一死，枪卒身边没人了，群 2 的「落单 +20%」同时生效
  assert.equal(mine.at(-1).n, Math.round(spear * 0.7 * 1.8 * 1.2))
})
test('空城计：人少的一方，第一回合敌人的普攻全部落空', () => {
  const mine = army([u('zhoucang', 1), u('mizhu', 7)], { stratagem: 'empty' })
  const r = fight(mine, army([u('xl_spear', 0), u('xl_spear', 1), u('xl_archer', 7)]))
  const second = r.log.findIndex((e) => e.t === 'round' && e.n === 2)
  const first = r.log.slice(0, second)
  assert.equal(first.filter((e) => e.t === 'hit' && e.src >= 10).length, 0)
  assert.equal(first.filter((e) => e.t === 'miss' && e.src >= 10).length, 3)
})
test('诸葛亮看破：对面的计策晚一回合', () => {
  const foe = army([u('xl_spear', 0), u('xl_spear', 1)], { stratagem: 'fire' })
  const r = fight(army([u('zhugeliang', 7), u('zhoucang', 1)]), foe)
  assert.equal(r.log.find((e) => e.t === 'plan' && e.side === 1).delay, 1)
  const fire = r.log.findIndex((e) => e.t === 'note' && e.text === '火攻')
  const rounds = r.log.slice(0, fire).filter((e) => e.t === 'round').length
  assert.equal(rounds, 3)
})
test('八回合打不完：比剩余兵力，一样多算守方赢', () => {
  const r = fight(army([u('xl_sage', 0, 3)]), army([u('xl_sage', 0, 3)]))
  assert.equal(r.rounds, MAX_ROUNDS)
  assert.equal(r.winner, r.left[0] > r.left[1] ? 0 : 1)
})
test('确定性：同样的两个阵，记录一字不差', () => {
  const mine = army(
    [
      u('liubei', 4, 3),
      u('guanyu', 1, 2),
      u('zhangfei', 0, 2),
      u('zhugeliang', 7),
      u('zhaoyun', 2, 2),
      u('huangzhong', 8),
    ],
    { chief: 'liubei', lord: 'liubei', formation: 'changshe', stratagem: 'drums' },
  )
  const foe = {
    chief: null,
    lord: null,
    formation: null,
    stratagem: null,
    ...encounters.dongzhuo.army,
  }
  assert.equal(JSON.stringify(fight(mine, foe)), JSON.stringify(fight(mine, foe)))
})
test('每张卡的绝技和特性都能跑完一场', () => {
  for (const key in generals) {
    const mine = army([u(key, 4, 2), u('zhoucang', 1), u('huatuo', 7), u('ganning', 3)], {
      chief: key,
      lord: generals[key].lord ? key : null,
    })
    for (const id of ['feixiong', 'jinjun', 'dongzhuo']) {
      const foe = {
        chief: null,
        lord: null,
        formation: null,
        stratagem: null,
        ...encounters[id].army,
      }
      for (const [a, b] of [
        [mine, foe],
        [foe, mine],
      ]) {
        const r = fight(a, b)
        assert.ok(r.winner === 0 || r.winner === 1, key)
        assert.ok(
          r.log.every((e) => e.t !== 'hit' || Number.isFinite(e.n)),
          key,
        )
      }
    }
  }
})
test('每个羁绊、阵法、计策都能跑完一场', () => {
  const filler = ['zhoucang', 'huatuo', 'ganning', 'taishici', 'xuhuang']
  const foe = {
    chief: null,
    lord: null,
    formation: null,
    stratagem: null,
    ...encounters.fubing.army,
  }
  for (const id in bonds) {
    const keys = [...bonds[id].who.slice(0, 5)]
    const mine = army(
      keys.map((k, i) => u(k, [1, 0, 2, 4, 7][i])),
      { chief: keys[0] },
    )
    assert.ok([0, 1].includes(fight(mine, foe).winner), id)
    assert.ok([0, 1].includes(fight(foe, mine).winner), id)
  }
  for (const f in formations) {
    const mine = army(
      formations[f].cells.map((c, i) => u(filler[i], c)),
      { formation: f },
    )
    assert.equal(formed(mine), true, f)
    for (const s of [null, ...Object.keys(stratagems)]) {
      assert.ok([0, 1].includes(fight({ ...mine, stratagem: s }, foe).winner), f + s)
      assert.ok([0, 1].includes(fight(foe, { ...mine, stratagem: s }).winner), f + s)
    }
  }
})
test('战役数据：九战；敌军站位不重叠，主将在阵中，写了阵法的都摆成了', () => {
  assert.equal(battles.length, 9)
  for (const b of battles) for (const id of b.options) assert.ok(encounters[id], id)
  for (const id in encounters) {
    const a = encounters[id].army
    const cells = a.units.map((x) => x.cell)
    assert.equal(new Set(cells).size, cells.length, id)
    assert.ok(
      cells.every((c) => c >= 0 && c <= 8),
      id,
    )
    assert.ok(
      a.units.every((x) => generals[x.key]),
      id,
    )
    if (a.chief) assert.equal(a.units.filter((x) => x.key === a.chief).length, 1, id)
    if (a.formation) assert.equal(formed(a), true, id)
    if (a.stratagem) assert.ok(stratagems[a.stratagem], id)
  }
})
test('卡池：28 张可招募，四个品级都有', () => {
  assert.equal(pool.length, 28)
  for (const c of [1, 2, 3, 4]) assert.ok(pool.some((k) => generals[k].cost === c))
})
