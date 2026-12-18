// 「逐鹿」沙盘的规则测试。
import test from 'node:test'
import assert from 'node:assert/strict'
import * as W from '../src/world.js'
import { fight, statsOf } from '../src/engine/battle.js'
import { generals, pool, lords } from '../src/data/generals.js'
import { tiles, rules, buildings, quests, heal, HOME, GOAL, COLS } from '../src/data/world.js'

const at = (row, col) => row * COLS + col
const copy = (x) => JSON.parse(JSON.stringify(x))
// 给一个人，星级和兵力都顶满；放进第 t 队的 slot 位
function grant(s, key, star = 3, t = -1, slot = 0) {
  s.gens[key] = { star, hp: statsOf(key, star).max }
  if (t >= 0) s.teams[t][slot] = key
}
// 一支谁都打得过的队伍，省得测试靠运气
function elite(s) {
  s.build.camp = 3
  s.teams = [
    [null, null, null],
    [null, null, null],
    [null, null, null],
  ]
  const picks = [
    'zhaoyun',
    'guanyu',
    s.lord,
    'machao',
    'zhugeliang',
    'lvbu',
    'sunce',
    'zhouyu',
    'simayi',
  ]
  picks.forEach((key, n) => grant(s, key, 3, Math.floor(n / 3), n % 3))
}

test('开局：一座城、一支三个人的队伍，另外两位主公各有一座城', () => {
  for (const lord of lords) {
    const s = W.newWorld(lord, 7)
    assert.equal(s.own[HOME], 1)
    assert.equal(W.lands(s), 0)
    assert.equal(s.own.filter((o) => o >= 2).length, 2)
    assert.equal(s.teams[0].length, 3)
    assert.equal(s.teams[0][2], lord, '主公做主将')
    assert.ok(!W.rivals(s).includes(lord))
    assert.equal(W.teamsOpen(s), 1)
    assert.deepEqual(copy(s), s, '状态能直接存盘')
  }
})

test('地图：洛阳只有汜水关、虎牢关这一条路', () => {
  const fort = (id) => tiles.findIndex((t) => t.id === id)
  assert.deepEqual(W.neighbors(GOAL), [fort('hulao')])
  assert.deepEqual(W.neighbors(fort('hulao')).sort(), [GOAL, fort('sishui')].sort())
  // 每块能走的地都和主城连着
  const seen = new Set([HOME])
  const queue = [HOME]
  while (queue.length)
    for (const n of W.neighbors(queue.pop())) if (!seen.has(n)) (seen.add(n), queue.push(n))
  assert.equal(seen.size, tiles.filter((t, i) => W.passable(i)).length)
})

test('带伤出战：fight 认 units[].hp，结果里的 end 是每个人剩下的兵', () => {
  const army = (key, hp) => ({
    units: [{ key, star: 1, cell: 4, hp }],
    chief: key,
    lord: null,
    formation: null,
    stratagem: null,
  })
  const full = statsOf('zhoucang', 1).max
  const r = fight(army('zhoucang', 300), army('xl_spear'))
  assert.equal(r.start[0].hp, 300)
  assert.equal(r.start[1].hp, statsOf('xl_spear', 1).max, '不写 hp 就是满的')
  assert.equal(r.end.length, 2)
  assert.ok(r.end[0].hp <= 300)
  assert.ok(
    r.end.some((e) => e.hp === 0),
    '输的那边一个不剩',
  )
  assert.equal(
    fight(army('zhoucang', full * 9), army('xl_spear')).start[0].hp,
    full,
    '不会超过满编',
  )
})

test('黄盖的苦肉：带伤出战已经不到八成，就不再自损', () => {
  const army = (hp) => ({
    units: [{ key: 'huanggai', star: 1, cell: 4, hp }],
    chief: 'huanggai',
    lord: null,
    formation: null,
    stratagem: null,
  })
  const foe = { units: [{ key: 'xl_archer', star: 1, cell: 4 }], chief: null }
  const max = statsOf('huanggai', 1).max
  const self = (r) => r.log.filter((e) => e.t === 'hit' && e.tag === 'self')
  assert.equal(self(fight(army(max), foe))[0].hp, Math.round(max * 0.8))
  assert.equal(self(fight(army(Math.round(max * 0.5)), foe)).length, 0)
})

