import * as T from 'three'
import { node, sculpt } from './models.js'

// Build each silhouette once. Clones share geometry and materials but have
// independent joints, poses and follow targets. Forward is local +Z.
const templates = new Map()
const ice = 0x81faff,
  gold = 0xf7b75d,
  dark = 0x171834,
  ivory = 0xfff2cd
const plumage = [
  0, 0xbba2ee, 0x83cfff, 0x69f1b9, 0x939bff, 0xc85dff, 0xff704f, 0x54c6ff, 0xffbd46, 0xb57bff,
  0xffd067,
]
const coats = [
  0, 0x7985a3, 0xa5d7de, 0x3c3364, 0xc89870, 0x7650a1, 0xb93d28, 0xb18654, 0xe2aa66, 0x372e52,
  0xf3edda,
]
function joint(parent, name, x, y, z) {
  const part = node(parent, x, y, z)
  part.name = name
  return part
}
function instance(key, build) {
  if (!templates.has(key)) templates.set(key, build())
  const root = templates.get(key).clone(),
    bones = {}
  root.traverse((o) => {
    if (o.name) bones[o.name] = o
  })
  return { root, bones }
}

const featherMaterial = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
function feathers(parent, side, hue, spread, layer, bat = false) {
  const wing = joint(parent, 'fan' + side + ':' + layer, side * 0.14, 0.04, -0.12)
  wing.scale.setScalar(spread)
  wing.position.y -= layer * 0.075
  wing.position.z += layer * 0.11
  // Each row is a single mesh with arched, tapered vanes. Give both
  // sides their own colour ramp so the wing stays legible as it turns.
  const positions = [],
    colors = [],
    indices = []
  const darkTip = new T.Color(bat ? 0x331548 : 0x222452)
  const color = new T.Color(hue),
    shine = new T.Color(0xfff8da)
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 11; i++) {
      const k = i / 10
      const span = j ? 0.59 : 1
      const x = 0.12 + 0.48 * (1 - k),
        y = 0.46 * (1 - k) - 0.07 * k
      const dx = span * (1.24 - 0.51 * k + 0.14 * Math.sin(k * Math.PI)),
        dy = span * (0.68 - 1.64 * k)
      const row = color.clone().lerp(shine, j ? 0.62 : 0.03)
      const base = positions.length / 3
      for (let n = 0; n <= 6; n++) {
        const t = n / 6,
          bow = Math.sin(Math.PI * t)
        const w = (0.028 * (1 - t) + 0.128 * bow) * span
        const light = row
          .clone()
          .lerp(darkTip, (1 - t) ** 2 * 0.98)
          .lerp(shine, t * t * (bat ? 0.1 : 0.68))
        for (let r = -1; r <= 1; r++) {
          const a = x + dx * t + (r * w * (-dy + 0.26)) / span
          const b = y + dy * t - 0.15 * bow + (r * w * dx) / span
          const z = -0.18 - 0.43 * t * span - 0.1 * j - 0.07 * k - (1 - Math.abs(r)) * 0.054 * bow
          positions.push(side * a, b, z)
          const tint = light.clone().multiplyScalar(r === 1 ? 0.45 : r === 0 ? 1.15 : 0.79)
          colors.push(tint.r, tint.g, tint.b)
        }
        if (n)
          for (let edge = 0; edge < 2; edge++) {
            const v = base + (n - 1) * 3 + edge
            indices.push(v, v + 1, v + 3, v + 1, v + 4, v + 3)
          }
      }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  wing.add(new T.Mesh(geo, featherMaterial))
  sculpt(wing, ({ rod, ball }) => {
    const anchor = [side * 0.42, 0.23, -0.44]
    rod(gold, [0, 0, -0.06], anchor, 0.071, 0.044)
    rod(gold, anchor, [side * 1.25, 0.84, -0.52], 0.066)
    for (let i = 0; i < 5; i++) {
      const u = i * 0.125
      rod(
        i % 2 ? gold : ivory,
        [side * (0.28 + u * 0.42), 0.12 + u * 0.59, -0.434],
        [side * (0.57 + u), -0.25 + u * 1.5, -0.58],
        0.052,
      )
    }
    ball(gold, ...anchor, 0.123, 0.153, 0.064, 1)
    ball(dark, side * 0.42, 0.23, -0.493, 0.105, 0.13, 0.052, 1)
  })
  sculpt(wing, ({ ball }) => ball(hue, side * 0.42, 0.23, -0.532, 0.08, 0.104, 0.039, 1), true)
}

