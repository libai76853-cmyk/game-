import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel, step, fuse, isWon, solve } from './rules.js';
import { LEVELS } from './levels.js';

const play = (level, path) => [...path].reduce((s, d) => step(level, s, d) ?? s, level.start);
const chars = (state) => [...state.tiles.values()].sort().join('');

test('横推管左右，竖推管上下', () => {
  assert.equal(fuse('木', '木', 'R'), '林');
  assert.equal(fuse('日', '月', 'R'), '明');
  assert.equal(fuse('月', '日', 'L'), '明'); // 月从右边撞向日，日仍在左
  assert.equal(fuse('月', '日', 'R'), null);
  assert.equal(fuse('口', '木', 'D'), '呆');
  assert.equal(fuse('木', '口', 'D'), '杏');
  assert.equal(fuse('木', '口', 'U'), '呆'); // 木从下面撞向口，口仍在上
  assert.equal(fuse('口', '木', 'R'), null);
});

test('同样的部件，摆法不同，字就不同', () => {
  assert.equal(fuse('心', '亡', 'R'), '忙');
  assert.equal(fuse('亡', '心', 'D'), '忘');
  assert.equal(fuse('日', '军', 'R'), '晖');
  assert.equal(fuse('日', '军', 'D'), '晕');
});

test('框：内容从开口进；门的开口在下', () => {
  assert.equal(fuse('木', '囗', 'R'), '困');
  assert.equal(fuse('囗', '大', 'U'), '因');
  assert.equal(fuse('人', '门', 'U'), '闪'); // 从门下面进去
  assert.equal(fuse('门', '人', 'D'), '闪'); // 门从上面罩下来
  assert.equal(fuse('人', '门', 'R'), '们'); // 站在门左边，是左右结构
  assert.equal(fuse('人', '门', 'D'), null); // 门的上面没有开口
});

test('合不成字就推不动', () => {
  const level = parseLevel({ id: 'x', map: ['######', '#@abA#', '######'], tiles: { a: '月', b: '日' }, slots: { A: '明' } });
  assert.equal(step(level, level.start, 'R'), null);
});

test('上版即定：排对了的字推不走', () => {
  const level = parseLevel({ id: 'x', map: ['#######', '#@a.bA#', '#######'], tiles: { a: '木', b: '木' }, slots: { A: '林' } });
  const end = play(level, 'RRR');
  assert.ok(isWon(level, end));
  assert.equal(step(level, end, 'R'), null);
});

test('点睛：只能从对的一侧、在别的版位都排好之后', () => {
  const level = parseLevel({
    id: 'x', map: ['#####', '#.A.#', '#.a.#', '#.@.#', '#####'], tiles: { a: '大' }, slots: { A: '太' },
  });
  const locked = play(level, 'U'); // 大 上版，只差一点
  assert.equal(chars(locked), '大');
  const fromTop = play(level, 'ULUURD'); // 绕到上面去点：那是「犬」，不是「太」
  assert.equal(chars(fromTop), '大');
  assert.notEqual(fromTop.avatar, -1);
  const done = play(level, 'UU'); // 从下面点
  assert.equal(chars(done), '太');
  assert.equal(done.avatar, -1);
  assert.ok(isWon(level, done));
});

test('示例关卡全部有解，且最短步数与登记的 par 一致', () => {
  for (const def of LEVELS) {
    const { path } = solve(parseLevel(def));
    assert.notEqual(path, null, `${def.id} 无解`);
    assert.equal(path.length, def.par, `${def.id} par 不符`);
  }
});
