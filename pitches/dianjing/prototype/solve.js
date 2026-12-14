// 用法：node solve.js（在本目录下）
// 逐关求最短解；任何一关无解、或最短解与登记的 par 不符，就以非零状态退出。
import { parseLevel, solve } from './rules.js';
import { LEVELS } from './levels.js';

let bad = 0;
for (const def of LEVELS) {
  const { path, seen } = solve(parseLevel(def));
  const steps = path === null ? '无解' : `${path.length} 步`;
  const ok = path !== null && (def.par === undefined || def.par === path.length);
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${def.id} 《${def.title}》 ${steps}（搜索 ${seen} 个局面）${path ? ' ' + path : ''}` +
    (path !== null && def.par !== undefined && def.par !== path.length ? `  ← 登记 par=${def.par}` : ''));
}
process.exit(bad ? 1 : 0);