test('出征：只能打挨着自己地盘的地；打下来归我，兵力留在身上', () => {
  const s = W.newWorld('liubei', 3)
  const near = at(7, 3)
  assert.equal(W.reach(s, near), 'open')
  assert.equal(W.reach(s, at(5, 3)), 'far')
  assert.equal(W.reach(s, at(0, 0)), 'blocked')
  assert.equal(W.march(s, 0, at(5, 3)).why, 'far')
  const before = W.strength(s, 0)
  const f = W.forecast(s, 0, near)
  assert.deepEqual(copy(s), W.newWorld('liubei', 3), '估计不改状态')
  const out = W.march(s, 0, near)
  assert.equal(out.ok, true)
  assert.equal(out.won, f.won, '军师的估计和真打的一样')
  assert.equal(out.lost, f.lost)
  assert.equal(s.own[near], 1)
  assert.equal(W.strength(s, 0).hp, before.hp - out.lost)
  assert.ok(out.lost > 0, '打完兵少了')
  assert.equal(out.gain[tiles[near].res], tiles[near].level * rules.first, '首占奖励')
  assert.equal(W.march(s, 0, at(7, 2)).why, 'marched', '一支队伍一旬只出征一次')
  assert.equal(W.reach(s, at(6, 3)), 'open', '占下来以后，再往外一格能打了')
})

test('过旬：收粮收木，伤兵回一点，队伍又能出征', () => {
  const s = W.newWorld('caocao', 3)
  W.march(s, 0, at(7, 3))
  const gain = W.income(s)
  const grain = s.grain
  const wood = s.wood
  const hurt = s.teams[0].find((k) => s.gens[k].hp < W.maxOf(s, k))
  const was = s.gens[hurt].hp
  assert.equal(W.endTurn(s), true)
  assert.equal(s.turn, 2)
  // 「休整」这条主线正好在第二旬完成，奖励要刨掉
  assert.equal(s.grain - grain, gain.grain)
  assert.equal(s.wood - wood, gain.wood + quests.find((q) => q.name === '休整').wood)
  assert.equal(
    s.gens[hurt].hp,
    Math.min(W.maxOf(s, hurt), was + Math.ceil(W.maxOf(s, hurt) * heal[1])),
  )
  assert.equal(W.canMarch(s, 0), true)
})

test('征兵：一份粮一百兵；粮不够就能补多少补多少', () => {
  const s = W.newWorld('liubei', 3)
  s.gens.zhoucang.hp = 100
  const missing = W.strength(s, 0).max - W.strength(s, 0).hp
  assert.equal(W.levyCost(s, 0), Math.ceil(missing / rules.levy))
  s.grain = 3
  assert.equal(W.levy(s, 0), true)
  assert.equal(s.grain, 0)
  assert.equal(s.gens.zhoucang.hp, 100 + 3 * rules.levy)
  assert.equal(W.levy(s, 0), false, '没粮了')
  s.grain = 100
  W.levy(s, 0)
  assert.equal(W.levyCost(s, 0), 0)
  assert.equal(s.gens.zhoucang.hp, W.maxOf(s, 'zhoucang'))
})

