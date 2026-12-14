import * as T from 'three'
// Dynamic ribbon from samples of the real blade in world space.
export function swordTrail(scene) {
  const count = 15,
    geo = new T.PlaneGeometry(1, 1, 1, count - 1),
    points = geo.attributes.position
  const colors = []
  for (let i = 0; i < count; i++) {
    const f = (1 - i / (count - 1)) ** 1.7
    colors.push(f * 0.18, f * 0.09, f * 0.012, f, f * 0.88, f * 0.39)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mat = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
  })
  const ribbon = new T.Mesh(geo, mat)
  ribbon.frustumCulled = false
  scene.add(ribbon)
  const samples = [],
    v = new T.Vector3()
  return {
    update(blade, motion, dt, tint = 0xffefa3) {
      for (const p of samples) p.time += dt
      for (; samples.length && samples.at(-1).time > 0.155;) samples.pop()
      if (motion && motion.i < 2 && motion.age < motion.duration * 0.81) {
        const pos = (z) => blade.localToWorld(v.set(0, 0, z)).clone()
        samples.unshift({ a: pos(0.53), b: pos(1.85), time: 0 })
        mat.color.set(motion.i === 1 ? 0x47dfff : tint)
      }
      ribbon.visible = samples.length > 1
      if (!ribbon.visible) return
      mat.opacity = 1 - samples[0].time / 0.155
      for (let i = 0; i < count; i++) {
        const p = samples[Math.min(samples.length - 1, i)]
        points.setXYZ(2 * i, ...p.a.toArray())
        points.setXYZ(2 * i + 1, ...p.b.toArray())
      }
      points.needsUpdate = true
    },
    dispose() {
      ribbon.removeFromParent()
      mat.dispose()
      geo.dispose()
    },
  }
}
