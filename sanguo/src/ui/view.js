// 拼界面用的小零件：牌、九宫格、武将说明。只产出 HTML 字符串，不存状态。
// 这个游戏里看得见的东西都是牌：武将是牌，阵法和计策是牌，没看清的敌人是一张扣着的牌。
import { generals, typeNames, factionNames, aimText } from '../data/generals.js'
import { bonds } from '../data/bonds.js'
import { formations } from '../data/formations.js'
import { stratagems } from '../data/stratagems.js'
import { portrait } from './portraits.js'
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
  (o.act ? ` data-act="${o.act}" data-arg="${o.arg ?? ''}"` : '') +
  (o.k ? ` data-k="${o.k}"` : '') +
  (o.fid ? ` data-fid="${o.fid}"` : '')
const classes = (...list) => list.filter(Boolean).join(' ')
// 竖着写的字：一个字一格往下叠。不用竖排版式，那个版式下毛笔字体的个别字会跑位（比如「惇」）。
const down = (text) => [...text].map((c) => `<i>${c}</i>`).join('')

// 四个兵种的纹样，印在牌面上当底纹。整页只放一份，牌里用 <use> 引。
export const sprite = `<svg class="sprite" width="0" height="0" aria-hidden="true"><defs>
  <symbol id="em-spear" viewBox="0 0 48 48"><path d="M8 44 30 16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M27 17 42 3 34 23Z" fill="currentColor"/><path d="M27 20c-6 1-9 5-9 10 3-3 7-5 11-6Z" fill="currentColor"/></symbol>
  <symbol id="em-cavalry" viewBox="0 0 48 48"><path fill="currentColor" fill-rule="evenodd" d="M13 45C12 34 15 26 18 20c1-5 3-9 6-11l1-6 4 5c5 2 9 7 12 14l3 6c0 3-2 5-5 4l-5-3c-3 1-5 2-6 4 0 5 3 8 5 12ZM31 14.6a1.5 1.5 0 1 0 .1 0Z"/></symbol>
  <symbol id="em-archer" viewBox="0 0 48 48"><path d="M16 4C39 12 39 36 16 44" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M16 4V44" stroke="currentColor" stroke-width="1.2"/><path d="M4 24H40" stroke="currentColor" stroke-width="2.2"/><path d="M45 24 35 18.5V29.5Z" fill="currentColor"/><path d="M4 24l5-4M4 24l5 4" fill="none" stroke="currentColor" stroke-width="1.8"/></symbol>
  <symbol id="em-sage" viewBox="0 0 48 48"><g fill="currentColor"><ellipse cx="24" cy="21" rx="4.4" ry="11" transform="rotate(-50 24 40)"/><ellipse cx="24" cy="21" rx="4.4" ry="11" transform="rotate(-25 24 40)"/><ellipse cx="24" cy="21" rx="4.4" ry="11"/><ellipse cx="24" cy="21" rx="4.4" ry="11" transform="rotate(25 24 40)"/><ellipse cx="24" cy="21" rx="4.4" ry="11" transform="rotate(50 24 40)"/></g><path d="M24 34V47" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></symbol>
</defs></svg>`
const emblem = (type) =>
  `<svg class="c-em" viewBox="0 0 48 48" aria-hidden="true"><use href="#em-${type}"/></svg>`

// 一张武将牌。大小由外面的 --cw（牌宽）定，牌里的东西都跟着缩放。
// 牌脊（左边那一条）是阵营色，上面写兵种，下面是星；牌框的颜色是品级。
// u.known === false 是扣着的牌：没看清的敌人，只知道那里有一张。
// o：{ act, arg, k, fid, sel, chief, cost, note, noteDim, cls, extra }
export function card(u, o = {}) {
  if (u.known === false)
    return `<button class="${classes('card back', o.sel && 'sel', o.cls)}"${attrs(o)} aria-label="扣着的牌：没看清的敌人"><span class="c-q">？</span></button>`
  const g = generals[u.key]
  const star = u.star || 1
  const cls = classes(
    'card',
    'f-' + g.faction,
    'g-' + (g.lord ? 'lord' : g.cost || 1),
    o.chief && 'chief',
    o.sel && 'sel',
    o.cls,
  )
  const label = `${g.name}，${kind(g.type)}，${star} 星${o.chief ? '，主将' : ''}${o.cost ? `，${g.cost} 军粮` : ''}${o.note ? '，' + o.note : ''}`
  return `<button class="${cls}"${attrs(o)} aria-label="${label}">${portrait(u.key)}<span class="foil"></span>${emblem(g.type)}<span class="c-idx"><b class="c-ty">${typeNames[g.type]}</b><span class="c-st">${down(stars(star))}</span></span><span class="c-nm n${Math.min(g.name.length, 4)}">${down(g.name)}</span>${
    o.cost ? `<span class="c-cost">${g.cost}</span>` : ''
  }${o.chief ? '<span class="c-flag">帅</span>' : ''}${
    o.note ? `<span class="c-note${o.noteDim ? ' dim' : ''}">${o.note}</span>` : ''
  }${o.extra || ''}</button>`
}

