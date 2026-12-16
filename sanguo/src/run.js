// 一局战役的规则：招人、升星、布阵、开战、战利品、军心。
// 状态是一个能直接 JSON 存盘的对象，随机数种子也在里面，所以读档以后发牌和原来一样。
// 这里的函数直接改 state。做不了的事（钱不够、格子满了）返回 false，什么都不改。
import { fight, formed, synergies, statsOf } from './engine/battle.js'
import { laneEnd, weakestOf, colOf } from './engine/aim.js'
import * as rng from './engine/rng.js'
import { generals, pool } from './data/generals.js'
import { formations } from './data/formations.js'
import { stratagems } from './data/stratagems.js'
import {
  economy,
  retinue,
  startFormations,
  startStratagems,
  encounters,
  battles,
  loot,
} from './data/campaign.js'

export const VERSION = 1

export function newRun(lord, seed = 1) {
  const kit = retinue[lord]
  const state = {
    v: VERSION,
    seed,
    rng: seed | 0,
    lord,
    morale: economy.morale,
    grain: economy.grain,
    scouts: economy.scouts,
    battle: 0,
    phase: 'intel',
    roster: [],
    nextId: 1,
    formations: [...startFormations],
    stratagems: [...startStratagems],
    formation: kit.formation,
    stratagem: startStratagems[0],
    scouted: {},
    foe: null,
    shop: [],
    freeRefresh: false,
    loot: [],
    last: null,
    wins: 0,
    losses: 0,
    trail: [], // 走过的每一战是赢是输
  }
  for (const [key, cell] of kit.units) state.roster.push({ id: state.nextId++, key, star: 1, cell })
  return state
}

// ── 查询 ─────────────────────────────────────────────────────────
export const current = (state) => battles[state.battle]
export const command = (state) => economy.command[state.battle]
export const field = (state) => state.roster.filter((u) => u.cell !== null)
export const bench = (state) => state.roster.filter((u) => u.cell === null)
export const copies = (star) => 2 ** (star - 1)
export const refund = (state, unit) => {
  const paid = (generals[unit.key].cost || 0) * copies(unit.star)
  return generals[state.lord].lordSkill.fullRefund ? paid : Math.max(1, Math.floor(paid / 2))
}
export const interest = (grain) =>
  Math.min(economy.interestMax, Math.floor(grain / economy.interestPer))

export function army(state) {
  return {
    chief: state.lord,
    lord: state.lord,
    formation: state.formation,
    stratagem: state.stratagem,
    units: field(state).map((u) => ({ key: u.key, star: u.star, cell: u.cell })),
  }
}
export const foeArmy = (id) => ({
  chief: null,
  lord: null,
  formation: null,
  stratagem: null,
  ...encounters[id].army,
})
export const isFormed = (state) => formed(army(state))
export const bondsOf = (state) => synergies(army(state), state.foe ? foeArmy(state.foe) : null)

// 开战前能看到什么。没派探马：只认得出主将和前排，后面的人只看得见站位；计策不明。
export function intel(state, id) {
  const e = encounters[id]
  const a = foeArmy(id)
  const seen = !!state.scouted[id]
  return {
    id,
    name: e.name,
    text: e.text,
    gate: !!e.gate,
    habit: seen ? e.habit : null,
    scouted: seen,
    chief: a.chief,
    formation: a.formation,
    count: a.units.length,
    stratagem: seen ? a.stratagem : undefined,
    units: a.units.map((u) =>
      seen || u.cell < 3 || u.key === a.chief
        ? { ...u, known: true }
        : { cell: u.cell, known: false },
    ),
  }
}

