import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../src/run.js'
import { fight } from '../src/engine/battle.js'
import { generals } from '../src/data/generals.js'
import { economy, battles, encounters } from '../src/data/campaign.js'

// 在招贤馆里摆一张指定的卡，省得靠运气。
const stock = (s, ...keys) => (s.shop = keys.map((key) => ({ key, sold: false })))
const start = (lord = 'liubei', seed = 3) => {
  const s = R.newRun(lord, seed)
  R.choose(s, R.current(s).options[0])
  return s
}

test('开局：主公带两名随从，三人在场，长蛇阵已成', () => {
  for (const lord of ['liubei', 'caocao', 'sunquan']) {
    const s = R.newRun(lord, 1)
    assert.equal(R.field(s).length, 3)
    assert.ok(R.field(s).some((u) => u.key === lord))
    assert.equal(R.isFormed(s), true)
    assert.equal(s.grain, economy.grain)
    assert.equal(s.phase, 'intel')
  }
})
test('军情：不派探马只认得出前排和主将；派了就全看见', () => {
  const s = R.newRun('liubei', 1)
  const before = R.intel(s, 'huzhen')
  assert.equal(before.stratagem, undefined)
  assert.equal(before.units.find((u) => u.cell === 7).known, false)
  assert.equal(before.units.find((u) => u.cell === 7).key, undefined)
  assert.equal(before.units.find((u) => u.cell === 1).key, 'huzhen')
  assert.equal(R.scout(s, 'huzhen'), true)
  assert.equal(s.scouts, economy.scouts - 1)
  const after = R.intel(s, 'huzhen')
  assert.ok(after.units.every((u) => u.known))
  assert.equal(after.stratagem, null)
  assert.equal(R.scout(s, 'huzhen'), false)
})
test('招募：扣军粮，进营帐；钱不够买不了', () => {
  const s = start()
  stock(s, 'zhangfei', 'guanyu')
  assert.equal(R.buy(s, 0), true)
  assert.equal(s.grain, economy.grain - 2)
  assert.equal(R.bench(s).length, 1)
  assert.equal(R.buy(s, 0), false) // 已售
  assert.equal(R.buy(s, 1), false) // 四品买不起
})
test('两张同名同星合成高一星，留在场上的位置', () => {
  const s = start()
  s.grain = 20
  stock(s, 'zhoucang', 'zhoucang', 'zhoucang')
  R.buy(s, 0)
  const cang = s.roster.filter((u) => u.key === 'zhoucang')
  assert.equal(cang.length, 1)
  assert.equal(cang[0].star, 2)
  assert.equal(cang[0].cell, 1)
  R.buy(s, 1)
  R.buy(s, 2)
  assert.deepEqual(
    s.roster.filter((u) => u.key === 'zhoucang').map((u) => u.star),
    [3],
  )
})
test('营帐满了不能再招，除非这一张能合成', () => {
  const s = start()
  s.grain = 99
  const fill = ['xiahoudun', 'xuhuang', 'huanggai', 'lingtong', 'zhangfei', 'huangzhong']
  stock(s, ...fill)
  fill.forEach((_, i) => assert.equal(R.buy(s, i), true))
  stock(s, 'ganning', 'zhangfei')
  assert.equal(R.canBuy(s, 0), false)
  assert.equal(R.buy(s, 1), true)
})
test('布阵：上阵人数不超过统率；有人的格子就交换；主公不能下场', () => {
  const s = start()
  s.grain = 20
  stock(s, 'zhangfei')
  R.buy(s, 0)
  const fei = s.roster.find((u) => u.key === 'zhangfei')
  const lord = s.roster.find((u) => u.key === 'liubei')
  const cang = s.roster.find((u) => u.key === 'zhoucang')
  assert.equal(R.place(s, fei.id, 0), false) // 统率 3，已经满了
  assert.equal(R.place(s, fei.id, cang.cell), true) // 换下周仓
  assert.equal(cang.cell, null)
  assert.equal(fei.cell, 1)
  assert.equal(R.place(s, lord.id, null), false)
  assert.equal(R.place(s, cang.id, lord.cell), false) // 不能把主公换下去
  assert.equal(R.place(s, lord.id, 0), true)
  assert.equal(R.place(s, lord.id, fei.cell), true) // 场上两人互换
  assert.equal(fei.cell, 0)
})
test('遣散返还一半，至少 1；孙权全额返还；主公不能遣散', () => {
  const s = start()
  s.grain = 20
  stock(s, 'guanyu', 'xiahoudun')
  R.buy(s, 0)
  R.buy(s, 1)
  const before = s.grain
  R.sell(s, s.roster.find((u) => u.key === 'guanyu').id)
  assert.equal(s.grain, before + 2)
  R.sell(s, s.roster.find((u) => u.key === 'xiahoudun').id)
  assert.equal(s.grain, before + 3)
  assert.equal(R.sell(s, s.roster.find((u) => u.key === 'liubei').id), false)
  const q = start('sunquan')
  q.grain = 20
  stock(q, 'guanyu')
  R.buy(q, 0)
  R.sell(q, q.roster.find((u) => u.key === 'guanyu').id)
  assert.equal(q.grain, 20)
})
test('刷新花 1 军粮；孙权每次整军白送一次', () => {
  const s = start()
  const g = s.grain
  assert.equal(R.refresh(s), true)
  assert.equal(s.grain, g - 1)
  const q = start('sunquan')
  const h = q.grain
  R.refresh(q)
  assert.equal(q.grain, h)
  R.refresh(q)
  assert.equal(q.grain, h - 1)
})
test('战后军粮：基础 5，赢了 +1，屯田每 5 存粮 +1 最多 +2，糜竺 +1', () => {
  const s = start()
  s.grain = 12
  const r = R.battle(s)
  assert.equal(r.winner, 0)
  assert.deepEqual(s.last.income, { base: 5, win: 1, interest: 2, extra: 1 })
  assert.equal(s.grain, 12 + 9)
  assert.equal(R.interest(4), 0)
  assert.equal(R.interest(9), 1)
  assert.equal(R.interest(99), 2)
})
test('赢了领战利品再前进；第四战和第七战之前主公升星', () => {
  const s = start()
  R.battle(s)
  R.proceed(s)
  assert.equal(s.phase, 'loot')
  assert.equal(s.loot.length, 3)
  R.claim(s, 0)
  assert.equal(s.phase, 'intel')
  assert.equal(s.battle, 1)
  assert.deepEqual(economy.lordStar, [1, 1, 1, 2, 2, 2, 3, 3, 3])
})
test('遭遇战输了扣军心、照样前进；关隘输了重打；军心归零就结束', () => {
  const s = start()
  // 只留主公一个人上阵，去打第二战，必输
  s.battle = 1
  s.foe = 'xunshao'
  for (const u of R.field(s)) if (u.key !== 'liubei') R.place(s, u.id, null)
  assert.equal(R.battle(s).winner, 1)
  assert.equal(s.morale, economy.morale - 1)
  R.proceed(s)
  assert.equal(s.phase, 'intel')
  assert.equal(s.battle, 2)
  R.choose(s, 'huaxiong')
  R.battle(s)
  R.proceed(s)
  assert.equal(s.phase, 'prep') // 关隘：留在原地重打
  assert.equal(s.battle, 2)
  assert.equal(s.morale, economy.morale - 2)
  R.battle(s)
  R.proceed(s)
  assert.equal(s.phase, 'lost')
})
test('同一个种子发的牌一样；存档读回来接着发的牌也一样', () => {
  const a = start('caocao', 42)
  const b = start('caocao', 42)
  assert.deepEqual(a.shop, b.shop)
  const saved = JSON.parse(JSON.stringify(a))
  R.refresh(a)
  R.refresh(saved)
  assert.deepEqual(a.shop, saved.shop)
  assert.notDeepEqual(start('caocao', 43).shop, b.shop)
})
test('一路打到底不出错：每一步都只走规则允许的动作', () => {
  for (const lord of ['liubei', 'caocao', 'sunquan'])
    for (let seed = 1; seed <= 8; seed++) {
      const s = R.newRun(lord, seed)
      for (let step = 0; step < 80 && s.phase !== 'won' && s.phase !== 'lost'; step++) {
        if (s.phase === 'intel')
          R.choose(s, R.current(s).options[seed % R.current(s).options.length])
        else if (s.phase === 'prep') {
          for (let i = 0; i < 4; i++) R.buy(s, i)
          for (const u of R.bench(s)) {
            const free = [1, 0, 2, 4, 3, 5, 7, 6, 8].find(
              (c) => !s.roster.some((o) => o.cell === c),
            )
            R.place(s, u.id, free)
          }
          assert.ok(R.field(s).length <= R.command(s))
          R.battle(s)
        } else if (s.phase === 'result') R.proceed(s)
        else if (s.phase === 'loot') R.claim(s, 0)
      }
      assert.ok(['won', 'lost'].includes(s.phase), `${lord} ${seed} 停在 ${s.phase}`)
      assert.ok(s.morale >= 0 && s.grain >= 0)
      assert.ok(s.battle <= battles.length - 1)
      assert.ok(encounters[s.foe] || s.phase === 'lost')
      assert.ok(generals[s.lord])
    }
})
test('第一下打谁：和战斗里真打的一样；没看清的弓兵目标不猜', () => {
  const s = start('liubei', 5)
  // 第一战选的是西凉游骑：骑 0、枪 1、骑 2，全在前排，都看得见
  assert.equal(s.foe, 'youqi')
  const r = fight(R.army(s), R.foeArmy(s.foe))
  for (const u of r.start) {
    const first = r.log.find((e) => e.t === 'hit' && e.src === u.id && e.tag === 'attack')
    const died = r.log.findIndex((e) => e.t === 'die')
    if (!first || (died >= 0 && r.log.indexOf(first) > died)) continue
    const dst = r.start.find((x) => x.id === first.dst)
    assert.equal(R.firstTarget(s, u.side, u.cell), dst.cell, generals[u.key].name)
  }
  // 胡轸前部的后排没看清：我方弓兵打谁要比兵力，算不出来
  const t = R.newRun('sunquan', 5)
  t.battle = 1
  assert.equal(R.choose(t, 'huzhen'), true)
  const quan = t.roster.find((u) => u.key === 'sunquan')
  assert.equal(R.firstTarget(t, 0, quan.cell), null)
  R.scout(t, 'huzhen')
  assert.equal(typeof R.firstTarget(t, 0, quan.cell), 'number')
})