// 不是武将的牌：阵法、计策、军粮、探马。it：{ type, key, n }，和战利品里的写法一样。
const itemKinds = { formation: '阵法', stratagem: '计策', grain: '军粮', scout: '探马' }
const itemMarks = { formation: '阵', stratagem: '计', grain: '粮', scout: '探' }
export const itemName = (it) =>
  it.type === 'general'
    ? generals[it.key].name
    : it.type === 'formation'
      ? formations[it.key].name + '阵'
      : it.type === 'stratagem'
        ? stratagems[it.key].name
        : `${itemKinds[it.type]} +${it.n}`
export function itemCard(it, o = {}) {
  if (it.type === 'general') return card({ key: it.key, star: 1 }, o)
  const name = itemName(it)
  const art =
    it.type === 'formation'
      ? shape(formations[it.key].cells)
      : `<span class="c-glyph">${it.type === 'stratagem' ? name[0] : itemMarks[it.type]}</span>`
  return `<button class="${classes('card item k-' + it.type, o.sel && 'sel', o.on && 'on', o.cls)}"${attrs(o)} aria-label="${itemKinds[it.type]}：${name}${o.on ? '，正在用' : ''}"><span class="c-kind">${itemMarks[it.type]}</span><span class="c-art">${art}</span><span class="c-title n${Math.min(name.length, 5)}">${name}</span>${
    o.on ? '<span class="c-flag">用</span>' : ''
  }${o.note ? `<span class="c-note">${o.note}</span>` : ''}</button>`
}

// 九宫格。敌方的后排画在最上面，我方的后排画在最下面，两边的前排在中间相对。
export function board(side, units, o = {}) {
  const rows = side === 'foe' ? [2, 1, 0] : [0, 1, 2]
  const names = ['前', '中', '后']
  let html = `<div class="board ${side}${o.cls ? ' ' + o.cls : ''}"${o.deal ? ` data-deal="${o.deal}"` : ''}>`
  for (const r of rows) {
    html += `<span class="row-tag">${names[r]}</span>`
    for (const c of [0, 1, 2]) {
      const cell = r * 3 + c
      const u = units.find((x) => x.cell === cell)
      html += `<div class="cell ${o.cellCls?.(cell) || ''}" data-cell="${cell}">${u ? o.card(u) : o.empty?.(cell) || ''}</div>`
    }
  }
  return html + '</div>'
}
// 两个阵中间的一行字：三路的名字，和九宫格的三列对齐。
export const lanes = () =>
  '<div class="lanes" aria-hidden="true"><span></span><span>左路</span><span>中路</span><span>右路</span></div>'

// 三行以内说清一张牌：是谁、普攻打谁、绝技干什么。给底栏用。
export function brief(key, star = 1) {
  const g = generals[key]
  return `<div class="brief f-${g.faction}">
    <p class="brief-head"><b class="nm">${g.name}</b><span class="st">${stars(star)}</span><span class="meta">${factionNames[g.faction]} · ${kind(g.type)}${g.lord ? ' · 主公' : ' · ' + grade(g.cost)}</span></p>
    <p class="brief-line"><i>普攻</i>${aimText[g.type]}</p>
    <p class="brief-line"><i>绝技</i>${g.skill.text}</p>
  </div>`
}

// 一张牌的完整说明：左边是放大的牌，右边是四个数，下面是每一条规则。给「详情」用。
export function info(key, star = 1) {
  const g = generals[key]
  const s = statsOf(key, star)
  const mine = Object.values(bonds).filter((b) => b.who.includes(key))
  return `<div class="info f-${g.faction}">
    <div class="info-top">
      <div class="info-card">${card({ key, star }, { chief: !!g.lord })}</div>
      <div class="info-side">
        <div class="info-head"><span class="nm">${g.name}</span><span class="meta">${factionNames[g.faction]} · ${kind(g.type)}${g.lord ? ' · 主公' : ' · ' + grade(g.cost)}</span></div>
        <dl class="stats"><div><dt>兵力</dt><dd>${s.max}</dd></div><div><dt>武力</dt><dd>${s.wu}</dd></div><div><dt>智力</dt><dd>${s.zhi}</dd></div><div><dt>速度</dt><dd>${s.spd}</dd></div></dl>
      </div>
    </div>
    <p class="rule"><b>普攻</b>${aimText[g.type]}</p>
    <p class="rule"><b>绝技 · ${g.skill.name}</b><i>每 ${g.skill.need} 次行动放一次</i>${g.skill.text}</p>
    ${g.trait ? `<p class="rule"><b>特性 · ${g.trait.name}</b>${g.trait.text}</p>` : ''}
    ${g.lordSkill ? `<p class="rule"><b>主公技 · ${g.lordSkill.name}</b>${g.lordSkill.text}</p>` : ''}
    ${mine.map((b) => `<p class="rule dim"><b>羁绊 · ${b.name}</b>${b.text}</p>`).join('')}
  </div>`
}

// 阵法的形状：一个小九宫格，要站人的格子涂上色。排法和我方的阵一样，前排在上。
export function shape(cells) {
  let html = '<span class="shape-mini" aria-hidden="true">'
  for (let i = 0; i < 9; i++) html += `<i${cells.includes(i) ? ' class="on"' : ''}></i>`
  return html + '</span>'
}
