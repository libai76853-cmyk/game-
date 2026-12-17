// 界面里不碰 DOM 的那几块：军师说什么（guide.js）、战后点评（review.js）、一张牌长什么样（view.js）。
import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../src/run.js'
import * as G from '../src/ui/guide.js'
import { tally, debrief } from '../src/ui/review.js'
import { fight } from '../src/engine/battle.js'
import { generals } from '../src/data/generals.js'
import { formations } from '../src/data/formations.js'
import { stratagems } from '../src/data/stratagems.js'
import { card, itemCard, itemName, board } from '../src/ui/view.js'

const prep = (battle = 0, lord = 'liubei') => {
  const s = R.newRun(lord, 3)
  s.battle = battle
  R.choose(s, R.current(s).options[0])
  return s
}

test('第一次玩：第一仗只教「开战」，招人、阵法、计策、羁绊都先藏着', () => {
  const g = G.fresh()
  const s = R.newRun('liubei', 3)
  assert.equal(G.lesson(s, g, 'intel').id, 'intel')
  R.choose(s, R.current(s).options[0])
  G.did(g, 'choose')
  for (const k of ['shop', 'formation', 'stratagem', 'bonds'])
    assert.equal(G.open[k](g, s), false, k)
  const l = G.lesson(s, g, 'prep')
  assert.equal(l.id, 'prep')
  assert.equal(l.target, 'fight')
  assert.equal(l.ok, false, '这一句不用点「知道了」，做了就算')
  // 没教招人之前，军师不会叫你去招人
  assert.equal(G.advice(s, g).target, 'fight')
  G.did(g, 'fight')
  assert.equal(G.lesson(s, g, 'prep'), null)
})
test('第二仗教招人；手牌里先有人的话，先教让他上阵', () => {
  const g = { ...G.fresh(), level: 1, seen: { intel: 1, prep: 1, loot: 1 } }
  const s = prep(1)
  assert.equal(G.open.shop(g, s), true)
  const l = G.lesson(s, g, 'prep')
  assert.equal(l.id, 'shop')
  assert.match(l.text, /能上 4 人，你只有 3 人/)
  s.roster.push({ id: s.nextId++, key: 'zhangfei', star: 1, cell: null })
  const f = G.lesson(s, g, 'prep')
  assert.equal(f.id, 'field')
  assert.equal(f.act, 'fill')
  assert.match(f.text, /张飞/)
  R.muster(s)
  G.did(g, 'fill')
  assert.equal(G.lesson(s, g, 'prep').id, 'shop')
})
test('一次整军里要点「知道了」的话不连着说个没完', () => {
  const g = { ...G.fresh(), level: 2, seen: { prep: 1, shop: 1, field: 1 } }
  const s = prep(2)
  assert.equal(G.lesson(s, g, 'prep').id, 'formation')
  // 已经听了两句：剩下的留到下一仗
  s.grain = 0
  assert.equal(G.lesson(s, g, 'prep', true), null)
  // 阵上满了、手牌里有人，这一句等不得
  s.roster.push({ id: s.nextId++, key: 'zhangfei', star: 1, cell: null })
  R.muster(s)
  s.roster.push({ id: s.nextId++, key: 'huangzhong', star: 1, cell: null })
  assert.equal(G.lesson(s, g, 'prep', true).id, 'bench')
})
test('说了「不用教了」：什么都不藏，也不再教', () => {
  const g = { ...G.fresh(), off: true }
  const s = prep(0)
  for (const k of ['shop', 'formation', 'stratagem', 'bonds'])
    assert.equal(G.open[k](g, s), true, k)
  assert.equal(G.lesson(s, g, 'prep'), null)
  assert.equal(
    G.battleTip({ t: 'round', n: 1 }, () => null, g),
    null,
  )
})
test('提前拿到新阵法，阵法那一栏就提前打开', () => {
  const g = { ...G.fresh(), level: 1 }
  const s = prep(1)
  assert.equal(G.open.formation(g, s), false)
  s.formations.push('heyi')
  assert.equal(G.open.formation(g, s), true)
})
test('军师的提醒跟着规则的建议走', () => {
  const g = { ...G.fresh(), level: 3, seen: {} }
  const s = prep(3)
  s.grain = 0
  s.shop = []
  assert.equal(G.advice(s, g).target, 'fight')
  s.roster.push({ id: s.nextId++, key: 'guanyu', star: 1, cell: null })
  const a = G.advice(s, g)
  assert.equal(a.act, 'fill')
  R.muster(s)
  s.shop = [{ key: 'guanyu', sold: false }]
  s.grain = 4
  const b = G.advice(s, g)
  assert.equal(b.act, 'buy')
  assert.equal(b.arg, 0)
  assert.match(b.text, /关羽.*二星/)
})
test('战斗讲解：每种事只在第一次发生时讲一次', () => {
  const g = G.fresh()
  const s = prep(0)
  const r = fight(R.army(s), R.foeArmy(s.foe))
  const who = (id) => r.start.find((u) => u.id === id)
  const told = []
  for (const e of r.log) {
    const tip = G.battleTip(e, who, g)
    if (!tip) continue
    told.push(tip.id)
    g.seen[tip.id] = 1
  }
  assert.equal(told[0], 'b-start')
  assert.equal(new Set(told).size, told.length, '没有重复讲的')
  // 西凉游骑里有骑有枪，我方有枪有谋：这三种的打法都讲到了
  for (const id of ['b-cavalry', 'b-spear', 'b-sage', 'b-skill']) assert.ok(told.includes(id), id)
  // 讲兵种的那一句指得出谁打了谁
  const first = r.log.find((e) => e.t === 'hit' && e.tag === 'attack')
  const tip = G.battleTip(first, who, G.fresh())
  assert.equal(tip.src, first.src)
  assert.equal(tip.dst, first.dst)
})
test('战斗讲解：一场最多停四次，没讲到的留到下一仗', () => {
  for (const lord of ['liubei', 'caocao', 'sunquan'])
    for (const foe of R.current(R.newRun(lord, 3)).options) {
      const g = G.fresh()
      const s = R.newRun(lord, 3)
      R.choose(s, foe)
      const r = fight(R.army(s), R.foeArmy(foe))
      const who = (id) => r.start.find((u) => u.id === id)
      const told = []
      const left = []
      for (const e of r.log) {
        const tip = G.battleTip(e, who, g, told.length)
        if (tip) (told.push(tip.id), (g.seen[tip.id] = 1))
        else if (G.battleTip(e, who, g, 0)) left.push(e)
      }
      assert.equal(told[0], 'b-start', lord + ' ' + foe)
      assert.equal(told.length, G.pace.battle, lord + ' ' + foe)
      // 第一仗里能讲的不止四件：多出来的没有记成教过，下一仗还会讲
      assert.ok(left.length > 0, lord + ' ' + foe)
      assert.ok(G.battleTip(left[0], who, g, 0))
    }
})
test('战后点评：赢了说头功，输了说谁先倒下、被什么兵种打的、下次怎么办', () => {
  const s = prep(0)
  const won = fight(R.army(s), R.foeArmy('youqi'))
  assert.equal(won.winner, 0)
  const t = tally(won)
  assert.equal(t.win, true)
  assert.equal(t.foeLeft, 0)
  assert.ok(t.best.n > 0)
  const lines = debrief(won)
  assert.match(lines[0], new RegExp('头功是<b>' + generals[t.best.unit.key].name))
  // 三个人去打华雄：输
  const lost = fight(R.army(s), R.foeArmy('huaxiong'))
  assert.equal(lost.winner, 1)
  const u = tally(lost)
  assert.ok(u.foeLeft > 0 && u.down.length === 3 && u.lordDown)
  const text = debrief(lost, { fielded: 3, command: 4, grain: 0 }).join('\n')
  assert.match(text, new RegExp('最先倒下的是<b>' + generals[u.down[0].unit.key].name))
  assert.match(text, /能上 4 人，你只上了 3 人/)
  // 人上满了的话，换一句：主公倒了
  assert.match(debrief(lost, { fielded: 4, command: 4, grain: 0 }).join('\n'), /主公倒下以后/)
  assert.ok(debrief(lost, { fielded: 3, command: 4, grain: 9 }).length <= 2, '最多两句')
})

