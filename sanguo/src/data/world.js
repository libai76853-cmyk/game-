// 「逐鹿」沙盘的内容：地图、守军、建筑、主线。规则在 src/world.js。
// 这里只有表，数字要改先看 docs/07-world.md 里探针量过的那几行。
import { lords } from './generals.js'

export const COLS = 7
export const ROWS = 9

// 地图，一格两个字符，上北下南。
//   ^^ 山   ~~ 水            过不去
//   1g … 5w 几级地，g 产粮，w 产木
//   ME 自己的主城   AA BB 另外两位主公的主城
//   SS 汜水关   HL 虎牢关   LY 洛阳
// 洛阳只有一条路：汜水关 → 虎牢关 → 洛阳。
const rows = [
  '^^ ^^ ^^ LY ^^ ^^ ^^',
  '^^ 5g ^^ HL ^^ 5w ^^',
  '4g 4w 4g SS 4g 4w 4g',
  '3w 3g 4g 4w 4g 3g 3w',
  'AA 3g ~~ 3g ~~ 3g BB',
  '2g 2w 3g 3g 3w 2g 2g',
  '2g ^^ 2g 2w 2g ^^ 2g',
  '1g 2w 1g 1g 1w 2g 1g',
  '~~ 1g 1w ME 1g 1g ~~',
]
const special = {
  '^^': { kind: 'peak' },
  '~~': { kind: 'water' },
  ME: { kind: 'home' },
  AA: { kind: 'rival', rival: 0 },
  BB: { kind: 'rival', rival: 1 },
  SS: { kind: 'fort', id: 'sishui', name: '汜水关', level: 6 },
  HL: { kind: 'fort', id: 'hulao', name: '虎牢关', level: 7 },
  LY: { kind: 'fort', id: 'luoyang', name: '洛阳', level: 8 },
}
// tiles[i]：i = 行 × 7 + 列
export const tiles = rows.flatMap((row) =>
  row.split(' ').map(
    (code) =>
      special[code] || {
        kind: 'land',
        level: +code[0],
        res: code[1] === 'g' ? 'grain' : 'wood',
      },
  ),
)
export const HOME = tiles.findIndex((t) => t.kind === 'home')
export const GOAL = tiles.findIndex((t) => t.id === 'luoyang')

export const resNames = { grain: '粮', wood: '木' }
export const landNames = { grain: '粮田', wood: '林场' }
// 主城的名字跟着主公走。地图是沙盘，不是地理。
export const capitals = { caocao: '许昌', liubei: '成都', sunquan: '建业' }
// 另外两位主公，靠西的在左。
export const rivalsOf = (lord) => ['liubei', 'caocao', 'sunquan'].filter((k) => k !== lord)

export const rules = {
  start: { grain: 30, wood: 10 },
  base: { grain: 8, wood: 4 }, // 主城每旬的产出
  yield: [0, 2, 3, 4, 5, 6], // 一块地每旬的产出，按等级
  first: 5, // 第一次占下一块地，一次给 等级 × 5
  fort: { grain: 8, wood: 0 }, // 关隘和别人的主城每旬的产出
  levy: 100, // 一份粮征多少兵
  recruit: 20, // 第一次招募的粮
  recruitStep: 5, // 每招一次贵多少
  siege: 30, // 攻打关隘和城池，一次出征要的木（云梯）
  rivalPace: 1, // 每位对手几旬占一块地
  rivalEdge: 1, // 对手的地，守军比空地高几级
  mend: 0.25, // 被打残的守军每旬回多少兵（按满编算）。回不满，所以一旬一旬磨也磨得下来
  safe: 0.35, // 军师说「稳」：打完至少还剩这么多兵
  fit: 0.6, // 军师让一支队伍出征，兵力至少要有这么多成；不到就先征兵
  // 招贤馆每一级，一张牌是一二三四品的权重
  odds: [null, [60, 32, 8, 0], [30, 40, 25, 5], [12, 30, 38, 20]],
  maxStar: 3,
}

// 建筑。cost[n] 是升到 n 级要的木，级数从 1 起。
export const buildings = {
  camp: {
    name: '校场',
    cost: [0, 0, 40, 200],
    text: ['', '一支队伍', '两支队伍', '三支队伍'],
  },
  hall: {
    name: '招贤馆',
    cost: [0, 0, 30, 150],
    text: ['', '多是一二品的武将', '三品常见，四品偶尔', '三四品过半'],
  },
  clinic: {
    name: '伤兵营',
    cost: [0, 0, 30, 120],
    text: ['', '每旬回半成兵', '每旬回一成兵', '每旬回一成半'],
  },
  palace: {
    name: '主公府',
    cost: [0, 0, 60, 250],
    text: ['', '主公一星', '主公二星', '主公三星'],
  },
}
export const heal = [0, 0.05, 0.1, 0.15]

// 开局带的两个人，和主公凑成第一队：前锋、中军、主将。
export const starters = {
  caocao: ['xiahoudun', 'xuhuang', 'caocao'],
  liubei: ['zhoucang', 'mizhu', 'liubei'],
  sunquan: ['huanggai', 'lingtong', 'sunquan'],
}
// 主公在沙盘上的长处。战斗里的主公技（号令、仁德）照旧，只在主公所在的那一队生效。
export const perks = {
  caocao: '主公技「号令」：曹操在的那一队，每场第一个出手的一定是队里最快的人',
  liubei: '主公技「仁德」：刘备在的那一队，每回合结束给兵力最少的人回 8% 兵',
  sunquan: '主公技「制衡」：招募时四张里挑一张（别人是三张）',
}
export const offerSize = (lord) => (lord === 'sunquan' ? 4 : 3)