function wings(tier) {
  const root = new T.Group()
  for (const s of [-1, 1]) {
    feathers(root, s, plumage[tier], tier < 4 ? 0.18 + 0.055 * tier : 0.44 + 0.033 * tier, 0)
    if (tier === 10) {
      feathers(root, s, 0xffba48, 0.63, 1)
      feathers(root, s, 0xa4ecff, 0.485, 2)
    }
  }
  return root
}

function quadruped(tier, fox = false) {
  const root = new T.Group()
  const horse = [1, 2, 4, 8, 9, 10].includes(tier),
    lizard = tier === 6
  const coat = tier ? coats[tier] : fox ? 0xde632c : 0x769fd2
  const glow = fox ? 0xff99e5 : tier === 6 || tier === 9 ? 0xff5124 : ice
  const h = horse ? 1.04 : 0.91
  const body = joint(root, 'body', 0, h, 0)
  const neck = horse ? 0.48 : 0.18
  const head = joint(body, 'head', 0, neck + 0.22, 0.88)
  sculpt(body, ({ ball, rod }) => {
    ball(coat, 0, 0, 0, 0.342, 0.385, 0.86, 2)
    ball(coat, 0, 0.04, -0.56, 0.354, 0.34, 0.4, 1)
    rod(coat, [0, -0.04, 0.48], [0, 0.25 + neck, 0.84], 0.358, 0.242, 12)
    ball(ivory, 0, -0.06, 0.57, 0.295, 0.31, 0.34, 1)
    if (horse)
      for (let i = 0; i < 9; i++)
        rod(
          dark,
          [0, 0.71 - i * 0.047, 0.82 - i * 0.043],
          [0, 0.65 - i * 0.046, 0.5 - i * 0.034],
          0.108,
        )
    for (let i = 0; i < 6; i++) {
      const z = 0.44 - i * 0.17
      if (lizard || tier === 5) rod(glow, [0, 0.32, z], [0, 0.69, z - 0.3], 0.108)
      if (tier === 3) for (const s of [-1, 1]) ball(dark, s * 0.32, 0.015, z, 0.038, 0.078, 0.049)
    }
    if (tier) {
      ball(0x802944, 0, 0.31, -0.1, 0.385, 0.123, 0.55, 1)
      ball(0x4c2931, 0, 0.41, -0.09, 0.3, 0.07, 0.34, 1)
      for (const s of [-1, 1]) {
        rod(gold, [0, 0.39, 0.4], [s * 0.36, 0.01, 0.19], 0.037, 0.037)
        rod(gold, [s * 0.36, 0.01, 0.19], [0, -0.31, 0], 0.037, 0.037)
        ball(dark, s * 0.3, 0.13, 0.49, 0.137, 0.24, 0.25, 1)
        ball(gold, s * 0.36, 0.12, 0.52, 0.1, 0.18, 0.21, 1)
      }
    }
    rod(gold, [0, neck + 0.02, 0.76], [0, neck + 0.11, 0.781], 0.284, 0.28, 12)
  })
  sculpt(head, ({ ball, rod }) => {
    ball(coat, 0, 0, 0, 0.264, 0.27, 0.308, 2)
    ball(horse ? coat : ivory, 0, -0.11, 0.242, 0.18, 0.14, horse ? 0.29 : 0.203, 1)
    ball(dark, 0, -0.12, horse ? 0.482 : 0.415, 0.12, 0.074, 0.077, 1)
    for (const s of [-1, 1]) {
      const ear = [s * 0.26, horse ? 0.397 : 0.52, -0.086]
      rod(coat, [s * 0.15, 0.117, -0.054], ear, 0.135)
      rod(fox ? 0x692654 : dark, [s * 0.16, 0.17, 0.011], ear, 0.077)
      ball(dark, s * 0.168, 0.036, 0.207, 0.077, 0.065, 0.055)
      if ([2, 4, 8, 9].includes(tier)) {
        rod(gold, [s * 0.18, 0.17, 0.03], [s * 0.36, 0.72, -0.14], 0.071, 0.026)
        rod(ivory, [s * 0.36, 0.72, -0.14], [s * 0.38, 0.9, 0.04], 0.028)
        if (tier !== 4)
          for (let i = 0; i < 3; i++)
            rod(
              gold,
              [s * (0.233 + i * 0.04), 0.335 + i * 0.124, -0.04],
              [s * (0.48 + i * 0.04), 0.51 + i * 0.15, 0.07],
              0.039,
            )
      }
    }
    if (tier === 10) rod(gold, [0, 0.196, 0.178], [0, 0.78, 0.46], 0.082)
  })
  sculpt(
    head,
    ({ ball }) => {
      for (const s of [-1, 1]) ball(glow, s * 0.169, 0.033, 0.25, 0.044, 0.034, 0.025)
      ball(glow, 0, 0.182, 0.23, 0.058, 0.103, 0.038)
    },
    true,
  )
  for (const s of [-1, 1])
    for (const end of [-1, 1]) {
      const leg = joint(body, 'leg' + s + ':' + end, 0.208 * s, -0.02, 0.54 * end)
      const knee = joint(leg, 'knee', 0, -h * 0.48, 0.062 * end)
      sculpt(leg, ({ rod, ball }) => {
        ball(coat, 0, -0.124, 0, 0.16, 0.277, 0.19, 1)
        rod(coat, [0, -0.098, 0], [0, -h * 0.48, 0.062 * end], 0.14, 0.074, 8)
      })
      sculpt(knee, ({ rod, ball }) => {
        rod(coat, [0, 0, 0], [0, -h * 0.4, -0.04 * end], 0.078, 0.065)
        rod(gold, [0, -h * 0.24, 0], [0, -h * 0.31, -0.02 * end], 0.092, 0.085)
        ball(dark, 0, -h * 0.42, 0.027, 0.104, h * 0.08, 0.137, 1)
      })
    }
  const tail = joint(body, 'tail', 0, 0.11, -0.804)
  sculpt(tail, ({ rod }) => {
    for (let s = fox ? -1 : 0; s <= (fox ? 1 : 0); s++) {
      const mid = [s * 0.32, horse ? -0.35 : 0.14, -0.536],
        end = [s * 0.58, horse ? -0.8 : fox ? 0.55 : 0.12, -1.12]
      rod(horse ? dark : coat, [0, 0, 0], mid, 0.071, horse ? 0.14 : 0.218, 9)
      rod(horse ? dark : ivory, mid, end, horse ? 0.14 : 0.218)
    }
  })
  if (tier === 7 || tier === 10) for (const s of [-1, 1]) feathers(body, s, glow, 0.71, 0)
  if (!tier) root.scale.setScalar(0.5)
  return root
}

