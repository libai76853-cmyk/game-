import * as T from 'three'
import { node, sculpt, mesh } from './models.js'

// Twelve open arches surround the arena. Keep the columns outside the play
// radius and hide the nearest one when the camera backs into it.
export function vault(scene) {
  const root = node(scene),
    pillars = [],
    pointers = []
  const arch = new T.Group()
  const gold = 0xf2c577,
    stone = 0x374774
  sculpt(arch, ({ rod, ball }) => {
    for (const s of [-1, 1]) {
      const x = s * 4.42
      rod(stone, [x, -1, 0], [x, 5.5, 0], 0.55, 0.36, 8)
      for (const h of [0.2, 0.65, 4.7, 5.4]) {
        rod(gold, [x, h, 0], [x, h + 0.2, 0], 0.62, 0.51, 8)
      }
      for (let i = 0; i < 6; i++) {
        const point = (n) => [x * (1 - (n / 6) ** 2), 5.5 + n * 0.65, 0]
        rod(stone, point(i), point(i + 1), 0.39, 0.4, 8)
        rod(
          gold,
          point(i).map((v, k) => (k === 2 ? 0.39 : v)),
          point(i + 1).map((v, k) => (k === 2 ? 0.39 : v)),
          0.067,
          0.067,
        )
      }
      rod(gold, [x, 5.6, 0], [x, 9, 0], 0.25)
      ball(0xa2d8e8, x, 5.1, 0.53, 0.16, 0.42, 0.16)
    }
    rod(gold, [0, 8.65, 0], [0, 11.6, 0], 0.4)
  })
  const pendant = new T.Group()
  sculpt(
    pendant,
    ({ rod }) => {
      for (const sign of [-1, 1]) {
        rod(gold, [0, 2.1, 0], [sign * 1.25, 0, 0], 0.045, 0.065)
        rod(gold, [sign * 1.25, 0, 0], [0, -2.1, 0], 0.065, 0.045)
      }
      rod(gold, [0, 2.1, 0], [0, 4.5, 0], 0.034, 0.034)
    },
    true,
  )
  const crystal = new T.OctahedronGeometry(0.66)
  const colors = [0x79fff4, 0xf2acff, 0xffb35b].map((color) => new T.MeshBasicMaterial({ color }))
  const shadow = new T.MeshBasicMaterial({ color: 0x5978a5 })
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const pillar = arch.clone()
    root.add(pillar)
    pillar.rotation.y = -a
    pillar.position.set(16.5 * Math.sin(a), 0, -16.5 * Math.cos(a))
    const sign = pendant.clone()
    pillar.add(sign)
    sign.position.set(0, 4.95, 0)
    const gem = mesh(sign, crystal, shadow)
    gem.scale.y = 2.2
    pillars.push(pillar)
    pointers.push(gem)
  }
  const dial = node(root, 0, 0.035, 0)
  const line = new T.MeshBasicMaterial({
    color: 0x7df7ff,
    transparent: true,
    opacity: 0.68,
    side: T.DoubleSide,
  })
  for (const r of [6.9, 7.02, 12.1, 12.38]) {
    mesh(dial, new T.RingGeometry(r - 0.032, r, 128), line).rotation.x = -Math.PI / 2
  }
  sculpt(
    dial,
    ({ rod }) => {
      for (let i = 0; i < 96; i++) {
        const a = (i * Math.PI) / 48
        const at = (r) => [r * Math.sin(a), 0, r * Math.cos(a)]
        rod(
          i % 8 ? 0x9da9c9 : gold,
          at(i % 8 ? 11.72 : 10.7),
          at(12.08),
          0.011,
          i % 8 ? 0.03 : 0.12,
          4,
        )
      }
    },
    true,
  )
  return (time, camera, active, room) => {
    root.visible = active
    if (!active) return
    const color = colors[Math.floor((room - 1) / 4)]
    line.color.copy(color.color)
    dial.rotation.y = time * 0.035
    for (const [i, p] of pillars.entries()) {
      p.visible = Math.hypot(p.position.x - camera.position.x, p.position.z - camera.position.z) > 7
      const gem = pointers[i]
      gem.material = i < room ? color : shadow
      gem.rotation.y = time + i
      gem.position.y = 0.23 * Math.sin(2 * time + i)
    }
  }
}
