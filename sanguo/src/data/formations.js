// 阵法：九宫格上的一个形状。形状上每一格都站了人，阵就成了，整场生效。
// cells 的编号：格子 = 排 × 3 + 路，排 0 是前排。make 的 members 和 cells 一一对应。
const forever = (u, stat, pct) => u.mods.push({ stat, pct, turns: Infinity })

export const formations = {
  fengshi: {
    name: '锋矢',
    cells: [1, 3, 5],
    text: '箭头（前排中）伤害 +30%，受到的伤害 +15%',
    make: (b, [tip]) => ({
      start() {
        forever(tip, 'dealt', 0.3)
        forever(tip, 'taken', 0.15)
      },
    }),
  },
  changshe: {
    name: '长蛇',
    cells: [1, 4, 7],
    text: '蛇头和蛇尾被普攻时反击，每回合各一次',
    make: (b, [head, , tail]) => {
      const done = {}
      return {
        afterHit(h) {
          if (h.tag !== 'attack' || !h.src || h.src.dead || h.dst.dead) return
          if (h.dst !== head && h.dst !== tail) return
          if (done[h.dst.id] === b.round) return
          done[h.dst.id] = b.round
          b.swing(h.dst, h.src, 0.8, 'counter')
        },
      }
    },
  },
  yanxing: {
    name: '雁行',
    cells: [0, 4, 8],
    text: '三人按其中最快者的速度接连行动',
    make: (b, members) => ({
      order(queue) {
        const flock = queue.filter((u) => members.includes(u))
        if (flock.length < 2) return queue
        const rest = queue.filter((u) => !members.includes(u))
        rest.splice(queue.indexOf(flock[0]), 0, ...flock)
        return rest
      },
    }),
  },
  heyi: {
    name: '鹤翼',
    cells: [0, 2, 4, 7],
    text: '两翼（前排左右）的普攻溅射到目标左右相邻的敌人',
    make: (b, [left, right]) => ({
      afterStrike(u, targets) {
        if (u !== left && u !== right) return
        for (const t of targets)
          for (const o of b.alive(t.side))
            if (
              o !== t &&
              b.rowOf(o.cell) === b.rowOf(t.cell) &&
              Math.abs(b.colOf(o.cell) - b.colOf(t.cell)) === 1
            )
              b.swing(u, o, 0.6, 'splash')
      },
    }),
  },
  yanyue: {
    name: '偃月',
    cells: [4, 6, 7, 8],
    text: '后排三人伤害 +20%；阵心（正中）吸引敌方枪兵的普攻',
    make: (b, [heart, ...back]) => ({
      start() {
        for (const u of back) forever(u, 'dealt', 0.2)
        b.taunt(heart, Infinity, 'spear')
      },
    }),
  },
  fangyuan: {
    name: '方圆',
    cells: [1, 3, 4, 5, 7],
    text: '阵心（正中）受到的伤害有四成由外圈四人平摊',
    make: (b, [n, w, heart, e, s]) => ({
      redirect(h) {
        if (h.dst !== heart) return
        const ring = [n, w, e, s].filter((u) => !u.dead)
        if (!ring.length) return
        const part = Math.round(h.amount * 0.4)
        h.amount -= part
        for (const u of ring) b.hit(null, u, { flat: part / ring.length, tag: 'share' })
      },
    }),
  },
}
for (const key in formations) formations[key].key = key
