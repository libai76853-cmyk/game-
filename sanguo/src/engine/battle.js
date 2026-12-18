// 战斗引擎：给两个阵，返回谁赢、打了几回合，和一份按顺序记下每个动作的记录。
// 纯函数，没有随机数，不碰 DOM。界面只是把记录放出来；平衡工具一秒跑上千场。
//
// 九宫格的编号：格子 = 排 × 3 + 路。排 0 是前排（离敌人最近），路 0 是左路。
// 两边用的是同一套编号，我的左路正对敌人的左路。
import { generals, templates } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { factions, bonds } from '../data/bonds.js'
import { stratagems } from '../data/stratagems.js'
import { rowOf, colOf, laneEnd, weakestOf } from './aim.js'

export { rowOf, colOf }

export const MAX_ROUNDS = 8
export const ATTACK = { wu: 1.8, zhi: 1.5 } // 普攻系数：武将按武力，谋士按智力
export const COUNTER = 0.25 // 克制加伤
export const CHIEF_LOSS = -0.3 // 主将阵亡，全军武力智力的变化
const beats = { spear: 'cavalry', cavalry: 'archer', archer: 'spear' }

// 一张卡在某个星级时的属性。主公没有品级，按三品算。
export function statsOf(key, star = 1) {
  const g = generals[key]
  const t = templates[g.type]
  const scale = (1 + 0.2 * ((g.cost || 3) - 2)) * 1.5 ** (star - 1)
  const adj = g.adj || {}
  return {
    max: Math.round(t.hp * scale * (adj.hp || 1)),
    wu: Math.round(t.wu * scale * (adj.wu || 1)),
    zhi: Math.round(t.zhi * scale * (adj.zhi || 1)),
    spd: t.spd + (adj.spd || 0),
  }
}

// 阵法成没成：它要的格子上都站了人。
export const formed = (army) =>
  !!army.formation &&
  formations[army.formation].cells.every((cell) => army.units.some((u) => u.cell === cell))
// 这支队伍里生效的阵营档位和名将羁绊。界面也用它。
export function synergies(army, foe) {
  const keys = army.units.map((u) => u.key)
  const count = {}
  for (const key of keys) count[generals[key].faction] = (count[generals[key].faction] || 0) + 1
  const tiers = {}
  for (const f in factions) tiers[f] = (count[f] || 0) >= 4 ? 2 : (count[f] || 0) >= 2 ? 1 : 0
  const active = Object.keys(bonds).filter((id) => bonds[id].active(keys, army, foe))
  return { count, tiers, bonds: active }
}

