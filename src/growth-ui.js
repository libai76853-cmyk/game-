// 养成面板：主线、装备、伙伴、日常、契约、商店、特权。
// main.js 只需要三件事：panel(key) 先查 pages；点击时把 actions 里的名字原样发给服务端；
// 结算界面显示 result.text。其余都在这里，样式也在这里（见文件末尾）。
import { icon } from './icons.js'
import { armory, slotPage, claimButton, tierText, emblems } from './gear-ui.js'
import { stats, rewards, forgePlan, mission, blessLeft } from './progression.js'
import { slots, sets, qualities, setCounts, setAt, equipmentPlan } from './equipment.js'
import { chapters, chapterDone, weakest, gifts, giftReady } from './story.js'
import {
  pets,
  mounts,
  wings,
  unlockLevel,
  petLevel,
  petGate,
  petCap,
  activePet,
  petCost,
  mountCost,
  wingCost,
  wingCap,
  tierOf,
  nurturePlan,
  cap,
} from './companions.js'
import {
  offers,
  stock,
  quests,
  activity,
  chests,
  chestReward,
  chestReady,
  describe,
  perks,
  perkText,
  vipSteps,
  passTier,
  passTiers,
  passStep,
  passReward,
  seasonDays,
  sweepReward,
  weeklies,
  weeklyDone,
  weekChests,
  weekChestReady,
  weekPick,
  weekPicks,
  corridorTiers,
  corridorBest,
  corridorPaid,
  boonPick,
  boonNames,
  mythPages,
} from './economy.js'

const num = (n) => n.toLocaleString('en-US')
const pct = (n) => (n * 100).toFixed(1) + '%'
const clock = (seconds) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
const bar = (part, whole) =>
  `<span class="meter"><i style="width:${Math.min(100, (part / whole) * 100)}%"></i></span>`
const line = (key, name, info, action = '') =>
  `<div class="row">${icon(key)}<div><strong>${name}</strong><small>${info}</small></div>${action}</div>`
const mats = (p) =>
  `<div class="mats">洗炼石 ${num(p.bank.stone)}　灵魄 ${num(p.bank.soul)}　驭印 ${num(p.bank.crest)}　光羽 ${num(p.bank.plume)}</div>`

const tabNames = [
  ['story', '主线'],
  ['forge', '装备'],
  ['allies', '伙伴'],
  ['quest', '日常'],
  ['pass', '契约'],
  ['shop', '商店'],
  ['vip', '特权'],
]
function tabs(current, p) {
  const r = rewards(p)
  const dots = {
    forge: equipmentPlan(p).upgrades + forgePlan(p).count,
    allies: nurturePlan(p).count,
    story: chapterDone(p),
    quest:
      r.claims -
      p.claims +
      (r.boxes ? 1 : 0) +
      giftReady(p) +
      weekChestReady(p, 0) +
      weekChestReady(p, 1) +
      oracleOwed(p) +
      p.boon.mats,
    pass: r.free - p.free + r.paid - p.paid,
  }
  return (
    '<nav class="tabs">' +
    tabNames
      .map(
        ([key, name]) =>
          `<button data-go="${key}" class="${key === current ? 'on' : ''}">${name}${dots[key] ? '<i></i>' : ''}</button>`,
      )
      .join('') +
    '</nav>'
  )
}

