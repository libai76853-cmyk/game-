// 装备界面：总览（六个部位 + 背包）和单个部位的详情（词条、洗炼、套装）。
// 面板随角色数据整页重绘，所以这里不保存任何界面状态，展开详情用单独的页面。
import { icon } from './icons.js'
import { stats, cost, rewards, forgePlan, forgeCap, rerollLevel } from './progression.js'
import {
  slots,
  slotStat,
  qualities,
  sets,
  itemName,
  equipmentPlan,
  room,
  affixesOf,
  affixText,
  setCounts,
  setAt,
  canInscribe,
  inscribeCost,
  rerollCost,
  resonance,
} from './equipment.js'

const num = (n) => n.toLocaleString('en-US')
const pct = (n) => (n * 100).toFixed(1) + '%'
export const emblems = ['sword', 'shield', 'ring', 'crown', 'dash', 'gem']
const affixLine = (item) =>
  Array.from({ length: affixesOf(item) }, (_, k) => affixText(item, k)).join(' · ')
const bonusNames = {
  atkPct: '攻击',
  hpPct: '生命',
  crit: '暴击率',
  mult: '暴击伤害',
  gold: '金币获取',
  xp: '经验获取',
  drop: '装备掉落',
}
const bonusText = (b) =>
  Object.entries(b)
    .map(([key, value]) => bonusNames[key] + ' +' + Math.round(value * 100) + '%')
    .join('、')
// 套装第 t 档（0、1、2 对应 2、4、6 件）写成一行字。六件那一档带上技能效果。
export const tierText = (set, t) =>
  bonusText(set.bonus[t]) + (t === 2 && set.skill ? '、' + set.skill.text : '')

export function lootLabel(item) {
  const q = qualities[item.tier]
  return `<span class="loot-label" style="--rarity:${q.color}">${icon(emblems[item.slot])}${q.label} · ${itemName(item)}　Lv.${item.level}</span>`
}

export function claimButton(p, btn) {
  const r = rewards(p)
  return `<div class="take"><span>${r.count ? '可领取 ' + r.count + ' 份悬赏、宝箱与契约奖励' : '暂无可领取的奖励'}</span>${btn('claimAll', '一键领取', 0, !r.count)}</div>`
}

function setSummary(p) {
  const lines = setCounts(p)
    .map((n, id) => {
      if (!n) return ''
      const live = sets[id].bonus
        .map((_, t) => tierText(sets[id], t))
        .filter((_, t) => n >= 2 + 2 * t)
      return `<span class="chip ${live.length ? 'on' : ''}">${sets[id].name} ${n}/6${live.length ? '　' + live.join('、') : ''}</span>`
    })
    .join('')
  const r = resonance(p)
  return `<div class="chips"><span class="chip ${r ? 'on' : ''}">强化共鸣 ${r} 阶${r ? '　攻击、生命 +' + 3 * r + '%' : ''}</span>${lines}</div>`
}

