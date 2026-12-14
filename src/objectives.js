import { meteorWarnings } from './constellation.js'
import * as T from 'three'
import { node, mesh, sculpt } from './models.js'
import { sprite } from './arena.js'
const tau = 2 * Math.PI
function crystal(core) {
  const r = core ? 0.64 : 0.34
  const root = new T.Group()
  const color = core ? 0xffd571 : 0x70ffdd
  const mat = new T.MeshPhongMaterial({
    color,
    shininess: 86,
    emissive: core ? 0x9e5013 : 0x006859,
    flatShading: true,
  })
  const center = node(root, 0, core ? 1.6 : 1.04, 0)
  mesh(center, new T.OctahedronGeometry(r), mat).scale.y = 1.72
  const halo = new T.MeshBasicMaterial({ color, side: T.DoubleSide })
  for (let i = 0; i < 2; i++) {
    const g = mesh(center, new T.TorusGeometry(1.21 * r, 0.019, 6, 32), halo)
    g.rotation.set(-0.78, 0.4 + (i * Math.PI) / 2, 0.2)
  }
  const glow = sprite(center, 0, 0, 0, color, core ? 4.6 : 2.2)
  glow.material.depthTest = false
  glow.material.opacity = 0.72
  const base = mesh(root, new T.RingGeometry(r * 1.57, r * 1.67, 48), halo, 0, 0.025, 0)
  base.rotation.x = -Math.PI / 2
  if (core)
    sculpt(root, ({ rod }) => {
      for (let i = 0; i < 8; i++) {
        const x = Math.cos((i * tau) / 8),
          z = Math.sin((i * tau) / 8)
        rod(0xbd7b32, [x * 0.39, 0.02, z * 0.39], [x * 0.84, 0.93, z * 0.84], 0.189)
      }
      rod(0x272238, [0, 0, 0], [0, 0.3, 0], 1, 0.8, 8)
      rod(0xe39840, [0, 0.3, 0], [0, 0.36, 0], 0.79, 0.77, 8)
    })
  return root
}
export function objectives(scene) {
  const meteors = meteorWarnings(scene)
  const core = crystal(true),
    green = crystal(false)
  const gems = Array.from({ length: 8 }, () => green.clone())
  const warning = new T.MeshBasicMaterial({
    color: 0xb476fc,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  })
  const danger = warning.clone()
  danger.color.set(0xe02098)
  danger.opacity = 0.68
  const traps = Array.from({ length: 8 }, () => {
    const trap = mesh(scene, new T.CircleGeometry(1.58, 44), warning)
    trap.rotation.x = -Math.PI / 2
    mesh(trap, new T.RingGeometry(1.45, 1.58, 44), new T.MeshBasicMaterial({ color: 0xff72ed }))
    return trap
  })
  scene.add(core, ...gems)
  return (frame, t) => {
    const trial = frame.trial
    meteors(trial?.zones, t)
    core.visible = frame.mode === 2
    core.children[0].rotation.y = t
    core.children[0].position.y = 1.64 + Math.sin(t * 2) * 0.18
    gems.forEach((obj, i) => {
      const g = trial?.gems?.[i]
      obj.visible = !!g && !g.found
      if (!obj.visible) return
      obj.position.set(g.x, 0, g.z)
      obj.children[0].rotation.y = t * 1.9 + i
      obj.children[0].position.y = 0.91 + 0.14 * Math.sin(t * 3 + i)
    })
    traps.forEach((obj, i) => {
      const o = trial?.traps?.[i]
      obj.visible = !!o
      if (!obj.visible) return
      obj.position.set(o.x, 0.033, o.z)
      obj.material = o.age >= 0.72 ? danger : warning
      obj.scale.setScalar(Math.min(1, 0.48 + o.age))
    })
  }
}
// Rotate map coordinates into the same frame as joystick input.
export function radar(canvas, frame, hero, yaw) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, 160, 160)
  ctx.save()
  ctx.translate(80, 80)
  ctx.rotate(yaw)
  ctx.scale(5, 5)
  function dot(o, color, r) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(o.x, o.z, r, 0, tau)
    ctx.fill()
  }
  if (frame.mode === 1) {
    for (const g of frame.trial.gems) if (!g.found) dot(g, '#68ffce', 0.74)
    for (const trap of frame.trial.traps) dot(trap, '#ff3b9d99', 1.58)
  } else {
    dot({ x: 0, z: 0 }, '#ffcf60', 1.5)
    for (const a of frame.mobs) dot(a, '#ff6757', a.boss ? 1.4 : 0.7)
  }
  dot(hero, '#091119', 1.34)
  dot(hero, '#fff', 0.96)
  ctx.restore()
}