// 开战后第一下普攻会打谁。side 0 是我方某一格的人打敌人，side 1 反过来。
// 只按开战时的站位算，不管谁先动、谁先死。要用到还没看清的敌人的兵力时，返回 null。
export function firstTarget(state, side, cell) {
  if (!state.foe) return null
  const info = intel(state, state.foe)
  const mine = field(state).map((u) => ({ ...u, known: true, hp: statsOf(u.key, u.star).max }))
  const theirs = info.units.map((u) => ({ ...u, hp: u.known ? statsOf(u.key, u.star).max : NaN }))
  const from = (side ? theirs : mine).find((u) => u.cell === cell)
  if (!from || !from.known) return null
  let pool = side ? mine : theirs
  const type = generals[from.key].type
  const guard = side ? army(state) : foeArmy(state.foe)
  // 偃月阵的阵心吸引枪兵
  if (type === 'spear' && guard.formation === 'yanyue' && formed(guard)) return 4
  if (side) {
    // 吕蒙第一回合选不中；虎卫护着曹操
    const open = pool.filter((u) => {
      if (u.key === 'lvmeng') return false
      if (u.key !== 'caocao' || (type !== 'cavalry' && type !== 'archer')) return true
      return !bondsOf(state).bonds.includes('huwei')
    })
    if (open.length) pool = open
  }
  if (!pool.length) return null
  const t = type === 'archer' ? weakestOf(pool) : laneEnd(colOf(cell), type === 'cavalry', pool)
  if (type === 'archer' ? pool.some((u) => Number.isNaN(u.hp)) : !t) return null
  // 两路一样近、要比兵力，而其中有没看清的人
  if (type !== 'archer' && colOf(t.cell) !== colOf(cell)) {
    const d = Math.abs(colOf(t.cell) - colOf(cell))
    const rivals = pool.filter((u) => Math.abs(colOf(u.cell) - colOf(cell)) === d)
    if (
      new Set(rivals.map((u) => colOf(u.cell))).size > 1 &&
      rivals.some((u) => Number.isNaN(u.hp))
    )
      return null
  }
  return t.cell
}

// ── 军情 ─────────────────────────────────────────────────────────
export function scout(state, id) {
  if (state.phase !== 'intel' && state.phase !== 'prep') return false
  if (state.scouted[id] || state.scouts < 1) return false
  state.scouts--
  state.scouted[id] = true
  return true
}
export function choose(state, id) {
  if (state.phase !== 'intel' || !current(state).options.includes(id)) return false
  state.foe = id
  enterPrep(state)
  return true
}
function enterPrep(state) {
  state.phase = 'prep'
  state.freeRefresh = !!generals[state.lord].lordSkill.freeRefresh
  rollShop(state)
}

// ── 招贤馆 ───────────────────────────────────────────────────────
function draw(state, odds, taken = []) {
  const have = new Set(state.roster.map((u) => u.key))
  const cards = pool.filter((k) => !taken.includes(k))
  const weights = cards.map((k) => {
    const g = generals[k]
    const tier = cards.filter((o) => generals[o].cost === g.cost).length
    return (odds[g.cost - 1] / tier) * (have.has(k) ? economy.owned : 1)
  })
  return cards[rng.weighted(state, weights)]
}
function rollShop(state) {
  const odds = economy.odds[current(state).act]
  state.shop = []
  for (let i = 0; i < economy.shopSize; i++)
    state.shop.push({ key: draw(state, odds), sold: false })
}
export function refresh(state) {
  if (state.phase !== 'prep') return false
  if (state.freeRefresh) state.freeRefresh = false
  else if (state.grain < economy.refresh) return false
  else state.grain -= economy.refresh
  rollShop(state)
  return true
}
// 两张同名同星的合成高一星，留在场上那张的位置上。
function merge(state) {
  for (;;) {
    const pair = state.roster.find(
      (a) =>
        a.star < economy.maxStar &&
        state.roster.some((b) => b !== a && b.key === a.key && b.star === a.star),
    )
    if (!pair) return
    const twins = state.roster.filter((b) => b.key === pair.key && b.star === pair.star).slice(0, 2)
    const keep = twins.find((t) => t.cell !== null) || twins[0]
    const gone = twins.find((t) => t !== keep)
    state.roster = state.roster.filter((t) => t !== gone)
    keep.star++
  }
}
const wouldMerge = (state, key) =>
  state.roster.some((u) => u.key === key && u.star === 1 && economy.maxStar > 1)
function gain(state, key) {
  state.roster.push({ id: state.nextId++, key, star: 1, cell: null })
  merge(state)
}
export function canBuy(state, i) {
  const card = state.shop[i]
  if (state.phase !== 'prep' || !card || card.sold) return false
  if (state.grain < generals[card.key].cost) return false
  return bench(state).length < economy.bench || wouldMerge(state, card.key)
}
export function buy(state, i) {
  if (!canBuy(state, i)) return false
  const card = state.shop[i]
  state.grain -= generals[card.key].cost
  card.sold = true
  gain(state, card.key)
  return true
}
export function sell(state, id) {
  const unit = state.roster.find((u) => u.id === id)
  if (state.phase !== 'prep' || !unit || unit.key === state.lord) return false
  state.grain += refund(state, unit)
  state.roster = state.roster.filter((u) => u !== unit)
  return true
}