test('招募：越招越贵；新人补空位，已有的升一星', () => {
  const s = W.newWorld('caocao', 5)
  s.grain = 1000
  assert.equal(W.recruitCost(s), rules.recruit)
  assert.equal(W.recruit(s), true)
  assert.equal(s.grain, 1000 - rules.recruit)
  assert.equal(s.offer.length, 3)
  assert.equal(new Set(s.offer).size, 3)
  assert.ok(s.offer.every((k) => pool.includes(k)))
  assert.equal(W.endTurn(s), false, '挑完才能过旬')
  assert.equal(W.march(s, 0, at(7, 3)).why, 'offer')
  s.offer = ['zhaoyun', 'xiahoudun', 'huatuo']
  assert.equal(W.pick(s, 'guanyu'), false)
  assert.equal(W.pick(s, 'zhaoyun'), true)
  assert.equal(s.gens.zhaoyun.star, 1)
  assert.deepEqual(W.reserve(s), ['zhaoyun'], '队伍满着，新人在营里')
  assert.equal(W.recruitCost(s), rules.recruit + rules.recruitStep)
  // 已有的人：升一星，兵力比例不变
  s.gens.xiahoudun.hp = Math.round(W.maxOf(s, 'xiahoudun') / 2)
  s.offer = ['xiahoudun', 'huatuo', 'mizhu']
  W.pick(s, 'xiahoudun')
  assert.equal(s.gens.xiahoudun.star, 2)
  assert.equal(s.gens.xiahoudun.hp, Math.round(W.maxOf(s, 'xiahoudun') / 2))
  // 校场升级以后，营里的人自动补进新队伍
  s.wood = 1000
  W.build(s, 'camp')
  assert.equal(W.teamOf(s, 'zhaoyun'), 1)
})

test('招募：孙权四张里挑一张；满星的人不再出现', () => {
  const s = W.newWorld('sunquan', 2)
  s.grain = 1e6
  W.recruit(s)
  assert.equal(s.offer.length, 4)
  W.pick(s, s.offer[0])
  for (const k of pool) if (generals[k].cost < 4) s.gens[k] = { star: 3, hp: 1 }
  for (let n = 0; n < 20; n++) {
    assert.equal(W.recruit(s), true)
    assert.ok(s.offer.every((k) => generals[k].cost === 4))
    W.pick(s, s.offer[0])
    if (!W.canRecruit(s)) break
  }
  for (const k of pool) s.gens[k] = { star: 3, hp: 1 }
  assert.equal(W.canRecruit(s), false, '全满星了就没人可招')
})

test('建设：花木升级；校场多一支队伍，主公府给主公升星', () => {
  const s = W.newWorld('liubei', 1)
  assert.equal(W.canBuild(s, 'camp'), false)
  s.wood = buildings.camp.cost[2] + buildings.palace.cost[2]
  assert.equal(W.build(s, 'camp'), true)
  assert.equal(W.teamsOpen(s), 2)
  s.gens.liubei.hp = 720
  assert.equal(W.build(s, 'palace'), true)
  assert.equal(s.gens.liubei.star, 2)
  assert.equal(s.gens.liubei.hp, 1080, '升星不白送兵：比例不变')
  assert.equal(s.wood, 0)
  s.wood = 1e6
  while (W.build(s, 'hall'));
  assert.equal(s.build.hall, 3)
  assert.equal(W.buildCost(s, 'hall'), undefined)
})

test('编队：两个位置对调；出征过的队伍这一旬不能换人', () => {
  const s = W.newWorld('caocao', 3)
  s.build.camp = 2
  grant(s, 'zhaoyun', 1, 1, 0)
  assert.equal(W.assign(s, 0, 0, 'zhaoyun'), true)
  assert.deepEqual(s.teams[0], ['zhaoyun', 'xuhuang', 'caocao'])
  assert.deepEqual(s.teams[1], ['xiahoudun', null, null], '原来的人换到他的位子上')
  assert.equal(W.assign(s, 0, 1, null), true, '撤下')
  assert.deepEqual(W.reserve(s), ['xuhuang'])
  assert.equal(W.assign(s, 2, 0, 'xuhuang'), false, '第三队还没开')
  W.march(s, 0, at(7, 3))
  assert.equal(W.assign(s, 0, 1, 'xuhuang'), false)
  assert.equal(W.assign(s, 1, 1, 'zhaoyun'), false, '出征过的人也不能调去别的队')
  assert.equal(W.assign(s, 1, 1, 'xuhuang'), true)
})

