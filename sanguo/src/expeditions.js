// 历史战役采用演义式架空阵容。各战役共用三幕的成长节奏，遭遇与战法独立。
import { acts, battles, encounters } from './data/campaign.js'

export const campaigns = {
  dong: {
    name: '讨伐董卓',
    year: 190,
    acts: acts.map((a) => a.name),
    battles,
    summary: '诸侯会盟，破汜水、越虎牢，直取洛阳。',
    end: '冲破虎牢，讨董联军收复洛阳。',
  },
  guandu: {
    name: '官渡之战',
    year: 200,
    acts: ['白马', '延津', '乌巢'],
    summary: '迎战河北铁骑，绕袭乌巢，斩断袁军粮道。',
    end: '乌巢火起，袁军北撤，官渡得守。',
  },
  chibi: {
    name: '赤壁之战',
    year: 208,
    acts: ['夏口', '三江口', '赤壁'],
    summary: '破水寨、迎箭雨，以火攻决胜长江。',
    end: '火船顺风而下，赤壁一战奠定三分之势。',
  },
}
export const foes = { ...encounters }
const troop = ([key, cell, star = 1]) => ({ key, cell, star })
// 一场的第一名武将担任主将，普通兵卒除外。三战为一幕，第三战必胜才可前进。
function route(campaign, rows) {
  campaigns[campaign].battles = rows.map((choices, i) => ({
    act: Math.floor(i / 3),
    options: choices.map(([name, habit, units, formation = null, stratagem = null], j) => {
      const id = campaign + '-' + i + '-' + j
      foes[id] = {
        id,
        name,
        habit,
        gate: choices.length === 1,
        army: {
          chief: units[0][0].startsWith('xl_') ? null : units[0][0],
          units: units.map(troop),
          formation,
          stratagem,
        },
      }
      return id
    }),
  }))
}
route('guandu', [
  [
    [
      '白马先锋',
      '右路骑兵切后，枪兵守住后列。',
      [
        ['xl_rider', 2],
        ['xl_spear', 0],
        ['xl_spear', 1],
      ],
    ],
    [
      '黎阳弩手',
      '弓手会追击兵力最少的武将。',
      [
        ['xl_archer', 7],
        ['xl_spear', 0],
        ['xl_spear', 2],
      ],
    ],
  ],
  [
    [
      '河北游骑',
      '两骑并进，优先保护两翼后排。',
      [
        ['guosi', 2],
        ['xl_rider', 0],
        ['xl_archer', 7],
      ],
    ],
    [
      '渡口拒马',
      '中路反击，可用骑兵直取阵尾。',
      [
        ['huzhen', 1],
        ['xl_spear', 4],
        ['xl_sage', 7],
      ],
      'changshe',
    ],
  ],
  [
    [
      '颜良',
      '锋矢阵尖在中路，优先压制颜良。',
      [
        ['yanliang', 1, 2],
        ['xl_spear', 3],
        ['xl_rider', 5],
        ['xl_archer', 7],
      ],
      'fengshi',
    ],
  ],
  [
    [
      '延津追兵',
      '骑兵追击，十面埋伏能挡第一轮。',
      [
        ['lijue', 0, 2],
        ['xl_rider', 1, 2],
        ['xl_rider', 2, 2],
        ['xl_archer', 8, 2],
      ],
      null,
      'drums',
    ],
    [
      '南岸弓阵',
      '后排弓手连射，试试草船借箭。',
      [
        ['xurong', 7, 2],
        ['xl_archer', 6, 2],
        ['xl_spear', 1, 2],
        ['xl_spear', 2, 2],
      ],
    ],
  ],
  [
    [
      '河堤重甲',
      '偃月阵心吸引枪兵，先让骑兵破侧翼。',
      [
        ['gaoshun', 4, 2],
        ['xl_archer', 6, 2],
        ['xl_sage', 7, 2],
        ['xl_rider', 8, 2],
        ['xl_spear', 0, 2],
      ],
      'yanyue',
    ],
    [
      '渡河伏兵',
      '有埋伏，骑兵首回合易受反伤。',
      [
        ['huzhen', 1, 2],
        ['xl_spear', 2, 2],
        ['xl_archer', 0, 2],
        ['xl_sage', 8, 2],
        ['xl_rider', 6, 2],
      ],
      null,
      'ambush',
    ],
  ],
  [
    [
      '袁营中军',
      '颜良在左，袁绍压中，多路分担伤害。',
      [
        ['yuanshao', 4, 2],
        ['yanliang', 0, 2],
        ['xurong', 8],
        ['xl_sage', 7, 2],
        ['xl_rider', 2, 2],
      ],
      'yanxing',
      'drums',
    ],
  ],
  [
    [
      '粮道斥候',
      '三个弓手集火，尽快突入后排。',
      [
        ['xurong', 8, 3],
        ['xl_archer', 6, 2],
        ['xl_archer', 7, 2],
        ['huzhen', 1, 2],
        ['xl_rider', 0, 2],
      ],
    ],
    [
      '冀州枪阵',
      '两翼有溅射，尽量分散站位。',
      [
        ['yanliang', 0, 2],
        ['gaoshun', 2, 2],
        ['xl_sage', 7, 3],
        ['xl_spear', 4, 3],
        ['xl_archer', 6, 3],
        ['xl_rider', 1, 2],
      ],
      'heyi',
    ],
  ],
  [
    [
      '乌巢夜巡',
      '火攻会落在人数最多的一排。',
      [
        ['lijue', 1, 3],
        ['guosi', 0, 2],
        ['xl_rider', 2, 3],
        ['xurong', 7, 2],
        ['xl_archer', 5, 3],
        ['xl_spear', 4, 2],
      ],
      null,
      'fire',
    ],
    [
      '袁军辎重',
      '长蛇阵头尾反击，留意敌方反间。',
      [
        ['yanliang', 1, 3],
        ['liru', 7, 2],
        ['xl_archer', 6, 3],
        ['xl_sage', 4, 3],
        ['xl_spear', 2, 3],
        ['xl_rider', 0, 2],
      ],
      'changshe',
      'discord',
    ],
  ],
  [
    [
      '袁绍',
      '中军擂鼓蓄力，左路颜良冲锋，右路弓手集火。',
      [
        ['yuanshao', 4, 3],
        ['yanliang', 0, 3],
        ['xurong', 8, 2],
        ['gaoshun', 1, 2],
        ['xl_sage', 7, 2],
        ['xl_archer', 5, 2],
      ],
      'yanxing',
      'drums',
    ],
  ],
])
route('chibi', [
  [
    [
      '江北哨船',
      '骑兵突袭左路，谨防后排受击。',
      [
        ['xl_rider', 0],
        ['xl_spear', 2],
        ['xl_archer', 7],
      ],
    ],
    [
      '夏口守军',
      '中路列枪，两翼策应。',
      [
        ['xl_spear', 1],
        ['xl_spear', 0],
        ['xl_sage', 8],
      ],
    ],
  ],
  [
    [
      '艨艟前队',
      '弓手在右路后方。',
      [
        ['xuhuang', 0],
        ['xl_archer', 8],
        ['xl_spear', 2],
      ],
    ],
    [
      '汉水巡骑',
      '左翼游骑突后。',
      [
        ['xiahoudun', 1],
        ['xl_rider', 0],
        ['xl_rider', 2],
      ],
    ],
  ],
  [
    [
      '徐晃',
      '抢攻敌方中路，阻止其连续反击。',
      [
        ['xuhuang', 1, 2],
        ['xl_spear', 4, 2],
        ['xl_archer', 7],
        ['xl_rider', 0],
      ],
      'changshe',
      'drums',
    ],
  ],
  [
    [
      '三江水寨',
      '弓手跟在典韦身后。',
      [
        ['dianwei', 1, 2],
        ['xl_archer', 7, 2],
        ['xl_archer', 6],
        ['xl_spear', 0, 2],
      ],
    ],
    [
      '江上疑阵',
      '兵多时小心对方空城计。',
      [
        ['guojia', 7, 2],
        ['xuhuang', 0, 2],
        ['xl_rider', 2, 2],
      ],
      null,
      'empty',
    ],
  ],
  [
    [
      '铁索舟师',
      '方圆阵分担伤害，先破外圈。',
      [
        ['xuchu', 4, 2],
        ['xl_spear', 1, 2],
        ['xl_spear', 3],
        ['xl_sage', 5],
        ['xl_archer', 7, 2],
      ],
      'fangyuan',
    ],
    [
      '先锋快船',
      '骑兵在两翼，不要让脆弱的谋士压后。',
      [
        ['zhangliao', 0, 2],
        ['xl_rider', 2, 2],
        ['xl_spear', 1, 2],
        ['xl_archer', 6, 2],
      ],
      null,
      'ambush',
    ],
  ],
  [
    [
      '夏侯惇',
      '火攻落在最拥挤的一排。主将居中，留意两翼。',
      [
        ['xiahoudun', 1, 3],
        ['xuchu', 3, 2],
        ['xl_rider', 5, 2],
        ['xl_archer', 7, 2],
        ['xl_sage', 8, 2],
      ],
      'fengshi',
      'fire',
    ],
  ],
  [
    [
      '曹军箭船',
      '草船借箭克制弓兵，改用骑兵突进。',
      [
        ['guojia', 4, 2],
        ['xuhuang', 2, 3],
        ['xl_archer', 7, 2],
        ['xl_archer', 6, 2],
        ['xl_archer', 8, 2],
      ],
      'yanyue',
      'arrows',
    ],
    [
      '北岸伏骑',
      '张辽会绕后，第一回合全军蓄力。',
      [
        ['zhangliao', 2, 2],
        ['xl_rider', 1, 3],
        ['xl_rider', 0, 3],
        ['xl_sage', 6, 2],
        ['xl_archer', 8, 2],
      ],
      null,
      'drums',
    ],
  ],
  [
    [
      '连环楼船',
      '主将居中，落单的骑兵可避开反间计。',
      [
        ['simayi', 4, 2],
        ['dianwei', 0, 2],
        ['xuhuang', 1, 3],
        ['xl_sage', 7, 2],
        ['xl_archer', 8, 2],
      ],
      'yanxing',
      'discord',
    ],
    [
      '赤壁水营',
      '左翼直冲后排，中路枪阵吸收伤害。',
      [
        ['xuchu', 1, 3],
        ['zhangliao', 0, 2],
        ['xl_spear', 4, 3],
        ['xl_archer', 7, 2],
        ['xl_sage', 5, 2],
      ],
      'changshe',
      'fire',
    ],
  ],
  [
    [
      '曹操',
      '曹操号令抢先手，典韦护主。先破护卫。',
      [
        ['caocao', 7, 3],
        ['dianwei', 1, 2],
        ['zhangliao', 0, 2],
        ['guojia', 8, 2],
        ['xl_archer', 6],
        ['xuchu', 2, 2],
      ],
      null,
      'drums',
    ],
  ],
])
foes['chibi-8-0'].army.lord = 'caocao'