export function fight(left, right) {
  const log = []
  const units = []
  const fx = [] // 生效中的效果：阵法、羁绊、计策、主公技、特性，各带一组钩子
  let round = 0
  let over = null
  const armies = [left, right]

  for (const side of [0, 1])
    armies[side].units.forEach((spec, n) => {
      const g = generals[spec.key]
      const s = statsOf(spec.key, spec.star || 1)
      units.push({
        id: side * 10 + n,
        side,
        key: spec.key,
        name: g.name,
        type: g.type,
        faction: g.faction,
        star: spec.star || 1,
        cell: spec.cell,
        chief: armies[side].chief === spec.key,
        base: s,
        max: s.max,
        hp: Math.max(1, Math.min(s.max, spec.hp ?? s.max)), // 带伤出战：沙盘上兵力跨场保留
        shield: 0,
        charge: g.type === 'sage' ? 1 : 0, // 谋定而后动：谋士开战自带一点蓄力
        need: g.skill.need,
        acts: 0,
        attacks: 0,
        stun: 0,
        burn: null,
        taunt: 0,
        hidden: 0,
        confused: 0,
        mods: [],
        dead: false,
      })
    })

  // ── 查询 ───────────────────────────────────────────────────────
  const alive = (side) => units.filter((u) => u.side === side && !u.dead)
  const sum = (u, stat) => u.mods.reduce((s, m) => (m.stat === stat ? s + m.pct : s), 0)
  const stat = (u, name) =>
    name === 'spd' ? u.base.spd + sum(u, 'spd') : Math.max(1, u.base[name] * (1 + sum(u, name)))
  const at = (side, cell) => units.find((u) => u.side === side && u.cell === cell && !u.dead)
  const adjacent = (u) =>
    alive(u.side).filter(
      (o) =>
        o !== u &&
        Math.abs(rowOf(o.cell) - rowOf(u.cell)) + Math.abs(colOf(o.cell) - colOf(u.cell)) === 1,
    )
  const ratio = (u) => u.hp / u.max
  const lowest = (list, f) => list.reduce((a, b) => (f(b) < f(a) ? b : a), list[0])
  // 能被选中的敌人。隐匿的人只在没有别人可打的时候才会被选中。
  function targets(src, kind) {
    const all = alive(1 - src.side)
    const open = all.filter((t) => !t.hidden && !fx.some((e) => e.shielded?.(src, t, kind)))
    return open.length ? open : all
  }
  // 本路的头或尾。本路没人就去最近的一路；两边一样近，打兵力少的。
  function lane(src, back, kind = 'attack') {
    const pool = targets(src, kind)
    if (!pool.length) return null
    if (kind === 'attack') {
      const lure = pool.find((t) => t.taunt && (!t.tauntOnly || t.tauntOnly === src.type))
      if (lure) return lure
    }
    return laneEnd(colOf(src.cell), back, pool)
  }
  const order = (t) => rowOf(t.cell) * 3 + colOf(t.cell)
  const pick = {
    front: (src, kind) => lane(src, false, kind),
    back: (src, kind) => lane(src, true, kind),
    weakest(src, kind = 'attack') {
      const pool = targets(src, kind)
      const lure = kind === 'attack' && pool.find((t) => t.taunt && !t.tauntOnly)
      return lure || weakestOf(pool)
    },
    strongest: (src) => lowest(targets(src, 'skill'), (t) => -t.hp * 100 + order(t)) || null,
    mostWu: (src) => lowest(targets(src, 'skill'), (t) => -stat(t, 'wu') * 100 + order(t)) || null,
    fastest: (side) => lowest(alive(side), (t) => -stat(t, 'spd') * 100 + order(t)) || null,
    frailAlly: (src) => lowest(alive(src.side), (t) => ratio(t) * 1000 + order(t)),
    // 敌人最多的一排
    crowd(src) {
      const foes = alive(1 - src.side)
      const rows = [0, 1, 2].map((r) => foes.filter((t) => rowOf(t.cell) === r))
      return rows.reduce((a, b) => (b.length > a.length ? b : a), rows[0])
    },
  }
  const shape = {
    row: (t) => alive(t.side).filter((o) => rowOf(o.cell) === rowOf(t.cell)),
    pierce: (t) =>
      alive(t.side).filter(
        (o) => colOf(o.cell) === colOf(t.cell) && rowOf(o.cell) >= rowOf(t.cell),
      ),
    column: (t) => alive(t.side).filter((o) => colOf(o.cell) === colOf(t.cell)),
    cross: (t) => [t, ...adjacent(t)],
    all: (src) => alive(1 - src.side),
  }

  // ── 记录 ───────────────────────────────────────────────────────
  const say = (event) => log.push(event)
  // 武将特性在本人阵亡后不再生效，除了「阵亡时」这一下。
  const emit = (name, ...args) => {
    for (const e of [...fx]) {
      if (!e[name]) continue
      const gone =
        e.owner && e.owner.dead && !e.lasting && !(name === 'death' && args[0] === e.owner)
      if (!gone) e[name](...args)
    }
  }

  // ── 改变战局的动作 ─────────────────────────────────────────────
  function mod(u, m) {
    if (u.dead) return
    u.mods.push({ turns: Infinity, ...m })
    say({ t: 'mod', id: u.id, stat: m.stat, pct: m.pct, name: m.name })
  }
  function heal(u, amount, name) {
    if (u.dead || amount <= 0) return
    const gain = Math.min(u.max - u.hp, Math.round(amount))
    u.hp += gain
    say({ t: 'heal', id: u.id, n: gain, hp: u.hp, name })
  }
  function guard(u, amount, name) {
    if (u.dead) return
    u.shield += Math.round(amount)
    say({ t: 'shield', id: u.id, n: Math.round(amount), shield: u.shield, name })
  }
  function stun(u, name) {
    if (u.dead) return
    u.stun = 1
    say({ t: 'status', id: u.id, s: 'stun', on: true, name })
  }
  function burn(src, u, turns, name) {
    if (u.dead) return
    const power = stat(src, 'zhi') * 0.8
    u.burn = {
      turns: Math.max(turns, u.burn?.turns || 0),
      power: Math.max(power, u.burn?.power || 0),
      side: src.side,
    }
    say({ t: 'status', id: u.id, s: 'burn', on: true, name })
  }
  function ignite(u, turns, power, side) {
    if (u.dead) return
    u.burn = {
      turns: Math.max(turns, u.burn?.turns || 0),
      power: Math.max(power, u.burn?.power || 0),
      side,
    }
    say({ t: 'status', id: u.id, s: 'burn', on: true })
  }
  function taunt(u, turns, only) {
    u.taunt = turns
    u.tauntOnly = only || null
    say({ t: 'status', id: u.id, s: 'taunt', on: true })
  }
  function confuse(u, name) {
    if (u.dead) return
    u.confused = 1
    say({ t: 'status', id: u.id, s: 'confuse', on: true, name })
  }
  function charge(u, delta) {
    if (u.dead) return
    u.charge = delta === null ? 0 : Math.max(0, u.charge + delta)
    say({ t: 'charge', id: u.id, charge: u.charge, need: u.need })
  }
  function move(u, cell) {
    if (u.dead || at(u.side, cell)) return false
    u.cell = cell
    say({ t: 'move', id: u.id, cell })
    return true
  }
  function die(u, killer) {
    u.dead = true
    u.hp = 0
    u.burn = null
    say({ t: 'die', id: u.id })
    if (u.chief) {
      say({ t: 'note', side: u.side, text: (u.side ? '敌方' : '我方') + '主将阵亡，全军动摇' })
      for (const o of alive(u.side)) {
        o.mods.push({ stat: 'wu', pct: CHIEF_LOSS, turns: Infinity })
        o.mods.push({ stat: 'zhi', pct: CHIEF_LOSS, turns: Infinity })
      }
    }
    emit('death', u, killer)
    if (killer && !killer.dead) emit('kill', killer, u)
    for (const side of [0, 1]) if (!alive(side).length && over === null) over = 1 - side
  }
  // 一次伤害。kind：'wu' 按武力，'zhi' 按智力并受目标智力减免。flat 是不看属性的固定威力。
  // tag：'attack' 普攻、'skill' 绝技、'counter' 反击、'burn' 灼烧、'plan' 计策、'share' 分担。
  function hit(src, dst, { kind = 'wu', coef = 1, flat, tag = 'skill', name } = {}) {
    if (!dst || dst.dead || over !== null) return 0
    const h = { src, dst, kind, tag, name, mult: 1, taken: 1, nullify: false, round }
    const power = flat ?? stat(src, kind) * coef
    if (src) {
      if (beats[src.type] === dst.type) h.mult += COUNTER
      h.mult += sum(src, 'dealt')
    }
    h.taken += sum(dst, 'taken')
    if (tag !== 'share') emit('modify', h)
    if (h.nullify) {
      say({ t: 'miss', src: src?.id, dst: dst.id, name: h.why })
      emit('missed', h)
      return 0
    }
    const resist = kind === 'zhi' ? 100 / (100 + stat(dst, 'zhi')) : 1
    h.amount = Math.max(
      1,
      Math.round(power * Math.max(0.1, h.mult) * Math.max(0.1, h.taken) * resist),
    )
    if (tag !== 'share' && tag !== 'burn') emit('redirect', h)
    let left = h.amount
    if (dst.shield) {
      const soak = Math.min(dst.shield, left)
      dst.shield -= soak
      left -= soak
    }
    dst.hp -= left
    h.dealt = left
    if (dst.hp <= 0) {
      h.lethal = true
      emit('lethal', h)
    }
    if (dst.hp <= 0) dst.hp = 0
    say({
      t: 'hit',
      src: src?.id,
      dst: dst.id,
      n: h.amount,
      hp: dst.hp,
      shield: dst.shield,
      kind,
      tag,
      edge: !!src && beats[src.type] === dst.type,
    })
    if (dst.hp <= 0) die(dst, src)
    if (tag !== 'share' && tag !== 'burn') emit('afterHit', h)
    return h.amount
  }
  // 普攻。特性可以改写打谁（吕布打头和尾）。
  function strike(u) {
    const custom = fx.find((e) => e.owner === u && e.aim)
    const list = custom ? custom.aim(u) : [defaultAim(u)]
    u.attacks++
    for (const t of list.filter(Boolean)) swing(u, t)
    emit('afterStrike', u, list.filter(Boolean))
  }
  // 照普攻的算法打指定的人一下。阵法和羁绊的反击、溅射、追击都用它。
  function swing(u, t, scale = 1, tag = 'attack') {
    const kind = u.type === 'sage' ? 'zhi' : 'wu'
    return hit(u, t, { kind, coef: ATTACK[kind] * scale, tag })
  }
  function defaultAim(u) {
    if (u.type === 'cavalry') return pick.back(u)
    if (u.type === 'archer') return pick.weakest(u)
    return pick.front(u)
  }
  // 一次行动：眩晕就跳过；蓄力满了放绝技，否则普攻。
  function act(u, why) {
    if (u.dead || over !== null) return
    if (u.stun) {
      u.stun = 0
      say({ t: 'act', id: u.id, kind: 'stunned' })
      say({ t: 'status', id: u.id, s: 'stun', on: false })
      return
    }
    const wait = fx.find((e) => e.owner === u && e.idle?.(u))
    if (wait) {
      say({ t: 'act', id: u.id, kind: 'idle', name: wait.name })
      wait.idled?.(u)
      return
    }
    u.acts++
    const turn = fx.map((e) => e.hijack?.(u)).find(Boolean)
    if (u.confused || turn) {
      const victim = turn || lowest(adjacent(u), (o) => o.hp)
      if (u.confused) {
        u.confused = 0
        say({ t: 'status', id: u.id, s: 'confuse', on: false })
      }
      if (victim) {
        say({ t: 'act', id: u.id, kind: 'betray', why })
        swing(u, victim)
        endAct(u, false)
        return
      }
    }
    u.charge++
    if (u.charge >= u.need) {
      u.charge = 0
      const skill = generals[u.key].skill
      say({ t: 'act', id: u.id, kind: 'skill', name: skill.name, why })
      u.casting = true
      skill.use(api, u)
      u.casting = false
      u.casts = (u.casts || 0) + 1
      endAct(u, true)
    } else {
      say({ t: 'act', id: u.id, kind: 'attack', why })
      strike(u)
      endAct(u, false)
    }
  }
  function endAct(u, skilled) {
    u.mods = u.mods.filter((m) => !m.once)
    say({ t: 'charge', id: u.id, charge: u.charge, need: u.need })
    emit('afterAct', u, skilled)
  }

  const api = {
    units,
    alive,
    at,
    adjacent,
    stat,
    ratio,
    pick,
    shape,
    hit,
    swing,
    heal,
    guard,
    stun,
    burn,
    ignite,
    taunt,
    confuse,
    charge,
    move,
    mod,
    act,
    say,
    get round() {
      return round
    },
    armies,
    rowOf,
    colOf,
    add: (effect) => (fx.push(effect), effect),
  }

  // ── 开战前把所有效果挂上 ───────────────────────────────────────
  for (const side of [0, 1]) {
    const army = armies[side]
    const mine = units.filter((u) => u.side === side)
    const foe = armies[1 - side]
    // 对面有诸葛亮这样「看破」的人，我的计策晚一回合
    const delay = units.some((u) => u.side !== side && generals[u.key].seer) ? 1 : 0
    if (army.stratagem) {
      const s = stratagems[army.stratagem]
      fx.push({ ...s.make(api, side, 1 + delay, army), name: s.name, lasting: true })
      say({ t: 'plan', side, name: s.name, delay })
    }
    if (army.lord && generals[army.lord].lordSkill?.make)
      fx.push({ ...generals[army.lord].lordSkill.make(api, side), lasting: true })
    if (formed(army)) {
      const f = formations[army.formation]
      const members = f.cells.map((cell) => mine.find((u) => u.cell === cell))
      fx.push({ ...f.make(api, members, side), name: f.name, lasting: true })
      say({ t: 'formation', side, name: f.name, ids: members.map((u) => u.id) })
    }
    const syn = synergies(army, foe)
    for (const f in factions)
      if (syn.tiers[f]) {
        const members = mine.filter((u) => u.faction === f)
        fx.push({ ...factions[f].make(api, members, syn.tiers[f], side), lasting: true })
        say({ t: 'bond', side, name: factions[f].name + ' ' + (syn.tiers[f] === 2 ? 4 : 2) })
      }
    for (const id of syn.bonds) {
      const members = mine.filter((u) => bonds[id].who.includes(u.key))
      fx.push({ ...bonds[id].make(api, members, side), name: bonds[id].name, lasting: true })
      say({ t: 'bond', side, name: bonds[id].name, ids: members.map((u) => u.id) })
    }
    for (const u of mine) {
      const trait = generals[u.key].trait
      if (trait?.make) fx.push({ ...trait.make(api, u), owner: u, name: trait.name })
    }
  }
  const start = units.map((u) => ({
    id: u.id,
    side: u.side,
    key: u.key,
    star: u.star,
    cell: u.cell,
    max: u.max,
    hp: u.hp,
    charge: u.charge,
    need: u.need,
    chief: u.chief,
  }))
  emit('start')
  for (const u of units)
    if (u.need !== generals[u.key].skill.need)
      say({ t: 'charge', id: u.id, charge: u.charge, need: u.need })

  // ── 回合 ───────────────────────────────────────────────────────
  while (over === null && round < MAX_ROUNDS) {
    round++
    say({ t: 'round', n: round })
    emit('roundStart', round)
    if (over !== null) break
    // 速度高的先动；一样快，前排先动；还一样，我方先动。
    let queue = units
      .filter((u) => !u.dead)
      .sort(
        (a, b) =>
          stat(b, 'spd') - stat(a, 'spd') ||
          rowOf(a.cell) - rowOf(b.cell) ||
          a.side - b.side ||
          colOf(a.cell) - colOf(b.cell),
      )
    for (const e of fx) if (e.order) queue = e.order(queue, round) || queue
    for (const u of queue) {
      if (over !== null) break
      act(u)
    }
    if (over !== null) break
    // 回合结束：灼烧，回复，状态减一回合
    for (const u of units.filter((x) => !x.dead && x.burn)) {
      // 先结算的灼烧可能触发桃园结义，追加行动会击败排在后面的人。
      if (u.dead || !u.burn) continue
      const b = u.burn
      const boost = fx.reduce((m, e) => m * (e.burnBoost?.(u, b) || 1), 1)
      hit(null, u, { kind: 'zhi', flat: b.power * boost, tag: 'burn' })
      if (u.dead) emit('burned', u, b)
      else if (--b.turns <= 0) {
        u.burn = null
        say({ t: 'status', id: u.id, s: 'burn', on: false })
      }
      if (over !== null) break
    }
    if (over !== null) break
    emit('roundEnd', round)
    for (const u of units) {
      if (u.dead) continue
      u.mods = u.mods.filter((m) => --m.turns > 0)
      if (u.taunt && --u.taunt <= 0) say({ t: 'status', id: u.id, s: 'taunt', on: false })
      if (u.hidden && --u.hidden <= 0) say({ t: 'status', id: u.id, s: 'hidden', on: false })
    }
  }
  // 八回合打不完：剩余兵力比例高的赢，一样多算守方赢。
  const remain = (side) =>
    alive(side).reduce((s, u) => s + u.hp, 0) /
    units.filter((u) => u.side === side).reduce((s, u) => s + u.max, 0)
  if (over === null) over = remain(0) > remain(1) ? 0 : 1
  say({ t: 'end', winner: over, round })
  // end：每个人打完还剩多少兵，和 start 一一对应
  const end = units.map((u) => ({ id: u.id, side: u.side, key: u.key, hp: u.dead ? 0 : u.hp }))
  return { winner: over, rounds: round, log, start, end, left: [remain(0), remain(1)] }
}
