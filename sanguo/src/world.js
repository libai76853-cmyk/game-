// 「逐鹿」沙盘的规则：占地、征兵、招募、建设、攻城，一旬一旬地过。
// 战斗还是 engine/battle.js 的 fight，一支队伍三个人站中路：前锋、中军、主将。
// 状态是一个能直接 JSON 存盘的对象。该做什么由这里算（advice），怎么说由界面定。
import { fight, statsOf } from './engine/battle.js'
import { next, weighted } from './engine/rng.js'
import { generals, pool, lords } from './data/generals.js'
import {
  COLS,
  ROWS,
  GOAL,
  HOME,
  buildings,
  capitals,
  heal,
  landNames,
  levels,
  mixes,
  named,
  offerSize,
  quests,
  rivalsOf,
  rules,
  seals,
  starters,
  strongholds,
  tiles,
} from './data/world.js'

export const CELLS = [1, 4, 7] // 前锋、中军、主将各站哪一格
export const slotNames = ['前锋', '中军', '主将']
const ME = 1
const clone = (x) => JSON.parse(JSON.stringify(x))
const mix = (a, b) => {
  let x = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) | 0
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
  return (x ^ (x >>> 12)) >>> 0
}

// ── 开局 ──────────────────────────────────────────────────────
export function newWorld(lord, seed = 1) {
  const team = starters[lord]
  const state = {
    v: 1,
    lord,
    seed,
    rng: seed,
    turn: 1,
    grain: rules.start.grain,
    wood: rules.start.wood,
    gens: Object.fromEntries(team.map((k) => [k, { star: 1, hp: statsOf(k, 1).max }])),
    teams: [[...team], [null, null, null], [null, null, null]],
    marched: [false, false, false],
    own: tiles.map((t) => (t.kind === 'home' ? ME : t.kind === 'rival' ? 2 + t.rival : 0)),
    hurt: {}, // 被打残的守军还剩多少兵，每旬回一部分
    build: { camp: 1, hall: 1, clinic: 1, palace: 1 },
    offer: null,
    recruits: 0,
    quest: 0,
    out: [], // 被灭的对手
    news: [], // 上一旬的事，界面拿去说
    fights: 0,
    over: false,
  }
  return state
}

// ── 查询 ──────────────────────────────────────────────────────
export const rivals = (state) => rivalsOf(state.lord)
export const passable = (i) => tiles[i].kind !== 'peak' && tiles[i].kind !== 'water'
export function neighbors(i) {
  const r = Math.floor(i / COLS)
  const c = i % COLS
  const out = []
  if (r > 0) out.push(i - COLS)
  if (r < ROWS - 1) out.push(i + COLS)
  if (c > 0) out.push(i - 1)
  if (c < COLS - 1) out.push(i + 1)
  return out.filter(passable)
}
export const maxOf = (state, key) => statsOf(key, state.gens[key].star).max
export const lands = (state) =>
  state.own.filter((o, i) => o === ME && tiles[i].kind !== 'home').length
export const holds = (state, id) => state.own[tiles.findIndex((t) => t.id === id)] === ME
export const teamsOpen = (state) => state.build.camp
export const teamOf = (state, key) => state.teams.findIndex((t) => t.includes(key))
export const reserve = (state) => Object.keys(state.gens).filter((k) => teamOf(state, k) < 0)
// 谁占着这块地：'me'、主公的 key，或者 null（董卓的）
export function ownerOf(state, i) {
  const o = state.own[i]
  return o === ME ? 'me' : o >= 2 ? rivals(state)[o - 2] : null
}
export function tileName(state, i) {
  const t = tiles[i]
  if (t.kind === 'home') return capitals[state.lord]
  if (t.kind === 'rival') return capitals[rivals(state)[t.rival]]
  if (t.kind === 'fort') return t.name
  return landNames[t.res]
}
// 一块地每旬给什么
export function yieldOf(i) {
  const t = tiles[i]
  if (t.kind === 'home') return { ...rules.base }
  if (t.kind === 'land') return { [t.res]: rules.yield[t.level] }
  return { ...rules.fort }
}
export function income(state) {
  const sum = { grain: 0, wood: 0 }
  state.own.forEach((o, i) => {
    if (o !== ME) return
    const y = yieldOf(i)
    sum.grain += y.grain || 0
    sum.wood += y.wood || 0
  })
  return sum
}
// 这块地现在能不能打，不能的话为什么
export function reach(state, i) {
  if (!passable(i)) return 'blocked'
  if (state.own[i] === ME) return 'mine'
  return neighbors(i).some((n) => state.own[n] === ME) ? 'open' : 'far'
}
export const isFort = (i) => tiles[i].kind === 'fort' || tiles[i].kind === 'rival'
export const siegeCost = (i) => (isFort(i) ? rules.siege : 0)

