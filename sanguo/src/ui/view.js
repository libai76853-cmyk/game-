// 拼界面用的小零件：令牌、九宫格、武将说明。只产出 HTML 字符串，不存状态。
import { generals, typeNames, factionNames, aimText } from '../data/generals.js'
import { bonds } from '../data/bonds.js'
import { statsOf } from '../engine/battle.js'

export const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  )
export const stars = (n) => '★'.repeat(n)
export const grade = (cost) => '一二三四'[cost - 1] + '品'
export const kind = (type) => (type === 'sage' ? '谋士' : typeNames[type] + '兵')
const attrs = (o) =>
  (o.act ? ` data-act="${o.act}" data-arg="${o.arg ?? ''}"` : '') + (o.k ? ` data-k="${o.k}"` : '')

// 一块令牌。u.known === false 是没看清的敌人，只知道那里站着人。
export function tok(u, o = {}) {
  if (u.known === false)
    return `<button class="tok unknown${o.sel ? ' sel' : ''}"${attrs(o)} aria-label="没看清的敌人"><span class="nm">？</span><span class="st">没看清</span></button>`
  const g = generals[u.key]
  const cls = `tok f-${g.faction}${o.chief ? ' chief' : ''}${o.sel ? ' sel' : ''}${o.cls ? ' ' + o.cls : ''}`
  return `<button class="${cls}"${attrs(o)} aria-label="${g.name}，${kind(g.type)}，${u.star} 星${o.chief ? '，主将' : ''}"><span class="nm${g.name.length > 3 ? ' long' : ''}">${g.name}</span><span class="ty">${typeNames[g.type]}</span><span class="st">${stars(u.star)}</span>${o.chief ? '<span class="flag">帅</span>' : ''}${o.extra || ''}</button>`
}

// 九宫格。敌方的后排画在最上面，我方的后排画在最下面，两边的前排在中间相对。
export function board(side, units, o = {}) {
  const rows = side === 'foe' ? [2, 1, 0] : [0, 1, 2]
  const names = ['前', '中', '后']
  let html = `<div class="board ${side}${o.cls ? ' ' + o.cls : ''}">`
  for (const r of rows) {
    html += `<span class="row-tag">${names[r]}</span>`
    for (const c of [0, 1, 2]) {
      const cell = r * 3 + c
      const u = units.find((x) => x.cell === cell)
      html += `<div class="cell ${o.cellCls?.(cell) || ''}" data-cell="${cell}">${u ? o.tok(u) : o.empty?.(cell) || ''}</div>`
    }
  }
  return html + '</div>'
}
// 两个棋盘中间的一行字：三路的名字，和棋盘的三列对齐。
export const lanes = () =>
  '<div class="lanes" aria-hidden="true"><span></span><span>左路</span><span>中路</span><span>右路</span></div>'

// 三行以内说清一张卡：是谁、普攻打谁、绝技干什么。给底栏用。
export function brief(key, star = 1) {
  const g = generals[key]
  return `<div class="brief f-${g.faction}">
    <p class="brief-head"><b class="nm">${g.name}</b><span class="st">${stars(star)}</span><span class="meta">${factionNames[g.faction]} · ${kind(g.type)}${g.lord ? ' · 主公' : ' · ' + grade(g.cost)}</span></p>
    <p class="brief-line"><i>普攻</i>${aimText[g.type]}</p>
    <p class="brief-line"><i>绝技</i>${g.skill.text}</p>
  </div>`
}

// 一张卡的完整说明。给「详情」用。
export function info(key, star = 1) {
  const g = generals[key]
  const s = statsOf(key, star)
  const mine = Object.values(bonds).filter((b) => b.who.includes(key))
  return `<div class="info f-${g.faction}">
    <div class="info-head"><span class="nm">${g.name}</span><span class="st">${stars(star)}</span><span class="meta">${factionNames[g.faction]} · ${kind(g.type)}${g.lord ? ' · 主公' : ' · ' + grade(g.cost)}</span></div>
    <dl class="stats"><div><dt>兵力</dt><dd>${s.max}</dd></div><div><dt>武力</dt><dd>${s.wu}</dd></div><div><dt>智力</dt><dd>${s.zhi}</dd></div><div><dt>速度</dt><dd>${s.spd}</dd></div></dl>
    <p class="rule"><b>普攻</b>${aimText[g.type]}</p>
    <p class="rule"><b>绝技 · ${g.skill.name}</b><i>每 ${g.skill.need} 次行动放一次</i>${g.skill.text}</p>
    ${g.trait ? `<p class="rule"><b>特性 · ${g.trait.name}</b>${g.trait.text}</p>` : ''}
    ${g.lordSkill ? `<p class="rule"><b>主公技 · ${g.lordSkill.name}</b>${g.lordSkill.text}</p>` : ''}
    ${mine.map((b) => `<p class="rule dim"><b>羁绊 · ${b.name}</b>${b.text}</p>`).join('')}
  </div>`
}

// 阵法的形状：一个小九宫格，要站人的格子涂上色。排法和我方棋盘一样，前排在上。
export function shape(cells) {
  let html = '<span class="shape-mini" aria-hidden="true">'
  for (let i = 0; i < 9; i++) html += `<i${cells.includes(i) ? ' class="on"' : ''}></i>`
  return html + '</span>'
}