function allies(p, { btn, locked }) {
  const s = stats(p)
  const plan = nurturePlan(p)
  const on = activePet(p)
  const head =
    mats(p) +
    `<div class="take"><span>${plan.count ? '材料够培养 ' + plan.count + ' 次' : '培养材料不足'}　战力 ${num(s.power)}</span>${btn('nurture', '一键培养', 0, !plan.count)}</div>`
  let petRows
  if (p.level < unlockLevel.pet)
    petRows = `<p class="empty">角色 ${unlockLevel.pet} 级结识第一只宠物。</p>`
  else
    petRows = pets
      .map((pet, i) => {
        const lv = petLevel(p, i)
        if (!lv)
          return line('boss', pet.name, '专长：' + pet.text + '　' + petGate(i), '<em>未结识</em>')
        const price = petCost(lv)
        const talent = Object.values(pet.bonus(lv))
          .map((v) => pct(v))
          .join(' / ')
        const full = lv >= petCap(p)
        const feed = btn(
          'petFeed',
          full ? '已到上限' : '喂养',
          i,
          locked || full || p.bank.soul < price.soul || p.gold < price.gold,
        )
        const pick = i === on ? '<em class="live">出战中</em>' : btn('petPick', '出战', i, locked)
        return line(
          'boss',
          pet.name + '　Lv.' + lv,
          `出战专长：${pet.text} +${talent}　图鉴：攻击 +${0.5 * lv} 生命 +${6 * lv}<br>${full ? '宠物等级不能超过角色等级' : '下一级：灵魄 ' + price.soul + ' · 金币 ' + num(price.gold)}`,
          `<div class="stack">${pick}${feed}</div>`,
        )
      })
      .join('')
  const steed = (kind, name, names, lv, top, price, own, gain, hint) => {
    if (p.level < unlockLevel[kind])
      return `<p class="empty">角色 ${unlockLevel[kind]} 级开放${name}。</p>`
    const tier = tierOf(lv)
    const title = lv
      ? names[tier - 1] + '　' + tier + ' 阶 ' + (lv - 10 * (tier - 1)) + ' 星'
      : '尚未培养'
    const full = lv >= top
    return line(
      kind === 'mount' ? 'dash' : 'up',
      title,
      `${gain}<br>${full ? hint : '下一星：' + own[0] + ' ' + price + '（现有 ' + num(own[1]) + '）'}`,
      btn(kind + 'Feed', full ? '已到上限' : '培养', 0, locked || full || own[1] < price),
    )
  }
  return (
    head +
    `<h3>宠物</h3>` +
    petRows +
    `<h3>坐骑</h3>` +
    steed(
      'mount',
      '坐骑',
      mounts,
      p.mount,
      cap,
      mountCost(p.mount).crest,
      ['驭印', p.bank.crest],
      `生命 +${pct(0.004 * p.mount)}、+${num(40 * p.mount)}　攻击 +${pct(0.001 * p.mount)}`,
      '已满级',
    ) +
    `<h3>翅膀</h3>` +
    steed(
      'wing',
      '翅膀',
      wings,
      p.wing,
      wingCap(p),
      wingCost(p.wing).plume,
      ['光羽', p.bank.plume],
      `暴击伤害 +${pct(0.005 * p.wing)}　攻击、生命 +${pct(0.0015 * p.wing)}`,
      p.wing >= cap ? '已满级' : '下一阶需要陨星王座再进 15 层（现在 ' + p.summit + ' 层）',
    ) +
    `<p>灵魄来自熔火要塞，驭印来自翡翠林海，光羽来自陨星王座的首通和每日扫荡。三种材料各归各用，一键培养只喂出战的宠物。</p>`
  )
}

const task = (name, have, need, tail = '') =>
  `<div class="task ${have >= need ? 'done' : ''}"><span>${name}</span><small>${need === 1 ? (have ? '已达成' : '未达成') : Math.min(have, need) + ' / ' + need}</small>${tail}</div>`