// 守军编成：一组一组的 { name, line: [[key, star]…] }，从前到后
function lineup(state, i) {
  const t = tiles[i]
  if (t.kind === 'fort') return strongholds[t.id]
  if (t.kind === 'rival') return strongholds[rivals(state)[t.rival]]
  const who = ownerOf(state, i)
  const level = Math.min(levels.length - 1, t.level + (who ? rules.rivalEdge : 0))
  const side = named[who ? generals[who].faction : 'qun']
  const h = mix(state.seed, i)
  const row = mixes[h % mixes.length]
  return [
    {
      name: '守军',
      line: levels[level].map(([token, star], p) => [
        token === 'S' ? row[p] : side[token][(h >>> 8) % side[token].length],
        star,
      ]),
    },
  ]
}
// 守军现在的样子：每一组 { name, units: [{ key, star, hp, max, slot }] }，打光的组 down 为真
export function garrison(state, i) {
  return lineup(state, i).map((g, n) => {
    const units = g.line.map(([key, star], p) => {
      const max = statsOf(key, star).max
      return { key, star, max, hp: state.hurt[i]?.[n]?.[p] ?? max, slot: p + 3 - g.line.length }
    })
    return { name: g.name, units, down: units.every((u) => u.hp <= 0) }
  })
}
// 把一组人排成 fight 认的阵：站中路，最后面活着的是主将，三个人齐了成长蛇阵
function army(units) {
  const live = units.filter((u) => u.hp > 0)
  const lord =
    live.find((u) => generals[u.key].lord && u.mine)?.key ||
    live.find((u) => generals[u.key].lord)?.key
  return {
    units: live.map((u) => ({ key: u.key, star: u.star, cell: CELLS[u.slot], hp: u.hp })),
    chief: live.reduce((a, u) => (!a || u.slot > a.slot ? u : a), null)?.key,
    lord: lord || null,
    formation: live.length === 3 ? 'changshe' : null,
    stratagem: null,
  }
}
// 一支队伍现在的样子：[{ key, star, hp, max, slot }]，空位不在里面
export function roster(state, t, hp) {
  return state.teams[t].flatMap((key, slot) =>
    key
      ? [
          {
            key,
            slot,
            star: state.gens[key].star,
            max: maxOf(state, key),
            hp: hp ? hp[key] : state.gens[key].hp,
            mine: key === state.lord,
          },
        ]
      : [],
  )
}
export const teamArmy = (state, t) => army(roster(state, t))
// 兵力和满编兵力
export function strength(state, t) {
  const r = roster(state, t)
  return { hp: r.reduce((s, u) => s + u.hp, 0), max: r.reduce((s, u) => s + u.max, 0) }
}
export const canMarch = (state, t) =>
  t < teamsOpen(state) && !state.marched[t] && roster(state, t).some((u) => u.hp > 0)

// 推演一次出征：不改状态。守军一组一组打，输了就停。
function simulate(state, t, i) {
  const hp = Object.fromEntries(roster(state, t).map((u) => [u.key, u.hp]))
  const before = strength(state, t)
  const foes = garrison(state, i)
  const troops = () => foes.reduce((s, g) => s + g.units.reduce((n, u) => n + u.hp, 0), 0)
  const stood = troops()
  const battles = []
  let won = true
  for (const g of foes) {
    if (g.down) continue
    const mine = roster(state, t, hp)
    if (!mine.some((u) => u.hp > 0)) {
      won = false
      break
    }
    const live = g.units.filter((u) => u.hp > 0)
    const result = fight(army(mine), army(g.units))
    for (const e of result.end)
      if (e.side === 0) hp[e.key] = e.hp
      else live[e.id - 10].hp = e.hp
    const win = result.winner === 0
    if (win) for (const u of g.units) u.hp = 0 // 打满八回合判胜，残兵溃散
    battles.push({ name: g.name, win, result })
    if (!win) {
      won = false
      break
    }
  }
  const after = Object.values(hp).reduce((s, n) => s + n, 0)
  return {
    won,
    battles,
    hp,
    foes: foes.map((g) => g.units.map((u) => u.hp)),
    lost: before.hp - after,
    kill: stood - troops(),
    left: before.max ? after / before.max : 0,
  }
}
// 军师的估计：这一队现在去打这块地会怎样。fight 没有随机数，所以估得准。
export function forecast(state, t, i) {
  const s = simulate(state, t, i)
  return { won: s.won, lost: s.lost, kill: s.kill, left: s.left, verdict: verdict(s) }
}
const verdict = (s) => (!s.won ? 'lose' : s.left >= rules.safe ? 'safe' : 'close')

