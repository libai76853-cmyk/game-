import { entourage } from './entourage.js'
import { qualities } from './equipment.js'
import { objectives, radar } from './objectives.js'
import * as T from 'three'
import { mesh } from './models.js'
import { actor } from './knight.js'
import { span } from './motion.js'
import { swordTrail } from './trail.js'
import { arena, glow, sprite } from './arena.js'
const pi = Math.PI,
  tau = 2 * pi
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const mat = (color, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    opacity,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
const ring = new T.RingGeometry(0.94, 1, 80),
  disk = new T.CircleGeometry(1, 48),
  beam = new T.CylinderGeometry(0.22, 0.06, 14, 8)
const blade = new T.RingGeometry(0.87, 1, 50, 1, 0, pi * 1.45)
const shadowMat = new T.MeshBasicMaterial({
  map: glow,
  transparent: true,
  depthWrite: false,
  opacity: 1,
  color: 0x040512,
})
const shadowGeo = new T.PlaneGeometry(3, 2)
const alarmMat = mat(0xff121a, 0.4),
  border = mat(0xff3a2d)
function place(label, camera, x, y, z) {
  const v = new T.Vector3(x, y, z).project(camera)
  label.hidden = v.z > 1 || v.z < 0 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1
  label.style.left = (v.x * 0.5 + 0.5) * 100 + '%'
  label.style.top = (0.5 - v.y * 0.5) * 100 + '%'
}
export function createView(canvas, labels, quality) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 0.08, 90)
  const animateScene = arena(scene),
    updateObjects = objectives(scene)
  const impacts = [],
    actors = new Map(),
    fx = []
  const flash = new T.PointLight(0xffc76b, 0, 8)
  scene.add(flash)
  let combat = 0,
    yaw = 0,
    tilt = 0.28,
    shake = 0,
    latest,
    me,
    last = 0,
    focus = 0,
    drag = 0,
    live = false
  function resize(q = quality) {
    quality = q
    renderer.shadowMap.enabled = q > 0
    renderer.shadowMap.type = T.PCFShadowMap
    camera.aspect = innerWidth / innerHeight
    camera.fov = camera.aspect < 1 ? 62 : 49
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, [0.72, 1.25, 2][q]))
    renderer.setSize(innerWidth, innerHeight, false)
  }
  resize()
  window.addEventListener('resize', () => resize())
  function turn(x, y) {
    yaw -= x * 0.006
    tilt = T.MathUtils.clamp(tilt + y * 0.003, 0.14, 0.85)
    drag = performance.now()
  }
  function effect(obj, duration, fn) {
    fx.push({ obj, duration, fn, life: 0 })
  }
  function hitText(e) {
    const div = document.createElement('strong')
    div.className = e.type === 'hurt' ? 'damage hurt' : e.crit ? 'damage crit' : 'damage'
    div.textContent =
      (e.shatter ? '碎冰！' : '') + (e.type === 'hurt' ? '−' : e.crit ? '✦ ' : '') + e.dmg
    labels.append(div)
    place(div, camera, e.x + Math.random() - 0.5, 2 + Math.random() * 0.45, e.z)
    setTimeout(() => div.remove(), 880)
  }
  function magic(e) {
    const { x, z, i } = e
    const color =
      e.type === 'burst' ? 0xff3222 : [0xffdd87, 0x43ceff, 0xaf68ff, 0xffbd40, 0x88eaff][i]
    const r = e.r || [e.step === 4 ? 4 : 2.5, 4, 5, 8, 1.2][i]
    const normal = i === 0 && e.step !== 4
    const circle = mesh(scene, normal ? blade : ring, mat(color), x, normal ? 1 : 0.09, z)
    circle.rotation.order = 'YXZ'
    circle.rotation.x = -pi / 2 + (normal ? (e.step % 2 ? 0.22 : -0.2) : 0)
    effect(circle, normal ? 0.28 : 0.56, (m, k) => {
      m.rotation.y = (e.yaw || 0) + k * 3
      m.scale.setScalar(r * (0.3 + 0.7 * Math.sqrt(k)))
      m.material.opacity = 1 - k * k
    })
    const shine = sprite(scene, x, 1, z, color, r * 1.6)
    effect(shine, 0.38, (m, k) => (m.material.opacity = (1 - k) * 0.68))
    flash.position.set(x, 2, z)
    flash.color.set(color)
    flash.intensity = normal ? 9 : 45
    if (i === 3 || i === 2) {
      for (let j = 0; j < 7; j++) {
        const a = (tau * j) / 6,
          d = j === 6 ? 0 : r * 0.52
        const p = mesh(scene, beam, mat(color), x + d * Math.sin(a), 7, z + d * Math.cos(a))
        effect(p, 0.62, (m, k) => {
          m.scale.set(1 + 2 * k, 1, 1 + 2 * k)
          m.material.opacity = 0.76 * (1 - k) ** 2
        })
      }
    }
    if (i !== undefined) shake = normal ? 0.045 : 0.14
    const coords = [],
      vel = []
    for (let j = 0; j < (normal ? 16 : 52); j++) {
      const a = Math.random() * tau,
        d = Math.random() * r
      coords.push(x, 0.55, z)
      vel.push(Math.sin(a) * d, Math.random() * 3, Math.cos(a) * d)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    const dust = new T.Points(
      geo,
      new T.PointsMaterial({
        color,
        size: 0.17,
        map: glow,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    scene.add(dust)
    effect(dust, 0.56, (m, k) => {
      const at = m.geometry.attributes.position
      for (let j = 0; j < coords.length; j++)
        at.array[j] = coords[j] + vel[j] * Math.sqrt(k) - (j % 3 === 1 ? k * k : 0)
      at.needsUpdate = true
      m.material.opacity = 1 - k
    })
  }
  function treasure(e) {
    const color = qualities[e.drop.item.tier].color
    const column = mesh(scene, beam, mat(color), e.x, 1.75, e.z)
    const ground = mesh(scene, ring, mat(color), e.x, 0.071, e.z)
    ground.rotation.x = -pi / 2
    const glint = sprite(scene, e.x, 0.67, e.z, color, 2.6, 4.8)
    effect(column, 1.45, (obj, k) => {
      obj.scale.set(0.85 * (1 - k), 0.25, 0.85 * (1 - k))
      obj.material.opacity = 1 - k
    })
    effect(ground, 1.45, (obj, k) => {
      obj.scale.setScalar(0.47 + 0.35 * Math.sin(k * pi))
      obj.material.opacity = 1 - k * k
    })
    effect(glint, 1.45, (obj, k) => {
      obj.position.y = 0.67 + k * 1.7
      obj.material.opacity = 1 - k
    })
  }
  function queueHit(e, wait) {
    impacts.push({ e, wait })
  }
  function contact(e) {
    if (e.type === 'hit' || e.type === 'hurt') {
      const a = actors.get((e.type === 'hit' ? 'm' : 'p') + e.id)
      if (a) a.flash = 1
      hitText(e)
      if (e.type === 'hit') {
        const glint = sprite(scene, e.x, 1.31, e.z, e.shatter ? 0x75efff : 0xffac56, 1.65, 2.3)
        effect(glint, 0.19, (m, k) => (m.material.opacity = 1 - k))
      }
    } else if (e.drop) treasure(e)
    else magic(e)
  }
  function remove(a) {
    scene.remove(a.root, a.shadow, a.danger)
    a.label.remove()
    a.trail?.dispose()
    a.retinue?.dispose()
    a.jewels?.forEach((gem) => gem.material.dispose())
    a.dispose()
  }
  function sync(frame, id) {
    if (latest?.mode !== frame.mode) {
      stopEffects()
      yaw = 0
      tilt = 0.28
      combat = focus = 0
      drag = 0
      for (const a of actors.values()) remove(a)
      actors.clear()
    }
    latest = frame
    me = id
    const seen = new Set()
    function up(p, kind) {
      const key = (kind === 'hero' ? 'p' : 'm') + p.id
      seen.add(key)
      let a = actors.get(key)
      if (!a) {
        a = actor(kind)
        actors.set(key, a)
        scene.add(a.root)
        a.root.position.set(p.x, 0, p.z)
        a.root.rotation.y = p.yaw
        a.shadow = mesh(scene, shadowGeo, shadowMat)
        a.shadow.rotation.x = -pi / 2
        a.danger = mesh(scene, disk, alarmMat)
        a.danger.rotation.x = -pi / 2
        mesh(a.danger, ring, border)
        a.flash = 0
        a.motion = null
        if (kind === 'hero') {
          a.trail = swordTrail(scene)
          a.retinue = entourage(scene, a)
          a.jewels = [
            sprite(a.bones.blade, 0, 0, 1.25, 0xffffff, 0.88),
            sprite(a.bones.chest, 0, 0.41, -0.28, 0xffffff, 1.12),
            sprite(a.bones['hand-1'], 0, 0, 0, 0xffffff, 0.72),
          ]
        }
        if (p.sovereign) {
          a.jewels = [sprite(a.bones.head, 0, 0.55, -0.05, 0xff812e, 1.8)]
        }
        a.label = document.createElement('div')
        a.label.className = kind === 'hero' ? 'tag ally' : 'tag'
        a.label.innerHTML = '<span></span><i></i>'
        a.label.firstChild.textContent = p.name || ''
        if (key !== 'p' + id) labels.append(a.label)
      }
      if (a.p && Math.hypot(p.x - a.p.x, p.z - a.p.z) < 1.55) {
        a.velocity = { x: (p.x - a.p.x) * 10, z: (p.z - a.p.z) * 10, time: performance.now() }
      } else a.velocity = null
      a.p = { ...p }

      a.retinue?.sync(p.look, frame.mode)
      if (p.tiers) {
        a.jewels.forEach((gem, i) => {
          gem.visible = p.tiers[i] >= 0
          if (gem.visible) gem.material.color.set(qualities[p.tiers[i]].color)
        })
      }
      if (p.mage) a.root.scale.set(0.81, 1.04, 0.81)
      if (kind !== 'hero') {
        a.label.firstChild.textContent = p.frost
          ? '霜印 ◇'
          : p.boss
            ? p.hp <= p.max * 0.5
              ? '领主 · 狂暴'
              : p.sovereign
                ? '陨星君王'
                : p.name || '蚀月领主'
            : p.runner
              ? '疾行兽'
              : p.mage
                ? '咒术师'
                : '暗渊守卫'
        a.label.classList.toggle('frost', !!p.frost)
      }
      a.label.lastChild.style.width = (p.hp / p.max) * 100 + '%'
      a.danger.visible = !!p.wind
      if (p.wind) {
        a.danger.position.set(p.tx, 0.046, p.tz)
        a.danger.scale.setScalar(p.r)
        if (p.wind <= 0.32 && !a.motion) a.motion = { i: 0, step: 1, duration: 0.54, age: 0 }
      }
    }
    frame.players.forEach((p) => up(p, 'hero'))
    frame.mobs.forEach((m) => up(m, m.boss ? 'boss' : m.runner ? 'hound' : m.mage ? 'mage' : 'mob'))
    for (const [k, a] of actors)
      if (!seen.has(k)) {
        if (k.startsWith('m')) {
          if (!a.dying) {
            a.dying = { time: 0, size: a.root.scale.clone() }
            a.label.remove()
            a.danger.visible = false
            a.velocity = null
          }
        } else {
          remove(a)
          actors.delete(k)
        }
      }
    let contactTime = 0
    for (const e of frame.events) {
      if (e.type === 'hit') {
        queueHit(e, contactTime)
        const target = actors.get('m' + e.id)
        if (target?.dying) target.dying.delay = contactTime
      } else if (e.type === 'cast') {
        const a = actors.get('p' + e.id)
        if (!a) continue
        const duration = span(e.i, a.p.form)
        a.motion = { ...e, duration, age: 0 }
        contactTime = e.i === 4 ? 0 : duration * 0.375
        if (e.id === id && e.i !== 4) focus = 1.65
        queueHit(e, contactTime)
      } else if (e.drop && e.id === me) queueHit(e, contactTime + 0.12)
      else if (e.type === 'pickup') magic({ ...e, i: 4 })
      else if (e.type === 'hurt' || e.type === 'burst') contact(e)
    }
    if (!live) {
      live = true
      last = performance.now()
      requestAnimationFrame(loop)
    }
  }
  function loop(time) {
    if (!live) return
    const dt = Math.min(0.12, (time - last) / 1000),
      t = time / 1000
    last = time
    for (let i = impacts.length - 1; i >= 0; i--) {
      const item = impacts[i]
      item.wait -= Math.min(0.082, dt)
      if (item.wait <= 0) {
        contact(item.e)
        impacts.splice(i, 1)
      }
    }
    const hero = actors.get('p' + me)
    const damp = 1 - Math.exp(-21 * dt)
    for (const a of actors.values()) {
      const { p, root } = a
      const alpha = a.velocity ? T.MathUtils.clamp((time - a.velocity.time) / 1000, 0, 0.08) : 0
      const weight = a.motion?.i === 1 || a.motion?.i === 4 ? 1 - Math.exp(-13 * dt) : damp
      root.position.x += (p.x + alpha * (a.velocity?.x || 0) - root.position.x) * weight
      root.position.z += (p.z + alpha * (a.velocity?.z || 0) - root.position.z) * weight
      root.rotation.y += angle(root.rotation.y, p.yaw) * damp
      a.shadow.position.set(root.position.x, 0.02, root.position.z)
      if (a.motion) {
        a.motion.age += Math.min(dt, 0.082)
        if (a.motion.age >= a.motion.duration) a.motion = null
      }
      a.flash = Math.max(0, a.flash - dt * 4)
      a.animate(t + p.id, p, dt, a.motion, a.flash)
      a.retinue?.move(t + p.id, dt, p, a.motion)
      a.trail?.update(a.bones.blade, a.motion, dt, qualities[p.tiers?.[0]]?.color)
      if (a.dying) {
        const d = a.dying
        d.time += Math.min(dt, 0.082)
        const k = T.MathUtils.smoothstep(d.time - (d.delay || 0), 0, 0.39)
        root.rotation.x = -k * 1.4
        root.scale.copy(d.size).multiplyScalar(1 - 0.92 * k * k)
        root.position.y += 0.27 * Math.sin(k * pi)
        a.shadow.scale.setScalar(1 - k)
        if (k >= 1) {
          remove(a)
          actors.delete('m' + p.id)
        }
      }
    }
    const { p, root } = hero
    focus -= dt
    if (
      latest.mode !== 1 &&
      (!p.moving || p.auto) &&
      time - drag > 1100 &&
      (p.auto || focus > 0 || latest.delay)
    ) {
      const aim = latest.delay ? Math.atan2(p.x, p.z) : p.yaw - pi
      yaw += angle(yaw, aim) * (1 - Math.exp(-dt * 3.6))
    }
    combat += ((p.auto || focus > 0 || p.form ? 1 : 0) - combat) * (1 - Math.exp(-dt * 3))
    const pitch = Math.min(
      1.18,
      tilt +
        (latest.mode === 3 || latest.mode === 4
          ? -0.105 + 0.33 * combat
          : latest.mode === 1
            ? 0.245
            : latest.mode === 2
              ? 0.115 + 0.2 * combat
              : combat * 0.31),
    )
    const d =
      (latest.mode === 3 || latest.mode === 4
        ? 6.45 + 2.6 * combat
        : latest.mode === 1
          ? 8.55
          : latest.mode === 2
            ? 8.2
            : 5.06 + combat * 2.37) * (camera.aspect < 1 ? 1.23 : 1)
    camera.position.set(
      root.position.x + d * Math.sin(yaw) * Math.cos(pitch),
      1.72 + d * Math.sin(pitch) + combat * 0.42,
      root.position.z + d * Math.cos(yaw) * Math.cos(pitch),
    )
    camera.position.y += shake * (Math.random() - 0.5)
    shake *= Math.exp(-dt * 8)
    camera.rotation.set(-pitch, yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
    for (const a of actors.values())
      if (a !== hero && !a.dying)
        place(
          a.label,
          camera,
          a.root.position.x,
          a.p.boss ? 4.9 : a.p.runner ? 1.76 : 2.66,
          a.root.position.z,
        )
    for (let j = fx.length - 1; j >= 0; j--) {
      const f = fx[j]
      f.life += dt
      if (f.life >= f.duration) {
        scene.remove(f.obj)
        f.obj.material.dispose()
        if (f.obj.isPoints) f.obj.geometry.dispose()
        fx.splice(j, 1)
      } else f.fn(f.obj, f.life / f.duration)
    }
    flash.intensity *= Math.exp(-dt * 7)
    animateScene(t, camera, latest.mode, latest.wave)
    updateObjects(latest, t)
    if (latest.mode === 1 || latest.mode === 2)
      radar(document.getElementById('radar'), latest, p, yaw)
    renderer.render(scene, camera)
    requestAnimationFrame(loop)
  }
  function stop() {
    live = false
    yaw = 0
    tilt = 0.28
    combat = 0
    focus = 0
    for (const a of actors.values()) remove(a)
    actors.clear()
    stopEffects()
  }
  function stopEffects() {
    impacts.length = 0
    shake = flash.intensity = 0
    for (const el of labels.querySelectorAll('.damage')) el.remove()
    fx.forEach((f) => {
      scene.remove(f.obj)
      f.obj.material.dispose()
      if (f.obj.isPoints) f.obj.geometry.dispose()
    })
    fx.length = 0
  }
  return {
    sync,
    turn,
    resize,
    stop,
    get yaw() {
      return yaw
    },
  }
}