test('守军：打残了留着伤，每旬只回四分之一', () => {
  const s = W.newWorld('liubei', 3)
  const fort = tiles.findIndex((t) => t.id === 'sishui')
  s.own[at(3, 3)] = 1 // 假装已经打到关前
  s.wood = 100
  const full = W.garrison(s, fort)
  assert.equal(full.length, 2)
  const out = W.march(s, 0, fort)
  assert.equal(out.won, false)
  assert.equal(s.wood, 100 - rules.siege, '攻城要云梯')
  const hurt = W.garrison(s, fort)
  const sum = (g) => g.reduce((n, x) => n + x.units.reduce((m, u) => m + u.hp, 0), 0)
  assert.ok(sum(hurt) < sum(full))
  const mending = W.mending(s, fort)
  W.endTurn(s)
  assert.equal(sum(W.garrison(s, fort)), sum(hurt) + mending)
  for (let n = 0; n < 6; n++) W.endTurn(s)
  assert.equal(sum(W.garrison(s, fort)), sum(full))
  assert.equal(s.hurt[fort], undefined, '回满了就不记了')
})

test('对手：每旬占一块挨着自己的空地，不碰我的地，也不过关', () => {
  const s = W.newWorld('caocao', 9)
  // 左边那位第一步占的是主城南边那块二级地。它要是带着伤，换了主人伤就不算了
  s.hurt[at(5, 0)] = [[1, 1]]
  W.endTurn(s)
  assert.equal(s.own[at(5, 0)], 2)
  assert.equal(s.hurt[at(5, 0)], undefined)
  for (let n = 0; n < 30; n++) W.endTurn(s)
  assert.equal(s.own[HOME], 1)
  for (const [i, o] of s.own.entries()) {
    if (o < 2) continue
    assert.ok(tiles[i].kind === 'land' || tiles[i].kind === 'rival')
    assert.ok(
      tiles[i].kind === 'rival' || W.neighbors(i).some((n) => s.own[n] === o),
      '对手的地连成一片',
    )
  }
  assert.equal(s.own.filter((o, i) => o === 0 && tiles[i].kind === 'land').length, 0, '空地占完了')
  // 对手的地比空着的时候高一级
  const theirs = s.own.findIndex(
    (o, i) => o >= 2 && tiles[i].kind === 'land' && tiles[i].level === 1,
  )
  assert.equal(W.garrison(s, theirs)[0].units.length, 2)
})

test('破主城：那位主公带着地盘归降', () => {
  const s = W.newWorld('liubei', 4)
  elite(s)
  for (let n = 0; n < 12; n++) W.endTurn(s)
  const rival = tiles.findIndex((t) => t.kind === 'rival' && t.rival === 0)
  const who = W.rivals(s)[0]
  const had = s.own.filter((o) => o === 2).length
  assert.ok(had > 3)
  s.own[rival + 1] = 1
  s.wood = 1000
  for (const t of [0, 1, 2]) if (s.own[rival] !== 1) W.march(s, t, rival)
  assert.equal(s.own[rival], 1, '三支满星的队伍接力打得下来')
  assert.equal(s.own.filter((o) => o === 2).length, 0)
  assert.deepEqual(s.out, [0])
  assert.equal(s.gens[who].star, 2, '主公来投')
  const lands = W.lands(s)
  W.endTurn(s)
  W.endTurn(s)
  assert.ok(W.lands(s) >= lands, '灭了的对手不再占地')
})

test('军师：照着做，三位主公都能打到洛阳，主线一条不落', () => {
  for (const lord of lords) {
    const s = W.newWorld(lord, 11)
    let steps = 0
    while (!s.over && s.turn <= 80) {
      const a = W.advice(s)
      assert.notEqual(W.follow(s, a), false, `军师说的做不了：${JSON.stringify(a)}`)
      assert.ok(++steps < 5000)
    }
    assert.equal(s.over, true, `${lord} 第 ${s.turn} 旬还没打完`)
    assert.equal(s.own[GOAL], 1)
    assert.equal(s.quest, quests.length)
    assert.ok(s.seal)
    assert.deepEqual(copy(s), s)
  }
})

test('同一个种子、同样的做法，结果一样；存盘再读接着打也一样', () => {
  const play = (s, n) => {
    for (let i = 0; i < n && !s.over; i++) W.follow(s)
    return s
  }
  const a = play(W.newWorld('sunquan', 21), 120)
  const b = play(copy(play(W.newWorld('sunquan', 21), 50)), 70)
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, play(W.newWorld('sunquan', 22), 120))
})
