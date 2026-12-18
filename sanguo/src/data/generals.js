// 武将卡。数值都从属性模板出发，每张卡只写它和模板不一样的地方。
// skill.use(b, u) 和 trait.make(b, u) 里的 b 是战斗引擎给的接口，见 src/engine/battle.js 的 api。
// 品级（cost）是这张卡在招贤馆的价钱，不是对人物的评价。

// 一星、二品的基准。每高一品 +20%，每升一星 ×1.5。
export const templates = {
  spear: { hp: 1200, wu: 100, zhi: 50, spd: 40 },
  cavalry: { hp: 900, wu: 120, zhi: 50, spd: 70 },
  archer: { hp: 700, wu: 130, zhi: 60, spd: 55 },
  sage: { hp: 720, wu: 40, zhi: 130, spd: 50 },
}
export const typeNames = { spear: '枪', cavalry: '骑', archer: '弓', sage: '谋' }
export const factionNames = { wei: '魏', shu: '蜀', wu: '吴', qun: '群' }
// 卡面上说的「正对面」是自己站的那一列（一路）。那一列没有敌人，就去最近的一列。
export const aimText = {
  spear: '打正对面那一路最前面的敌人',
  cavalry: '绕后，打正对面那一路最后面的敌人',
  archer: '打兵力最少的敌人，不管他站在哪',
  sage: '打正对面那一路最前面的敌人，伤害看智力。开战自带一点蓄力',
}

const wu = (aim, coef, then) => (b, u) => {
  const t = b.pick[aim](u, 'skill')
  if (!t) return
  b.hit(u, t, { coef })
  then?.(b, u, t)
}
const zhi = (aim, coef, then) => (b, u) => {
  const t = b.pick[aim](u, 'skill')
  if (!t) return
  b.hit(u, t, { kind: 'zhi', coef })
  then?.(b, u, t)
}
const each = (list, f) => [...list].forEach(f)