// ── 牌 ───────────────────────────────────────────────────────────
test('没看清的敌人是一张扣着的牌：牌面上不露名字、兵种、阵营', () => {
  const html = card({ key: 'lvbu', star: 2, cell: 1, known: false }, { act: 'foe', arg: 1 })
  assert.match(html, /class="card back"/)
  assert.match(html, /data-act="foe" data-arg="1"/, '扣着的牌也点得动')
  const g = generals.lvbu
  for (const leak of [g.name, 'f-' + g.faction, 'em-' + g.type, '★'])
    assert.equal(html.includes(leak), false, leak)
})
test('武将牌：牌脊是阵营和兵种，牌框是品级；军粮只在招人的时候写，「帅」只给主将', () => {
  const g = generals.zhangfei
  const plain = card({ key: 'zhangfei', star: 2 })
  assert.match(plain, new RegExp(`class="card f-${g.faction} g-${g.cost}"`))
  assert.match(plain, new RegExp(`<use href="#em-${g.type}"`))
  assert.equal(plain.split('<i>★</i>').length - 1, 2, '几星就叠几颗星')
  assert.equal(plain.includes('c-cost'), false)
  assert.equal(plain.includes('c-flag'), false)
  assert.match(card({ key: 'zhangfei' }, { cost: true }), new RegExp(`class="c-cost">${g.cost}<`))
  const lord = card({ key: 'liubei', star: 1 }, { chief: true })
  assert.match(lord, /g-lord chief/)
  assert.match(lord, /class="c-flag">帅</)
})
test('牌上的名字一个字一格往下叠，四个字以内都排得下', () => {
  for (const [key, g] of Object.entries(generals)) {
    const html = card({ key, star: 1 })
    assert.ok(g.name.length >= 2 && g.name.length <= 4, `${g.name}：牌面只排得下两到四个字`)
    assert.match(html, new RegExp(`class="c-nm n${g.name.length}">`))
    assert.ok(html.includes([...g.name].map((c) => `<i>${c}</i>`).join('')), g.name)
  }
})
test('战利品的四种东西都是牌：武将、阵法、计策、军粮和探马', () => {
  assert.equal(
    itemCard({ type: 'general', key: 'xuchu' }, { act: 'loot', arg: 0 }),
    card({ key: 'xuchu', star: 1 }, { act: 'loot', arg: 0 }),
    '武将就是一张武将牌',
  )
  const f = Object.keys(formations)[0]
  const fc = itemCard({ type: 'formation', key: f })
  assert.match(fc, /class="card item k-formation"/)
  assert.equal(fc.split('class="on"').length - 1, formations[f].cells.length, '牌面画出阵形')
  assert.ok(fc.includes(itemName({ type: 'formation', key: f })))
  const s = Object.keys(stratagems)[0]
  const sc = itemCard({ type: 'stratagem', key: s }, { on: true })
  assert.match(sc, /k-stratagem on/)
  assert.match(sc, /class="c-flag">用</, '正在用的那张盖一个「用」字')
  assert.match(itemCard({ type: 'grain', n: 5 }), /军粮 \+5/)
  assert.match(itemCard({ type: 'scout', n: 1 }), /探马 \+1/)
})
test('九宫格：敌人的后排画在最上面，我的后排画在最下面，两边前排相对', () => {
  const order = (side) =>
    [...board(side, [], { card: () => '' }).matchAll(/data-cell="(\d)"/g)].map((m) => +m[1])
  assert.deepEqual(order('foe'), [6, 7, 8, 3, 4, 5, 0, 1, 2])
  assert.deepEqual(order('mine'), [0, 1, 2, 3, 4, 5, 6, 7, 8])
})