// 演武不改战役进度，每阵给定同一批武将和完整情报，可随时重摆。
export const drills = {
  caocao: {
    title: '魏 · 破箭阵',
    foe: 'guandu-6-0',
    hint: '骑兵绕后，先破弓阵。',
    formation: 'yanxing',
    units: [
      ['caocao', 1, 2],
      ['xuhuang', 8, 2],
      ['zhangliao', 4, 2],
      ['xuchu', 0, 2],
      ['xiahoudun', 5, 2],
    ],
  },
  liubei: {
    title: '蜀 · 战吕布',
    foe: 'lvbu',
    hint: '谁来扛住吕布的第一击？',
    formation: 'fengshi',
    units: [
      ['liubei', 1, 2],
      ['huangzhong', 3, 2],
      ['zhaoyun', 0, 2],
      ['zhugeliang', 5, 2],
      ['zhoucang', 7],
    ],
  },
  sunquan: {
    title: '吴 · 火烧连营',
    foe: 'chibi-7-1',
    hint: '替孙权挡住第一轮强攻。',
    formation: 'changshe',
    units: [
      ['sunquan', 1, 2],
      ['huanggai', 4, 2],
      ['zhouyu', 7, 2],
      ['lingtong', 3, 2],
      ['ganning', 0, 2],
    ],
  },
}
export function training(lord) {
  const d = drills[lord]
  return { ...d, roster: d.units.map((spec, i) => ({ ...troop(spec), id: i + 1 })) }
}