// ── 出征 ──────────────────────────────────────────────────────
export function whyNot(state, t, i) {
  if (state.over) return 'over'
  if (state.offer) return 'offer'
  if (t >= teamsOpen(state)) return 'locked'
  if (state.marched[t]) return 'marched'
  if (!roster(state, t).some((u) => u.hp > 0)) return 'empty'
  const r = reach(state, i)
  if (r !== 'open') return r
  if (state.wood < siegeCost(i)) return 'wood'
  return null
}
export function march(state, t, i) {
  const why = whyNot(state, t, i)
  if (why) return { ok: false, why }
  const s = simulate(state, t, i)
  state.wood -= siegeCost(i)
  state.marched[t] = true
  state.fights += s.battles.length
  for (const [key, n] of Object.entries(s.hp)) state.gens[key].hp = n
  const out = { ok: true, won: s.won, battles: s.battles, lost: s.lost, tile: i, team: t }
  if (!s.won) {
    state.hurt[i] = s.foes
    return out
  }
  delete state.hurt[i]
  out.gain = capture(state, i)
  check(state)
  return out
}
function capture(state, i) {
  const t = tiles[i]
  const gain = { grain: 0, wood: 0 }
  const was = state.own[i]
  state.own[i] = ME
  if (t.kind === 'land') gain[t.res] = t.level * rules.first
  else {
    gain.grain = t.level ? t.level * rules.first : 30
    gain.wood = gain.grain
  }
  if (t.kind === 'rival') {
    // 主城一破，这位主公带着地盘归降
    const who = rivals(state)[t.rival]
    state.out.push(t.rival)
    gain.lands = 0
    state.own.forEach((o, n) => {
      if (o === was) ((state.own[n] = ME), gain.lands++, delete state.hurt[n])
    })
    if (!state.gens[who]) {
      state.gens[who] = { star: 2, hp: statsOf(who, 2).max }
      gain.joined = who
      settle(state, who)
    }
  }
  state.grain += gain.grain
  state.wood += gain.wood
  if (i === GOAL) {
    state.over = true
    state.seal = seals.find((s) => state.turn <= s.within).name
  }
  return gain
}

// ── 队伍 ──────────────────────────────────────────────────────
// 新来的人先补空位
function settle(state, key) {
  for (let t = 0; t < teamsOpen(state); t++) {
    if (state.marched[t]) continue
    const slot = state.teams[t].indexOf(null)
    if (slot >= 0) return ((state.teams[t][slot] = key), true)
  }
  return false
}
// 把 key 放到第 t 队的 slot 位。那一位有人就换出来；key 本来在别的位子，两人对调。
// 这一旬出征过的队伍不能动：不然一个人能跟着三支队伍各打一次。
export function assign(state, t, slot, key) {
  if (state.over || t >= teamsOpen(state) || state.marched[t]) return false
  const from = key ? teamOf(state, key) : -1
  if (key && !state.gens[key]) return false
  if (from >= 0 && state.marched[from]) return false
  const there = state.teams[t][slot]
  if (there === key) return false
  if (from >= 0) state.teams[from][state.teams[from].indexOf(key)] = there
  state.teams[t][slot] = key
  check(state)
  return true
}
// 征兵：一份粮一百兵。粮不够就能补多少补多少，先补兵力比例最低的。
export function levyCost(state, t) {
  const s = strength(state, t)
  return Math.ceil((s.max - s.hp) / rules.levy)
}
export function levy(state, t) {
  const cost = Math.min(levyCost(state, t), state.grain)
  if (state.over || cost <= 0) return false
  let troops = cost * rules.levy
  const order = roster(state, t).sort((a, b) => a.hp / a.max - b.hp / b.max)
  for (const u of order) {
    const add = Math.min(u.max - u.hp, troops)
    state.gens[u.key].hp += add
    troops -= add
  }
  state.grain -= cost
  return true
}

