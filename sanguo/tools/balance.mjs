// 平衡探针。种子固定，同一份代码每次跑出来的数一样。
//
//   node tools/balance.mjs cards    每张卡在同品对局里的胜率
//   node tools/balance.mjs first    先手优势、兵种克制的胜率
//   node tools/balance.mjs runs     五种电脑玩家各打整场战役：通关率、每战回合数、死在哪
//   node tools/balance.mjs          三样都跑
//   node tools/balance.mjs world    「逐鹿」沙盘：两种电脑玩家各打到洛阳，要几旬、打几仗、花多少粮
//
// 加 --n=200 改每组的局数。runs 可加 --campaign=guandu 或 --campaign=chibi，
// 也可加 --ask=gates（「问军师」那位玩家只在关隘前问）、--adopt=flips（他只听「由败转胜」的建议）。
import { fight, formed } from '../src/engine/battle.js'
import * as rng from '../src/engine/rng.js'
import * as R from '../src/run.js'
import { generals, pool, lords } from '../src/data/generals.js'
import { formations } from '../src/data/formations.js'
import { campaigns, foes as encounters } from '../src/expeditions.js'
import { economy } from '../src/data/campaign.js'
import { advise, applyMoves } from '../src/engine/adviser.js'
import * as W from '../src/world.js'
import { tiles as land, buildings as works } from '../src/data/world.js'

const args = process.argv.slice(2)
const campaign = args.find((a) => a.startsWith('--campaign='))?.slice(11) || 'dong'
const { battles } = campaigns[campaign]
const mode = args.find((a) => !a.startsWith('--')) || 'all'
// --ask=gates：「问军师」那位玩家只在关隘前问。用来量「军师的话要是有限」会怎样。
// --adopt=flips：他只听「由败转胜」的建议，别的不换。用来量那些小好处的换位到底值多少。
const askAt = args.find((a) => a.startsWith('--ask='))?.slice(6) || 'all'
const adopt = args.find((a) => a.startsWith('--adopt='))?.slice(8) || 'all'
const N = Number((args.find((a) => a.startsWith('--n=')) || '').slice(4)) || 0
const pct = (x) => (x * 100).toFixed(1).padStart(5) + '%'

// 按兵种给一个顺眼的站位：枪在前，弓和谋在后，骑在两翼。
const seats = {
  spear: [1, 0, 2, 4, 3, 5, 7, 6, 8],
  cavalry: [0, 2, 3, 5, 1, 4, 6, 8, 7],
  archer: [7, 6, 8, 4, 3, 5, 1, 0, 2],
  sage: [7, 8, 6, 4, 5, 3, 1, 2, 0],
}
function seat(keys, jitter) {
  const used = new Set()
  return keys.map((key) => {
    let order = seats[generals[key].type]
    if (jitter) order = [...rng.shuffle(jitter, order.slice(0, 3)), ...order.slice(3)]
    const cell = order.find((c) => !used.has(c))
    used.add(cell)
    return cell
  })
}
const team = (keys, star, jitter) => {
  const cells = seat(keys, jitter)
  return {
    chief: null,
    lord: null,
    formation: null,
    stratagem: null,
    units: keys.map((key, i) => ({ key, star, cell: cells[i] })),
  }
}

