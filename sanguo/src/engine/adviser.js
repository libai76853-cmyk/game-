// 每次只建议一对位置互换，始终保留原来阵形、武将和计策。未探明的单位用普通枪卒估计。
import { fight } from './battle.js'
import { army, foeArmy, field, intel, place } from '../run.js'
import { generals } from '../data/generals.js'

const score = (r) => (r.winner === 0 ? 4 : 0) + r.left[0] - r.left[1]
const label = (u) => generals[u.key].name
const loc = (c) => '前中后'[Math.floor(c / 3)] + '排' + '左中右'[c % 3] + '路'
const pct = (x) => Number((x * 100).toFixed(1)) + '%'

export function advise(state) {
  if (state.phase !== 'prep') return null
  const seen = intel(state, state.foe)
  const enemy = seen.scouted
    ? foeArmy(state.foe)
    : {
        chief: seen.chief,
        formation: seen.formation,
        stratagem: null,
        units: seen.units.map((u) => (u.known ? u : { key: 'xl_spear', cell: u.cell, star: 1 })),
      }
  const mine = army(state)
  const base = fight(mine, enemy)
  const result = { complete: seen.scouted, masked: seen.units.some((u) => !u.known), swap: null }
  let top = base
  const units = field(state)
  for (let i = 0; i < units.length; i++)
    for (let j = i + 1; j < units.length; j++) {
      const test = { ...mine, units: mine.units.map((u) => ({ ...u })) }
      const a = test.units[i],
        b = test.units[j]
      ;[a.cell, b.cell] = [b.cell, a.cell]
      const round = fight(test, enemy)
      if (score(round) > score(top) + 0.001) {
        top = round
        result.swap = [units[i], units[j]]
      }
    }
  const hidden = new Set(seen.units.filter((u) => !u.known).map((u) => u.cell))
  const name = (u) => (u.side === 1 && hidden.has(u.cell) ? '暗牌' : label(u))
  const actor = (r, id) => r.start.find((u) => u.id === id)
  const first = (r, id) => r.log.find((e) => e.t === 'hit' && e.src === id && e.tag === 'attack')
  const point = (r, id) => r.log.find((e) => e.t === 'hit' && e.dst === id && e.src != null)
  const attacks = base.start
    .filter((u) => u.side && !hidden.has(u.cell))
    .map((u) => [u, first(base, u.id), first(top, u.id)])
  const risk = attacks.find(([u, a, b]) => a && b && a.dst !== b.dst)
  const target = attacks.find(([, a]) => a)
  if (!result.swap) {
    result.why = target ? `${name(target[0])}会先攻击${name(actor(base, target[1].dst))}。` : ''
    result.why += state.drill
      ? '逐对比较后，保持原位即可。'
      : '逐对比较后，建议保留原位。也可以试试换将或换计。'
    return result
  }
  const [a, b] = result.swap
  result.title = `${label(a)} 与 ${label(b)} 换位`
  result.path = `${loc(a.cell)} ⇄ ${loc(b.cell)}`
  if (risk) {
    const [e, old, now] = risk
    result.why = `${name(e)}首次普攻由${name(actor(top, now.dst))}承受，替${name(actor(base, old.dst))}分担压力。`
  } else {
    for (const unit of [a, b]) {
      const id = units.indexOf(unit),
        x = first(base, id),
        y = first(top, id)
      if (x && y && x.dst !== y.dst) {
        result.why = `${label(unit)}首次普攻改打${name(actor(top, y.dst))}，原本会打${name(actor(base, x.dst))}。`
        break
      }
      const hit = point(base, id),
        next = point(top, id)
      if (hit && (!next || next.n < hit.n)) {
        result.why = `${label(unit)}首次受击的伤害预计从 ${hit.n} 降至 ${next?.n || 0}。`
        break
      }
    }
  }
  result.why ||= '两将换线，保持阵形与羁绊不变。'
  result.benefit =
    base.winner !== top.winner
      ? '推演结果由败转胜。'
      : top.left[0] > base.left[0]
        ? `预计我方剩余兵力从 ${pct(base.left[0])} 提高到 ${pct(top.left[0])}。`
        : `预计敌方剩余兵力由 ${pct(base.left[1])} 降到 ${pct(top.left[1])}。`
  // 返回副本，不能通过建议改动存档。
  result.swap = result.swap.map(({ id, cell }) => ({ id, cell }))
  return result
}

export function swapPair(state, pair) {
  if (
    !pair ||
    pair.length !== 2 ||
    !pair.every((p) => field(state).some((u) => u.id === p.id && u.cell === p.cell))
  )
    return false
  return place(state, pair[0].id, pair[1].cell)
}
