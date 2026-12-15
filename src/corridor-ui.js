import { skillRules } from './combat.js'
import { prophecies, withProphecy, corridorProgress, roomCount, weeklyLimit } from './corridor.js'
import { icon } from './icons.js'

const symbols = ['sun', 'dash', 'gem', 'ring', 'sword', 'shield']
const labels = {
  frost: '霜印时长',
  dash: '突袭冷却',
  shatter: '碎冰倍率',
  star: '星陨冷却',
  finisher: '第四段伤害',
  dodge: '闪避冷却',
}
const amount = (key, value) =>
  +value.toFixed(2) + (['shatter', 'finisher'].includes(key) ? ' 倍' : ' 秒')
export function roomTrack(cleared, current) {
  return Array.from(
    { length: roomCount },
    (_, i) => `<i class="${i < cleared ? 'lit' : i + 1 === current ? 'current' : ''}"></i>`,
  ).join('')
}

export function corridorIntro(p, btn) {
  const { runs, best } = corridorProgress(p)
  const left = weeklyLimit - runs
  return `<div class="oracle-intro">
    <div class="vault"><b>十二间 · 三位守门人</b><small>本周最佳　${best} / 12 间　　剩余 ${left} 次</small><div class="track">${roomTrack(best)}</div></div>
    <p>每两间选择预言。普通房 30 秒，第 4、8、12 间首领战 40 秒。每间回满生命和神能。</p>
    <p>属性统一，装备与伙伴加成暂停。试玩只记成绩，不消耗神佑，不发奖励。</p>
    <p class="cost">开始扣 1 次。退出或断线即结束，保留成绩。每周一北京时间 05:00 重置。</p>
    <div class="bottom">${btn('journey', '返回秘境')}${left > 0 ? btn('beginCorridor', '手动挑战') + btn('beginCorridor', '自动出战', 1) : '<b>本周次数已用完</b>'}</div></div>`
}

export function prophecyChoices(t) {
  const before = skillRules(t.mods)
  const cards = t.offers
    .map((i) => {
      const card = prophecies[i],
        after = skillRules(withProphecy(t.mods, i))
      const line = (k) => labels[k] + '　' + +before[k].toFixed(2) + ' → ' + amount(k, after[k])
      return `<button class="oracle-card path${Math.floor(i / 2)}" data-go="prophecy" data-i="${i}">
      <span>${icon(symbols[i])}</span><strong>${card.name}</strong>
      <small>↑ ${line(card.bonus)}</small><small>↓ ${line(card.cost)}</small>
      <em>选择此预言　›</em></button>`
    })
    .join('')
  return `<div class="oracle-caption">通过第 ${t.cleared} 间　·　计时暂停　·　三选一</div>
    <div class="oracle-cards">${cards}</div>
    <div class="oracle-tail"><small>本局已选　${historyText(t)}</small><button data-go="retreat">离开回廊</button></div>`
}
function historyText(t) {
  return t.picks.map((id) => prophecies[id].name).join(' · ') || '暂无'
}
export function prophecySummary(t) {
  const now = skillRules(t.mods)
  return `<div class="oracle-caption">${historyText(t)}</div>
    <div class="oracle-stats">${Object.keys(labels)
      .map((k) => `<div>${labels[k]}<b>${amount(k, now[k])}</b></div>`)
      .join('')}</div>
    <p>预言效果仅限本局。战斗中打开此页不会暂停计时。</p>`
}
export function corridorResult(t, p, btn) {
  const { score, record, reason } = t.result
  const { best, runs } = corridorProgress(p)
  return `<div class="oracle-intro">
    <div class="vault"><b>${reason} · 通过 ${score} / 12 间</b><small>${record ? '刷新纪录　' : ''}本周最佳 ${best} 间　·　剩余 ${weeklyLimit - runs} 次</small><div class="track">${roomTrack(score)}</div></div>
    <p>本局预言　${historyText(t)}</p><p>本轮试玩只记成绩，预言效果已结束。</p>
    <div class="bottom">${btn('travel', '返回圣坛')}${btn('journey', '选择秘境')}${runs < weeklyLimit ? btn('corridor', '再次挑战') : ''}</div></div>`
}