export function armory(p, wallet, btn, bulkOnly) {
  const s = stats(p)
  const worn = equipmentPlan(p)
  const batch = forgePlan(p)
  const top = forgeCap(p)
  const ready = rewards(p).count
  const possible = !!(ready || batch.count || worn.upgrades)
  const action = (key, label, hint, disabled) =>
    `<button data-go="${key}" ${disabled ? 'disabled' : ''}>${label}<small>${hint}</small></button>`
  const capped = slots.every((_, i) => p.gear[i] >= top)
  const buttons = `<div class="bulk">
    ${action('equipAll', '一键穿戴', worn.upgrades ? worn.upgrades + ' 件更强' : '已是最优', !worn.upgrades)}
    ${action('forgeAll', '一键强化', batch.count ? '可升 ' + batch.count + ' 级' : capped ? '已到上限' : '缺少材料', !batch.count)}
    ${action('salvageAll', '一键分解', worn.ore ? '锻晶 +' + worn.ore : '无多余装备', !worn.ore)}
    ${action('grow', '一键养成', '领取 · 穿戴 · 强化 · 培养', !possible)}
  </div>`
  const rows = slots
    .map((name, i) => {
      const item = p.outfit[i],
        q = qualities[item?.tier]
      const rank = p.gear[i] || 0,
        full = rank >= top,
        price = cost(rank)
      const gear = p.gear.slice()
      gear[i] = rank + 1
      const power = stats({ ...p, gear }).power - s.power
      const mark = p.sigil[i] === null ? '' : ' · ' + sets[p.sigil[i]].name + '印记'
      const detail = (item ? q.label + ' Lv.' + item.level : '未装备') + mark
      return `<div class="row equipped" style="--rarity:${q?.color || '#cfdaee'}">
      <span class="insignia">${icon(emblems[i])}</span>
      <div><strong>${item ? itemName(item) : name} +${rank} <em>${detail} · ${slotStat[i]}${item?.lock ? ' · 已锁' : ''}</em></strong>
      ${item && affixesOf(item) ? '<small class="affix">' + affixLine(item) + '</small>' : ''}
      <small>${full ? '强化已到上限 +' + top : num(price.gold) + ' 金币 · ' + price.ore + ' 锻晶　战力 +' + power}</small></div>
      <div class="stack">${bulkOnly ? '' : btn('forgeItem', full ? '上限' : '强化', i, full || p.gold < price.gold || p.ore < price.ore)}${btn('gear' + i, '词条')}</div>
    </div>`
    })
    .join('')
  const bag = p.bag
    .slice()
    .sort((a, b) => b.tier - a.tier || b.level - a.level)
    .map((item) => {
      const better = worn.outfit[item.slot] === item
      const q = qualities[item.tier]
      const tag = better ? '↑ 更强' : item.lock ? '已锁' : '备用'
      // 部位上还没有印记时可以直接铭刻。已经有别的印记时先去部位页，在那里确认覆盖。
      const carve = !canInscribe(p, item)
        ? ''
        : p.sigil[item.slot] === null
          ? `<button data-go="inscribe" data-i="${item.id}" ${p.bank.stone < inscribeCost ? 'disabled' : ''}>铭刻</button>`
          : `<button data-go="gear${item.slot}">改刻…</button>`
      const tools =
        item.id && !bulkOnly
          ? `<span class="relic-actions"><button data-go="wear" data-i="${item.id}">穿戴</button><button data-go="lock" data-i="${item.id}">${item.lock ? '解锁' : '上锁'}</button>${carve}</span>`
          : ''
      return `<div class="relic" style="--rarity:${q.color}">
      <span class="insignia">${icon(emblems[item.slot])}</span>
      <div>${itemName(item)}<small>${q.label} Lv.${item.level}${item.set === undefined ? '' : carve ? ' · 套装，可铭刻' : ' · 套装'}</small>
      ${affixesOf(item) ? '<small class="affix">' + affixLine(item) + '</small>' : ''}${tools}</div>
      <em class="${better ? 'upgrade' : ''}">${tag}</em>
    </div>`
    })
    .join('')
  return (
    wallet +
    `<div class="stats">战力 ${num(s.power)}　攻击 ${num(s.atk)}　生命 ${num(s.max)}　暴击 ${pct(s.crit)}　暴伤 ${Math.round(s.mult * 100)}%</div>` +
    buttons +
    `<div class="budget">${batch.count ? '强化共需 ' + num(batch.gold) + ' 金币 · ' + batch.ore + ' 锻晶' : '优先强化等级最低的部位'}　上限 +${top}（角色等级 + 10）</div>` +
    setSummary(p) +
    rows +
    `<div class="pack-title"><strong>装备背包　${p.bag.length} / ${room(p)}</strong><span>↑ 换上后总评分更高</span></div>
    ${bag ? '<div class="inventory">' + bag + '</div>' : '<p class="empty">第一次击败敌人可得圣剑。王座每层必掉史诗以上装备。</p>'}
    <p>强化和套装印记属于部位，换装不会丢；词条属于装备本身。背包里带套装的装备可以「铭刻」：消耗这件装备和 ${inscribeCost} 颗洗炼石，把它的套装刻在部位上。没有印记的部位按身上那件自带的套装算。手动穿戴或上锁的装备不会被一键替换，也不会被分解。</p>`
  )
}

