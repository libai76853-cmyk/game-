// 伙伴三条线。三条线故意不长成一个样子：
//   宠物 = 收集 + 出战选择（灵魄，来自熔火要塞）
//   坐骑 = 稳定的线性长线（驭印，来自翡翠林海）
//   翅膀 = 上限由陨星王座层数解锁（光羽，来自王座首通和扫荡）
// 这里只有规则和数值。模型、跟随、骑乘、翅膀外观由渲染侧读 look(p) 决定。
import { bundle, merge } from './equipment.js'

export const unlockLevel = { pet: 12, mount: 25, wing: 30 }
export const cap = 100

// gate 是解锁条件：level 角色等级，days 累计登录天数，wins 熔火要塞通关次数，summit 王座层数。
export const pets = [
  {
    name: '霜牙幼狼',
    gate: { level: 12 },
    text: '攻击',
    bonus: (lv) => ({ atkPct: 0.04 + 0.0026 * lv }),
  },
  {
    name: '星羽夜枭',
    gate: { days: 3 },
    text: '经验获取',
    bonus: (lv) => ({ xp: 0.03 + 0.0012 * lv }),
  },
  {
    name: '熔核魔像',
    gate: { wins: 10 },
    text: '生命',
    bonus: (lv) => ({ hpPct: 0.05 + 0.0035 * lv }),
  },
  {
    name: '蚀月灵狐',
    gate: { summit: 40 },
    text: '暴击伤害',
    bonus: (lv) => ({ mult: 0.06 + 0.005 * lv }),
  },
  {
    name: '聚宝锦鲤',
    gate: { days: 7 },
    text: '金币获取',
    bonus: (lv) => ({ gold: 0.05 + 0.0025 * lv }),
  },
  {
    name: '陨星幼龙',
    gate: { summit: 100 },
    text: '攻击与暴击率',
    bonus: (lv) => ({ atkPct: 0.03 + 0.002 * lv, crit: 0.0005 * lv }),
  },
]
const gateText = {
  level: (n) => '角色达到 ' + n + ' 级',
  days: (n) => '累计登录 ' + n + ' 天',
  wins: (n) => '熔火要塞通关 ' + n + ' 次',
  summit: (n) => '陨星王座通过第 ' + n + ' 层',
}
export const petGate = (i) => Object.entries(pets[i].gate).map(([k, n]) => gateText[k](n))[0]
export const mounts = [
  '灰鬃驹',
  '霜蹄鹿',
  '夜行豹',
  '星角羚',
  '蚀月狼王',
  '熔鳞蜥',
  '云翼狮鹫',
  '曜日麒麟',
  '永夜梦魇',
  '神谕天马',
]
export const wings = [
  '薄暮之羽',
  '霜晶之翼',
  '流萤之翼',
  '星辉之翼',
  '蚀月之翼',
  '炽焰之翼',
  '天穹之翼',
  '曜日圣翼',
  '永夜神翼',
  '神谕六翼',
]

export function ensureCompanions(p) {
  p.pets ??= pets.map(() => 0)
  p.pet ??= 0
  p.mount ??= 0
  p.wing ??= 0
  p.wins ??= [0, 0, 0, 0]
  return p
}
const meets = (p, gate) =>
  p.level >= unlockLevel.pet &&
  (gate.level || 0) <= p.level &&
  (gate.days || 0) <= (p.days || 0) &&
  (gate.wins || 0) <= (p.wins?.[2] || 0) &&
  (gate.summit || 0) <= (p.summit || 0)
// 达成条件的宠物直接算 1 级，不需要「领取」这一步，也就不需要改存档。
export const petLevel = (p, i) => (meets(p, pets[i].gate) ? Math.max(1, p.pets?.[i] || 0) : 0)
export const activePet = (p) => (petLevel(p, p.pet || 0) ? p.pet || 0 : -1)
export const tierOf = (lv) => Math.ceil(lv / 10)
// 翅膀每一阶需要王座多过 15 层：0–14 层最高 10 级，135 层以上放开到 100 级。
export const wingCap = (p) => Math.min(cap, 10 * (1 + Math.floor((p.summit || 0) / 15)))
export const petCap = (p) => Math.min(cap, p.level)

export const petCost = (lv) => ({ soul: 3 + Math.floor(lv / 4), gold: 80 * lv })
export const mountCost = (lv) => ({ crest: 6 + lv })
export const wingCost = (lv) => ({ plume: 6 + lv })

