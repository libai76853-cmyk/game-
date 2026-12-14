import * as T from 'three'
import { mesh, node, sculpt } from './models.js'

const tau = Math.PI * 2
const lit = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })
// Broken celestial clock behind the throne. Minute marks and constellations
// use batched geometry; rotating the two groups costs no per-frame allocations.
export function constellation(scene) {
  const court = node(scene)
  const orbit = node(court, 0, 4.65, -19)
  const stars = node(court, 0, 4.65, -19.5)
  mesh(court, new T.CircleGeometry(2.48, 96), lit(0x100e26), 0, 4.65, -19)
  for (const radius of [2.5, 2.64, 3.5, 5.2, 5.32, 7.45]) {
    mesh(
      orbit,
      new T.TorusGeometry(radius, radius === 2.5 ? 0.085 : 0.023, 5, 100),
      lit(radius < 3 ? 0xffdc8c : 0xe376ff),
    )
  }
  sculpt(
    orbit,
    ({ rod, ball }) => {
      for (let j = 0; j < 72; j++) {
        const x = Math.sin((j * tau) / 72),
          y = Math.cos((j * tau) / 72)
        const length = j % 6 === 0 ? 1.5 : j % 3 === 0 ? 0.67 : 0.2
        rod(
          0xffc888,
          [5.25 * x, 5.25 * y, 0],
          [(5.25 + length) * x, (5.25 + length) * y, 0],
          j % 6 === 0 ? 0.108 : 0.044,
        )
        if (j % 6 === 0) ball(0xffefbd, 4.6 * x, 4.6 * y, 0, 0.16, 0.16, 0.16)
      }
    },
    true,
  )
  sculpt(
    stars,
    ({ rod }) => {
      const p = (j) => [Math.sin((j * tau) / 12) * 7.4, Math.cos((j * tau) / 12) * 7.4, 0]
      for (let j = 0; j < 12; j++) rod(0xab79f1, p(j), p(j + 4), 0.018, 0.018)
    },
    true,
  )
  const obelisks = node(court)
  sculpt(obelisks, ({ rod, ball }) => {
    for (let i = 0; i < 28; i++) {
      const x = 17 * Math.sin(((i + 0.5) * tau) / 28),
        z = 17 * Math.cos(((i + 0.5) * tau) / 28)
      const y = 1.8 + Math.abs(x * 0.26) + Math.sin(i * 4.5)
      rod(0x291e4e, [x, 0.18, z], [x * 1.15, y, z * 1.15], 0.04, 0.78, 5)
      rod(0x765ab6, [x * 1.15, y, z * 1.15], [x * 1.24, y + 1.96, z * 1.24], 0.78, 0.02, 5)
      ball(0xfca6ff, x * 1.11, y, z * 1.11, 0.15, 0.57, 0.15)
    }
  })
  const sigil = node(court, 0, 0.032, 0)
  sigil.rotation.x = -Math.PI / 2
  for (const r of [4.6, 4.76, 10.1, 10.18, 13.85]) {
    mesh(sigil, new T.RingGeometry(r - 0.026, r, 104), lit(0xe4a3ff))
  }
  return (time, mode) => {
    court.visible = mode === 3
    if (!court.visible) return
    orbit.rotation.z = 0.09 * time
    stars.rotation.z = -0.045 * time
    obelisks.position.y = 0.24 * Math.sin(time)
  }
}

// Five persistent markers for the largest cast. A contracting ring counts
// down to impact while a fixed border always shows the actual damage radius.
export function meteorWarnings(scene) {
  const hot = lit(0xff682b)
  const white = lit(0xffdd93)
  const field = new T.MeshBasicMaterial({
    color: 0xf61a42,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  })
  const disk = new T.CircleGeometry(1, 48),
    ring = new T.RingGeometry(0.96, 1, 48)
  const stone = new T.IcosahedronGeometry(0.37, 0)
  const markers = Array.from({ length: 5 }, () => {
    const group = node(scene)
    const circle = mesh(group, disk, field)
    circle.rotation.x = -Math.PI / 2
    mesh(circle, ring, hot)
    const pulse = mesh(circle, ring, white, 0, 0, 0.014)
    const meteor = mesh(group, stone, hot)
    mesh(
      meteor,
      stone,
      new T.MeshBasicMaterial({ color: 0xffeead, wireframe: true }),
    ).scale.setScalar(1.12)
    return { group, circle, pulse, meteor }
  })
  return (zones, t) => {
    markers.forEach(({ group, circle, pulse, meteor }, i) => {
      const z = zones?.[i]
      group.visible = !!z
      if (!z) return
      const k = z.left / z.duration
      group.position.set(z.x, 0.068, z.z)
      circle.scale.setScalar(z.r)
      pulse.scale.setScalar(k)
      meteor.position.set(1.4 * k, 7 * k + 0.2, 0)
      meteor.rotation.set(t * 6, t * 4, 0)
    })
  }
}
