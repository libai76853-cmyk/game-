// 主线章节和新手七日。目标全部读角色身上已有的数据，不需要战斗和服务器配合。
// 章节的门槛是照着探针里轻度玩家的进度定的，所以它同时是一张路线图。
import { mint, reserve, sets, slots, setCounts, strength, itemName } from './equipment.js'
import { petLevel, pets } from './companions.js'
import { grant, describe, mythPages } from './economy.js'

const tierWorn = (p) => Math.max(-1, ...p.outfit.map((item) => item?.tier ?? -1))
const least = (p) => Math.min(...slots.map((_, i) => p.gear[i] || 0))
const most = (p) => Math.max(...slots.map((_, i) => p.gear[i] || 0))
const friends = (p) => pets.filter((_, i) => petLevel(p, i)).length
const fine = (p) =>
  p.outfit.reduce((n, item) => n + (item?.a || []).filter((g, at) => at % 2 && g >= 90).length, 0)
const level = ['角色等级', (p) => p.level]
const summit = ['陨星王座层数', (p) => p.summit]
const goal = ([text, of], need) => ({ text, of, need })

// sigil 是奖励的套装印记刻在哪个部位，套装由玩家领取时选。六章发完六个部位，
// 认准一套的人三周凑齐六件，而且换装不丢。mythic 是一件神话装备，补在最弱的部位上。
export const chapters = [
  {
    name: '启程',
    goals: [
      goal(level, 10),
      goal(summit, 5),
      goal(['任一部位强化', most], 5),
      goal(['穿上稀有以上的装备', (p) => +(tierWorn(p) >= 1)], 1),
    ],
    reward: { gems: 50 },
    sigil: 0,
  },
  {
    name: '结伴',
    goals: [
      goal(level, 18),
      goal(['霜牙幼狼等级', (p) => petLevel(p, 0)], 5),
      goal(['洗炼次数', (p) => p.rerolls], 1),
      goal(['通关熔火要塞', (p) => p.wins[2]], 1),
    ],
    reward: { gems: 50, stone: 5 },
  },
  {
    name: '远行',
    goals: [
      goal(level, 25),
      goal(summit, 30),
      goal(['全身强化', least], 15),
      goal(['翡翠林海最高星数', (p) => p.stars[1]], 2),
    ],
    reward: { gems: 50 },
    sigil: 1,
  },
  {
    name: '展翼',
    goals: [
      goal(level, 30),
      goal(summit, 50),
      goal(['翅膀等级', (p) => p.wing], 10),
      goal(['结识的宠物', friends], 2),
    ],
    reward: { gems: 50 },
    sigil: 2,
  },
  {
    name: '试炼',
    goals: [
      goal(level, 40),
      goal(summit, 75),
      goal(['全身强化', least], 30),
      goal(['熔火要塞最高星数', (p) => p.stars[2]], 3),
    ],
    reward: { gems: 50 },
    sigil: 3,
  },
  {
    name: '共鸣',
    goals: [
      goal(level, 50),
      goal(summit, 100),
      goal(['洗炼次数', (p) => p.rerolls], 10),
      goal(['坐骑等级', (p) => p.mount], 20),
    ],
    reward: { gems: 50 },
    sigil: 4,
  },
  {
    name: '神话',
    goals: [
      goal(level, 60),
      goal(summit, 125),
      goal(['穿上神话装备', (p) => +(tierWorn(p) >= 4)], 1),
      goal(['坐骑等级', (p) => p.mount], 30),
    ],
    reward: { gems: 50 },
    sigil: 5,
  },
  {
    name: '群星',
    goals: [
      goal(level, 70),
      goal(summit, 150),
      goal(['结识的宠物', friends], 5),
      goal(['全身强化', least], 55),
    ],
    reward: { gems: 50, stone: 20 },
  },
  {
    name: '长夜',
    goals: [
      goal(level, 85),
      goal(summit, 200),
      goal(['翅膀等级', (p) => p.wing], 55),
      goal(['成色 90 以上的词条', fine], 8),
    ],
    reward: { gems: 50 },
    mythic: true,
  },
  {
    name: '神谕',
    goals: [
      goal(level, 100),
      goal(summit, 250),
      goal(['全身强化', least], 90),
      goal(['结识的宠物', friends], 6),
    ],
    reward: { gems: 50 },
    mythic: true,
  },
]
export const chapterDone = (p, n = p.chapter) =>
  !!chapters[n] && chapters[n].goals.every((g) => g.of(p) >= g.need)