function familiar(id) {
  if (id === 0 || id === 3) return quadruped(0, id === 3)
  const root = new T.Group(),
    body = joint(root, 'body', 0, 0, 0)
  const head = joint(body, 'head', 0, 0.22, 0.19)
  const tail = joint(body, 'tail', 0, 0, -0.22)
  const owl = id === 1,
    giant = id === 2,
    koi = id === 4
  const shell = owl ? 0x494586 : giant ? 0x433747 : koi ? 0xff893c : 0x385a97
  const light = giant ? 0xff5310 : koi ? gold : 0x79ffff
  sculpt(body, ({ ball, rod }) => {
    ball(shell, 0, 0, 0, 0.32, 0.37, koi ? 0.55 : 0.32, 2)
    ball(giant ? 0x672e2b : ivory, 0, -0.034, 0.152, 0.226, 0.256, 0.226, 1)
    if (koi)
      for (let i = 0; i < 5; i++)
        rod(gold, [0, 0.26, -i * 0.071], [0, 0.55, -0.2 - i * 0.09], 0.067)
    for (const s of [-1, 1]) {
      if (giant) {
        ball(shell, s * 0.36, 0.1, 0, 0.206, 0.212, 0.2)
        ball(0xe46634, s * 0.373, -0.1, 0.06, 0.125, 0.187, 0.14)
        ball(shell, s * 0.4, -0.26, 0.14, 0.18, 0.19, 0.18, 1)
        rod(gold, [s * 0.32, 0.19, 0], [s * 0.6, 0.46, 0], 0.11)
      } else if (koi) rod(0xfce698, [s * 0.21, -0.014, 0.08], [s * 0.54, -0.06, -0.36], 0.11)
      if (!koi) ball(giant ? shell : gold, s * 0.129, -0.329, 0.04, 0.105, 0.09, 0.11)
    }
    if (!giant && !koi) rod(gold, [0, 0.15, 0], [0, 0.2, 0], 0.325, 0.32, 12)
  })
  if (koi) head.position.set(0, 0.014, 0.313)
  sculpt(head, ({ ball, rod }) => {
    ball(owl ? 0x8174c6 : shell, 0, 0.04, 0, 0.31, 0.251, 0.252, owl ? 2 : 1)
    for (const s of [-1, 1]) {
      if (!koi) rod(giant ? gold : shell, [s * 0.16, 0.16, -0.05], [s * 0.34, 0.439, -0.114], 0.11)
      if (owl) ball(ivory, s * 0.139, 0.056, 0.16, 0.143, 0.144, 0.09, 2)
      ball(dark, s * 0.132, 0.06, 0.219, 0.082, 0.092, 0.079, 1)
    }
    if (owl) rod(gold, [0, 0.04, 0.241], [0, -0.088, 0.33], 0.064)
    else if (id === 5) ball(0x649fce, 0, -0.071, 0.219, 0.183, 0.106, 0.152, 1)
  })
  sculpt(
    head,
    ({ ball }) => {
      for (const s of [-1, 1]) ball(light, s * 0.138, 0.064, 0.289, 0.04, 0.054, 0.026, 1)
      if (giant) ball(light, 0, -0.22, 0.2, 0.074, 0.12, 0.049)
    },
    true,
  )
  if (!giant)
    sculpt(tail, ({ rod }) => {
      for (let s = -1; s <= 1; s++)
        rod(koi ? gold : shell, [0, 0, 0], [s * 0.31, 0.12, -0.78 + 0.07 * s * s], 0.133)
    })
  if (owl || id === 5) for (const s of [-1, 1]) feathers(body, s, light, 0.396, 0, !owl)
  return root
}

