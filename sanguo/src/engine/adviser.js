// 比较逐次换位，向玩家展示原阵和最终阵的差别。求解只使用可见军情。
import { fight } from './battle.js'
import { army, foeArmy, field, intel, place } from '../run.js'
import { generals } from '../data/generals.js'

const score = (r) => (r.winner === 0 ? 4 : 0) + r.left[0] - r.left[1]
const label = (u) => generals[u.key].name
const loc = (c) => '前中后'[Math.floor(c / 3)] + '排' + '左中右'[c % 3] + '路'
const pct = (x) => Number((x * 100).toFixed(1)) + '%'

// 每一步都必须有改善，且只有能把败局变为胜局的一步可以移动主公。
// 最多六人，交换只改变位置。每次询问只缓存试过的站位，下一次按新军情重算。
function improve(mine, enemy, drill) {
  const cache = new Map()
  const simulate = (units) => {
    const key = units.map((u) => u.cell).join('')
    if (!cache.has(key)) cache.set(key, fight({ ...mine, units }, enemy))
    return cache.get(key)
  }
  let units = mine.units
  const base = simulate(units)
  let best = base
  while (!drill || best.winner !== 0) {
    let next = units
    const winning = best.winner === 0
    for (let i = 0; i < units.length; i++)
      for (let j = i + 1; j < units.length; j++) {
        const a = units[i],
          b = units[j]
        const lord = a.key === mine.lord || b.key === mine.lord
        if (lord && winning) continue
        const test = units.slice()
        test[i] = { ...a, cell: b.cell }
        test[j] = { ...b, cell: a.cell }
        const r = simulate(test)
        if (lord && r.winner !== 0) continue
        if (score(r) > score(best) + 0.001) {
          best = r
          next = test
        }
      }
    if (next === units) break
    units = next
  }
  return { base, best, units }
}

function explain(base, best, hidden, moved) {
  const name = (r, id) => {
    const u = r.start.find((u) => u.id === id)
    return u.side === 1 && hidden.has(u.cell) ? '暗牌' : label(u)
  }
  const first = (r, id) =>
    r.log.find((e) => e.t === 'hit' && e.src === id && e.tag === 'attack')?.dst
  let target = ''
  for (const u of base.start) {
    if (!u.side || hidden.has(u.cell)) continue
    const before = first(base, u.id),
      after = first(best, u.id)
    if (before == null) continue
    target ||= `${label(u)}首次普攻会打${name(base, before)}。`
    if (after != null && before !== after && name(base, before) !== name(best, after))
      return `${label(u)}首次普攻由${name(best, after)}承受，替${name(base, before)}分担压力。`
  }
  for (const i of moved) {
    const id = base.start.filter((u) => u.side === 0)[i].id
    const before = first(base, id),
      after = first(best, id)
    if (before != null && after != null && name(base, before) !== name(best, after))
      return `${name(base, id)}首次普攻改打${name(best, after)}，原本会打${name(base, before)}。`
    const hit = (r) => r.log.find((e) => e.t === 'hit' && e.dst === id && e.src != null)?.n || 0
    if (hit(best) < hit(base))
      return `${name(base, id)}首次受击的伤害预计从 ${hit(base)} 降至 ${hit(best)}。`
  }
  return moved.length ? '调换站位后保留原来的阵形、羁绊和计策。' : target
}

export function advise(state) {
  if (state.phase !== 'prep') return null
  const seen = intel(state, state.foe)
  const hidden = new Set(seen.units.filter((u) => !u.known).map((u) => u.cell))
  const enemy = seen.scouted
    ? foeArmy(state.foe)
    : {
        chief: seen.chief,
        formation: seen.formation,
        stratagem: null,
        units: seen.units.map((u) => (u.known ? u : { key: 'xl_spear', cell: u.cell, star: 1 })),
      }
  const { base, best, units } = improve(army(state), enemy, state.drill)
  const active = field(state)
  const moved = active.map((u, i) => i).filter((i) => active[i].cell !== units[i].cell)
  const moves = moved.map((i) => ({ id: active[i].id, cell: active[i].cell, to: units[i].cell }))
  const flip = base.winner !== best.winner
  const result = {
    complete: seen.scouted,
    masked: hidden.size > 0,
    winning: base.winner === 0,
    flip,
    moves,
    why: explain(base, best, hidden, moved),
    // 两人互换时继续提供第四版的成对接口。
    swap: moves.length === 2 ? moves : null,
  }
  if (!moves.length) {
    result.why += result.winning
      ? '建议保持原位。'
      : state.drill
        ? '两两换位暂时没找到更好的解，试着把一人移到空格。'
        : '目前换位帮助不大，可以试试调整阵容。'
    return result
  }
  if (moves.length === 2) {
    const [a, b] = moved.map((i) => active[i])
    result.title = `${label(a)} 与 ${label(b)} 换位`
    result.path = `${loc(a.cell)} ⇄ ${loc(b.cell)}`
  } else {
    result.title = `调整 ${moves.length} 名武将`
    result.path = `已调整 ${moves.length} 名武将`
  }
  const side = best.left[0] > base.left[0] ? 0 : 1
  result.gain = Math.abs(best.left[side] - base.left[side]) * 100
  result.benefit = flip
    ? '推演结果由败转胜。'
    : side === 0
      ? `预计我方剩余兵力从 ${pct(base.left[0])} 提高到 ${pct(best.left[0])}。`
      : `预计敌方剩余兵力从 ${pct(base.left[1])} 降到 ${pct(best.left[1])}。`
  return result
}

// 整套调整必须是原有格子的排列。先验证所有人和所有目标，避免过期建议只执行一半。
export function applyMoves(state, moves) {
  if (state.phase !== 'prep' || !moves?.length) return false
  const active = field(state)
  const from = new Set(moves.map((m) => m.cell))
  if (from.size !== moves.length || new Set(moves.map((m) => m.to)).size !== moves.length)
    return false
  if (
    !moves.every(
      (m) =>
        from.has(m.to) && m.cell !== m.to && active.some((u) => u.id === m.id && u.cell === m.cell),
    )
  )
    return false
  // 每次固定一人，已归位的格子不会再成为下一步的目标。
  for (const m of moves)
    if (active.find((u) => u.id === m.id).cell !== m.to) place(state, m.id, m.to)
  state.adoptions = (state.adoptions ?? 0) + 1
  return true
}
export function swapPair(state, pair) {
  if (pair?.length !== 2) return false
  return applyMoves(
    state,
    pair.map((p, i) => ({ ...p, to: pair[1 - i].cell })),
  )
}
