import { vault } from './vault.js'
import { constellation } from './constellation.js'
import * as T from 'three'
import { mesh, node, sculpt } from './models.js'
const tau = Math.PI * 2
export function texture(size, paint) {
  const cvs = document.createElement('canvas')
  cvs.width = cvs.height = size
  paint(cvs.getContext('2d'))
  const tex = new T.CanvasTexture(cvs)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}
export const glow = texture(128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [k, a] of [
    [0, 1],
    [0.12, 0.8],
    [0.35, 0.32],
    [0.72, 0.08],
    [1, 0],
  ])
    g.addColorStop(k, 'rgba(255,255,255,' + a + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
})
export function sprite(parent, x, y, z, color, w, h = w) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  s.position.set(x, y, z)
  s.scale.set(w, h, 1)
  parent.add(s)
  return s
}
function pillar(high) {
  const base = new T.Group()
  const gold = 0xc99756,
    dark = 0x283048,
    marble = 0x657293
  sculpt(base, ({ rod, ball, put, face }) => {
    function layer(y, h, w, c = dark, r = w) {
      rod(c, [0, y, 0], [0, y + h, 0], w, r, 8)
    }
    layer(0, 0.3, 1.25)
    layer(0.3, 0.3, 1, marble, 0.94)
    layer(0.6, 0.12, 0.95, gold)
    if (high) {
      layer(0.72, 6, 0.74, marble, 0.52)
      for (let j = 0; j < 8; j++) {
        let u = (j * Math.PI) / 4,
          x = Math.cos(u),
          z = Math.sin(u)
        rod(gold, [x * 0.74, 1.3, z * 0.74], [x * 0.6, 5.9, z * 0.6], 0.024, 0.024)
        rod(gold, [x * 0.88, 5.9, z * 0.88], [x * 0.67, 4.8, z * 0.67], 0.118)
        rod(gold, [x * 0.88, 1.4, z * 0.88], [x * 0.72, 2.4, z * 0.72], 0.084)
      }
      for (let y of [1, 1.28, 5.9, 6.3, 6.56]) layer(y, 0.12, 0.78, gold)
      layer(6.68, 0.36, 0.66, dark, 0.91)
      layer(7.04, 0.11, 0.98, gold)
      layer(7.15, 3.6, 0.8, dark, 0)
      for (let i = 0; i < 8; i++) {
        const x = Math.cos((i * tau) / 8),
          z = Math.sin((i * tau) / 8)
        rod(dark, [x * 0.72, 0.7, z * 0.72], [x * 0.57, 6.75, z * 0.57], 0.112, 0.077)
        rod(gold, [x * 0.83, 7.14, z * 0.83], [0, 10.85, 0], 0.075)
        rod(gold, [x * 0.86, 6.5, z * 0.86], [x * 0.91, 8.3, z * 0.91], 0.16)
      }
      put(new T.BoxGeometry(0.085, 0.085, 3.1), gold, 0, 6.04, 0)
      const a = [0.01, 6, 1.54],
        b = [0.01, 6, 0.7],
        d = [0.01, 2.4, 1.5],
        e = [0.01, 2.9, 0.69]
      face(0x212961, a, b, d, b, d, e)
      rod(gold, a, d, 0.02, 0.02)
      for (let i of [-1, 1]) {
        rod(gold, [0, 5.65, 1.15], [0, 4.9, 1.15 + i * 0.26], 0.025, 0.025)
        rod(gold, [0, 4.9, 1.15 + i * 0.26], [0, 3.65, 1.15], 0.025, 0.025)
      }
    } else {
      layer(0.7, 1, 0.61, marble, 0.35)
      layer(1.7, 0.16, 0.61, gold)
      layer(1.86, 0.45, 0.44, dark, 0.83)
      layer(2.31, 0.09, 0.85, gold)
      for (let i = -1; i <= 1; i += 2) rod(gold, [i * 0.45, 2.08, 0], [i * 0.92, 3.15, 0], 0.14)
      ball(gold, 0, 2.65, 0, 0.25, 0.6, 0.25)
    }
  })
  if (!high) {
    sculpt(base, ({ ball }) => ball(0xffefab, 0, 2.88, 0, 0.26, 0.67, 0.26), true)
    sprite(base, 0, 2.9, 0, 0xff8523, 5).material.depthTest = false
    sprite(base, 0, 2.9, 0, 0xffbe46, 1.5, 5).material.depthTest = false
  }
  return base
}
export function arena(scene) {
  scene.fog = new T.FogExp2(0x49639a, 0.019)
  const ambient = new T.HemisphereLight(0xb7d7ff, 0x776487, 1.15)
  scene.add(ambient)
  const sun = new T.DirectionalLight(0xffcf8c, 3.5)
  sun.position.set(-8, 12, -11)
  scene.add(sun)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -17,
    right: 17,
    top: 17,
    bottom: -17,
    near: 0.3,
    far: 48,
  })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.032
  sun.shadow.bias = -0.00025
  sun.shadow.radius = 2
  const rim = new T.DirectionalLight(0x97caff, 1.75)
  rim.position.set(-6, 4, 3)
  scene.add(rim)
  const paths = ['/art/altar.webp', '/art/moss.webp', '/art/lava.webp']
  const map = new T.TextureLoader().load(paths[0])
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const floor = mesh(
    scene,
    new T.CircleGeometry(15.5, 128),
    new T.MeshPhongMaterial({
      map,
      shininess: 28,
      specular: 0x364773,
      bumpMap: map,
      bumpScale: 1.1,
    }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const tower = pillar(true),
    lamp = pillar(false),
    poles = []
  for (let i = 0; i < 20; i++) {
    const a = (tau * (i + 0.5)) / 20
    const m = (i % 5 === 0 || i % 5 === 4 ? lamp : tower).clone()
    m.rotation.y = a + Math.PI / 2
    m.position.set(Math.sin(a) * 15.4, 0, Math.cos(a) * 15.4)
    scene.add(m)
    poles.push(m)
  }
  sculpt(scene, ({ rod, ball }) => {
    for (let i = 0; i < 40; i++) {
      const a = (i * tau) / 40,
        b = a + tau / 40,
        x = Math.sin(a) * 15,
        z = Math.cos(a) * 15
      rod(0x434d67, [x, 0, z], [Math.sin(b) * 15, 0, Math.cos(b) * 15], 0.25, 0.25, 4)
    }
  })
  const sparks = new T.BufferGeometry(),
    data = []
  for (let j = 0; j < 600; j++)
    data.push(Math.random() * 36 - 18, Math.random() * 18 - 5, Math.random() * 36 - 18)
  sparks.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  const dust = new T.Points(
    sparks,
    new T.PointsMaterial({
      map: glow,
      color: 0xffc570,
      size: 0.135,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  scene.add(dust)
  let current = -1
  const floors = [map, null, null, map, map]
  let hall
  const court = constellation(scene)
  const spires = node(scene)
  sculpt(spires, ({ rod }) => {
    for (let i = 0; i < 57; i++) {
      const a = (tau * i) / 57,
        x = 16 * Math.sin(a),
        z = 16 * Math.cos(a),
        h = 2.3 + Math.sin(i * 15) * 1.66
      rod(0x341f34, [x, -1, z], [x * 1.1, h, z * 1.1], 0.93, 0, 5)
      rod(
        0xfe6931,
        [x - 0.25, 0.04, z - 0.25],
        [x * 1.1 - 0.25, h - 0.21, z * 1.1 - 0.25],
        0.088,
        0,
      )
    }
  })
  const roots = node(scene),
    trees = []
  sculpt(roots, ({ rod, ball }) => {
    for (let j = 0; j < 19; j++) {
      const a = (tau * j) / 19,
        x = Math.sin(a) * 15.2,
        z = Math.cos(a) * 15.2
      if (j % 4 === 1) {
        const tree = sculpt(roots, ({ rod, ball }) => {
          rod(0x412b33, [x, 0, z], [x * 1.074, 6, z * 1.074], 0.8, 0.44, 9)
          for (let k = -1; k <= 1; k++) {
            rod(0x412b33, [x * 1.04, 3, z * 1.04], [x + 3 * k, 7, z + k], 0.33, 0.12)
            ball(k === 1 ? 0x428851 : 0x236048, x + 3 * k, 7, z + k, 2.9, 1.8, 3, 1)
          }
        })
        trees.push({ tree, x, z })
      }
      for (let i = 0; i < 16; i++) {
        const b = a + i * 0.022
        const u = Math.sin(b),
          v = Math.cos(b)
        rod(
          i % 3 ? 0x398064 : 0x6caa5f,
          [15 * u, 0, 15 * v],
          [14.5 * u + Math.sin(i) * 0.22, 0.8 + 0.45 * Math.sin(i * 17), 14.5 * v],
          0.15,
        )
      }
    }
  })
  return (t, camera, mode, room) => {
    if (mode === 4) hall ??= vault(scene)
    hall?.(t, camera, mode === 4, room)
    court(t, mode)
    if (mode !== current) {
      current = mode
      roots.visible = mode === 1
      spires.visible = mode === 2
      scene.fog.color.set([0x49639a, 0x429885, 0x942b2c, 0x4a2f79, 0x124b75][mode])
      ambient.color.set([0xb7d7ff, 0xa7ffef, 0xffc7ae, 0xeacaff, 0x98eeff][mode])
      if (!floors[mode]) {
        const tex = new T.TextureLoader().load(paths[mode])
        tex.colorSpace = T.SRGBColorSpace
        tex.anisotropy = 8
        floors[mode] = tex
      }
      floor.material.map = floor.material.bumpMap = floors[mode]
      floor.material.color.set([0xffffff, 0xc1e2e2, 0xffdecc, 0xd098ed, 0x86cddd][mode])
      dust.material.color.set([0xffc570, 0x7affb3, 0xff8341, 0xff9dff, 0x99fff4][mode])
      sun.color.set([0xffcf8c, 0xfff8c2, 0xff9963, 0xffada1, 0xffe1b7][mode])
    }
    for (const { tree, x, z } of trees)
      tree.visible = Math.hypot(x - camera.position.x, z - camera.position.z) > 12
    dust.position.y = Math.sin(t * 0.32) * 2
    dust.rotation.y = t * 0.026
    for (const p of poles)
      p.visible =
        !mode && Math.hypot(p.position.x - camera.position.x, p.position.z - camera.position.z) > 8
  }
}