// ── 替新手省事的几个帮手：自动找位置、让营帐里的人上阵、军师代摆、军师的建议 ──
test('自动找位置：阵法缺的格子优先，其次按兵种；没空格是 null', () => {
  const s = start()
  s.battle = 1 // 这一战能上 4 人
  // 长蛇阵（中路三格）已经站满，枪兵去前排，弓兵去后排
  assert.equal(R.seat(s, 'zhangfei'), 0)
  assert.equal(R.seat(s, 'huangzhong'), 6)
  // 阵上缺了一格，新来的先补那一格
  const zhou = s.roster.find((u) => u.key === 'zhoucang')
  R.place(s, zhou.id, null)
  assert.equal(R.seat(s, 'huangzhong'), 1)
  for (let c = 0; c < 9; c++)
    if (!s.roster.some((u) => u.cell === c))
      s.roster.push({ id: 90 + c, key: 'zhangfei', star: 1, cell: c })
  assert.equal(R.seat(s, 'huangzhong'), null)
})
test('让营帐里的人上阵：贵的先上，上满为止', () => {
  const s = start()
  s.battle = 1
  s.grain = 20
  stock(s, 'zhoucang', 'guanyu', 'huangzhong')
  // 先把场上占满之外再买三个：一个周仓会和场上的合成二星，另两个进营帐
  R.buy(s, 0)
  R.buy(s, 1)
  R.buy(s, 2)
  assert.equal(R.field(s).length, 3)
  assert.equal(R.bench(s).length, 2)
  assert.equal(R.muster(s), 1)
  assert.equal(R.field(s).length, 4)
  assert.ok(
    R.field(s).some((u) => u.key === 'guanyu'),
    '四品的关羽先上',
  )
  assert.equal(R.muster(s), 0)
})
test('军师代摆：最值钱的人上场，主公一定在，摆得出的最大的阵摆成', () => {
  const s = start()
  s.battle = 4 // 能上 5 人
  s.formations.push('fangyuan') // 方圆阵要五个人
  for (const key of ['guanyu', 'zhaoyun', 'huangzhong', 'zhangfei', 'machao'])
    s.roster.push({ id: s.nextId++, key, star: 1, cell: null })
  assert.equal(R.array(s), true)
  const names = R.field(s).map((u) => u.key)
  assert.equal(names.length, 5)
  assert.ok(names.includes('liubei'))
  for (const key of ['guanyu', 'zhaoyun', 'machao']) assert.ok(names.includes(key), key)
  assert.ok(!names.includes('zhoucang') && !names.includes('mizhu'), '一品的随从被换下')
  assert.equal(s.formation, 'fangyuan')
  assert.equal(R.isFormed(s), true)
  assert.equal(new Set(R.field(s).map((u) => u.cell)).size, 5)
})
test('军师代摆：阵外还有人、主公身后空着，就垫一个人在他身后', () => {
  // 骑兵打一路的最后一个。主公站在中排或前排、身后没人的话，他就是那个「最后一个」
  for (const lord of ['liubei', 'caocao', 'sunquan']) {
    const s = start(lord)
    s.battle = 4 // 能上 5 人
    s.formations = ['fengshi'] // 锋矢阵只占三格：1、3、5
    for (const key of ['guanyu', 'zhaoyun'])
      s.roster.push({ id: s.nextId++, key, star: 1, cell: null })
    assert.equal(R.array(s), true)
    assert.equal(R.field(s).length, 5)
    assert.equal(R.isFormed(s), true)
    const at = s.roster.find((u) => u.key === lord).cell
    if (at < 6)
      assert.ok(
        R.field(s).some((u) => u.cell === at + 3),
        lord + ' 身后没人',
      )
  }
})
test('军师的建议：有空位先上人，能升星的卡先招，都没有了就是开战', () => {
  const s = start()
  s.battle = 1
  stock(s, 'zhoucang', 'guanyu')
  s.grain = 1
  // 场上 3/4，买得起周仓（能和场上的合成）
  let c = R.counsel(s)
  assert.deepEqual(
    c.map((x) => x.kind + (x.why ? ':' + x.why : '')),
    ['buy:star', 'buy:room', 'fight'],
  )
  assert.equal(c[0].key, 'zhoucang')
  // 营帐里有人、场上有空位：先让他上
  s.roster.push({ id: s.nextId++, key: 'zhangfei', star: 1, cell: null })
  assert.equal(R.counsel(s)[0].kind, 'muster')
  R.muster(s)
  // 场上满了，营帐里来了个更强的：建议代摆
  s.grain = 0
  s.roster.push({ id: s.nextId++, key: 'guanyu', star: 1, cell: null })
  assert.deepEqual(
    R.counsel(s).map((x) => x.kind),
    ['array', 'fight'],
  )
  R.array(s)
  assert.deepEqual(
    R.counsel(s).map((x) => x.kind),
    ['fight'],
  )
  // 建议不改状态
  const before = JSON.stringify(s)
  R.counsel(s)
  assert.equal(JSON.stringify(s), before)
  // 军粮多了又没什么可买：换一批
  s.grain = 12
  stock(s)
  assert.equal(R.counsel(s)[0].kind, 'refresh')
})
test('照军师的建议做，总能走到「开战」', () => {
  for (const lord of ['liubei', 'caocao', 'sunquan']) {
    const s = R.newRun(lord, 11)
    for (let guard = 0; guard < 400 && s.phase !== 'won' && s.phase !== 'lost'; guard++) {
      if (s.phase === 'intel') R.choose(s, R.current(s).options[0])
      else if (s.phase === 'result') R.proceed(s)
      else if (s.phase === 'loot') R.claim(s, 0)
      else {
        let steps = 0
        for (;;) {
          const c = R.counsel(s)[0]
          if (c.kind === 'fight') break
          assert.ok(++steps < 60, `${lord} 第 ${s.battle + 1} 战：建议转圈了，停在 ${c.kind}`)
          if (c.kind === 'muster') assert.ok(R.muster(s) > 0)
          else if (c.kind === 'buy') assert.equal(R.buy(s, c.i), true)
          else if (c.kind === 'array') assert.equal(R.array(s), true)
          else assert.equal(R.refresh(s), true)
        }
        R.battle(s)
      }
    }
    assert.ok(['won', 'lost'].includes(s.phase))
  }
})