// ── 单卡胜率 ─────────────────────────────────────────────────────
// 两边各四人，品级组合相同（所以总价相同），人随机，站位按兵种。每一对打两场，互换先后手。
function cards(n = 6000) {
  const r = { rng: 20261216 }
  const tally = {}
  const byCost = (c) => pool.filter((k) => generals[k].cost === c)
  for (let i = 0; i < n; i++) {
    const costs = [0, 0, 0, 0].map(() => 1 + rng.int(r, 4))
    const draw = () => {
      const keys = []
      for (const c of costs) {
        let k
        do k = rng.pick(r, byCost(c))
        while (keys.includes(k))
        keys.push(k)
      }
      return keys
    }
    const a = draw()
    const b = draw()
    const ta = team(a, 1, r)
    const tb = team(b, 1, r)
    const w1 = fight(ta, tb).winner === 0
    const w2 = fight(tb, ta).winner === 1
    for (const [keys, wins] of [
      [a, +w1 + +w2],
      [b, 2 - +w1 - +w2],
    ])
      for (const k of keys) {
        tally[k] ||= { games: 0, wins: 0 }
        tally[k].games += 2
        tally[k].wins += wins
      }
  }
  console.log(`\n── 单卡胜率（${n} 对随机四人队，品级组合相同，互换先后手）──`)
  for (const c of [1, 2, 3, 4]) {
    const rows = byCost(c)
      .map((k) => ({ k, rate: tally[k].wins / tally[k].games, games: tally[k].games }))
      .sort((x, y) => y.rate - x.rate)
    console.log(
      `${c} 品  ` + rows.map((x) => `${generals[x.k].name} ${pct(x.rate).trim()}`).join('  '),
    )
  }
}

// ── 先手和克制 ───────────────────────────────────────────────────
function first(n = 3000) {
  const r = { rng: 9 }
  let firstWins = 0
  let rounds = 0
  for (let i = 0; i < n; i++) {
    const keys = rng.shuffle(r, pool).slice(0, 4)
    const other = rng.shuffle(r, pool).slice(0, 4)
    const res = fight(team(keys, 1, r), team(other, 1, r))
    const rev = fight(team(other, 1, r), team(keys, 1, r))
    firstWins += +(res.winner === 0) + +(rev.winner === 0)
    rounds += res.rounds + rev.rounds
  }
  console.log(`\n── 先手 ──`)
  console.log(
    `随机四人队互换先后手 ${n} 对：先手方（我方）胜率 ${pct(firstWins / (2 * n))}，平均 ${(rounds / (2 * n)).toFixed(1)} 回合`,
  )
  // 克制：三个同兵种的一星二品白板互打
  const plain = { spear: 'huaxiong', cavalry: 'ganning', archer: 'taishici' }
  const line = (key) => ({
    chief: null,
    lord: null,
    formation: null,
    stratagem: null,
    units: [0, 1, 2].map((cell) => ({ key, star: 1, cell })),
  })
  for (const [a, b] of [
    ['spear', 'cavalry'],
    ['cavalry', 'archer'],
    ['archer', 'spear'],
  ]) {
    const x = fight(line(plain[a]), line(plain[b]))
    const y = fight(line(plain[b]), line(plain[a]))
    console.log(
      `三${generals[plain[a]].name} 对 三${generals[plain[b]].name}：先手 ${x.winner === 0 ? '克制方胜' : '被克方胜'}（剩 ${pct(x.left[0])}），后手 ${y.winner === 1 ? '克制方胜' : '被克方胜'}（剩 ${pct(y.left[1])}）`,
    )
  }
}

// ── 电脑玩家 ─────────────────────────────────────────────────────
const worth = (u) =>
  (generals[u.key].cost || 3) * 1.5 ** (u.star - 1) + (generals[u.key].lord ? 9 : 0)