// ── 守军 ──────────────────────────────────────────────────────
// 一支守军从前到后最多三个人，站中路：前锋、中军、主将。
// S 是小兵（兵种按地块定），N2、N3 是那一方二品、三品的将。数字是星级。
export const levels = [
  null,
  [['S', 1]],
  [
    ['S', 1],
    ['S', 1],
  ],
  [
    ['S', 1],
    ['S', 1],
    ['S', 1],
  ],
  [
    ['S', 2],
    ['S', 1],
    ['N2', 1],
  ],
  [
    ['S', 2],
    ['S', 2],
    ['N2', 2],
  ],
  [
    ['S', 3],
    ['N2', 2],
    ['N3', 2],
  ],
]
// 小兵的兵种搭配，前锋、中军、主将。按地块挑一行。
export const mixes = [
  ['xl_spear', 'xl_archer', 'xl_sage'],
  ['xl_rider', 'xl_spear', 'xl_archer'],
  ['xl_spear', 'xl_rider', 'xl_archer'],
  ['xl_rider', 'xl_archer', 'xl_sage'],
  ['xl_archer', 'xl_spear', 'xl_rider'],
]
export const named = {
  qun: { N2: ['huzhen', 'lijue', 'guosi', 'huaxiong'], N3: ['xurong', 'liru', 'gaoshun'] },
  wei: { N2: ['xuchu', 'dianwei'], N3: ['zhangliao', 'guojia'] },
  shu: { N2: ['zhangfei', 'huangzhong'], N3: ['zhaoyun', 'machao'] },
  wu: { N2: ['ganning', 'taishici'], N3: ['sunce', 'lvmeng'] },
}
// 关隘、洛阳和三位主公的主城：守军是写死的，一支一支打。
export const strongholds = {
  sishui: [
    {
      name: '关前营',
      line: [
        ['xl_spear', 3],
        ['xl_archer', 3],
        ['huzhen', 3],
      ],
    },
    {
      name: '华雄',
      line: [
        ['xl_rider', 3],
        ['xurong', 2],
        ['huaxiong', 3],
      ],
    },
  ],
  hulao: [
    {
      name: '西凉铁骑',
      line: [
        ['xl_spear', 3],
        ['xl_rider', 3],
        ['guosi', 3],
      ],
    },
    {
      name: '吕布',
      line: [
        ['gaoshun', 3],
        ['xl_sage', 3],
        ['lvbu', 3],
      ],
    },
  ],
  luoyang: [
    {
      name: '城门',
      line: [
        ['xl_spear', 3],
        ['xl_archer', 3],
        ['lijue', 3],
      ],
    },
    {
      name: '飞熊军',
      line: [
        ['xl_rider', 3],
        ['xl_sage', 3],
        ['xurong', 3],
      ],
    },
    {
      name: '董卓',
      line: [
        ['gaoshun', 3],
        ['liru', 3],
        ['dongzhuo', 3],
      ],
    },
  ],
  caocao: [
    {
      name: '外城',
      line: [
        ['xiahoudun', 3],
        ['xuhuang', 3],
        ['zhangliao', 2],
      ],
    },
    {
      name: '曹操',
      line: [
        ['xuchu', 2],
        ['dianwei', 2],
        ['caocao', 3],
      ],
    },
  ],
  liubei: [
    {
      name: '外城',
      line: [
        ['zhoucang', 3],
        ['mizhu', 3],
        ['zhaoyun', 2],
      ],
    },
    {
      name: '刘备',
      line: [
        ['zhangfei', 2],
        ['guanyu', 2],
        ['liubei', 3],
      ],
    },
  ],
  sunquan: [
    {
      name: '外城',
      line: [
        ['huanggai', 3],
        ['lingtong', 3],
        ['ganning', 2],
      ],
    },
    {
      name: '孙权',
      line: [
        ['sunce', 2],
        ['zhouyu', 2],
        ['sunquan', 3],
      ],
    },
  ],
}

// ── 主线 ──────────────────────────────────────────────────────
// 一条一条来，做完给奖励。done(s, q) 里的 q 是规则给的几个查询。
export const quests = [
  {
    name: '初战',
    text: '占下主城旁边的一块地',
    done: (s, q) => q.lands(s) >= 1,
    grain: 15,
  },
  { name: '休整', text: '结束这一旬，收粮收木', done: (s) => s.turn >= 2, wood: 10 },
  { name: '招贤', text: '到主城招募一名武将', done: (s) => s.recruits >= 1, grain: 15 },
  { name: '开荒', text: '占下四块地', done: (s, q) => q.lands(s) >= 4, wood: 20 },
  { name: '扩军', text: '把校场升到二级，多带一支队伍', done: (s) => s.build.camp >= 2, grain: 30 },
  {
    name: '编队',
    text: '给第二支队伍配满三个人',
    done: (s) => s.teams[1].every(Boolean),
    grain: 20,
  },
  { name: '拓土', text: '占下十块地', done: (s, q) => q.lands(s) >= 10, grain: 30, wood: 30 },
  { name: '破关', text: '拿下汜水关', done: (s, q) => q.holds(s, 'sishui'), grain: 50, wood: 50 },
  { name: '虎牢', text: '拿下虎牢关', done: (s, q) => q.holds(s, 'hulao'), grain: 60, wood: 40 },
  { name: '讨董', text: '攻下洛阳', done: (s, q) => q.holds(s, 'luoyang') },
]

// 几旬之内攻下洛阳，记什么印。从探针的通关旬数里取的档，见 docs/07-world.md。
export const seals = [
  { within: 25, name: '神速' },
  { within: 33, name: '破竹' },
  { within: Infinity, name: '定鼎' },
]

export { lords }