// ── 布阵 ─────────────────────────────────────────────────────────
// 把人放到某一格；cell 为 null 是收回营帐。格子上有人就交换。主公不能下场。
export function place(state, id, cell) {
  const unit = state.roster.find((u) => u.id === id)
  if (state.phase !== 'prep' || !unit || unit.cell === cell) return false
  if (cell === null) {
    if (unit.key === state.lord) return false
    unit.cell = null
    return true
  }
  if (cell < 0 || cell > 8) return false
  const other = state.roster.find((u) => u.cell === cell)
  if (other) {
    if (unit.cell === null && other.key === state.lord) return false
    other.cell = unit.cell
  } else if (unit.cell === null && field(state).length >= command(state)) return false
  unit.cell = cell
  return true
}
export function setFormation(state, key) {
  if (state.phase !== 'prep' || (key !== null && !state.formations.includes(key))) return false
  state.formation = key
  return true
}
export function setStratagem(state, key) {
  if (state.phase !== 'prep' || (key !== null && !state.stratagems.includes(key))) return false
  state.stratagem = key
  return true
}

// ── 开战 ─────────────────────────────────────────────────────────
export function battle(state) {
  if (state.phase !== 'prep' || !field(state).length) return false
  const mine = army(state)
  const theirs = foeArmy(state.foe)
  const result = fight(mine, theirs)
  const win = result.winner === 0
  const extra = field(state).reduce((s, u) => s + (generals[u.key].income || 0), 0)
  const income = {
    base: economy.perBattle,
    win: win ? economy.win : 0,
    interest: interest(state.grain),
    extra,
  }
  state.grain += income.base + income.win + income.interest + income.extra
  state.scouted[state.foe] = true // 打过一次，就都看见了
  if (win) state.wins++
  else (state.losses++, state.morale--)
  state.last = {
    win,
    rounds: result.rounds,
    left: result.left,
    mine,
    theirs,
    foe: state.foe,
    gate: !!encounters[state.foe].gate,
    income,
  }
  state.phase = 'result'
  return result
}
// 看完战报往下走：赢了领战利品；输了，关隘重打，遭遇战照样前进。
export function proceed(state) {
  if (state.phase !== 'result') return false
  const { win, gate } = state.last
  if (state.morale <= 0) state.phase = 'lost'
  else if (win && state.battle === battles.length - 1) state.phase = 'won'
  else if (win) {
    state.loot = rollLoot(state)
    state.phase = 'loot'
  } else if (gate) enterPrep(state)
  else advance(state)
  return true
}
function advance(state) {
  state.trail.push(state.last.win)
  state.battle++
  state.foe = null
  state.phase = 'intel'
  const lord = state.roster.find((u) => u.key === state.lord)
  lord.star = Math.max(lord.star, economy.lordStar[state.battle])
}

// ── 战利品 ───────────────────────────────────────────────────────
function rollLoot(state) {
  const { act } = current(state)
  const gate = !!encounters[state.foe].gate
  const odds = gate ? loot.gate[act] : loot.general[act]
  const unknownF = Object.keys(formations).filter((k) => !state.formations.includes(k))
  const unknownS = Object.keys(stratagems).filter((k) => !state.stratagems.includes(k))
  const out = []
  const taken = []
  while (out.length < 3) {
    const w = { ...loot.weights }
    if (!unknownF.length) w.formation = 0
    if (!unknownS.length) w.stratagem = 0
    if (out.some((o) => o.type === 'grain')) w.grain = 0
    if (out.some((o) => o.type === 'scout')) w.scout = 0
    // 关隘战之后一定有一名武将
    if (gate && !out.length) w.formation = w.stratagem = w.grain = w.scout = 0
    const types = Object.keys(w)
    const type =
      types[
        rng.weighted(
          state,
          types.map((t) => w[t]),
        )
      ]
    if (type === 'general') {
      const key = draw(state, odds, taken)
      taken.push(key)
      out.push({ type, key })
    } else if (type === 'formation')
      out.push({ type, key: unknownF.splice(rng.int(state, unknownF.length), 1)[0] })
    else if (type === 'stratagem')
      out.push({ type, key: unknownS.splice(rng.int(state, unknownS.length), 1)[0] })
    else if (type === 'grain') out.push({ type, n: loot.grain })
    else out.push({ type, n: 1 })
  }
  return out
}
export function claim(state, i) {
  const item = state.loot[i]
  if (state.phase !== 'loot' || !item) return false
  if (item.type === 'general') gain(state, item.key)
  else if (item.type === 'formation') state.formations.push(item.key)
  else if (item.type === 'stratagem') state.stratagems.push(item.key)
  else if (item.type === 'grain') state.grain += item.n
  else state.scouts += item.n
  state.loot = []
  advance(state)
  return true
}