function story(p, { btn, locked }) {
  const n = p.chapter
  const c = chapters[n]
  const prize = (ch) =>
    describe(ch.reward) +
    (ch.sigil !== undefined ? '　自选' + slots[ch.sigil] + '套装印记' : '') +
    (ch.mythic ? '　神话装备一件' : '')
  const road = chapters
    .map(
      (ch, i) =>
        `<div class="task ${i < n ? 'done' : ''}"><span>第 ${i + 1} 章　${ch.name}</span><small>${prize(ch)}</small><b>${i < n ? '已完成' : i === n ? '进行中' : ''}</b></div>`,
    )
    .join('')
  if (!c)
    return (
      `<div class="bless"><strong>主线已全部完成</strong><small>十章都走完了。之后的目标在王座的层数、词条的成色和每个赛季的契约里。</small></div>` +
      `<h3>全部章节</h3><div class="tasks">${road}</div>`
    )
  const met = c.goals.filter((g) => g.of(p) >= g.need).length
  const done = met === c.goals.length
  const goals = c.goals.map((g) => task(g.text, g.of(p), g.need)).join('')
  let claim
  if (c.sigil === undefined)
    claim = `<div class="take"><span>本章奖励　${prize(c)}${c.mythic ? '（补在最弱的' + slots[weakest(p)] + '上）' : ''}</span>${btn('chapter', '领取', 0, locked || !done)}</div>`
  else {
    const counts = setCounts(p)
    const now = p.sigil[c.sigil]
    claim =
      `<h3>本章奖励　${describe(c.reward)}　再选一套，把它的印记刻在${slots[c.sigil]}上</h3>` +
      sets
        .map((set, id) =>
          line(
            emblems[c.sigil],
            set.name +
              '　已有 ' +
              counts[id] +
              ' / 6' +
              (now === id ? '　' + slots[c.sigil] + '现在就是这套' : ''),
            set.bonus.map((_, t) => 2 + 2 * t + ' 件 ' + tierText(set, t)).join('<br>'),
            btn('chapter', '选这套', id, locked || !done),
          ),
        )
        .join('')
  }
  return (
    `<div class="bless"><strong>第 ${n + 1} 章　${c.name}　${met} / ${c.goals.length}</strong>${bar(met, c.goals.length)}
      <small>${done ? '目标全部达成，可以领取了。' : '做完四个目标领取本章奖励。'}${c.sigil !== undefined ? '印记刻在部位上，以后换装备不会丢。' : c.mythic ? '神话装备在领取时按当时的等级和王座层数生成，早做完晚领不吃亏。' : ''}</small></div>` +
    `<div class="tasks">${goals}</div>` +
    claim +
    `<h3>全部章节</h3><div class="tasks">${road}</div>`
  )
}

const matNames = { soul: '灵魄', crest: '驭印', plume: '光羽' }
function weekly(p, btn) {
  const done = weeklyDone(p)
  const rows = weeklies.map((q) => task(q.name, q.of(p), q.goal)).join('')
  const box = (n) => {
    const { at, ...reward } = weekChests[n]
    const opened = (p.weekly.got >> n) & 1
    const ready = weekChestReady(p, n)
    const action = opened
      ? '<em>已领取</em>'
      : n
        ? `<div class="stack">${weekPicks.map((key, j) => btn('weekly', matNames[key], j + 1, !ready)).join('')}</div>`
        : btn('weekly', '领取', 0, !ready)
    return line(
      'gift',
      '周宝箱　完成 ' + at + ' 个任务',
      describe(reward) + (n ? '　再选一种伙伴材料 × ' + weekPick : ''),
      action,
    )
  }
  return (
    `<h3>周常任务　完成 ${done} / ${weeklies.length}</h3><div class="tasks">${rows}</div>` +
    box(0) +
    box(1)
  )
}

// 神谕回廊：成绩由战斗那边记在 p.weekly.corridor，这里只管按档发奖和让玩家挑。
const oracleOwed = (p) =>
  corridorTiers.filter((tier, n) => n >= corridorPaid(p) && corridorBest(p) >= tier.rooms).length
const boonText = ({ rooms, stone, ...boons }) =>
  [
    stone ? '洗炼石 × ' + stone : '',
    ...Object.keys(boons).map((k) => boonNames[k] + ' × ' + boons[k]),
  ]
    .filter(Boolean)
    .join('　')
