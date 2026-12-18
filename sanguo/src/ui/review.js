// 战后点评：把一场仗的记录读一遍，用大白话说出「谁打得最好、谁先倒下、被谁打的」。
// 只读引擎给的记录，不算规则，不碰 DOM。
import { generals, typeNames } from '../data/generals.js'

// 从记录里数出来的事实。side 0 是我方。
export function tally(result) {
  const who = new Map(result.start.map((u) => [u.id, u]))
  const dealt = new Map()
  const last = new Map() // 每个人挨的最后一下
  const fallen = []
  for (const e of result.log) {
    if (e.t === 'hit') {
      if (e.src != null) dealt.set(e.src, (dealt.get(e.src) || 0) + e.n)
      last.set(e.dst, e)
    } else if (e.t === 'die') {
      const hit = last.get(e.id)
      fallen.push({ unit: who.get(e.id), by: hit?.src != null ? who.get(hit.src) : null })
    }
  }
  let best = null
  for (const [id, n] of dealt) {
    const u = who.get(id)
    if (u.side === 0 && (!best || n > best.n)) best = { unit: u, n }
  }
  const down = fallen.filter((f) => f.unit.side === 0)
  return {
    win: result.winner === 0,
    best,
    down,
    foeLeft: result.start.filter((u) => u.side === 1).length - (fallen.length - down.length),
    lordDown: down.some((f) => f.unit.chief),
  }
}

const name = (u) => generals[u.key].name
const b = (s) => `<b>${s}</b>`

// 给玩家看的两三句话，最要紧的在前。ctx：{ fielded, command, grain }，开战时上了几个人、能上几个、现在有多少军粮。
export function debrief(result, ctx = {}) {
  const t = tally(result)
  if (t.win) {
    const out = []
    if (t.best) out.push(`头功是${b(name(t.best.unit))}，一共打出 ${t.best.n} 伤害。`)
    out.push(
      t.down.length ? `折了${t.down.map((f) => name(f.unit)).join('、')}。` : '一个人都没折。',
    )
    return out
  }
  const out = []
  const first = t.down[0]
  if (ctx.drill) {
    // 演武中牌组和星级固定。把首位阵亡者真正受击的来源讲清楚，只给可执行的调位建议。
    if (!first) return ['打满八回合后剩余兵力比例落后。试试把输出更高的武将换到敌人薄弱的一路。']
    const me = name(first.unit)
    const opening = result.log.find(
      (e) => e.t === 'hit' && e.dst === first.unit.id && e.src != null,
    )
    const source = result.start.find((u) => u.id === opening?.src)
    const report = source
      ? `${b(me)}最先倒下，最早击中他的是${name(source)}。`
      : `${b(me)}最先倒下。`
    const type = source && generals[source.key].type
    const tip = {
      cavalry: '骑兵绕后。把耐打的武将放在这一路最后一格，替他挡住冲锋。',
      archer: '弓兵会追打兵力最少的人。把骑兵调到对方弓手那一路，争取先打掉弓手。',
      spear: '枪兵先打前排。试着把耐打的武将调到这一路最前面。',
      sage: '谋士普攻打前排。把智力高的武将调到这一路前面，减少伤害。',
    }
    if (
      type === 'archer' &&
      !result.start.some((u) => !u.side && generals[u.key].type === 'cavalry')
    )
      return [report, '弓手会追打残兵。把火力集中到对方弓手那一路，尽快打掉弓手。']
    return [report, tip[type] || '把脆弱的武将分散到不同排，避免一起受到火攻。']
  }
  if (first) {
    const me = name(first.unit)
    if (!first.by) out.push(`最先倒下的是${b(me)}，是被计策或者火烧掉的。`)
    else {
      const type = generals[first.by.key].type
      const why = {
        cavalry: `骑兵专打一路里最后面的人：让耐打的站最后，或者把${me}挪到没有骑兵的一路。`,
        archer: `弓兵专挑兵力最少的打：给${me}升星，或者上个骑兵去打对面的弓兵。`,
        spear: `${me}站在那一路最前面，所以先挨打：换个兵力厚的枪兵顶在前面。`,
        sage: `${me}站在那一路最前面，所以先挨打：换个兵力厚的枪兵顶在前面。`,
      }[type]
      out.push(`最先倒下的是${b(me)}，被${name(first.by)}（${typeNames[type]}）打掉的。${why}`)
    }
  }
  // 再补一句最该改的：人没上满，其次主公倒了，再其次军粮没花
  if (ctx.command > ctx.fielded)
    out.push(`这一仗能上 ${ctx.command} 人，你只上了 ${ctx.fielded} 人。`)
  else if (t.lordDown) out.push('主公倒下以后全军少三成武力、智力：别让主公站在最先挨打的地方。')
  else if (ctx.grain >= 3) out.push(`军粮还有 ${ctx.grain}：再招人，或者换一批找能升星的。`)
  return out
}
