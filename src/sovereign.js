// The sovereign's staggerable melee and the arena's meteor telegraphs have
// independent timers. A dodge can counter either, but overlapping meteors hit once.
export const huntTime = 45
export const inMeteor = (zone, a) => Math.hypot(a.x - zone.x, a.z - zone.z) <= zone.r
export function summon(trial, p, id) {
  trial.floor = p.summit + 1
  const max = Math.round(4900 * (1 + p.summit * 0.42 + p.summit ** 2 * 0.025))
  return {
    id,
    x: 0,
    z: -1.4,
    yaw: 0,
    hp: max,
    max,
    boss: true,
    sovereign: true,
    frost: 0,
    wind: 0,
    rest: 0.85,
    tx: 0,
    tz: 0,
    r: 3,
    moving: false,
  }
}

export function hurt(world, a, dmg) {
  if (a.dead || a.immune) return
  a.hp = Math.max(0, a.hp - dmg)
  world.events.push({ type: 'hurt', id: a.id, x: a.x, z: a.z, dmg })
  if (!a.hp) {
    a.dead = 4
    a.held = false
    a.queued = null
    a.form = 0
  }
}

export function meteors(world, a, dt, damage) {
  const t = world.trial
  const m = world.mobs[0]
  t.time = Math.max(0, t.time - dt)
  if (!t.time) return
  const enraged = m.hp <= m.max / 2
  t.next -= dt
  if (t.next <= 0) {
    const duration = enraged ? 1.1 : 1.45
    const mark = (x, z, r) => t.zones.push({ x, z, r, left: duration, duration })
    mark(a.x, a.z, 2.45)
    // Leave alternating escape lanes open around the locked position.
    if (enraged) {
      const heading = Math.atan2(a.x - m.x, a.z - m.z)
      for (let i = 0; i < 4; i++) {
        const theta = heading + Math.PI * (0.25 + i / 2)
        mark(a.x + Math.sin(theta) * 4.55, a.z + Math.cos(theta) * 4.55, 1.98)
      }
    }
    t.next = enraged ? 3.4 : 5
  }
  let hit = false
  for (const zone of t.zones) {
    zone.left -= dt
    if (zone.left > 0) continue
    world.events.push({ type: 'burst', x: zone.x, z: zone.z, r: zone.r, meteor: true })
    if (inMeteor(zone, a)) hit = true
  }
  if (hit) hurt(world, a, damage ?? 120 + 25 * t.floor)
  t.zones = t.zones.filter((zone) => zone.left > 0)
}