function oracle(p, btn) {
  const best = corridorBest(p),
    paid = corridorPaid(p)
  const rows = corridorTiers
    .map(
      (tier, n) =>
        `<div class="task ${n < paid ? 'done' : ''}"><span>通过第 ${tier.rooms} 间</span><small>${boonText(tier)}</small><b>${n < paid ? '已发放' : best >= tier.rooms ? '待领取' : ''}</b></div>`,
    )
    .join('')
  const { mats: m, sets: g, pages: n } = p.boon
  return (
    `<h3>神谕回廊　本周最好成绩 ${best} / ${corridorTiers.at(-1).rooms} 间</h3><div class="tasks">${rows}</div>` +
    (oracleOwed(p)
      ? line('gift', '回廊奖励待领取', '本周已经打到的档位还没有发放', btn('oracleClaim', '领取'))
      : '') +
    (m
      ? line(
          'gift',
          '自选伙伴材料　' + m + ' 份',
          '每份 ' + boonPick + ' 个，三种里挑一种',
          `<div class="stack">${weekPicks.map((key, j) => btn('oracleMat', matNames[key], j)).join('')}</div>`,
        )
      : '') +
    (g
      ? line(
          'gift',
          '自选传说套装件　' + g + ' 件',
          '指定部位和套装，按挑选时的等级生成。可以直接穿，也可以铭刻到部位上',
          btn('oracleGear', '去挑选'),
        )
      : '') +
    (n
      ? line(
          'gem',
          '预言残页　' + n + ' / ' + mythPages,
          '每周通关十二间得一张，' + mythPages + ' 张换一件自选神话套装件',
          btn('oracleMythic', '去兑换', 0, n < mythPages),
        )
      : '') +
    `<p>每周三次，按最好的一次发奖，每档每周一次。待选的奖励不过期，想等升级以后再挑也可以。</p>`
  )
}
// 自选套装件：四套各一行，六个部位各一个按钮。
function oraclePick(p, mythic, btn) {
  const back = `<div class="bottom">${btn('quest', '返回日常')}</div>`
  const left = mythic ? Math.floor(p.boon.pages / mythPages) : p.boon.sets
  if (!left)
    return (
      `<p class="empty">${mythic ? '预言残页不足 ' + mythPages + ' 张。' : '没有待选的套装件。'}</p>` +
      back
    )
  const counts = setCounts(p)
  const level = p.level + (p.summit >> 1)
  const rows = sets
    .map(
      (set, id) =>
        `<h3>${set.name}套装　已有 ${counts[id]} / 6</h3>` +
        `<p class="idle">${set.bonus.map((_, t) => 2 + 2 * t + ' 件 ' + tierText(set, t)).join('<br>')}</p>` +
        `<div class="picks">${slots
          .map((name, slot) =>
            btn(
              mythic ? 'oracleMyth' : 'oracleSet',
              name + (setAt(p, slot) === id ? ' ✓' : ''),
              slot * sets.length + id,
            ),
          )
          .join('')}</div>`,
    )
    .join('')
  return (
    `<div class="bless"><strong>${mythic ? '神话' : '传说'}套装件　还能挑 ${left} 件</strong>
      <small>现在挑会生成 Lv.${level} 的装备（角色等级 + 王座层数的一半），带锁进背包。打 ✓ 的部位已经属于这一套。${mythic ? '每件消耗 ' + mythPages + ' 张预言残页，现有 ' + p.boon.pages + ' 张。' : ''}</small></div>` +
    rows +
    back
  )
}