function flap(b, t, spin = 0) {
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1]) {
      const fan = b['fan' + s + ':' + i]
      if (fan)
        fan.rotation.set(
          0.06 * Math.sin(t),
          s * (0.12 + spin + 0.14 * Math.cos(t + i)),
          s * (0.1 + 0.19 * Math.sin(t + i) - i * 0.54),
        )
    }
}
function trot(b, t, speed) {
  for (const s of [-1, 1])
    for (const end of [-1, 1]) {
      const leg = b['leg' + s + ':' + end]
      const stride = t + (s === end ? 0 : Math.PI)
      leg.rotation.x = speed * 0.56 * Math.sin(stride)
      leg.children[0].rotation.x = -0.78 * speed * Math.max(0, Math.cos(stride))
    }
  return 0.047 * speed * Math.cos(2 * t)
}
function follow(pet, hero, t, dt, id) {
  const pos = pet.root.position,
    yaw = hero.rotation.y
  const x = hero.position.x - 1.31 * Math.cos(yaw) - 0.16 * Math.sin(yaw)
  const z = hero.position.z + 1.31 * Math.sin(yaw) - 0.16 * Math.cos(yaw)
  let dx = x - pos.x,
    dz = z - pos.z
  const d = Math.hypot(dx, dz)
  if (!pet.placed || d > 6) {
    pos.set(x, 0, z)
    pet.root.rotation.y = yaw
    pet.placed = true
  } else {
    const k = 1 - Math.exp(-dt * 4.8)
    pos.x += dx * k
    pos.z += dz * k
    const turn = (d > 0.26 ? Math.atan2(dx, dz) : yaw) - pet.root.rotation.y
    pet.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 8))
  }
  const b = pet.bones
  if (id === 0 || id === 3) {
    const speed = Math.min(1, d * 1.4)
    pet.phase = (pet.phase || 0) + dt * (5 + speed * 9)
    pos.y = trot(b, pet.phase, speed) * 0.48
  } else {
    pos.y = (id === 2 ? 0.69 : 1.35) + 0.105 * Math.sin(t * 3)
    flap(b, t * 7)
    b.body.rotation.x = 0.11 * Math.cos(t * 4)
  }
  b.tail.rotation.y = 0.39 * Math.sin(t * 4.5)
  b.head.rotation.y = 0.17 * Math.sin(t * 2)
}

