// 计策：开战前埋下一条，条件到了自己触发。
// make(b, side, at)：at 平时是 1；对面有人「看破」时是 2，所有计策都晚一回合。
// 伤害按目标兵力的比例算，这样第一战和最后一战都用得上。
export const stratagems = {
  drums: {
    name: '擂鼓',
    text: '第一回合开始时，全体友军蓄力 +1',
    make: (b, side, at) => ({
      roundStart(n) {
        if (n !== at) return
        b.say({ t: 'note', side, text: '擂鼓：全军蓄力 +1' })
        for (const u of b.alive(side)) b.charge(u, 1)
      },
    }),
  },
  fire: {
    name: '火攻',
    text: '第二回合开始时，火烧敌人最多的一排：计策伤害，并灼烧两回合',
    make: (b, side, at) => ({
      roundStart(n) {
        if (n !== at + 1) return
        b.say({ t: 'note', side, text: '火攻' })
        for (const t of [...b.pick.crowd({ side })]) {
          b.hit(null, t, { kind: 'zhi', flat: t.max * 0.25, tag: 'plan', name: '火攻' })
          b.ignite(t, 2, t.max * 0.08, side)
        }
      },
    }),
  },
  empty: {
    name: '空城计',
    text: '上阵人数比对面少时，第一回合敌人的普攻全部落空',
    make: (b, side, at, army) => {
      const fewer = army.units.length < b.armies[1 - side].units.length
      return {
        modify(h) {
          if (!fewer || h.tag !== 'attack' || !h.src || h.src.side === side) return
          if (h.dst.side !== side || h.round !== at) return
          h.nullify = true
          h.why = '空城计'
        },
      }
    },
  },
  arrows: {
    name: '草船借箭',
    text: '前两回合，敌方弓兵的普攻和绝技全部落空，并把一半伤害还给他',
    make: (b, side, at) => ({
      modify(h) {
        if (!h.src || h.src.side === side || h.src.type !== 'archer') return
        if (h.dst.side !== side || h.round < at || h.round > at + 1) return
        if (h.tag !== 'attack' && h.tag !== 'skill') return
        h.nullify = true
        h.why = '草船借箭'
        h.back = b.stat(h.src, 'wu') * 0.9
      },
      missed(h) {
        if (h.why === '草船借箭')
          b.hit(null, h.src, { flat: h.back, tag: 'plan', name: '草船借箭' })
      },
    }),
  },
  discord: {
    name: '反间计',
    text: '开战时，对面最快的、身边有友军的武将，第一次行动改打身边的友军',
    make: (b, side, at) => ({
      roundStart(n) {
        if (n !== at) return
        const pool = b.alive(1 - side).filter((u) => b.adjacent(u).length)
        if (!pool.length) return
        const t = pool.reduce((a, u) => (b.stat(u, 'spd') > b.stat(a, 'spd') ? u : a))
        b.confuse(t, '反间计')
      },
    }),
  },
  ambush: {
    name: '十面埋伏',
    text: '第一回合，敌方骑兵的普攻全部落空，并各损失两成兵力',
    make: (b, side, at) => ({
      modify(h) {
        if (h.tag !== 'attack' || !h.src || h.src.side === side || h.src.type !== 'cavalry') return
        if (h.dst.side !== side || h.round !== at) return
        h.nullify = true
        h.why = '十面埋伏'
      },
      missed(h) {
        if (h.why === '十面埋伏')
          b.hit(null, h.src, { flat: h.src.max * 0.2, tag: 'plan', name: '十面埋伏' })
      },
    }),
  },
}
for (const key in stratagems) stratagems[key].key = key