function daily(p, { btn, locked }) {
  const perk = perks(p)
  const left = blessLeft(p)
  const total = perk.bless + p.daily.extra
  const dusk = Math.max(0, 7200 - p.daily.dusk)
  const m = mission(p)
  const points = activity(p)
  const list = quests
    .map((q) => {
      const have = Math.min(q.goal, q.of(p)),
        done = have >= q.goal
      const progress = q.goal === 600 ? clock(have) + ' / 10:00' : have + ' / ' + q.goal
      return `<div class="task ${done ? 'done' : ''}"><span>${q.name}</span><small>${progress}</small><b>+${q.pts}</b></div>`
    })
    .join('')
  const boxes = chests
    .map((box, i) => {
      const opened = (p.daily.chests >> i) & 1
      return `<button class="chest ${opened ? 'opened' : chestReady(p, i) ? 'ready' : ''}" data-go="chest" data-i="${i}" ${chestReady(p, i) ? '' : 'disabled'}><b>${box.at}</b><small>${opened ? '已领' : describe(chestReward(box)).replaceAll('　', '<br>')}</small></button>`
    })
    .join('')
  const swept = p.daily.sweeps >= perk.sweeps
  const runs = (mode) => Math.max(0, perk.runs - p.daily.runs[mode])
  return (
    `<div class="bless"><strong>今日神佑　${clock(left)} / ${clock(total)}</strong>${bar(left, total)}
      <small>${left ? '神佑期间战斗收益全额。' : dusk ? '神佑已用完，进入余晖：收益两成，还剩 ' + clock(dusk) + '。' : '今天的神佑和余晖都用完了，明早 5 点恢复。'}收益按战斗时间结算，和击杀数无关。</small></div>` +
    claimButton(p, btn) +
    (p.gifts < gifts.length
      ? line(
          'gift',
          '新手七日　第 ' + (p.gifts + 1) + ' 天',
          describe(gifts[p.gifts]) + '　累计登录 ' + p.days + ' 天，登录到第几天就能领第几份',
          btn('gift', giftReady(p) ? '领取' : '明日再来', 0, !giftReady(p)),
        )
      : '') +
    line(
      'sword',
      '圣坛悬赏　累计击败 ' + num(m.target) + ' 名敌人',
      num(p.kills) + ' / ' + num(m.target) + '　金币 × ' + num(m.gold) + '　星钻 × ' + m.gem,
      btn('claim', '领取', 0, locked || p.kills < m.target),
    ) +
    `<h3>每日任务　活跃度 ${points} / 100</h3><div class="tasks">${list}</div><div class="chests">${boxes}</div>` +
    weekly(p, btn) +
    oracle(p, btn) +
    `<h3>秘境与王座</h3>` +
    line(
      'boss',
      '王座扫荡　第 ' + p.summit + ' 层',
      p.summit ? describe(sweepReward(p)) : '先通过陨星王座第 1 层',
      btn('sweep', swept ? '明日再来' : '扫荡', 0, swept || !p.summit),
    ) +
    line(
      'sun',
      '今日秘境奖励次数',
      `翡翠林海 ${runs(1)} / ${perk.runs}（驭印）　熔火要塞 ${runs(2)} / ${perk.runs}（灵魄）<br>次数用完后仍可挑战，只记录成绩。王座每层都是首通奖励，不限次数。`,
      btn('journey', '前往'),
    ) +
    `<p>每天 05:00 重置，周常每周一 05:00 重置。没领的宝箱会在重置时自动入账，周宝箱没选的材料三种平分。</p>`
  )
}

function pass(p, { btn, locked, now }) {
  const tier = passTier(p)
  const day = Math.floor(((now || 0) + 3 * 3600) / 86400)
  const left = seasonDays - (day % seasonDays)
  const rewardText = (t, paid) => describe(passReward(t, paid))
  const track = (paid) => {
    const t = (paid ? p.paid : p.free) + 1
    const done = t > passTiers
    return line(
      paid ? 'crown' : 'coin',
      (paid ? '进阶' : '普通') + '奖励 · ' + (done ? '已完成' : '第 ' + t + ' 阶'),
      done ? '本赛季已全部领取' : rewardText(t, paid),
      paid && !p.premium
        ? btn('shop', '去解锁')
        : btn('passClaim', '领取', paid ? 1 : 0, locked || done || t > tier),
    )
  }
  const ahead = [1, 2, 3]
    .map((n) => tier + n)
    .filter((t) => t <= passTiers)
    .map(
      (t) =>
        `<div class="task"><span>第 ${t} 阶</span><small>${rewardText(t, false)}　｜　进阶 ${rewardText(t, true)}</small></div>`,
    )
    .join('')
  return (
    `<div class="bless"><strong>本赛季第 ${tier} / ${passTiers} 阶　契约点 ${p.act}</strong>${bar(p.act % passStep, passStep)}
      <small>每开一个活跃宝箱 +20 契约点，${passStep} 点一阶。赛季还剩 ${left} 天，结束时没领的奖励自动入账，进度清零。</small></div>` +
    claimButton(p, btn) +
    track(false) +
    track(true) +
    (ahead ? `<h3>接下来</h3><div class="tasks">${ahead}</div>` : '')
  )
}