export function companionBonus(p) {
  const b = bundle()
  // 图鉴：拥有的每只宠物都给一点基础属性，出战的那只再给它的专长。
  for (let i = 0; i < pets.length; i++) {
    const lv = petLevel(p, i)
    b.atk += 0.5 * lv
    b.hp += 6 * lv
  }
  const on = activePet(p)
  if (on >= 0) merge(b, pets[on].bonus(petLevel(p, on)))
  const mount = p.level >= unlockLevel.mount ? p.mount || 0 : 0
  b.hp += 40 * mount
  b.hpPct += 0.004 * mount
  b.atkPct += 0.001 * mount
  const wing = p.level >= unlockLevel.wing ? p.wing || 0 : 0
  b.mult += 0.005 * wing
  b.atkPct += 0.0015 * wing
  b.hpPct += 0.0015 * wing
  return b
}
// 给渲染侧：出战宠物编号（没有为 -1）、坐骑阶数、翅膀阶数（0 表示还没有）。
export const look = (p) => ({
  pet: activePet(p),
  mount: p.level >= unlockLevel.mount ? tierOf(p.mount || 0) : 0,
  wing: p.level >= unlockLevel.wing ? tierOf(p.wing || 0) : 0,
})

function pay(p, price) {
  for (const key in price) if ((key === 'gold' ? p.gold : p.bank[key]) < price[key]) return false
  for (const key in price) {
    if (key === 'gold') p.gold -= price[key]
    else p.bank[key] -= price[key]
  }
  p.daily.feeds++
  return true
}
export function feedPet(p, i) {
  const lv = petLevel(p, i)
  if (!lv) return '尚未结识 · ' + petGate(i)
  if (lv >= petCap(p)) return lv >= cap ? '已满级' : '宠物等级不能超过角色等级'
  if (!pay(p, petCost(lv))) return '灵魄或金币不足'
  p.pets[i] = lv + 1
  return pets[i].name + ' 升至 ' + (lv + 1) + ' 级'
}
export function pickPet(p, i) {
  if (!petLevel(p, i)) return '尚未结识 · ' + petGate(i)
  p.pet = i
  return pets[i].name + ' 出战'
}
export function feedMount(p) {
  if (p.level < unlockLevel.mount) return '角色 ' + unlockLevel.mount + ' 级开放坐骑'
  if (p.mount >= cap) return '已满级'
  if (!pay(p, mountCost(p.mount))) return '驭印不足'
  p.mount++
  return mounts[tierOf(p.mount) - 1] + ' · ' + p.mount + ' 级'
}
export function feedWing(p) {
  if (p.level < unlockLevel.wing) return '角色 ' + unlockLevel.wing + ' 级开放翅膀'
  if (p.wing >= cap) return '已满级'
  if (p.wing >= wingCap(p)) return '下一阶需要陨星王座再进 15 层'
  if (!pay(p, wingCost(p.wing))) return '光羽不足'
  p.wing++
  return wings[tierOf(p.wing) - 1] + ' · ' + p.wing + ' 级'
}
// 一键培养：材料各归各的线，不存在取舍，所以可以放心全自动。宠物只喂出战的那只。
export function nurturePlan(p) {
  const bank = { ...p.bank }
  let gold = p.gold
  const plan = { pet: 0, mount: 0, wing: 0 }
  const on = activePet(p)
  if (on >= 0)
    for (let lv = petLevel(p, on); lv < petCap(p); lv++) {
      const price = petCost(lv)
      if (bank.soul < price.soul || gold < price.gold) break
      bank.soul -= price.soul
      gold -= price.gold
      plan.pet++
    }
  if (p.level >= unlockLevel.mount)
    for (let lv = p.mount; lv < cap && bank.crest >= mountCost(lv).crest; lv++) {
      bank.crest -= mountCost(lv).crest
      plan.mount++
    }
  if (p.level >= unlockLevel.wing)
    for (let lv = p.wing; lv < wingCap(p) && bank.plume >= wingCost(lv).plume; lv++) {
      bank.plume -= wingCost(lv).plume
      plan.wing++
    }
  return { ...plan, count: plan.pet + plan.mount + plan.wing }
}
export function nurture(p) {
  const plan = nurturePlan(p)
  for (let n = 0; n < plan.pet; n++) feedPet(p, activePet(p))
  for (let n = 0; n < plan.mount; n++) feedMount(p)
  for (let n = 0; n < plan.wing; n++) feedWing(p)
  return plan.count
}
