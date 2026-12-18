import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../src/run.js'
import { advise, applyMoves } from '../src/engine/adviser.js'
import { draw, routeSeed } from '../src/engine/rival.js'
import { formed } from '../src/engine/battle.js'
import { award, hall } from '../src/ui/hall.js'
import { debrief } from '../src/ui/review.js'
import { lords } from '../src/data/generals.js'

const blank = () => ({ drills: {}, flags: {}, album: {} })
const charge = () => {
  const s = R.newDrill('liubei')
  return { ...s, drill: false, foe: 'tieqi', scouted: { tieqi: true } }
}
test('军师把多步调整合成一次，已经能赢时保留主公，重复采纳无效', () => {
  const s = charge()
  const old = structuredClone(s),
    p = advise(s)
  assert.deepEqual(s, old)
  assert.ok(p.complete && p.winning && !p.flip)
  assert.equal(p.moves.length, 4)
  assert.ok(!p.moves.some((m) => s.roster.find((u) => u.id === m.id).key === s.lord))
  assert.ok(applyMoves(s, p.moves))
  for (const m of p.moves) assert.equal(s.roster.find((u) => u.id === m.id).cell, m.to)
  assert.equal(s.adoptions, 1)
  assert.equal(applyMoves(s, p.moves), false)
  assert.equal(s.adoptions, 1)
  assert.deepEqual(advise(s).moves, [])
  assert.ok(R.battle(s).left[0] > R.battle(old).left[0])
})

test('整套站位遇到过期和重复目标时不生效，不影响亲征资格', () => {
  const s = charge()
  const { moves } = advise(s)
  const invalid = structuredClone(moves)
  invalid[0].to = invalid[1].to
  const original = structuredClone(s)
  assert.equal(applyMoves(s, invalid), false)
  assert.deepEqual(s, original)
  assert.ok(R.place(s, moves.at(-1).id, 6))
  const old = structuredClone(s)
  assert.equal(applyMoves(s, moves), false)
  assert.deepEqual(s, old)
})

test('查看建议后手动布阵可得两印，点采纳只给通关印，演武重试和后来的采纳不会抹掉旧印', () => {
  const r = blank()
  for (const mode of ['adopt', 'manual', 'adopt']) {
    const s = R.newDrill('liubei'),
      p = advise(s)
    if (mode === 'adopt') assert.ok(applyMoves(s, p.moves))
    else assert.ok(R.place(s, p.moves[0].id, p.moves[0].to))
    assert.equal(R.battle(s).winner, 0)
    R.proceed(s)
    const prior = !!r.personal
    award(r, s)
    assert.ok(r.drills.liubei)
    assert.equal(!!r.personal?.['drill-liubei'], prior || mode === 'manual')
  }
  const page = hall({ mode: 'album', honors: true, story: 'dong' }, null, r)
  assert.match(page, /亲征/)
  assert.match(page, /三军演武/)
})

test('征战按战役和主公分别记印，采纳记录跨战斗与存读档，旧档不补发亲征', () => {
  const r = blank()
  const a = charge()
  assert.ok(applyMoves(a, advise(a).moves))
  R.battle(a)
  R.proceed(a)
  assert.equal(a.phase, 'loot')
  R.claim(a, 0)
  const loaded = JSON.parse(JSON.stringify(a))
  assert.equal(loaded.adoptions, 1)
  award(r, { ...loaded, phase: 'won' })
  assert.equal(r.flags['dong-liubei'], true)
  assert.ok(!r.personal)
  const old = R.newRun('caocao')
  delete old.adoptions
  award(r, { ...old, phase: 'won' })
  assert.equal(r.flags['dong-caocao'], true)
  assert.ok(!r.personal)
  for (const campaign of ['guandu', 'chibi']) {
    const s = R.newRun('sunquan', 8, campaign)
    R.choose(s, R.current(s).options[0])
    R.array(s)
    advise(s)
    award(r, { ...s, phase: 'lost' })
    assert.ok(!r.personal?.[campaign + '-sunquan'])
    award(r, { ...s, phase: 'won' })
  }
  assert.deepEqual(r.personal, { 'guandu-sunquan': true, 'chibi-sunquan': true })
})

test('演武战败的点评只说当前阵容能做的事', () => {
  for (const lord of lords) {
    const result = R.battle(R.newDrill(lord))
    const text = debrief(result, { drill: true, command: 6, fielded: 5, grain: 10 }).join('')
    assert.doesNotMatch(text, /升级|升星|上个|招人|军粮|换一批|这仗能上/)
    assert.match(text, /调到|放在/)
  }
})

// 第 11 轮的「南岸弓阵」例子，仅用于验证模板接口。
const front = { cells: [0, 1, 2], keys: ['xl_spear', 'xl_rider'], star: 2 }
const example = {
  name: '南岸弓阵',
  fixed: [['xurong', 7, 2]],
  slots: [{ cells: [6, 8], keys: ['xl_archer'], star: 2 }, front, front],
  formations: [null],
  stratagems: [null, 'arrows'],
}
test('同一战、同一路和同一局种子生成相同的敌阵，不消耗招募随机数', () => {
  const s = R.newRun('sunquan', 8, 'guandu')
  const old = structuredClone(example)
  const variants = new Set()
  for (let seed = 1; seed <= 60; seed++) {
    const key = routeSeed(seed, 3, 'guandu-3-1')
    const a = draw(example, key)
    assert.deepEqual(draw(example, key), a)
    assert.equal(a.chief, 'xurong')
    assert.equal(a.units[0].cell, 7)
    assert.equal(new Set(a.units.map((u) => u.cell)).size, 4)
    assert.equal(
      a.units.reduce((v, u) => v + u.star, 0),
      8,
    )
    assert.ok(a.units.slice(2).every((u) => u.cell < 3))
    variants.add(JSON.stringify(a))
  }
  assert.notEqual(routeSeed(s.seed, 3, 'a'), routeSeed(s.seed, 4, 'a'))
  assert.notEqual(routeSeed(s.seed, 3, 'a'), routeSeed(s.seed, 3, 'b'))
  assert.equal(s.rng, 8)
  assert.deepEqual(example, old)
  assert.ok(variants.size > 1)
})

test('可变敌阵回溯避开占用的格子，只保留能成的阵，拒绝跨排、混档或冲突', () => {
  const base = {
    fixed: [
      ['xurong', 7],
      ['xl_sage', 4],
    ],
    slots: [front, { ...front, cells: [0] }],
    formations: ['changshe'],
  }
  for (let i = 0; i < 12; i++) {
    const a = draw(base, i)
    assert.ok(formed(a))
    assert.equal(a.units[2].cell, 1)
    assert.equal(a.units[3].cell, 0)
  }
  assert.equal(draw({ ...base, formations: ['fangyuan'] }, 8).formation, null)
  assert.throws(() => draw({ ...base, slots: [{ ...front, cells: [0, 3] }] }, 1), /同一排/)
  assert.throws(
    () => draw({ ...base, slots: [{ ...front, keys: ['xl_spear', 'xurong'] }] }, 1),
    /同档/,
  )
  assert.throws(() => draw({ ...base, slots: [{ ...front, cells: [7] }] }, 1), /冲突/)
})