// 神话装备发在哪个部位：身上最弱的那件（空着的部位优先）。
export const weakest = (p) =>
  p.outfit.reduce((at, item, i) => (strength(item) < strength(p.outfit[at]) ? i : at), 0)
const full = '背包已满，先分解或解锁几件装备'

// i = 选哪一套（0–3），只有发印记的章节用得到。
export function claimChapter(p, set, random) {
  const c = chapters[p.chapter]
  if (!c) return '主线已全部完成'
  if (!chapterDone(p)) return '本章目标尚未完成'
  let extra = ''
  if (c.sigil !== undefined) {
    if (!sets[set]) return
    p.sigil[c.sigil] = set
    extra = slots[c.sigil] + '铭刻' + sets[set].name + '印记（' + setCounts(p)[set] + ' / 6）'
  }
  if (c.mythic) {
    // 领取时才生成，装备等级按这一刻的角色等级和王座层数算。
    if (!reserve(p)) return full
    const item = mint(p, weakest(p), 4, p.level + (p.summit >> 1), random)
    p.bag.push(item)
    extra = '神话 · ' + itemName(item)
  }
  p.chapter++
  const got = [describe(grant(p, { ...c.reward })), extra].filter(Boolean).join('　')
  return '第 ' + p.chapter + ' 章「' + c.name + '」完成 · ' + got
}

// 神谕回廊的自选装备：玩家选部位和套装，当场生成一件，等级按这一刻的角色等级和王座层数算。
// 传说件消耗一次待选；神话件消耗 4 张预言残页。i = 部位 × 套装数 + 套装。
// 发下去就上锁，免得被一键分解吃掉。它可以穿，也可以拿去铭刻。
export function pickBoonGear(p, i, mythic, random) {
  const slot = Math.floor(i / sets.length),
    set = i % sets.length
  if (!slots[slot]) return
  if (mythic ? p.boon.pages < mythPages : !p.boon.sets)
    return mythic ? '预言残页不足 ' + mythPages + ' 张' : '没有待选的套装件'
  if (!reserve(p)) return full
  const item = mint(p, slot, mythic ? 4 : 3, p.level + (p.summit >> 1), random)
  item.set = set
  item.lock = true
  p.bag.push(item)
  if (mythic) p.boon.pages -= mythPages
  else p.boon.sets--
  return '神谕之选 · ' + (mythic ? '神话' : '传说') + ' · ' + itemName(item) + '　Lv.' + item.level
}

// 新手七日：累计登录到第几天，就能领到第几份。不要求连续，也不会过期。
export const gifts = [
  { gems: 50 },
  { stone: 5 },
  { soul: 20 },
  { crest: 20 },
  { plume: 20 },
  { stone: 10 },
  { gems: 150 },
]
export const giftReady = (p) => p.gifts < Math.min(gifts.length, p.days)
export function claimGift(p) {
  if (p.gifts >= gifts.length) return '七日礼已全部领取'
  if (!giftReady(p)) return '明天再来领下一份'
  const r = grant(p, { ...gifts[p.gifts] })
  p.gifts++
  return '七日礼第 ' + p.gifts + ' 天 · ' + describe(r)
}

export function ensureStory(p) {
  p.chapter ??= 0
  p.rerolls ??= 0
  p.gifts ??= 0
  return p
}