// ── 招募 ──────────────────────────────────────────────────────
const byCost = [1, 2, 3, 4].map((c) => pool.filter((k) => generals[k].cost === c))
// 招得越多越贵：第 n 次招募要 recruit + recruitStep × n 份粮
export const recruitCost = (state) => rules.recruit + rules.recruitStep * state.recruits
const onOffer = (state) => pool.some((k) => !(state.gens[k]?.star >= rules.maxStar))
export const canRecruit = (state) =>
  !state.over && !state.offer && state.grain >= recruitCost(state) && onOffer(state)
export function recruit(state) {
  if (!canRecruit(state)) return false
  state.grain -= recruitCost(state)
  const odds = rules.odds[state.build.hall]
  const offer = []
  for (let guard = 0; offer.length < offerSize(state.lord) && guard < 400; guard++) {
    const tier = byCost[weighted(state, odds)]
    const key = tier[Math.floor(next(state) * tier.length)]
    if (offer.includes(key) || state.gens[key]?.star >= rules.maxStar) continue
    offer.push(key)
  }
  state.offer = offer
  return true
}
// 挑一张。已经有的升一星，没有的入队（有空位就直接补上）。
export function pick(state, key) {
  if (!state.offer?.includes(key)) return false
  state.offer = null
  state.recruits++
  const g = state.gens[key]
  if (g) raise(state, key)
  else {
    state.gens[key] = { star: 1, hp: statsOf(key, 1).max }
    settle(state, key)
  }
  check(state)
  return true
}
// 升星，兵力比例不变
function raise(state, key) {
  const g = state.gens[key]
  const ratio = g.hp / maxOf(state, key)
  g.star++
  g.hp = Math.round(ratio * maxOf(state, key))
}

// ── 建设 ──────────────────────────────────────────────────────
export const buildCost = (state, key) => buildings[key].cost[state.build[key] + 1]
export const canBuild = (state, key) =>
  !state.over && buildCost(state, key) !== undefined && state.wood >= buildCost(state, key)
export function build(state, key) {
  if (!canBuild(state, key)) return false
  state.wood -= buildCost(state, key)
  state.build[key]++
  if (key === 'palace') raise(state, state.lord)
  if (key === 'camp') for (const k of reserve(state)) if (!settle(state, k)) break
  check(state)
  return true
}

// ── 过旬 ──────────────────────────────────────────────────────
export function endTurn(state) {
  if (state.over || state.offer) return false
  const gain = income(state)
  state.grain += gain.grain
  state.wood += gain.wood
  const pct = heal[state.build.clinic]
  for (const [key, g] of Object.entries(state.gens)) {
    const max = maxOf(state, key)
    g.hp = Math.min(max, g.hp + Math.ceil(max * pct))
  }
  mend(state)
  state.marched = [false, false, false]
  state.turn++
  state.news = [{ t: 'income', ...gain }]
  for (const r of [0, 1]) rivalMove(state, r)
  check(state)
  return true
}
// 被打残的守军每旬回一部分兵
const mendOf = (u) => Math.ceil(u.max * rules.mend)
function mend(state) {
  for (const i of Object.keys(state.hurt)) {
    const next = garrison(state, +i).map((g) =>
      g.units.map((u) => Math.min(u.max, u.hp + mendOf(u))),
    )
    if (garrison(state, +i).every((g, n) => g.units.every((u, p) => next[n][p] >= u.max)))
      delete state.hurt[i]
    else state.hurt[i] = next
  }
}
// 一块地的守军一旬能回多少兵
export const mending = (state, i) =>
  garrison(state, i).reduce(
    (s, g) => s + g.units.reduce((n, u) => n + Math.min(u.max - u.hp, mendOf(u)), 0),
    0,
  )