function shop(p, { btn, locked }) {
  const rows = offers
    .map((o, i) => {
      const left = stock(p, i)
      const owned = i === 3 && p.premium
      const what = o.give ? describe(o.give(p)).replaceAll(' +', ' × ') : o.desc
      const limit = i === 3 ? '每赛季一次' : i === 8 ? '还可扩 ' + left + ' 次' : '今日剩余 ' + left
      return line(
        o.icon,
        o.name,
        (o.give ? o.desc + '：' + what : what) + '　' + limit,
        btn(
          'buy',
          owned ? '已拥有' : left > 0 ? o.cost + ' 星钻' : '售罄',
          i,
          locked || owned || left <= 0 || p.gems < o.cost,
        ),
      )
    })
    .join('')
  return (
    mats(p) +
    rows +
    `<p>星钻只来自游戏内：每日任务、悬赏、王座首通、契约。这里没有任何付费入口。每消费 1 星钻累计 1 点特权。</p>`
  )
}

function vip(p) {
  const perk = perks(p)
  const next = vipSteps[perk.level + 1]
  const rows = perkText
    .map(
      (text, v) =>
        `<div class="task ${v <= perk.level ? 'done' : ''}"><span>特权 ${v}</span><small>${v ? '累计 ' + num(vipSteps[v]) + ' 点　' : ''}${text}</small></div>`,
    )
    .join('')
  return (
    `<div class="bless"><strong>星辉特权 ${perk.level}　${num(p.vip)}${next ? ' / ' + num(next) : ''} 点</strong>${next ? bar(p.vip - vipSteps[perk.level], next - vipSteps[perk.level]) : ''}
      <small>每消费 1 星钻 +1 点，每天上线 +10 点。已累计登录 ${p.days} 天。</small></div>` +
    line(
      'sun',
      '当前特权',
      `每日神佑 ${perk.bless / 60} 分钟　离线收益上限 ${perk.away / 60} 小时<br>秘境奖励 ${perk.runs} 次　丰饶祝福限购 ${perk.blessBuys}　王座扫荡 ${perk.sweeps} 次`,
    ) +
    `<h3>各级特权（逐级累加）</h3><div class="tasks">${rows}</div>` +
    `<p>特权只买时间和次数，不直接给攻击或生命。</p>`
  )
}

const page = (key, title, body) => ({
  title,
  html: (p, ctx) => tabs(key, p) + body(p, ctx),
})
export const pages = {
  story: page('story', '主线', (p, c) => c.wallet + story(p, c)),
  forge: page('forge', '装备与锻造', (p, c) => armory(p, c.wallet + mats(p), c.btn, c.locked)),
  allies: page('allies', '宠物 · 坐骑 · 翅膀', (p, c) => c.wallet + allies(p, c)),
  quest: page('quest', '日常', (p, c) => c.wallet + daily(p, c)),
  pass: page('pass', '神谕契约', (p, c) => c.wallet + pass(p, c)),
  shop: page('shop', '星辉商店', (p, c) => c.wallet + shop(p, c)),
  vip: page('vip', '星辉特权', (p, c) => c.wallet + vip(p, c)),
}
slots.forEach((name, i) => {
  pages['gear' + i] = {
    title: name + ' · 词条与套装',
    html: (p, c) => c.wallet + mats(p) + slotPage(p, i, c.btn, c.locked),
  }
})
pages.oracleGear = {
  title: '神谕之选 · 传说套装件',
  html: (p, c) => c.wallet + oraclePick(p, false, c.btn),
}
pages.oracleMythic = {
  title: '神谕之选 · 神话套装件',
  html: (p, c) => c.wallet + oraclePick(p, true, c.btn),
}
const wide = Object.keys(pages)
  .map((key) => `#panel[data-page='${key}']`)
  .join(',')
