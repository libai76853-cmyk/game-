// 普攻打谁。战斗引擎用它选目标，界面用它在开战前画「第一下打谁」。
// pool 里每个人只要有 cell 和 hp。
export const rowOf = (cell) => Math.floor(cell / 3)
export const colOf = (cell) => cell % 3
const lowest = (list, f) => list.reduce((a, b) => (f(b) < f(a) ? b : a), list[0])
const order = (t) => rowOf(t.cell) * 3 + colOf(t.cell)

// 本路的头（back 为假）或尾。本路没人就去最近的一路；两边一样近，打兵力少的那个。
export function laneEnd(col, back, pool) {
  for (const d of [0, 1, 2]) {
    const cols = d ? [col - d, col + d].filter((c) => c >= 0 && c <= 2) : [col]
    const ends = cols
      .map((c) => pool.filter((t) => colOf(t.cell) === c))
      .filter((line) => line.length)
      .map((line) => lowest(line, (t) => (back ? -rowOf(t.cell) : rowOf(t.cell))))
    if (ends.length) return lowest(ends, (t) => t.hp * 10 + colOf(t.cell))
  }
  return null
}
// 兵力最少的；一样少，靠前靠左的。
export const weakestOf = (pool) => lowest(pool, (t) => t.hp * 100 + order(t)) || null