// 对手每隔几旬占一块挨着自己的空地：先挑等级低的，一样低挑离主城近的。
function rivalMove(state, r) {
  if (state.out.includes(r) || (state.turn + r) % rules.rivalPace) return
  const id = 2 + r
  const home = tiles.findIndex((t) => t.kind === 'rival' && t.rival === r)
  const far = (i) =>
    Math.abs(Math.floor(i / COLS) - Math.floor(home / COLS)) + Math.abs((i % COLS) - (home % COLS))
  const options = state.own
    .map((o, i) => i)
    .filter(
      (i) =>
        state.own[i] === 0 &&
        tiles[i].kind === 'land' &&
        neighbors(i).some((n) => state.own[n] === id),
    )
    .sort((a, b) => tiles[a].level - tiles[b].level || far(a) - far(b) || a - b)
  if (!options.length) return
  state.own[options[0]] = id
  delete state.hurt[options[0]] // 换了主人，守军是新的
  state.news.push({ t: 'rival', who: rivals(state)[r], tile: options[0] })
}

// ── 主线 ──────────────────────────────────────────────────────
const q = { lands, holds }
export const quest = (state) => quests[state.quest] || null
function check(state) {
  while (quests[state.quest]?.done(state, q)) {
    const done = quests[state.quest++]
    state.grain += done.grain || 0
    state.wood += done.wood || 0
    state.news.push({ t: 'quest', name: done.name, grain: done.grain || 0, wood: done.wood || 0 })
  }
}

// ── 军师 ──────────────────────────────────────────────────────
// 一名武将值多少：属性倍率的平方（兵力和伤害各乘一次）
const worth = (key, star) => {
  const scale = (1 + 0.2 * ((generals[key].cost || 3) - 2)) * 1.5 ** (star - 1)
  return scale * scale
}
const fielded = (state) => state.teams.slice(0, teamsOpen(state)).flat().filter(Boolean)
// 招募时挑哪张：看它让上阵的人强多少
export function bestPick(state) {
  const field = fielded(state)
  const room = field.length < teamsOpen(state) * 3
  const weakest = Math.min(...field.map((k) => worth(k, state.gens[k].star)))
  const gain = (key) => {
    const g = state.gens[key]
    if (g) return (worth(key, g.star + 1) - worth(key, g.star)) * (field.includes(key) ? 1 : 0.5)
    return room ? worth(key, 1) : Math.max(0.1, worth(key, 1) - weakest)
  }
  return state.offer.reduce((a, k) => (gain(k) > gain(a) ? k : a))
}
// 营里有没有比场上最弱的人明显强的
function betterSwap(state) {
  let best = null
  for (const key of reserve(state)) {
    const mine = worth(key, state.gens[key].star)
    for (let t = 0; t < teamsOpen(state); t++) {
      if (state.marched[t]) continue
      state.teams[t].forEach((k, slot) => {
        if (!k || k === state.lord) return
        const gap = mine - worth(k, state.gens[k].star)
        if (gap > 0.3 && (!best || gap > best.gap)) best = { gap, team: t, slot, key, out: k }
      })
    }
  }
  return best
}
const buildOrder = [
  ['camp', 2],
  ['hall', 2],
  ['clinic', 2],
  ['palace', 2],
  ['camp', 3],
  ['hall', 3],
  ['palace', 3],
  ['clinic', 3],
]
// 一块地值不值得打：十旬的产出加首占奖励，减去要补的兵
function prize(state, i) {
  const t = tiles[i]
  if (i === GOAL) return 9999
  if (t.kind === 'fort') return 2000
  if (t.kind !== 'land') return 500
  return rules.yield[t.level] * 10 + t.level * rules.first
}
const full = (state, i) =>
  garrison(state, i).reduce((s, g) => s + g.units.reduce((n, u) => n + u.max, 0), 0)
