// 战役「讨伐董卓」：三幕九战。每幕两场遭遇战（两路敌军择一）加一场关隘战。
// 这里只有数据：敌人是谁、站在哪、带什么阵和计；局内经济的常数；战利品的权重。
// 敌军的格子编号和我方一样：格子 = 排 × 3 + 路，排 0 是他们的前排。

export const economy = {
  grain: 4, // 开局军粮
  perBattle: 5, // 每战结束
  win: 1, // 赢了多得
  interestPer: 5, // 每存这么多军粮多得 1（屯田）
  interestMax: 2,
  shopSize: 4,
  refresh: 1,
  bench: 6, // 营帐能放几个人
  morale: 3,
  scouts: 3,
  maxStar: 3,
  // 第几战能上阵几个人（统率）
  command: [3, 3, 4, 4, 5, 5, 6, 6, 6],
  // 招贤馆出一到四品的权重，按幕
  odds: [
    [55, 35, 10, 0],
    [30, 35, 27, 8],
    [15, 30, 35, 20],
  ],
  owned: 2.5, // 已经有的武将更容易再来（同袍来投），方便升星
  // 主公在第几战之前升到几星
  lordStar: [1, 1, 1, 2, 2, 2, 3, 3, 3],
}

// 开局：主公带两名随从，摆成长蛇阵。
export const retinue = {
  liubei: {
    formation: 'changshe',
    units: [
      ['zhoucang', 1],
      ['liubei', 4],
      ['mizhu', 7],
    ],
  },
  caocao: {
    formation: 'changshe',
    units: [
      ['xiahoudun', 1],
      ['caocao', 4],
      ['xuhuang', 7],
    ],
  },
  sunquan: {
    formation: 'changshe',
    units: [
      ['huanggai', 1],
      ['lingtong', 4],
      ['sunquan', 7],
    ],
  },
}
export const startFormations = ['fengshi', 'changshe', 'yanxing']
export const startStratagems = ['drums']

export const acts = [
  { name: '汜水关', text: '十八路诸侯会盟讨董。华雄据关，连斩数将。' },
  { name: '虎牢关', text: '吕布亲至。人中吕布，马中赤兔。' },
  { name: '洛阳', text: '董卓欲焚洛阳，西迁长安。' },
]

const u = (key, cell, star = 1) => ({ key, cell, star })

