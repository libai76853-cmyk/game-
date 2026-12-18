// 只负责从一份遭遇战模板抽出合法军队。每路使用独立种子，不推进招募和战利品的随机序列。
import { shuffle, pick } from './rng.js'
import { formed, rowOf } from './battle.js'
import { generals } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { stratagems } from '../data/stratagems.js'

export function routeSeed(seed, battle, id) {
  let hash = (seed | 0) ^ Math.imul(battle + 1, 0x9e3779b1)
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193)
  return hash
}

const validCell = (c) => Number.isInteger(c) && c >= 0 && c < 9
const validStar = (n) => Number.isInteger(n) && n >= 1 && n <= 3
const soldier = (k) => k.startsWith('xl_')
const tier = (k) => (soldier(k) ? 'soldier' : generals[k].cost)

export function draw(template, seed) {
  const {
    fixed = [],
    slots = [],
    formations: shapes = [null],
    stratagems: plans = [null],
  } = template
  const check = (ok, reason) => {
    if (!ok) throw new Error(`${template.name || '敌阵'} · ${reason}`)
  }
  check(Number.isInteger(seed), '需要整数种子')
  check(fixed.length + slots.length > 0 && fixed.length + slots.length <= 9, '人数超出九宫格')
  check(
    shapes.length && shapes.every((k) => k === null || Object.hasOwn(formations, k)),
    '阵法无效',
  )
  check(plans.length && plans.every((k) => k === null || Object.hasOwn(stratagems, k)), '计策无效')
  const rng = { rng: seed | 0 }
  const occupied = new Set()
  const units = fixed.map(([key, cell, star = 1]) => {
    check(Object.hasOwn(generals, key) && validStar(star), '固定武将或星级无效')
    check(validCell(cell) && !occupied.has(cell), '固定位置无效或重复')
    occupied.add(cell)
    return { key, cell, star }
  })
  const choices = slots.map(({ cells, keys, star }) => {
    check(
      cells.length && cells.every((c) => validCell(c) && rowOf(c) === rowOf(cells[0])),
      '候选位置必须在同一排',
    )
    check(
      keys.length &&
        validStar(star) &&
        keys.every((k) => Object.hasOwn(generals, k) && tier(k) === tier(keys[0])),
      '候选武将须同档且星级有效',
    )
    return { cells: shuffle(rng, [...new Set(cells)]), key: pick(rng, keys), star }
  })
  const leader = fixed[0]?.[0]
  const army = {
    chief: leader && !soldier(leader) ? leader : null,
    lord: null,
    units,
    formation: pick(rng, shapes),
    stratagem: pick(rng, plans),
  }
  // 回溯解决两个候选位争用同一格。按模板顺序入阵，保留同速武将的顺序。
  function fill(i) {
    if (i === choices.length) return !army.formation || formed(army)
    const { cells, key, star } = choices[i]
    for (const cell of cells) {
      if (occupied.has(cell)) continue
      units.push({ key, cell, star })
      occupied.add(cell)
      if (fill(i + 1)) return true
      occupied.delete(cell)
      units.pop()
    }
    return false
  }
  if (!fill(0)) {
    army.formation = null
    check(fill(0), '候选位置冲突，无法布阵')
  }
  return army
}