function shop(state) {
  for (let spins = 0; spins < 3; spins++) {
    for (;;) {
      const lordFaction = generals[state.lord].faction
      const own = new Set(state.roster.map((u) => u.key))
      const scored = state.shop
        .map((card, i) => {
          const g = generals[card.key]
          const score = (own.has(card.key) ? 10 : 0) + (g.faction === lordFaction ? 2 : 0) + g.cost
          return { i, card, score }
        })
        .filter((x) => !x.card.sold && generals[x.card.key].cost <= state.grain)
        .sort((a, b) => b.score - a.score)
      if (!scored.length) break
      if (!R.canBuy(state, scored[0].i)) {
        const spare = R.bench(state).sort((a, b) => worth(a) - worth(b))[0]
        if (!spare || !R.sell(state, spare.id)) break
        continue
      }
      R.buy(state, scored[0].i)
    }
    if (state.grain < 3 && !state.freeRefresh) break
    R.refresh(state)
  }
}
// 把最值钱的人排上场，摆成 cells 给的样子。
function arrange(state, cells) {
  for (const u of R.field(state)) if (u.key !== state.lord) R.place(state, u.id, null)
  const best = [...state.roster].sort((a, b) => worth(b) - worth(a)).slice(0, R.command(state))
  const lord = state.roster.find((u) => u.key === state.lord)
  // 先把主公挪到它该去的格子，再放别人
  const want = best.map((u, i) => [u, cells[i]])
  const lordCell = want.find(([u]) => u === lord)[1]
  R.place(state, lord.id, lordCell)
  for (const [u, cell] of want) if (u !== lord) R.place(state, u.id, cell)
}
// 一种摆法：选一个摆得出的阵（或者不要阵），阵上的格子优先给合适的兵种，其余的人按兵种找位置。
function layout(state, formation, r) {
  const best = [...state.roster].sort((a, b) => worth(b) - worth(a)).slice(0, R.command(state))
  const shape = formation ? formations[formation].cells : []
  if (shape.length > best.length) return null
  const used = new Set()
  const cells = new Array(best.length)
  const order = best.map((u, i) => i)
  const pickOrder = r ? rng.shuffle(r, order) : order
  // 阵上的格子：前排给枪，后排给弓和谋
  const left = [...shape]
  for (const i of pickOrder) {
    if (!left.length) break
    const type = generals[best[i].key].type
    const pref = seats[type].filter((c) => left.includes(c))
    const cell = r && rng.next(r) < 0.35 ? rng.pick(r, left) : pref[0]
    cells[i] = cell
    used.add(cell)
    left.splice(left.indexOf(cell), 1)
  }
  for (const i of pickOrder) {
    if (cells[i] !== undefined) continue
    let pref = seats[generals[best[i].key].type].filter((c) => !used.has(c))
    if (r && rng.next(r) < 0.35) pref = rng.shuffle(r, pref)
    cells[i] = pref[0]
    used.add(pref[0])
  }
  return cells
}
function trial(state, cells, formation, stratagem) {
  const best = [...state.roster].sort((a, b) => worth(b) - worth(a)).slice(0, R.command(state))
  const mine = {
    chief: state.lord,
    lord: state.lord,
    formation,
    stratagem,
    units: best.map((u, i) => ({ key: u.key, star: u.star, cell: cells[i] })),
  }
  const res = fight(mine, R.foeArmy(state.foe))
  return (res.winner === 0 ? 1 : 0) + res.left[0] - res.left[1]
}
// 老实人：不看对面，挑一个摆得出的最大的阵，按兵种站好（就是界面上的「军师代摆」），计策用第一条。
function prepNaive(state) {
  shop(state)
  R.array(state)
  R.setStratagem(state, state.stratagems[0])
}
// 跟军师：界面上军师说什么就做什么（R.counsel 的第一条），直到他说开战。
function prepGuided(state) {
  for (let guard = 0; guard < 60; guard++) {
    const c = R.counsel(state)[0]
    if (c.kind === 'fight') return
    if (c.kind === 'muster') R.muster(state)
    else if (c.kind === 'buy') {
      R.buy(state, c.i)
      R.muster(state)
    } else if (c.kind === 'array') R.array(state)
    else if (c.kind === 'refresh') R.refresh(state)
  }
}
// 问军师：先照军师说的做完（和「跟军师」一样），然后点「问军师」，每仗最多问一次并采纳整套站位。
// 关隘前要是有暗牌、手里又有探马，先派一个。这是「把新军师的话全听了」的玩家，用来量问军师把难度改了多少。
const asked = { asks: 0, swaps: 0, flips: 0, small: 0, lordUp: 0 }
function prepAsked(state) {
  prepGuided(state)
  const gate = R.current(state).options.length === 1
  if (askAt === 'gates' && !gate) return
  if (gate && !state.scouted[state.foe]) R.scout(state, state.foe)
  const lord = state.roster.find((u) => u.key === state.lord)
  const plan = advise(state)
  asked.asks++
  if (!plan?.moves.length || (adopt === 'flips' && !plan.flip)) return
  const was = lord.cell
  if (!applyMoves(state, plan.moves)) return
  asked.swaps++
  if (plan.flip) asked.flips++
  else if (plan.gain < 3) asked.small++
  if (was >= 3 && lord.cell < 3) asked.lordUp++
}
// 新手：只学会了招人和开战。营帐里有人就让他上；招贤馆从左到右，买得起就买，
// 买来的人自己找位置站；不换一批、不遣散、不挪位置、不换阵法和计策，也不理军师的建议。
function prepNovice(state) {
  R.muster(state)
  state.shop.forEach((card, i) => {
    if (!R.canBuy(state, i)) return
    const before = new Set(state.roster.map((u) => u.id))
    R.buy(state, i)
    const fresh = state.roster.find((u) => !before.has(u.id))
    if (fresh && R.field(state).length < R.command(state))
      R.place(state, fresh.id, R.seat(state, fresh.key))
  })
  R.muster(state)
}
// 新手拿战利品：有武将就拿武将，没有就拿第一样。
function lootNovice(state) {
  R.claim(
    state,
    Math.max(
      0,
      state.loot.findIndex((o) => o.type === 'general'),
    ),
  )
}
// 明白人：看全了对面，每个阵试若干种站法，每条计策都试，挑结果最好的。
function prepSharp(state, r, tries) {
  shop(state)
  let top = null
  for (const f of [null, ...state.formations])
    for (let t = 0; t < tries; t++) {
      const cells = layout(state, f, t ? r : null)
      if (!cells) break
      const score = trial(state, cells, f, state.stratagems[0])
      if (!top || score > top.score) top = { score, cells, f, s: state.stratagems[0] }
    }
  for (const s of [null, ...state.stratagems]) {
    const score = trial(state, top.cells, top.f, s)
    if (score > top.score) top = { ...top, score, s }
  }
  arrange(state, top.cells)
  R.setFormation(state, top.f)
  R.setStratagem(state, top.s)
}
function loot(state) {
  const own = new Set(state.roster.map((u) => u.key))
  const score = (o) =>
    o.type === 'general'
      ? own.has(o.key)
        ? 9
        : generals[o.key].cost + 2
      : o.type === 'formation'
        ? 4.5
        : o.type === 'stratagem'
          ? 4
          : 3
  let best = 0
  state.loot.forEach((o, i) => {
    if (score(o) > score(state.loot[best])) best = i
  })
  R.claim(state, best)
}
function play(lord, seed, level, log) {
  const state = R.newRun(lord, seed, campaign)
  const r = { rng: seed * 7919 }
  for (let guard = 0; guard < 60; guard++) {
    if (state.phase === 'won' || state.phase === 'lost') break
    if (state.phase === 'intel') R.choose(state, rng.pick(r, R.current(state).options))
    else if (state.phase === 'prep') {
      if (level === 'sharp') prepSharp(state, r, 12)
      else if (level === 'novice') prepNovice(state)
      else if (level === 'guided') prepGuided(state)
      else if (level === 'asked') prepAsked(state)
      else prepNaive(state)
      const at = state.battle
      const res = R.battle(state)
      log.push({
        at,
        foe: state.foe,
        win: res.winner === 0,
        rounds: res.rounds,
        formed: formed(R.army(state)),
      })
    } else if (state.phase === 'result') R.proceed(state)
    else if (state.phase === 'loot')
      level === 'novice' || level === 'guided' || level === 'asked'
        ? lootNovice(state)
        : loot(state)
  }
  return state
}
function runs(n = 60) {
  console.log(`\n── 整场战役（每位主公每种玩家 ${n} 局，种子 1 到 ${n}）──`)
  console.log(
    '新手：买得起就买，买来的人自己站，别的都不动。跟军师：界面上军师说什么就做什么。\n问军师：跟军师做完以后再点「问军师」，每仗最多问一次并采纳整套站位。关隘前有探马就派。' +
      (askAt === 'gates' ? '这一次只在关隘前问。' : '') +
      (adopt === 'flips' ? '这一次只听「由败转胜」的建议。' : '') +
      '\n老实人：会挑卡，不看对面，按兵种站位，摆得出阵就摆。明白人：看全对面，试过站法和计策再打。',
  )
  const perFoe = {}
  const names = {
    novice: '新手　',
    guided: '跟军师',
    asked: '问军师',
    naive: '老实人',
    sharp: '明白人',
  }
  for (const level of ['novice', 'guided', 'asked', 'naive', 'sharp'])
    for (const lord of lords) {
      let won = 0
      let reach = 0
      let grain = 0
      const stars = [0, 0, 0]
      const died = {}
      for (let seed = 1; seed <= n; seed++) {
        const log = []
        const s = play(lord, seed, level, log)
        if (s.phase === 'won') won++
        else died[s.foe] = (died[s.foe] || 0) + 1
        reach += s.battle + (s.phase === 'won' ? 1 : 0)
        grain += s.grain
        for (const u of s.roster) stars[u.star - 1]++
        for (const e of log) {
          const key = level + ' ' + e.foe
          perFoe[key] ||= { games: 0, wins: 0, rounds: 0 }
          perFoe[key].games++
          perFoe[key].wins += +e.win
          perFoe[key].rounds += e.rounds
        }
      }
      const where = Object.entries(died)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, c]) => `${encounters[id].name}×${c}`)
        .join(' ')
      console.log(
        `${names[level]} ${generals[lord].name}  通关 ${pct(won / n)}  平均打到第 ${(reach / n).toFixed(1)} 战  终局人均 ★1:${(stars[0] / n).toFixed(1)} ★2:${(stars[1] / n).toFixed(1)} ★3:${(stars[2] / n).toFixed(1)}  余粮 ${(grain / n).toFixed(1)}  止步于 ${where || '—'}`,
      )
    }
  console.log(
    `\n「问军师」那位玩家一共问了 ${asked.asks} 次，采纳整套站位 ${asked.swaps} 次：` +
      `其中由败转胜 ${asked.flips} 次；好处不到 3 个百分点的 ${asked.small} 次；把主公从中后排换到前排的 ${asked.lordUp} 次。`,
  )
  console.log('\n每一路敌军：胜率（新手 / 跟军师 / 问军师 / 老实人 / 明白人）和平均回合数')
  battles.forEach((b, i) => {
    for (const id of b.options) {
      const z = perFoe['novice ' + id]
      const g = perFoe['guided ' + id]
      const q = perFoe['asked ' + id]
      const a = perFoe['naive ' + id]
      const c = perFoe['sharp ' + id]
      const f = (x) => (x ? `${pct(x.wins / x.games).padStart(6)} (${x.games}场)` : '—')
      const turns = c ? (c.rounds / c.games).toFixed(1) : '—'
      console.log(
        `第${i + 1}战 ${encounters[id].name.padEnd(6, '　')} ${f(z)} / ${f(g)} / ${f(q)} / ${f(a)} / ${f(c)}  明白人平均 ${turns} 回合`,
      )
    }
  })
}

