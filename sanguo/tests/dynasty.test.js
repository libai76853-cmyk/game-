import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as R from '../src/run.js'
import { generals, lords, pool } from '../src/data/generals.js'
import { formations } from '../src/data/formations.js'
import { stratagems } from '../src/data/stratagems.js'
import { fight, formed } from '../src/engine/battle.js'
import { advise, swapPair } from '../src/engine/adviser.js'
import { campaigns, drills, foes } from '../src/expeditions.js'
import { hall, register, remember } from '../src/ui/hall.js'
import { card } from '../src/ui/view.js'
import { atlases, portrait } from '../src/ui/portraits.js'

test('三张图集覆盖全部人物，暗牌不带立绘或任何身份信息', () => {
  assert.deepEqual(atlases.flat().sort(), Object.keys(generals).sort())
  assert.equal(new Set(atlases.flat().map(portrait)).size, 44)
  for (const [i, atlas] of atlases.entries()) {
    const img = readFileSync(new URL(`../src/ui/art/atlas${i}.webp`, import.meta.url))
    assert.equal(img.toString('ascii', 8, 12), 'WEBP')
    for (const key of atlas) assert.ok(card({ key }).includes(portrait(key)))
  }
  assert.doesNotMatch(card({ known: false, key: 'lvbu' }), /吕布|portrait|lvbu/)
})

test('第三版存档不带战役名，沿用讨董战表，读档后能接着开战', () => {
  const s = R.newRun('liubei', 8)
  delete s.campaign
  assert.equal(R.campaignOf(s), campaigns.dong)
  assert.ok(!R.choose(s, campaigns.chibi.battles[0].options[0]))
  assert.ok(R.choose(s, 'youqi'))
  assert.deepEqual(R.battle(JSON.parse(JSON.stringify(s))), R.battle(s))
})
for (const [chapter, boss] of [
  ['guandu', 'yuanshao'],
  ['chibi', 'caocao'],
]) {
  test(
    campaigns[chapter].name + '的九战共十五条路线，主将、站位、计策有效，每一路都能完整结算',
    () => {
      const list = campaigns[chapter].battles
      assert.equal(list.length, 9)
      assert.equal(new Set(list.flatMap((b) => b.options)).size, 15)
      assert.equal(R.foeArmy(list[8].options[0]).chief, boss)
      for (const [i, battle] of list.entries()) {
        assert.equal(battle.act, Math.floor(i / 3))
        for (const id of battle.options) {
          const s = R.newRun('caocao', 42, chapter)
          s.battle = i
          assert.ok(R.choose(s, id))
          assert.equal(foes[id].gate, i % 3 === 2)
          const a = R.foeArmy(id)
          assert.equal(new Set(a.units.map((u) => u.cell)).size, a.units.length)
          assert.ok(a.units.every((u) => u.cell >= 0 && u.cell <= 8 && generals[u.key]))
          if (a.chief) assert.equal(a.units.filter((u) => u.key === a.chief).length, 1)
          if (a.formation) assert.ok(formations[a.formation] && formed(a), id)
          if (a.stratagem) assert.ok(stratagems[a.stratagem])
          const result = R.battle(s)
          assert.equal(result.log.at(-1).t, 'end')
          assert.ok(R.proceed(s))
        }
      }
    },
  )
}

test('暗牌按普通枪卒估算，改变未侦察的敌方后排和计策不会改变建议', () => {
  const s = R.newRun('sunquan')
  R.choose(s, 'shoujun')
  const before = advise(s)
  assert.ok(before.masked && !before.complete)
  const enemy = foes.shoujun.army
  const orig = structuredClone(enemy)
  try {
    Object.assign(
      enemy.units.find((u) => u.cell >= 3),
      { key: 'lvbu', star: 3 },
    )
    enemy.stratagem = 'fire'
    assert.deepEqual(advise(s), before)
    assert.doesNotMatch(JSON.stringify(before), /吕布|火攻/)
    assert.ok(R.scout(s, s.foe))
    assert.ok(advise(s).complete && !advise(s).masked)
  } finally {
    foes.shoujun.army = orig
  }
})
for (const lord of lords) {
  test(drills[lord].title + '初始会败，征询不改档，采纳一次换位可过关', () => {
    const s = R.newDrill(lord),
      copy = structuredClone(s)
    assert.deepEqual(R.current(s).options, [s.foe])
    assert.equal(R.field(s).length, 5)
    assert.equal(new Set(s.roster.map((u) => u.key)).size, 5)
    assert.ok(s.roster.every((u) => generals[u.key].faction === generals[lord].faction))
    assert.ok(!R.sell(s, 2) && !R.place(s, 2, null) && !R.refresh(s) && !R.array(s))
    assert.ok(!R.setStratagem(s, null) && !R.setFormation(s, null))
    assert.equal(fight(R.army(s), R.foeArmy(s.foe)).winner, 1)
    const p = advise(s)
    assert.match(p.why, /普攻/)
    assert.match(p.benefit, /由败转胜/)
    assert.deepEqual(s, copy)
    assert.ok(swapPair(s, p.swap))
    assert.ok(!swapPair(s, p.swap))
    assert.equal(R.battle(s).winner, 0)
    assert.equal(advise(s), null)
    assert.ok(R.proceed(s))
    assert.equal(s.phase, 'won')
    R.battle(copy)
    R.proceed(copy)
    assert.equal(copy.phase, 'lost')
  })
}

test('将册只收主公与可招募武将，只升不降，演武借将不收录', () => {
  const record = { runs: 0, album: {}, flags: {}, drills: {} }
  assert.equal(register.length, 31)
  assert.deepEqual(register, [...lords, ...pool])
  assert.equal(remember(record, R.newDrill('liubei')), false)
  const s = R.newRun('liubei')
  assert.equal(remember(record, s), true)
  const lord = s.roster.find((u) => u.key === 'liubei')
  lord.star = 3
  assert.ok(remember(record, s))
  lord.star = 1
  assert.equal(remember(record, s), false)
  assert.equal(record.album.liubei, 3)
  record.flags['dong-liubei'] = true
  record.drills.caocao = true
  const page = hall({ mode: 'album', story: 'dong', group: 'shu' }, s, record)
  assert.match(page, /2\/12/)
  assert.match(page, /album-liubei/)
  assert.doesNotMatch(page, /album-caocao/)
})

test('赤壁水营，张飞遭灼烧阵亡触发桃园结义，追击击败待结算的敌人', () => {
  const mine = {
    chief: 'liubei',
    lord: 'liubei',
    formation: null,
    stratagem: 'drums',
    units: [
      ['liubei', 3, 4],
      ['zhangliao', 3, 2],
      ['zhouyu', 2, 8],
      ['guanyu', 2, 0],
      ['huangzhong', 2, 7],
      ['zhangfei', 2, 1],
    ].map(([key, star, cell]) => ({ key, star, cell })),
  }
  const { log } = fight(mine, R.foeArmy('chibi-7-1'))
  assert.equal(log.filter((e) => e.t === 'act' && e.why === '桃园结义').length, 2)
  const dead = new Set()
  for (const e of log) {
    if (e.t === 'die') dead.add(e.id)
    if (e.t === 'hit') assert.ok(!dead.has(e.dst))
  }
  assert.equal(log.at(-1).t, 'end')
})
