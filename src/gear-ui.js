import { icon } from './icons.js'
import { stats, cost, rewards, forgePlan } from './progression.js'
import { slots, capacity, qualities, strength, itemName, equipmentPlan } from './equipment.js'

const num = (n) => n.toLocaleString('en-US')
const emblems = ['sword', 'shield', 'ring']
const attributes = ['攻击', '生命', '暴击']

export function lootLabel(item) {
  const q = qualities[item.tier]
  return `<span class="loot-label" style="--rarity:${q.color}">${icon(emblems[item.slot])}${q.label} · ${itemName(item)}　Lv.${item.level}</span>`
}

export function claimButton(p, btn) {
  const r = rewards(p)
  return `<div class="take"><span>${r.count ? '可领取 ' + r.count + ' 份悬赏与契约奖励' : '暂无可领取的奖励'}</span>${btn('claimAll', '一键领取', 0, !r.count)}</div>`
}

export function armory(p, wallet, btn, bulkOnly) {
  const s = stats(p)
  const worn = equipmentPlan(p)
  const batch = forgePlan(p)
  const ready = rewards(p).count
  const possible = !!(ready || batch.count || worn.upgrades)
  const action = (key, label, hint, disabled) =>
    `<button data-go="${key}" ${disabled ? 'disabled' : ''}>${label}<small>${hint}</small></button>`
  const buttons = `<div class="bulk">
    ${action('equipAll', '一键穿戴', worn.upgrades ? worn.upgrades + ' 件更强' : '已是最优', !worn.upgrades)}
    ${action('forgeAll', '一键强化', batch.count ? '可升 ' + batch.count + ' 级' : p.gear.every((g) => g === 20) ? '已满级' : '缺少材料', !batch.count)}
    ${action('salvageAll', '一键分解', worn.ore ? '锻晶 +' + worn.ore : '无多余装备', !worn.ore)}
    ${action('grow', '一键养成', '领取 · 穿戴 · 强化', !possible)}
  </div>`
  const rows = slots
    .map((name, i) => {
      const item = p.outfit[i],
        q = qualities[item?.tier]
      const rank = p.gear[i],
        full = rank >= 20,
        price = cost(rank)
      const gear = p.gear.slice()
      gear[i]++
      const power = stats({ ...p, gear }).power - s.power
      const detail = item ? q.label + ' Lv.' + item.level : '初始'
      return `<div class="row equipped" style="--rarity:${q?.color || '#cfdaee'}">
      <span class="insignia">${icon(emblems[i])}</span>
      <div><strong>${item ? itemName(item) : name} +${rank} <em>${detail} · ${attributes[i]}</em></strong>
      <small>${full ? '已达上限' : num(price.gold) + ' 金币 · ' + price.ore + ' 锻晶　战力 +' + power}</small></div>
      ${bulkOnly ? '' : btn('forgeItem', full ? '满级' : '强化', i, full || p.gold < price.gold || p.ore < price.ore)}
    </div>`
    })
    .join('')
  const bag = p.bag
    .slice()
    .sort((a, b) => strength(b) - strength(a))
    .map((item) => {
      const better = worn.outfit[item.slot] === item
      const q = qualities[item.tier]
      const diff = strength(item) - strength(p.outfit[item.slot])
      return `<div class="relic" style="--rarity:${q.color}">
      <span class="insignia">${icon(emblems[item.slot])}</span>
      <div>${itemName(item)}<small>${q.label} Lv.${item.level}</small></div>
      <em class="${better ? 'upgrade' : ''}">${better ? '↑ ' + diff : '备用'}</em>
    </div>`
    })
    .join('')
  return (
    wallet +
    `<div class="stats">战力 ${num(s.power)}　攻击 ${s.atk}　生命 ${s.max}　暴击 ${(s.crit * 100).toFixed(1)}%</div>` +
    buttons +
    `<div class="budget">${batch.count ? '强化共需 ' + num(batch.gold) + ' 金币 · ' + batch.ore + ' 锻晶' : '优先强化等级最低的部位'}　换装保留强化</div>` +
    rows +
    `<div class="pack-title"><strong>装备背包　${p.bag.length} / ${capacity}</strong><span>↑ 同部位评分提升</span></div>
    ${bag ? '<div class="inventory">' + bag + '</div>' : '<p class="empty">首次击败普通敌人可得圣剑，领主必掉稀有或更高品质装备。</p>'}
    <p>一键养成会领取奖励、穿戴最强装备，再用金币和锻晶强化。分解仅回收备用装备，背包满时自动分解评分最低的备用装备。</p>`
  )
}
