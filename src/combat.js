import { stats } from './progression.js'

export const cooldowns = [0.38, 4, 8, 18, 2]

// One place for equipment and temporary encounter modifiers. Only simulation
// code supplies them. A skill request never carries bonuses from a client.
export function skillRules(mods = {}) {
  const value = (key, lo, hi) =>
    Number.isFinite(mods?.[key]) ? Math.max(lo, Math.min(hi, mods[key])) : 0
  return {
    frost: 4 + value('frostSeconds', -2, 4),
    shatter: 1.8 * (1 + value('shatterPct', -0.5, 1)),
    finisher: 1 + value('finisherPct', -0.5, 1),
    dash: cooldowns[1] + value('dashCooldown', -2, 4),
    star: cooldowns[2] + value('starCooldown', -4, 8),
    dodge: cooldowns[4] + value('dodgeCooldown', -0.75, 2),
  }
}

// The wave record only affects the opening ramp. A level curve sets a budget,
// with a ceiling for returning characters who have not yet updated their gear.
// Gear upgrades beyond the curve still shorten the fight.
export function altarBudget(players, wave) {
  const active = players.filter((a) => a.active)
  const fighters = active.length ? active : players.slice(0, 1)
  let total = 0,
    largest = 0
  for (const { p } of fighters) {
    const { atk, crit, mult } = stats(p)
    const level = Math.min(p.level, 100)
    const curve = 43 + level ** 2 * (0.95 + 0.008 * level)
    const expected = atk * (1 + crit * (mult - 1))
    const share = Math.min(curve, expected * 1.1)
    total += share
    largest = Math.max(largest, share)
  }
  return (largest + 0.68 * (total - largest)) * Math.min(1, 0.4 + 0.05 * wave)
}

export function altarDamage(target, mob) {
  const rate = mob.boss ? 0.132 : mob.mage ? 0.064 : 0.049
  return Math.max(1, Math.round(stats(target.p).max * rate))
}