// 单个部位：词条逐条洗炼，套装进度，上锁。
export function slotPage(p, i, btn, locked) {
  const item = p.outfit[i]
  const back = `<div class="bottom">${btn('forge', '返回装备')}</div>`
  if (!item)
    return `<p class="empty">${slots[i]}还没有装备。去蚀月圣坛或陨星王座碰碰运气。</p>` + back
  const q = qualities[item.tier]
  const price = rerollCost(item)
  const open = p.level >= rerollLevel
  const affordable = p.bank.stone >= price.stone && p.gold >= price.gold
  const lines = Array.from({ length: affixesOf(item) }, (_, k) => {
    const grade = item.a[2 * k + 1]
    return `<div class="row"><div><strong>${affixText(item, k)}</strong>
      <small>成色 ${grade} / 100<span class="meter"><i style="width:${grade}%"></i></span></small></div>
      ${btn('reroll', '洗炼', i * 4 + k, locked || !open || !affordable)}</div>`
  }).join('')
  let suit = `<h3>套装</h3><p class="idle">这个部位没有套装。穿上带套装的${slots[i]}，或者把背包里的一件铭刻上来。</p>`
  const set = setAt(p, i)
  if (set !== undefined) {
    const n = setCounts(p)[set]
    suit =
      `<h3>${sets[set].name}套装　${n} / 6</h3>` +
      `<p class="idle">${p.sigil[i] === null ? '来自身上这件装备，换装会丢。把同部位的套装装备铭刻上来，印记就留在部位上。' : '已铭刻在部位上，换装不丢。想换一套，拿另一套的' + slots[i] + '再铭刻一次。'}</p>` +
      sets[set].bonus
        .map(
          (_, t) =>
            `<p class="${n >= 2 + 2 * t ? 'live' : 'idle'}">${2 + 2 * t} 件：${tierText(sets[set], t)}</p>`,
        )
        .join('')
  }
  const counts = setCounts(p)
  const carve = p.bag
    .filter((spare) => spare.slot === i && canInscribe(p, spare))
    .map((spare) => {
      const old = p.sigil[i]
      const loss =
        old === null
          ? ''
          : '　' + sets[old].name + ' ' + counts[old] + ' → ' + (counts[old] - 1) + ' 件'
      const label = old === null ? '铭刻' : '覆盖' + sets[old].name + '印记'
      // 没有印记的部位如果正穿着同一套的装备，件数不会变。
      const gain = counts[spare.set] + (set === spare.set ? 0 : 1)
      return `<div class="row"><div><strong>${itemName(spare)}</strong>
      <small>${qualities[spare.tier].label} Lv.${spare.level}　铭刻后：${sets[spare.set].name} ${counts[spare.set]} → ${gain} 件${loss}</small></div>
      ${btn('inscribe', label, spare.id, locked || p.bank.stone < inscribeCost)}</div>`
    })
    .join('')
  if (carve)
    suit += `<h3>可以铭刻到${slots[i]}的装备</h3>${carve}<p>铭刻消耗这件装备和 ${inscribeCost} 颗洗炼石。</p>`
  return (
    `<div class="row equipped" style="--rarity:${q.color}">
      <span class="insignia">${icon(emblems[i])}</span>
      <div><strong>${itemName(item)} +${p.gear[i] || 0} <em>${q.label} Lv.${item.level} · ${slotStat[i]}</em></strong>
      <small>${item.lock ? '已上锁：一键穿戴不会替换它' : '未上锁：出现总评分更高的装备时会被一键穿戴替换'}</small></div>
      ${item.id ? btn('lock', item.lock ? '解锁' : '上锁', item.id, locked) : ''}
    </div>` +
    `<h3>词条</h3>` +
    (lines || '<p class="empty">这件装备没有词条。</p>') +
    `<p>${open ? '每次洗炼消耗 ' + price.stone + ' 洗炼石和 ' + num(price.gold) + ' 金币，只重掷选中的一条，成色 ' + (item.tier === 4 ? 80 : 50) + '–100。现有洗炼石 ' + p.bank.stone + '。' : '角色 ' + rerollLevel + ' 级开放洗炼。'}</p>` +
    suit +
    back
  )
}
