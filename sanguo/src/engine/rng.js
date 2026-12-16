// 一局里所有的随机数都从一个整数种子来（mulberry32）。状态就是一个整数，可以直接存进存档。
// 战斗本身不用随机数。
export function next(state) {
  state.rng = (state.rng + 0x6d2b79f5) | 0
  let x = Math.imul(state.rng ^ (state.rng >>> 15), 1 | state.rng)
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}
export const int = (state, n) => Math.floor(next(state) * n)
export const pick = (state, list) => list[int(state, list.length)]
// 按权重挑一个下标。
export function weighted(state, weights) {
  let roll = next(state) * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (weights[i] > 0 && roll < 0) return i
  }
  return weights.findLastIndex((w) => w > 0)
}
export function shuffle(state, list) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(state, i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