const css = `
${wide}{width:min(640px,94vw)}
.tabs{display:grid;grid-template-columns:repeat(7,1fr);gap:.25em;margin:.7em 0 .2em}
.tabs button{position:relative;padding:.5em 0;border:1px solid #ddaf6c55;background:#0e182f;color:#c9d4e6;font-weight:600}
.tabs .on{background:linear-gradient(#ffeab7,#ce9657);color:#432912;border-color:#dcb87e}
.tabs i{position:absolute;top:.28em;right:.34em;width:.5em;height:.5em;border-radius:50%;background:#ff6b6b;box-shadow:0 0 .4em #ff6b6b}
.mats{text-align:center;font-size:.85em;color:#b9cbe6;margin:.5em 0 0}
.chips{display:flex;flex-wrap:wrap;gap:.35em;justify-content:center;margin:.2em 0 .5em}
.chip{font-size:.8em;padding:.22em .6em;border:1px solid #bddcff33;color:#9fb1cb;background:#050e2269}
.chip.on{color:#83ffbd;border-color:#83ffbd66}
.stack{display:flex;flex-direction:column;gap:.3em;flex-shrink:0}
.stack .small{padding:.36em .7em}
.picks{display:grid;grid-template-columns:repeat(6,1fr);gap:.3em;margin:.2em 0 .6em}
.picks .small{padding:.5em 0}
.row em{font-style:normal;font-size:.88em;color:#9fb1cb;flex-shrink:0}
.row em.live,.live{color:#83ffbd}
#content p.idle{color:#8f9db4}
#content p.live{color:#83ffbd}
.affix{color:#9ad8ff!important}
.relic{align-items:flex-start}
.relic>div{flex:1;min-width:0}
.relic-actions{display:flex;gap:.35em;margin-top:.35em}
.relic-actions button{font-size:.82em;padding:.2em .7em;border:1px solid #ddaf6c66;color:#ffe7b6;background:#132039}
.meter{display:block;height:.42em;margin:.35em 0;background:#050e22;border:1px solid #bddcff26}
.meter i{display:block;height:100%;background:linear-gradient(90deg,#7fd6ff,#ffdfa2)}
.bless{margin:.8em 0 .2em;padding:.7em .8em;border:1px solid #ffc17940;background:linear-gradient(90deg,#ffc4790d,transparent)}
.bless strong{color:#ffdfa2;font-weight:600}
.bless small{display:block;color:#b4c2d7;line-height:1.55}
.tasks{display:grid;gap:.3em}
.task{display:flex;align-items:baseline;gap:.7em;padding:.42em .6em;background:#050e2269;border:1px solid #bddcff1f}
.task span{color:#f8e3bd}
.task small{flex:1;color:#b4c2d7;line-height:1.5}
.task b{color:#9fb1cb;font-weight:500}
.task.done span,.task.done b{color:#83ffbd}
.chests{display:grid;grid-template-columns:repeat(5,1fr);gap:.35em;margin:.6em 0}
.chest{flex-direction:column;gap:.2em;padding:.5em .2em;border:1px solid #ddaf6c55;background:#0e182f;color:#c9d4e6}
.chest b{font-size:1.1em;color:#ffdfa2}
.chest small{font-size:.74em;line-height:1.4}
.chest.ready{background:linear-gradient(#ffeab7,#ce9657);color:#432912;border-color:#dcb87e}
.chest.ready b{color:#432912}
.chest.opened{opacity:.5}
`
if (typeof document !== 'undefined') {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
}