export const encounters = {
  // ── 第一幕 ──
  youqi: {
    name: '西凉游骑',
    text: '三骑一卒，来去如风。',
    habit: '骑兵专打你每一路最后面的人。',
    army: { units: [u('xl_rider', 0), u('xl_spear', 1), u('xl_rider', 2)] },
  },
  shoujun: {
    name: '关前守军',
    text: '枪阵在前，弓手在后。',
    habit: '弓手专打你兵力最少的人。',
    army: { units: [u('xl_spear', 0), u('xl_spear', 1), u('xl_archer', 7)] },
  },
  huzhen: {
    name: '胡轸前部',
    text: '华雄的副将，带着方士压阵。',
    habit: '胡轸是主将，打掉他，余下的人武力智力都掉三成。',
    army: {
      chief: 'huzhen',
      formation: 'changshe',
      units: [u('huzhen', 1), u('xl_archer', 4), u('xl_sage', 7), u('xl_spear', 0)],
    },
  },
  xunshao: {
    name: '巡哨骑队',
    text: '一排铁骑，后面跟着弓手。',
    habit: '三骑齐出，你的后排第一回合就要挨三下。',
    army: { units: [u('xl_rider', 0), u('xl_rider', 1), u('xl_rider', 2), u('xl_archer', 7)] },
  },
  huaxiong: {
    name: '华雄',
    gate: true,
    text: '汜水关守将。「吾斩众诸侯首级，如探囊取物耳！」',
    habit: '华雄站在锋矢阵的箭头上，第一回合最凶。撑过第一回合，他就只是个枪兵。',
    army: {
      chief: 'huaxiong',
      formation: 'fengshi',
      units: [
        u('huaxiong', 1, 2),
        u('xl_archer', 3),
        u('xl_archer', 5),
        u('huzhen', 0, 2),
        u('xl_sage', 7),
      ],
    },
  },
  // ── 第二幕 ──
  feixiong: {
    name: '飞熊军',
    text: '董卓的亲军，李傕、郭汜两骑当先。',
    habit: '四骑全部绕后。把最硬的人放在每一路的最后面。',
    army: {
      chief: 'lijue',
      units: [
        u('lijue', 0, 2),
        u('guosi', 2, 2),
        u('xl_rider', 1, 2),
        u('xl_rider', 4, 2),
        u('xl_sage', 7, 2),
      ],
    },
  },
  langqi: {
    name: '并州狼骑',
    text: '高顺的陷阵营，后面是成排的弓手。',
    habit: '高顺挡在前面，三张弓轮流点你最弱的人。',
    army: {
      chief: 'gaoshun',
      formation: 'yanyue',
      units: [
        u('gaoshun', 4),
        u('xl_archer', 6, 2),
        u('xl_archer', 7, 2),
        u('xl_archer', 8, 2),
        u('xl_spear', 1, 2),
      ],
    },
  },
  tieqi: {
    name: '西凉铁骑',
    text: '郭汜设伏，专等你的骑兵。',
    habit: '他埋了十面埋伏：你第一回合的骑兵普攻全部落空。',
    army: {
      chief: 'guosi',
      stratagem: 'ambush',
      units: [
        u('guosi', 1, 2),
        u('lijue', 4, 2),
        u('xl_rider', 0, 2),
        u('xl_rider', 2, 2),
        u('xl_archer', 7, 2),
        u('xl_sage', 6, 2),
        u('xl_spear', 3, 2),
      ],
    },
  },
  xianzhen: {
    name: '陷阵营',
    text: '「陷阵之志，有死无生。」',
    habit: '方圆阵：高顺在阵心，伤害由外圈分摊。先拆外圈。',
    army: {
      chief: 'gaoshun',
      formation: 'fangyuan',
      units: [
        u('gaoshun', 4, 3),
        u('xl_spear', 1, 2),
        u('xl_spear', 3, 2),
        u('xl_spear', 5, 2),
        u('xl_spear', 7, 2),
        u('xl_archer', 6, 2),
        u('xl_archer', 8, 2),
      ],
    },
  },
  lvbu: {
    name: '吕布',
    gate: true,
    text: '虎牢关前，吕布独守一路。',
    habit: '吕布身边没有人，群雄的羁绊让他更凶。他的普攻同时打你一路的头和尾。',
    army: {
      chief: 'lvbu',
      units: [u('lvbu', 0, 3), u('gaoshun', 2, 2), u('xl_sage', 5, 2), u('xl_archer', 8, 2)],
    },
  },
  // ── 第三幕 ──
  canbu: {
    name: '西凉残部',
    text: '李傕、郭汜收拢败兵，还想一战。',
    habit: '骑兵多。十面埋伏能废掉他们的第一回合。',
    army: {
      chief: 'lijue',
      units: [
        u('lijue', 0, 3),
        u('guosi', 2, 3),
        u('xl_rider', 1, 3),
        u('xl_rider', 4, 3),
        u('xl_spear', 3, 3),
        u('xl_spear', 5, 3),
        u('xl_sage', 7, 3),
        u('xl_archer', 8, 3),
      ],
    },
  },
  fubing: {
    name: '李儒的伏兵',
    text: '董卓的谋主。他的计，一条比一条毒。',
    habit: '李儒必带火攻，烧你人最多的那一排。别把人站成一排。',
    army: {
      chief: 'liru',
      stratagem: 'fire',
      units: [
        u('liru', 7, 3),
        u('xurong', 6, 3),
        u('xl_spear', 0, 3),
        u('xl_spear', 1, 3),
        u('xl_spear', 2, 3),
        u('xl_sage', 4, 3),
        u('xl_archer', 8, 3),
      ],
    },
  },
  jinjun: {
    name: '洛阳禁军',
    text: '徐荣领着弓弩手守在城门。',
    habit: '偃月阵：后排的弓手伤害更高。草船借箭正克他。',
    army: {
      chief: 'xurong',
      formation: 'yanyue',
      units: [
        u('gaoshun', 4, 3),
        u('xurong', 7, 3),
        u('xl_archer', 6, 3),
        u('xl_archer', 8, 3),
        u('xl_spear', 0, 3),
        u('xl_spear', 2, 3),
      ],
    },
  },
  meiwu: {
    name: '郿坞守军',
    text: '董卓屯粮三十年的坞堡。',
    habit: '枪、骑、弓、谋各有，没有明显的短处，也没有明显的长处。',
    army: {
      chief: 'huzhen',
      formation: 'heyi',
      units: [
        u('huzhen', 4, 3),
        u('lijue', 0, 3),
        u('guosi', 2, 3),
        u('xurong', 7, 2),
        u('xl_sage', 6, 3),
        u('xl_spear', 1, 3),
        u('xl_archer', 8, 2),
      ],
    },
  },
  dongzhuo: {
    name: '董卓',
    gate: true,
    text: '「吾为天下计，岂惜小民哉！」',
    habit: '连环计：貂蝉在场、董卓兵力不到一半时，吕布会转头去打董卓。先打董卓，别杀貂蝉。',
    army: {
      chief: 'dongzhuo',
      stratagem: 'fire',
      units: [
        u('dongzhuo', 1, 3),
        u('lvbu', 0, 3),
        u('diaochan', 7, 2),
        u('liru', 6, 2),
        u('gaoshun', 2, 2),
        u('xurong', 8, 2),
      ],
    },
  },
}
for (const id in encounters) encounters[id].id = id

// 九战的顺序。options 有两个就是二选一，一个就是关隘。
export const battles = [
  { act: 0, options: ['youqi', 'shoujun'] },
  { act: 0, options: ['huzhen', 'xunshao'] },
  { act: 0, options: ['huaxiong'] },
  { act: 1, options: ['feixiong', 'langqi'] },
  { act: 1, options: ['tieqi', 'xianzhen'] },
  { act: 1, options: ['lvbu'] },
  { act: 2, options: ['canbu', 'fubing'] },
  { act: 2, options: ['jinjun', 'meiwu'] },
  { act: 2, options: ['dongzhuo'] },
]

// 战利品。三样里挑一样。武将的品级按幕来，关隘战之后高一档。
export const loot = {
  weights: { general: 3, formation: 2, stratagem: 2, grain: 1.5, scout: 1 },
  grain: 4,
  // 按幕：一到四品的权重
  general: [
    [0, 60, 40, 0],
    [0, 20, 60, 20],
    [0, 0, 50, 50],
  ],
  gate: [
    [0, 0, 100, 0],
    [0, 0, 40, 60],
  ],
}