// 所有能打的地，和每支能出征的队伍去打的估计
export function targets(state) {
  const out = []
  for (let i = 0; i < tiles.length; i++) {
    if (reach(state, i) !== 'open' || state.wood < siegeCost(i)) continue
    for (let t = 0; t < teamsOpen(state); t++)
      if (canMarch(state, t)) out.push({ tile: i, team: t, ...forecast(state, t, i) })
  }
  return out
}
// 几支队伍接力能不能把一座城打下来：返回出征的顺序，不能就是 null
function relay(state, i) {
  const order = []
  const trial = clone(state)
  const teams = [0, 1, 2]
    .filter((t) => canMarch(trial, t))
    .sort((a, b) => strength(trial, b).hp - strength(trial, a).hp)
  for (const t of teams) {
    if (trial.wood < siegeCost(i)) return null
    order.push(t)
    if (march(trial, t, i).won) return order
  }
  return null
}
// 现在该做什么。按顺序：挑牌、补位、换人；每支队伍每旬都要出去一次——
// 先打稳赢的，再看接力攻城，再打险胜的，再去磨啃不动的；兵不到六成的先征兵；
// 然后才是建设、招募、过旬。让队伍闲着比多折些兵更亏：探针量过，见 docs/07-world.md。
export function advice(state) {
  if (state.over) return { do: 'over' }
  if (state.offer) return { do: 'pick', key: bestPick(state) }
  for (let t = 0; t < teamsOpen(state); t++) {
    const slot = state.teams[t].indexOf(null)
    if (slot >= 0 && !state.marched[t] && reserve(state).length)
      return {
        do: 'assign',
        team: t,
        slot,
        key: reserve(state).reduce((a, k) =>
          worth(k, state.gens[k].star) > worth(a, state.gens[a].star) ? k : a,
        ),
      }
  }
  const swap = betterSwap(state)
  if (swap) return { do: 'assign', team: swap.team, slot: swap.slot, key: swap.key, out: swap.out }

  const fit = (t) => strength(state, t).hp >= strength(state, t).max * rules.fit
  const go = (x, verdict) => ({ do: 'march', team: x.team, tile: x.tile, verdict, kill: x.kill })
  const list = targets(state).map((x) => ({
    ...x,
    score: prize(state, x.tile) - x.lost / rules.levy,
  }))
  const byScore = (a, b) => b.score - a.score || a.tile - b.tile || a.team - b.team
  const safe = list.filter((x) => x.verdict === 'safe').sort(byScore)
  if (safe.length) return go(safe[0], 'safe')
  // 一支队伍啃不动的城，看看几支接力行不行。先看通洛阳的那一路。
  const forts = tiles
    .map((t, i) => i)
    .filter((i) => isFort(i) && reach(state, i) === 'open')
    .sort((a, b) => prize(state, b) - prize(state, a))
  for (const i of forts) {
    const order = relay(state, i)
    if (order) return { do: 'march', team: order[0], tile: i, verdict: 'relay', order }
  }
  // 兵不到六成的队伍先征兵，粮不够补到六成就歇一旬
  for (let t = 0; t < teamsOpen(state); t++) {
    if (!canMarch(state, t) || fit(t)) continue
    const s = strength(state, t)
    const need = Math.ceil((s.max * rules.fit - s.hp) / rules.levy)
    if (state.grain >= need)
      return { do: 'levy', team: t, cost: Math.min(levyCost(state, t), state.grain) }
  }
  const ready = list.filter((x) => fit(x.team))
  const close = ready.filter((x) => x.won).sort(byScore)
  if (close.length) return go(close[0], 'close')
  // 打不下来的：磨掉的兵比它一旬回的多，就值得去。别人的主城不去磨，那是绕远路。
  const wear = ready
    .filter((x) => tiles[x.tile].kind !== 'rival')
    .filter((x) => x.kill > full(state, x.tile) * rules.mend * 1.2)
    .sort((a, b) => prize(state, b.tile) - prize(state, a.tile) || b.kill - a.kill)
  if (wear.length) return go(wear[0], 'wear')
  const plan = buildOrder.find(([key, lv]) => state.build[key] < lv)
  if (plan && canBuild(state, plan[0])) return { do: 'build', key: plan[0] }
  if (canRecruit(state)) return { do: 'recruit' }
  return { do: 'end', idle: list.length > 0 && !state.marched.some(Boolean) }
}
// 照军师说的做一步。探针用它，界面的「照办」也用它。
export function follow(state, a = advice(state)) {
  if (a.do === 'pick') return pick(state, a.key)
  if (a.do === 'assign') return assign(state, a.team, a.slot, a.key)
  if (a.do === 'march') return march(state, a.team, a.tile)
  if (a.do === 'levy') return levy(state, a.team)
  if (a.do === 'build') return build(state, a.key)
  if (a.do === 'recruit') return recruit(state)
  if (a.do === 'end') return endTurn(state)
  return false
}

export { tiles, COLS, ROWS, HOME, GOAL, buildings, quests, rules, lords }
