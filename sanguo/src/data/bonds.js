// 羁绊：阵营档位（同阵营 2 人、4 人）和名将之间的关系。
// 都只看上阵的人。make 返回一组钩子，钩子的名字见 src/engine/battle.js。
import { generals } from './generals.js'

const forever = (u, stat, pct) => u.mods.push({ stat, pct, turns: Infinity })
const has = (keys, ...who) => who.every((k) => keys.includes(k))

export const factions = {
  wei: {
    name: '魏',
    text: ['魏将速度 +10', '第一回合，魏将先于所有敌人行动'],
    make: (b, members, tier, side) => ({
      start() {
        for (const u of members) forever(u, 'spd', 10)
      },
      order(queue, round) {
        if (tier < 2 || round !== 1) return
        const first = queue.filter((u) => members.includes(u))
        return [...first, ...queue.filter((u) => !members.includes(u))]
      },
    }),
  },
  shu: {
    name: '蜀',
    text: ['每回合结束，兵力比例最低的蜀将回复 6% 兵力', '蜀将阵亡时，其余蜀将武力 +15%'],
    make: (b, members, tier) => ({
      roundEnd() {
        const hurt = members.filter((u) => !u.dead && u.hp < u.max)
        if (!hurt.length) return
        const t = hurt.reduce((a, u) => (b.ratio(u) < b.ratio(a) ? u : a))
        b.heal(t, t.max * 0.06, '蜀')
      },
      death(dead) {
        if (tier < 2 || !members.includes(dead)) return
        for (const u of members) if (!u.dead) b.mod(u, { stat: 'wu', pct: 0.15, name: '蜀' })
      },
    }),
  },
  wu: {
    name: '吴',
    text: ['吴将的绝技会点燃命中的敌人一回合', '灼烧伤害翻倍；被烧死的敌人把火传给相邻的人'],
    make: (b, members, tier, side) => ({
      afterHit(h) {
        if (h.tag !== 'skill' || !h.src || !members.includes(h.src)) return
        if (h.dst.dead || h.dst.side === side) return
        b.burn(h.src, h.dst, 1, '吴')
      },
      burnBoost: (u, burn) => (tier >= 2 && burn.side === side ? 2 : 1),
      burned(u, burn) {
        if (tier < 2 || burn.side !== side) return
        for (const o of b.adjacent(u)) b.ignite(o, 2, burn.power, side)
      },
    }),
  },
  qun: {
    name: '群',
    text: ['身边（前后左右）没有友军的群雄，伤害 +20%', '同时受到的伤害 −15%'],
    make: (b, members, tier) => ({
      modify(h) {
        if (h.src && members.includes(h.src) && !b.adjacent(h.src).length) h.mult += 0.2
        if (tier >= 2 && members.includes(h.dst) && !b.adjacent(h.dst).length) h.taken -= 0.15
      },
    }),
  },
}

export const bonds = {
  taoyuan: {
    name: '桃园结义',
    who: ['liubei', 'guanyu', 'zhangfei'],
    text: '三人中有一人阵亡时，另外两人立刻各行动一次（每场一次）',
    active: (keys) => has(keys, 'liubei', 'guanyu', 'zhangfei'),
    make: (b, members) => {
      let used = false
      return {
        death(dead) {
          if (used || !members.includes(dead)) return
          used = true
          for (const u of members) if (!u.dead) b.act(u, '桃园结义')
        },
      }
    },
  },
  wuhu: {
    name: '五虎上将',
    who: ['guanyu', 'zhangfei', 'zhaoyun', 'machao', 'huangzhong'],
    text: '关张赵马黄任意三人同时上阵：他们每第二次普攻打两下',
    active: (keys) =>
      ['guanyu', 'zhangfei', 'zhaoyun', 'machao', 'huangzhong'].filter((k) => keys.includes(k))
        .length >= 3,
    make: (b, members) => ({
      afterStrike(u, targets) {
        if (!members.includes(u) || u.attacks % 2) return
        for (const t of targets) if (!t.dead) b.swing(u, t, 1, 'bonus')
      },
    }),
  },
  huwei: {
    name: '虎卫',
    who: ['caocao', 'xuchu', 'dianwei'],
    text: '曹操为主公，许褚、典韦同时上阵：两人有一人在，敌方骑兵和弓兵的普攻就选不中曹操',
    active: (keys, army) => army.chief === 'caocao' && has(keys, 'caocao', 'xuchu', 'dianwei'),
    make: (b, members, side) => ({
      shielded: (src, t, kind) =>
        kind === 'attack' &&
        t.side === side &&
        t.key === 'caocao' &&
        (src.type === 'cavalry' || src.type === 'archer') &&
        members.some((u) => u.key !== 'caocao' && !u.dead),
    }),
  },
  shuangbi: {
    name: '江东双璧',
    who: ['sunce', 'zhouyu'],
    text: '周瑜放完绝技，孙策立刻行动一次',
    active: (keys) => has(keys, 'sunce', 'zhouyu'),
    make: (b, members) => ({
      afterAct(u, skilled) {
        if (!skilled || u.key !== 'zhouyu' || !members.includes(u)) return
        const ce = members.find((o) => o.key === 'sunce')
        if (ce && !ce.dead) b.act(ce, '江东双璧')
      },
    }),
  },
  kurou: {
    name: '苦肉计',
    who: ['huanggai', 'zhouyu'],
    text: '周瑜第一次绝技伤害 +60%',
    active: (keys) => has(keys, 'huanggai', 'zhouyu'),
    make: (b, members) => ({
      modify(h) {
        if (h.tag === 'skill' && h.src && h.src.key === 'zhouyu' && members.includes(h.src))
          if (!h.src.casts) h.mult += 0.6
      },
    }),
  },
  lianmeng: {
    name: '孙刘联盟',
    who: ['zhugeliang', 'zhouyu'],
    text: '诸葛亮和周瑜的绝技各少蓄力一次',
    active: (keys) => has(keys, 'zhugeliang', 'zhouyu'),
    make: (b, members) => ({
      start() {
        for (const u of members) u.need = Math.max(1, u.need - 1)
      },
    }),
  },
  xiaoyao: {
    name: '逍遥津',
    who: ['zhangliao'],
    text: '对面有吴将时，张辽对吴将的伤害 +20%',
    active: (keys, army, foe) =>
      keys.includes('zhangliao') &&
      !!foe &&
      foe.units.some((u) => generals[u.key].faction === 'wu'),
    make: (b, members) => ({
      modify(h) {
        if (h.src && members.includes(h.src) && h.dst.faction === 'wu') h.mult += 0.2
      },
    }),
  },
  lianhuan: {
    name: '连环计',
    who: ['dongzhuo', 'lvbu', 'diaochan'],
    text: '吕布武力 +30%。但貂蝉在场、董卓兵力不到一半时，吕布转头去打董卓',
    active: (keys) => has(keys, 'dongzhuo', 'lvbu', 'diaochan'),
    make: (b, members) => {
      const who = (key) => members.find((u) => u.key === key)
      return {
        start: () => forever(who('lvbu'), 'wu', 0.3),
        hijack(u) {
          if (u !== who('lvbu') || who('diaochan').dead) return
          const zhuo = who('dongzhuo')
          if (!zhuo.dead && b.ratio(zhuo) < 0.5) return zhuo
        },
      }
    },
  },
}
for (const key in bonds) bonds[key].key = key
