import { generals, factionNames, pool, lords } from '../data/generals.js'
import { campaigns, drills } from '../expeditions.js'
import { card, stars } from './view.js'
import { campaignOf } from '../run.js'

const order = ['liubei', 'caocao', 'sunquan']
export const register = [...lords, ...pool]
const dynasties = {
  liubei: ['仁德', '回合末救援伤兵'],
  caocao: ['号令', '最快武将抢先手'],
  sunquan: ['制衡', '免费换牌，遣散全退'],
}
const difficulty = { dong: '挑战', guandu: '进阶', chibi: '入门' }
export function remember(record, run) {
  if (!run || run.drill) return false
  let changed = false
  for (const { key, star } of run.roster) {
    if (!register.includes(key) || (record.album[key] || 0) >= star) continue
    record.album[key] = star
    changed = true
  }
  return changed
}
const keyOf = (chapter, lord) => chapter + '-' + lord
const cleared = (r, chapter, lord) =>
  chapter === 'drill' ? r.drills[lord] : r.flags[keyOf(chapter, lord)]
export function award(record, run) {
  if (run.phase !== 'won') return
  const chapter = run.drill ? 'drill' : run.campaign || 'dong'
  const key = keyOf(chapter, run.lord)
  if (run.drill) record.drills[run.lord] = true
  else record.flags[key] = true
  if (run.adoptions === 0) {
    record.personal ??= {}
    record.personal[key] = true
  }
}
export function seal(personal, earned = true) {
  const name = personal ? '亲征' : '通关'
  return `<span class="medal ${personal ? 'personal' : ''} ${earned ? 'earned' : ''}" aria-label="${name}${earned ? '已点亮' : '未点亮'}">${name}</span>`
}
export function hall(ui, run, r) {
  const mode = ui.mode,
    story = campaigns[ui.story]
  const num = Object.keys(r.album).length
  const tabs = [
    ['world', '逐鹿'],
    ['story', '征战'],
    ['drill', '演武'],
    ['album', '将册'],
  ]
  const top = `<header class="sky">
    <div class="horizon"></div><div class="ash"></div>
    <div class="hall-top"><span>汉末 · 群雄纪</span><button data-act="help" aria-label="怎么玩">玩法 <strong>?</strong></button></div>
    <h1>九州列阵<em>三国</em></h1>
    <div class="verse">烽烟起　群雄逐鹿</div></header>
    <nav class="nav">${tabs.map(([id, name]) => `<button data-act="mode" data-arg="${id}" aria-pressed="${id === mode}">${name}${id === 'album' ? `<small> ${num}/${register.length}</small>` : ''}</button>`).join('')}</nav>`
  const resume = run
    ? `<div class="continue">
 <button data-act="resume"><b>继续征战</b><span>${campaignOf(run).name}　${generals[run.lord].name} · 第 ${run.battle + 1} 战</span> ›</button>
 <button class="drop" data-act="drop">${ui.confirm ? '确认放弃' : '放弃'}</button></div>`
    : ''
  const campaign = `<div class="volumes">${Object.entries(campaigns)
    .map(
      ([id, s]) =>
        `<button data-act="story" data-arg="${id}" aria-pressed="${id === ui.story}"><small>${s.year} 年</small><b>${s.name}</b></button>`,
    )
    .join('')}</div>
 <div class="synopsis"><span>${difficulty[ui.story]}</span>　${story.summary}</div>`
  const choices = order
    .map((key) => {
      const g = generals[key],
        d = drills[key]
      const drill = mode === 'drill'
      const act = drill ? 'drill' : 'lord'
      const chapter = drill ? 'drill' : ui.story
      const finished = cleared(r, chapter, key)
      const personal = r.personal?.[keyOf(chapter, key)]
      return `<div class="lord f-${g.faction}" data-act="${act}" data-arg="${key}">
    ${card({ key, star: 1 }, { act, arg: key, k: act + '-' + key, chief: true })}
    <b>${drill ? d.title : factionNames[g.faction] + ' · ' + dynasties[key][0]}</b>
    <p>${drill ? d.hint : dynasties[key][1]}</p>
    ${finished ? `<div class="obtained">${seal(false)}${personal ? seal(true) : ''}</div>` : key === 'liubei' && !drill && !r.runs ? '<em class="badge new">初战推荐</em>' : ''}
  </div>`
    })
    .join('')
  let content
  if (mode === 'album') content = album(ui, r)
  else if (mode === 'world')
    content = ui.lobby?.() || '' // 沙盘那一页由 ui/world.js 画，main.js 递进来
  else if (mode === 'drill')
    content = `<h2 class="ribbon">三军演武</h2><p class="synopsis">固定五人，换位破阵。不采纳建议获胜另得亲征印。</p><div class="lords">${choices}</div><p class="hint">演武独立进行，保留征战存档。</p>`
  else
    content = `${resume}${campaign}<h2 class="ribbon">点将出征</h2><div class="lords">${choices}</div><p class="hint">点选主公开启九战　·　战前布阵，自动交锋</p>`
  return `<div class="hall ${mode}">${top}<div class="hall-body">${content}</div></div>`
}
function album(ui, r) {
  const list = register.filter((k) => !ui.group || generals[k].faction === ui.group)
  const total = Object.keys(r.flags).length + Object.keys(r.drills).length
  const self = Object.keys(r.personal || {}).length
  const tabs = `<div class="book-tabs">
  <button data-act="book" data-arg="heroes" aria-pressed="${!ui.honors}">武将图鉴</button>
  <button data-act="book" data-arg="honors" aria-pressed="${!!ui.honors}">征战印记 <small>${total}/12</small></button>
  </div>`
  if (ui.honors) {
    const rows = [...Object.keys(campaigns), 'drill']
      .map(
        (id) => `<tr><th scope="row">${campaigns[id]?.name || '三军演武'}</th>
      ${order.map((l) => `<td><div>${seal(false, !!cleared(r, id, l))}${seal(true, !!r.personal?.[keyOf(id, l)])}</div></td>`).join('')}</tr>`,
      )
      .join('')
    return (
      tabs +
      `<div class="seal-counter">${seal(false)} <b>${total}/12</b>${seal(true)} <b>${self}/12</b></div>
      <table class="honors"><thead><tr><th>战役</th>${order.map((l) => `<th scope="col">${generals[l].name}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      <p class="seal-rule">每场战役按主公记印，演武按势力记印。<br>获胜点亮通关印，全程没采纳军师换位，另得亲征印。查看建议和快速成阵不影响资格。已得印记不会消失。</p>`
    )
  }
  return (
    tabs +
    `
 <p class="synopsis">征战中获得武将后点亮，本机记录最高星级。点牌看绝技。</p>
 <div class="filters">${Object.entries({ '': '全', ...factionNames })
   .map(
     ([id, name]) =>
       `<button data-act="group" data-arg="${id}" aria-pressed="${ui.group === id}">${name}</button>`,
   )
   .join('')}</div>
 <div class="album-grid">${list.map((k) => `<div class="${r.album[k] ? 'found' : 'missing'}">${card({ key: k, star: r.album[k] || 1 }, { act: 'peek', arg: k + ':' + (r.album[k] || 1), k: 'album-' + k })}<small>${r.album[k] ? stars(r.album[k]) : '未收录'}</small></div>`).join('')}</div>`
  )
}