// Mounts use a visual saddle pose in the grove. Neither hit boxes, pickup
// distances nor simulation speed depend on a model or its unlock rank.
export function entourage(scene, hero) {
  let pet,
    mount,
    plumes,
    phase = 0
  function replace(old, key, parent, build) {
    if (old?.key === key) return old
    old?.root.removeFromParent()
    if (!key) return
    const next = instance(key, build)
    parent.add(next.root)
    return { ...next, key }
  }
  function sync(look, mode) {
    const { pet: id = -1, mount: rank = 0, wing: tier = 0 } = look || {}
    pet = replace(pet, id >= 0 ? 'pet' + id : null, scene, () => familiar(id))
    mount = replace(mount, mode === 1 && rank ? 'mount' + rank : null, scene, () => quadruped(rank))
    plumes = replace(plumes, tier ? 'wing' + tier : null, hero.bones.chest, () => wings(tier))
    if (plumes) plumes.root.position.set(0, 0.482, -0.25)
    hero.bones.blade.visible = !mount
    hero.bones.cloak.scale.y = mount ? 0.49 : 1
  }
  function move(t, dt, p, motion) {
    const { root, bones: b } = hero
    if (pet) {
      pet.root.visible = !p.dead
      follow(pet, root, t, dt, p.look.pet)
    }
    if (plumes) {
      plumes.root.visible = !p.form && !p.dead
      flap(plumes.bones, t * 3, p.moving ? 0.23 : 0)
      const size = (motion?.i === 4 ? 1.18 : 1) * (mount ? 0.71 : 1)
      plumes.root.scale.setScalar(size)
    }
    if (!mount) return
    phase += dt * (p.moving ? 10 : 2)
    const gait = trot(mount.bones, phase, p.moving ? 1 : 0)
    const leap = motion?.i === 4 ? 0.42 * Math.sin((Math.PI * motion.age) / motion.duration) : 0
    mount.root.position.set(root.position.x, gait + leap, root.position.z)
    mount.root.rotation.y = root.rotation.y
    mount.bones.tail.rotation.y = 0.24 * Math.sin(phase)
    mount.bones.head.rotation.x = 0.057 * Math.sin(phase)
    flap(mount.bones, t * 4)
    root.position.y = mount.root.position.y
    b.hips.position.set(0, mount.bones.body.position.y + 0.528, -0.075)
    b.hips.rotation.set(0, 0, 0)
    b.chest.rotation.set(0.14 + 0.055 * Math.sin(phase), 0, 0)
    for (const s of [-1, 1]) {
      b['leg' + s].rotation.set(-1.04, 0, s * 0.62)
      b['shin' + s].rotation.x = 1.36
      b['foot' + s].rotation.x = -0.31
      b['arm' + s].rotation.set(-0.55, 0, s * 0.18)
      b['elbow' + s].rotation.x = -0.84
    }
  }
  return {
    sync,
    move,
    dispose() {
      for (const item of [pet, mount, plumes]) item?.root.removeFromParent()
    },
  }
}
