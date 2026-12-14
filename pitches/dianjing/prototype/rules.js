// 《点睛》规则参考实现 —— 设计原型，用来把规则说死、让关卡可以被机器验证。
// 纯函数、无 DOM、无随机：step(level, state, dir) -> 新状态 | null（走不动）。

import { LR, TB, IN, DOT, FRAMES } from './recipes.js';

export const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L' };
const SIDE = { U: 'top', D: 'bottom', L: 'left', R: 'right' };

export function parseLevel(def) {
  const h = def.map.length;
  const w = Math.max(...def.map.map((row) => row.length));
  const walls = new Set();
  const slots = new Map();
  const tiles = new Map();
  let avatar = -1;
  def.map.forEach((row, y) => {
    [...row.padEnd(w, '#')].forEach((ch, x) => {
      const i = y * w + x;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (ch === '#') walls.add(i);
      else if (edge) throw new Error(`关卡 ${def.id}：边界必须是墙 (${x},${y})`);
      else if (ch === '@') avatar = i;
      else if (ch === '.') return;
      else if (def.tiles?.[ch]) tiles.set(i, def.tiles[ch]);
      else if (def.slots?.[ch]) slots.set(i, def.slots[ch]);
      else throw new Error(`关卡 ${def.id}：未知符号「${ch}」(${x},${y})`);
    });
  });
  if (avatar < 0) throw new Error(`关卡 ${def.id}：缺少 @`);
  if (!slots.size) throw new Error(`关卡 ${def.id}：缺少版位`);
  return { ...def, w, h, walls, slots, start: { avatar, tiles } };
}

// 两块字相撞时合成什么。a 沿 dir 撞向 b；结果只取决于两者的相对位置。
// 返回 { made, rel, parts }：parts 按「左右 / 上下 / 框内」的阅读顺序排列。
export function fuseInfo(a, b, dir) {
  const [first, second] = dir === 'R' || dir === 'D' ? [a, b] : [b, a];
  const horizontal = dir === 'L' || dir === 'R';
  const made = (horizontal ? LR : TB).get(first + second);
  if (made) return { made, rel: horizontal ? '左右' : '上下', parts: [first, second] };
  // 包围：内容必须从框的开口一侧进去（谁推谁都行）。
  if (FRAMES[b]?.includes(SIDE[OPPOSITE[dir]]) && IN.has(b + a)) {
    return { made: IN.get(b + a), rel: '包围', parts: [b, a] };
  }
  if (FRAMES[a]?.includes(SIDE[dir]) && IN.has(a + b)) {
    return { made: IN.get(a + b), rel: '包围', parts: [a, b] };
  }
  return null;
}

export const fuse = (a, b, dir) => fuseInfo(a, b, dir)?.made ?? null;

// 版位想要 target，ch 是不是「只差一点」？
function needsDot(ch, target) {
  return ch !== target && !!DOT[ch] && Object.values(DOT[ch]).includes(target);
}

// 上版即定：落在版位上的字，对了（或只差一点）就锁住，不能再推。
export function isLocked(level, pos, ch) {
  const target = level.slots.get(pos);
  return target !== undefined && (ch === target || needsDot(ch, target));
}

export function isWon(level, state) {
  for (const [pos, target] of level.slots) if (state.tiles.get(pos) !== target) return false;
  return true;
}

export function step(level, state, dir) {
  if (state.avatar < 0) return null;
  const delta = DIRS[dir][0] + DIRS[dir][1] * level.w;
  const t = state.avatar + delta;
  if (level.walls.has(t)) return null;

  const a = state.tiles.get(t);
  if (a === undefined) return { avatar: t, tiles: state.tiles };

  if (isLocked(level, t, a)) {
    // 点睛：你是最后一笔。别的版位都排好了，才能点。
    const target = level.slots.get(t);
    if (DOT[a]?.[SIDE[OPPOSITE[dir]]] !== target) return null;
    for (const [pos, want] of level.slots) {
      if (pos !== t && state.tiles.get(pos) !== want) return null;
    }
    const tiles = new Map(state.tiles);
    tiles.set(t, target);
    return { avatar: -1, tiles, made: target, at: t, rel: '点睛', parts: [a, '丶'] };
  }

  const u = t + delta;
  if (level.walls.has(u)) return null;
  const b = state.tiles.get(u);
  const tiles = new Map(state.tiles);
  tiles.delete(t);
  if (b === undefined) {
    tiles.set(u, a);
    return { avatar: t, tiles };
  }
  if (isLocked(level, u, b)) return null;
  const info = fuseInfo(a, b, dir);
  if (!info) return null;
  tiles.set(u, info.made);
  return { avatar: t, tiles, at: u, ...info };
}

export function keyOf(state) {
  return state.avatar + ':' + [...state.tiles].sort((p, q) => p[0] - q[0]).map(([i, c]) => i + c).join(',');
}

// 广度优先求最短解。返回 { path, seen } 或 { path: null, seen }。
export function solve(level, limit = 2_000_000) {
  const start = level.start;
  if (isWon(level, start)) return { path: '', seen: 1 };
  const seen = new Map([[keyOf(start), null]]);
  let frontier = [start];
  while (frontier.length && seen.size < limit) {
    const next = [];
    for (const state of frontier) {
      const from = keyOf(state);
      for (const dir of 'UDLR') {
        const out = step(level, state, dir);
        if (!out) continue;
        const key = keyOf(out);
        if (seen.has(key)) continue;
        seen.set(key, [from, dir]);
        if (isWon(level, out)) {
          let path = '';
          for (let k = key; seen.get(k); k = seen.get(k)[0]) path = seen.get(k)[1] + path;
          return { path, seen: seen.size };
        }
        next.push(out);
      }
    }
    frontier = next;
  }
  return { path: null, seen: seen.size };
}