export const generals = {
  // ── 魏：抢先手 ───────────────────────────────────────────────
  caocao: {
    name: '曹操',
    faction: 'wei',
    type: 'cavalry',
    lord: true,
    skill: {
      name: '奸雄',
      need: 3,
      text: '打正对面最后的敌人，偷走它两成武力',
      use: wu('back', 2, (b, u, t) => {
        if (t.dead) return
        b.mod(t, { stat: 'wu', pct: -0.2, name: '奸雄' })
        b.mod(u, { stat: 'wu', pct: 0.2, name: '奸雄' })
      }),
    },
    lordSkill: {
      name: '号令',
      text: '每场第一个行动的，一定是我方速度最快的武将',
      make: (b, side) => ({
        order(queue, round) {
          if (round !== 1) return
          const first = b.pick.fastest(side)
          return first ? [first, ...queue.filter((u) => u !== first)] : queue
        },
      }),
    },
  },
  xiahoudun: {
    name: '夏侯惇',
    faction: 'wei',
    type: 'spear',
    cost: 1,
    skill: {
      name: '拔矢',
      need: 3,
      text: '重击正对面最前的敌人。自己兵力不到一半时伤害翻倍',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) b.hit(u, t, { coef: b.ratio(u) < 0.5 ? 4.4 : 2.2 })
      },
    },
  },
  xuhuang: {
    name: '徐晃',
    faction: 'wei',
    type: 'spear',
    cost: 1,
    skill: {
      name: '断粮',
      need: 3,
      text: '打正对面最前的敌人，把它的蓄力清零',
      use: wu('front', 1.8, (b, u, t) => b.charge(t, null)),
    },
  },
  xuchu: {
    name: '许褚',
    faction: 'wei',
    type: 'spear',
    cost: 2,
    skill: {
      name: '裸衣',
      need: 3,
      text: '本场武力 +50%，受到的伤害 +20%，然后重击正对面最前的敌人',
      use: (b, u) => {
        if (!u.bare) {
          u.bare = true
          b.mod(u, { stat: 'wu', pct: 0.5, name: '裸衣' })
          b.mod(u, { stat: 'taken', pct: 0.2 })
        }
        const t = b.pick.front(u, 'skill')
        if (t) b.hit(u, t, { coef: 2 })
      },
    },
    trait: {
      name: '虎痴',
      text: '和主公相邻时，替主公承担一半伤害',
      make: (b, u) => ({
        redirect(h) {
          if (!h.dst.chief || h.dst.side !== u.side || h.dst === u) return
          if (!b.adjacent(u).includes(h.dst)) return
          const part = Math.round(h.amount / 2)
          h.amount -= part
          b.hit(null, u, { flat: part, tag: 'share' })
        },
      }),
    },
  },
  dianwei: {
    name: '典韦',
    faction: 'wei',
    type: 'spear',
    cost: 2,
    skill: {
      name: '恶来',
      need: 3,
      text: '重击正对面最前的敌人，并嘲讽：这一回合里敌人的普攻都打他',
      use: wu('front', 1.6, (b, u) => b.taunt(u, 1)),
    },
    trait: {
      name: '死战',
      text: '第一次将要阵亡时留下 1 点兵力，这一回合不再受伤',
      make: (b, u) => ({
        lethal(h) {
          if (h.dst !== u || u.stood) return
          u.stood = b.round
          u.hp = 1
          b.say({ t: 'note', side: u.side, text: '典韦死战不退' })
        },
        modify(h) {
          if (h.dst === u && u.stood === b.round && u.hp === 1)
            ((h.nullify = true), (h.why = '死战'))
        },
      }),
    },
  },
  zhangliao: {
    name: '张辽',
    faction: 'wei',
    type: 'cavalry',
    cost: 3,
    skill: {
      name: '突袭',
      need: 3,
      text: '打正对面最后的敌人，并让它跳过下一次行动',
      use: wu('back', 1.5, (b, u, t) => b.stun(t, '突袭')),
    },
  },
  guojia: {
    name: '郭嘉',
    faction: 'wei',
    type: 'sage',
    cost: 3,
    skill: {
      name: '遗计',
      need: 3,
      text: '对兵力最少的敌人造成大量计策伤害',
      use: zhi('weakest', 6.5),
    },
    trait: {
      name: '天妒',
      text: '阵亡时，全体友军蓄力 +1',
      make: (b, u) => ({
        death(dead) {
          if (dead === u) each(b.alive(u.side), (o) => b.charge(o, 1))
        },
      }),
    },
  },
  simayi: {
    name: '司马懿',
    faction: 'wei',
    type: 'sage',
    cost: 4,
    skill: {
      name: '鹰视',
      need: 3,
      text: '对全体敌人造成计策伤害',
      use: (b, u) => each(b.shape.all(u), (t) => b.hit(u, t, { kind: 'zhi', coef: 2.8 })),
    },
    trait: {
      name: '隐忍',
      text: '第一回合不行动，得到护盾；第二回合直接放鹰视',
      make: (b, u) => ({
        idle: () => b.round <= 1,
        idled() {
          b.guard(u, u.max * 0.25, '隐忍')
          b.charge(u, 1)
        },
      }),
    },
  },

  // ── 蜀：能续航 ───────────────────────────────────────────────
  liubei: {
    name: '刘备',
    faction: 'shu',
    type: 'spear',
    lord: true,
    skill: {
      name: '激将',
      need: 3,
      text: '相邻的友军下一次行动伤害 +40%',
      use: (b, u) =>
        each(b.adjacent(u), (o) => b.mod(o, { stat: 'dealt', pct: 0.4, once: true, name: '激将' })),
    },
    lordSkill: {
      name: '仁德',
      text: '每回合结束，兵力比例最低的友军回复 8% 兵力',
      make: (b, side) => ({
        roundEnd() {
          const t = b.pick.frailAlly({ side })
          if (t && t.hp < t.max) b.heal(t, t.max * 0.08, '仁德')
        },
      }),
    },
  },
  zhoucang: {
    name: '周仓',
    faction: 'shu',
    type: 'spear',
    cost: 1,
    skill: {
      name: '扛刀',
      need: 3,
      text: '得到相当于两成兵力的护盾，并打正对面最前的敌人',
      use: (b, u) => {
        b.guard(u, u.max * 0.2, '扛刀')
        const t = b.pick.front(u, 'skill')
        if (t) b.hit(u, t, { coef: 1.4 })
      },
    },
    trait: {
      name: '护卫',
      text: '相邻友军受到的普攻伤害，两成由周仓承担',
      make: (b, u) => ({
        redirect(h) {
          if (h.tag !== 'attack' || h.dst.side !== u.side || h.dst === u) return
          if (!b.adjacent(u).includes(h.dst)) return
          const part = Math.round(h.amount * 0.2)
          h.amount -= part
          b.hit(null, u, { flat: part, tag: 'share' })
        },
      }),
    },
  },
  mizhu: {
    name: '糜竺',
    faction: 'shu',
    type: 'sage',
    cost: 1,
    income: 1,
    skill: {
      name: '资军',
      need: 3,
      text: '为兵力比例最低的友军回复兵力',
      use: (b, u) => b.heal(b.pick.frailAlly(u), b.stat(u, 'zhi') * 3.5, '资军'),
    },
    trait: { name: '巨贾', text: '上阵时，每战多得 1 军粮' },
  },
  zhangfei: {
    name: '张飞',
    faction: 'shu',
    type: 'spear',
    cost: 2,
    skill: {
      name: '喝断',
      need: 3,
      text: '打正对面最前的敌人，并让它跳过下一次行动',
      use: wu('front', 1.5, (b, u, t) => b.stun(t, '喝断')),
    },
  },
  huangzhong: {
    name: '黄忠',
    faction: 'shu',
    type: 'archer',
    cost: 2,
    skill: {
      name: '定军',
      need: 3,
      text: '打兵力最多的敌人。目标是主将时伤害 +50%',
      use: (b, u) => {
        const t = b.pick.strongest(u)
        if (t) b.hit(u, t, { coef: t.chief ? 3.6 : 2.4 })
      },
    },
  },
  zhaoyun: {
    name: '赵云',
    faction: 'shu',
    type: 'cavalry',
    cost: 3,
    skill: {
      name: '龙胆',
      need: 2,
      text: '打正对面最后的敌人。击杀则立刻再行动一次',
      use: (b, u) => {
        const t = b.pick.back(u, 'skill')
        if (!t) return
        b.hit(u, t, { coef: 1.8 })
        if (t.dead) b.act(u, '龙胆')
      },
    },
    trait: {
      name: '护主',
      text: '主公兵力第一次低于一半时，赶到主公正前方的空格并得到护盾',
      make: (b, u) => ({
        afterHit(h) {
          if (u.rescued || !h.dst.chief || h.dst.side !== u.side || h.dst.dead || h.dst === u)
            return
          if (b.ratio(h.dst) >= 0.5) return
          u.rescued = true
          const cell = h.dst.cell - 3
          if (cell >= 0) b.move(u, cell)
          b.guard(u, u.max * 0.3, '护主')
        },
      }),
    },
  },
  machao: {
    name: '马超',
    faction: 'shu',
    type: 'cavalry',
    cost: 3,
    skill: {
      name: '铁骑',
      need: 3,
      text: '贯穿：打正对面最前的敌人和它身后的所有人',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) each(b.shape.pierce(t), (o) => b.hit(u, o, { coef: 1.6 }))
      },
    },
  },
  guanyu: {
    name: '关羽',
    faction: 'shu',
    type: 'spear',
    cost: 4,
    skill: {
      name: '武圣',
      need: 3,
      text: '横扫：打正对面最前的敌人和它那一排的所有人',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) each(b.shape.row(t), (o) => b.hit(u, o, { coef: 1.7 }))
      },
    },
    trait: {
      name: '斩将',
      text: '每击杀一人，本场武力 +15%',
      make: (b, u) => ({
        kill(killer) {
          if (killer === u) b.mod(u, { stat: 'wu', pct: 0.15, name: '斩将' })
        },
      }),
    },
  },
  zhugeliang: {
    name: '诸葛亮',
    faction: 'shu',
    type: 'sage',
    cost: 4,
    seer: true,
    skill: {
      name: '东风',
      need: 3,
      text: '对全体敌人造成计策伤害，正在灼烧的目标伤害翻倍',
      use: (b, u) =>
        each(b.shape.all(u), (t) => b.hit(u, t, { kind: 'zhi', coef: t.burn ? 4 : 2.4 })),
    },
    trait: { name: '观星', text: '看破对面的计策，让它晚一回合触发' },
  },

  // ── 吴：放火 ─────────────────────────────────────────────────
  sunquan: {
    name: '孙权',
    faction: 'wu',
    type: 'archer',
    lord: true,
    skill: {
      name: '坐断',
      need: 3,
      text: '兵力比例最低的友军得到护盾',
      use: (b, u) => {
        const t = b.pick.frailAlly(u)
        b.guard(t, t.max * 0.25, '坐断')
      },
    },
    lordSkill: {
      name: '制衡',
      text: '每次整军免费换一批能招的牌；遣散武将全额返还',
      freeRefresh: true,
      fullRefund: true,
    },
  },
  huanggai: {
    name: '黄盖',
    faction: 'wu',
    type: 'spear',
    cost: 1,
    skill: {
      name: '诈降',
      need: 3,
      text: '打正对面最前的敌人并点燃它两回合',
      use: wu('front', 2, (b, u, t) => b.burn(u, t, 2, '诈降')),
    },
    trait: {
      name: '苦肉',
      text: '开战自损两成兵力，全体友军第一次绝技伤害 +20%',
      make: (b, u) => ({
        start() {
          // 带伤出战时已经不足八成，就不再自损
          const was = u.hp
          u.hp = Math.min(was, Math.round(u.max * 0.8))
          if (u.hp === was) return
          b.say({
            t: 'hit',
            dst: u.id,
            n: was - u.hp,
            hp: u.hp,
            shield: 0,
            kind: 'wu',
            tag: 'self',
          })
        },
        modify(h) {
          if (h.tag === 'skill' && h.src && h.src.side === u.side && !h.src.casts) h.mult += 0.2
        },
      }),
    },
  },
  lingtong: {
    name: '凌统',
    faction: 'wu',
    type: 'cavalry',
    cost: 1,
    skill: { name: '轻骑', need: 3, text: '重击正对面最后的敌人', use: wu('back', 2.5) },
  },
  ganning: {
    name: '甘宁',
    faction: 'wu',
    type: 'cavalry',
    cost: 2,
    skill: {
      name: '劫营',
      need: 2,
      text: '打正对面最后的敌人，把它的蓄力清零',
      use: wu('back', 1.5, (b, u, t) => b.charge(t, null)),
    },
    trait: {
      name: '锦帆',
      text: '第一回合速度 +30',
      make: (b, u) => ({
        start: () => u.mods.push({ stat: 'spd', pct: 30, turns: 1 }),
      }),
    },
  },
  taishici: {
    name: '太史慈',
    faction: 'wu',
    type: 'archer',
    cost: 2,
    skill: {
      name: '神射',
      need: 3,
      text: '对兵力最少的敌人连射两箭',
      use: (b, u) => {
        for (let i = 0; i < 2; i++) {
          const t = b.pick.weakest(u, 'skill')
          if (t) b.hit(u, t, { coef: 1.4 })
        }
      },
    },
  },
  sunce: {
    name: '孙策',
    faction: 'wu',
    type: 'spear',
    cost: 3,
    skill: {
      name: '霸王',
      need: 3,
      text: '横扫：打正对面最前的敌人和它那一排的所有人',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) each(b.shape.row(t), (o) => b.hit(u, o, { coef: 1.3 }))
      },
    },
    trait: {
      name: '背水',
      text: '每损失一成兵力，伤害 +5%',
      make: (b, u) => ({
        modify(h) {
          if (h.src === u) h.mult += Math.floor((1 - b.ratio(u)) * 10) * 0.05
        },
      }),
    },
  },
  lvmeng: {
    name: '吕蒙',
    faction: 'wu',
    type: 'sage',
    cost: 3,
    skill: {
      name: '白衣',
      need: 2,
      text: '对正对面最后的敌人造成计策伤害。蓄力只要两次，第一回合就能放',
      use: zhi('back', 4.6),
    },
    trait: {
      name: '渡江',
      text: '第一回合不会被选为目标',
      make: (b, u) => ({
        start() {
          u.hidden = 1
          b.say({ t: 'status', id: u.id, s: 'hidden', on: true })
        },
      }),
    },
  },
  luxun: {
    name: '陆逊',
    faction: 'wu',
    type: 'sage',
    cost: 3,
    skill: {
      name: '连营',
      need: 3,
      text: '贯穿正对面那一路，全部点燃两回合',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (!t) return
        each(b.shape.pierce(t), (o) => {
          b.hit(u, o, { kind: 'zhi', coef: 3.8 })
          b.burn(u, o, 2, '连营')
        })
      },
    },
  },
  zhouyu: {
    name: '周瑜',
    faction: 'wu',
    type: 'sage',
    cost: 4,
    skill: {
      name: '赤壁',
      need: 3,
      text: '对敌人最多的一排造成计策伤害，并点燃两回合',
      use: (b, u) =>
        each(b.pick.crowd(u), (t) => {
          b.hit(u, t, { kind: 'zhi', coef: 3 })
          b.burn(u, t, 2, '赤壁')
        }),
    },
  },

  // ── 群：单打独斗 ─────────────────────────────────────────────
  huaxiong: {
    name: '华雄',
    faction: 'qun',
    type: 'spear',
    cost: 2,
    skill: { name: '骁骑', need: 3, text: '重击正对面最前的敌人', use: wu('front', 2.2) },
    trait: {
      name: '先登',
      text: '第一回合武力 +40%',
      make: (b, u) => ({ start: () => u.mods.push({ stat: 'wu', pct: 0.4, turns: 1 }) }),
    },
  },
  huatuo: {
    name: '华佗',
    faction: 'qun',
    type: 'sage',
    cost: 2,
    skill: {
      name: '青囊',
      need: 2,
      text: '为兵力比例最低的友军回复兵力，并清除灼烧和眩晕',
      use: (b, u) => {
        const t = b.pick.frailAlly(u)
        b.heal(t, b.stat(u, 'zhi') * 3.5, '青囊')
        if (t.burn) ((t.burn = null), b.say({ t: 'status', id: t.id, s: 'burn', on: false }))
        if (t.stun) ((t.stun = 0), b.say({ t: 'status', id: t.id, s: 'stun', on: false }))
      },
    },
  },
  diaochan: {
    name: '貂蝉',
    faction: 'qun',
    type: 'sage',
    cost: 3,
    skill: {
      name: '离间',
      need: 2,
      text: '对面武力最高的武将受到计策伤害，下一次行动改打它相邻的友军',
      use: (b, u) => {
        const t = b.pick.mostWu(u)
        if (!t) return
        b.hit(u, t, { kind: 'zhi', coef: 2.2 })
        b.confuse(t, '离间')
      },
    },
  },
  zhangjiao: {
    name: '张角',
    faction: 'qun',
    type: 'sage',
    cost: 3,
    skill: {
      name: '太平',
      need: 3,
      text: '落雷：对兵力最多的三个敌人造成计策伤害',
      use: (b, u) => {
        const three = [...b.shape.all(u)].sort((x, y) => y.hp - x.hp).slice(0, 3)
        each(three, (t) => b.hit(u, t, { kind: 'zhi', coef: 3.3 }))
      },
    },
  },
  lvbu: {
    name: '吕布',
    faction: 'qun',
    type: 'cavalry',
    cost: 4,
    skill: {
      name: '无双',
      need: 3,
      text: '横扫：打正对面最前的敌人和它那一排的所有人',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) each(b.shape.row(t), (o) => b.hit(u, o, { coef: 1.7 }))
      },
    },
    trait: {
      name: '飞将',
      text: '普攻打正对面最后的敌人，同时以六成威力打正对面最前的敌人',
      make: (b, u) => ({
        afterStrike(who, targets) {
          if (who !== u) return
          const head = b.pick.front(u)
          if (head && !targets.includes(head)) b.swing(u, head, 0.6, 'bonus')
        },
      }),
    },
  },

  // ── 只当敌人的 ───────────────────────────────────────────────
  dongzhuo: {
    name: '董卓',
    faction: 'qun',
    type: 'spear',
    cost: 4,
    foe: true,
    skill: {
      name: '暴虐',
      need: 3,
      text: '重击正对面最前的敌人，回复造成伤害的一半',
      use: (b, u) => {
        const t = b.pick.front(u, 'skill')
        if (t) b.heal(u, b.hit(u, t, { coef: 2.2 }) / 2, '暴虐')
      },
    },
    trait: {
      name: '豺狼',
      text: '场上每有一人阵亡，不论敌我，武力 +10%',
      make: (b, u) => ({
        death(dead) {
          if (dead !== u) b.mod(u, { stat: 'wu', pct: 0.1, name: '豺狼' })
        },
      }),
    },
  },
  lijue: {
    name: '李傕',
    faction: 'qun',
    type: 'cavalry',
    cost: 2,
    foe: true,
    skill: { name: '劫掠', need: 3, text: '重击正对面最后的敌人', use: wu('back', 2) },
  },
  guosi: {
    name: '郭汜',
    faction: 'qun',
    type: 'cavalry',
    cost: 2,
    foe: true,
    skill: {
      name: '盗马',
      need: 3,
      text: '打正对面最后的敌人，把它的蓄力清零',
      use: wu('back', 1.6, (b, u, t) => b.charge(t, null)),
    },
  },
  huzhen: {
    name: '胡轸',
    faction: 'qun',
    type: 'spear',
    cost: 2,
    foe: true,
    skill: { name: '督战', need: 3, text: '重击正对面最前的敌人', use: wu('front', 2) },
  },
  xurong: {
    name: '徐荣',
    faction: 'qun',
    type: 'archer',
    cost: 3,
    foe: true,
    skill: {
      name: '伏射',
      need: 3,
      text: '对兵力最少的敌人连射两箭',
      use: (b, u) => {
        for (let i = 0; i < 2; i++) {
          const t = b.pick.weakest(u, 'skill')
          if (t) b.hit(u, t, { coef: 1.4 })
        }
      },
    },
  },
  liru: {
    name: '李儒',
    faction: 'qun',
    type: 'sage',
    cost: 3,
    foe: true,
    skill: {
      name: '毒计',
      need: 3,
      text: '对敌人最多的一排造成计策伤害，并点燃一回合',
      use: (b, u) =>
        each(b.pick.crowd(u), (t) => {
          b.hit(u, t, { kind: 'zhi', coef: 1.6 })
          b.burn(u, t, 1, '毒计')
        }),
    },
  },
  gaoshun: {
    name: '高顺',
    faction: 'qun',
    type: 'spear',
    cost: 3,
    foe: true,
    skill: { name: '陷阵', need: 3, text: '重击正对面最前的敌人', use: wu('front', 2.2) },
    trait: {
      name: '陷阵营',
      text: '受到的伤害 −20%',
      make: (b, u) => ({ start: () => u.mods.push({ stat: 'taken', pct: -0.2, turns: Infinity }) }),
    },
  },
  yuanshao: {
    name: '袁绍',
    faction: 'qun',
    type: 'archer',
    cost: 4,
    foe: true,
    skill: {
      name: '四世三公',
      need: 3,
      text: '集火兵力最少的敌人，造成 2.2 倍伤害',
      use: wu('weakest', 2.2),
    },
  },
  yanliang: {
    name: '颜良',
    faction: 'qun',
    type: 'cavalry',
    cost: 3,
    foe: true,
    skill: {
      name: '白马突击',
      need: 3,
      text: '突袭对面最后的敌人，造成 2.3 倍伤害',
      use: wu('back', 2.3),
    },
  },
  xl_spear: {
    name: '长枪兵',
    faction: 'qun',
    type: 'spear',
    cost: 1,
    foe: true,
    skill: { name: '突刺', need: 4, text: '重击正对面最前的敌人', use: wu('front', 1.8) },
  },
  xl_rider: {
    name: '重甲骑兵',
    faction: 'qun',
    type: 'cavalry',
    cost: 1,
    foe: true,
    skill: { name: '冲锋', need: 3, text: '重击正对面最后的敌人', use: wu('back', 1.8) },
  },
  xl_archer: {
    name: '军中弓手',
    faction: 'qun',
    type: 'archer',
    cost: 1,
    foe: true,
    skill: { name: '齐射', need: 4, text: '重击兵力最少的敌人', use: wu('weakest', 1.8) },
  },
  xl_sage: {
    name: '军中方士',
    faction: 'qun',
    type: 'sage',
    cost: 1,
    foe: true,
    skill: {
      name: '符水',
      need: 3,
      text: '为兵力比例最低的友军回复兵力',
      use: (b, u) => b.heal(b.pick.frailAlly(u), b.stat(u, 'zhi') * 2, '符水'),
    },
  },
}
for (const key in generals) generals[key].key = key
// 进招贤馆的卡：不是主公，也不是只当敌人的。
export const pool = Object.keys(generals).filter((k) => !generals[k].lord && !generals[k].foe)
export const lords = Object.keys(generals).filter((k) => generals[k].lord)