// ── 「逐鹿」沙盘 ─────────────────────────────────────────────────
// 跟军师：每一步都照 advice 做。
// 莽夫：会用这几样东西，但不看军师的估计。每支队伍每旬去打能打的地里等级最低的那一块，
//       打不过也去；兵不到六成先征兵（粮够的话）；招募挑品级最高的那张，
//       营里有品级和星级更高的人就换上去；粮够就招，木够就升建筑。
const CAP = 200
const rank = (state, k) =>
  (1 + 0.2 * ((generals[k].cost || 3) - 2)) * 1.5 ** (state.gens[k].star - 1)
function brute(state) {
  if (state.offer)
    return W.pick(
      state,
      state.offer.reduce((a, k) => (generals[k].cost > generals[a].cost ? k : a)),
    )
  const idle = W.reserve(state).sort((a, b) => rank(state, b) - rank(state, a))
  for (let t = 0; t < W.teamsOpen(state) && idle.length; t++) {
    if (state.marched[t]) continue
    const slot = state.teams[t].indexOf(null)
    if (slot >= 0) return W.assign(state, t, slot, idle[0])
    const weak = state.teams[t].reduce((a, k) => (rank(state, k) < rank(state, a) ? k : a))
    if (weak !== state.lord && rank(state, idle[0]) > rank(state, weak))
      return W.assign(state, t, state.teams[t].indexOf(weak), idle[0])
  }
  for (let t = 0; t < W.teamsOpen(state); t++) {
    if (!W.canMarch(state, t)) continue
    const s = W.strength(state, t)
    if (s.hp < s.max * 0.6) {
      if (state.grain >= W.levyCost(state, t)) return W.levy(state, t)
      continue
    }
    const open = land
      .map((x, i) => i)
      .filter((i) => !W.whyNot(state, t, i))
      .sort((a, b) => (land[a].level || 9) - (land[b].level || 9) || a - b)
    if (open.length) return W.march(state, t, open[0])
  }
  const next = Object.keys(works).find((k) => W.canBuild(state, k))
  if (next) return W.build(state, next)
  if (W.canRecruit(state)) return W.recruit(state)
  return W.endTurn(state)
}
const troops = (s) => Object.values(s.gens).reduce((n, g) => n + g.hp, 0)
function world(n = 20) {
  const mid = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
  const avg = (list) => (list.reduce((s, x) => s + x, 0) / list.length).toFixed(1)
  console.log(`\n── 逐鹿：打到洛阳要几旬（每位主公 ${n} 个种子，最多 ${CAP} 旬）──`)
  for (const [name, step] of [
    ['跟军师', (s) => W.follow(s)],
    ['莽夫', brute],
  ]) {
    for (const lord of lords) {
      const turns = []
      const tally = { march: [], lost: [], levy: [], recruit: [], seals: {}, sishui: [], out: [] }
      let cleared = 0
      for (let seed = 1; seed <= n; seed++) {
        const s = W.newWorld(lord, seed)
        const c = { march: 0, lost: 0, levy: 0, sishui: 0 }
        for (let guard = 0; !s.over && s.turn <= CAP && guard < 20000; guard++) {
          const before = { grain: s.grain, hp: troops(s) }
          const r = step(s)
          if (r?.battles) (c.march++, (c.lost += +!r.won))
          // 粮少了、兵多了、别的没变，就是征兵
          else if (r === true && s.grain < before.grain && troops(s) > before.hp && !s.offer)
            c.levy += before.grain - s.grain
          if (!c.sishui && W.holds(s, 'sishui')) c.sishui = s.turn
        }
        if (!s.over) continue
        cleared++
        turns.push(s.turn)
        tally.march.push(c.march)
        tally.lost.push(c.lost)
        tally.levy.push(c.levy)
        tally.recruit.push(s.recruits)
        tally.sishui.push(c.sishui)
        tally.out.push(s.out.length)
        tally.seals[s.seal] = (tally.seals[s.seal] || 0) + 1
      }
      const seals = Object.entries(tally.seals)
        .map(([k, v]) => `${k} ${v}`)
        .join(' ')
      console.log(
        `${name.padEnd(4, '　')} ${generals[lord].name}  打到洛阳 ${cleared}/${n}` +
          (cleared
            ? `  旬数 ${Math.min(...turns)}/${mid(turns)}/${Math.max(...turns)}（最快/中位/最慢）  出征 ${avg(tally.march)}（败 ${avg(tally.lost)}）  征兵 ${avg(tally.levy)} 粮  招募 ${avg(tally.recruit)} 次  破汜水关在第 ${mid(tally.sishui)} 旬  灭对手 ${avg(tally.out)} 家  印：${seals}`
            : ''),
      )
    }
  }
}

if (mode === 'world') world(N || 20)
if (mode === 'cards' || mode === 'all') cards(N || 6000)
if (mode === 'first' || mode === 'all') first(N || 3000)
if (mode === 'runs' || mode === 'all') runs(N || 60)
