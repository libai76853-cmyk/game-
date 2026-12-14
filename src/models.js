import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export function node(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
const metal = new T.MeshPhongMaterial({
  vertexColors: true,
  shininess: 38,
  specular: 0x56536a,
  flatShading: true,
  side: T.DoubleSide,
})
const lit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
// Batch each rigid body part into a single vertex-coloured draw call.
export function sculpt(parent, fn, glow = false) {
  const parts = []
  function put(g, c, x = 0, y = 0, z = 0) {
    if (g.index) {
      const tmp = g
      g = g.toNonIndexed()
      tmp.dispose()
    }
    g.deleteAttribute('uv')
    g.translate(x, y, z)
    const color = new T.Color(c),
      rgb = []
    for (let i = 0; i < g.attributes.position.count; i++) rgb.push(color.r, color.g, color.b)
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    parts.push(g)
  }
  function ball(c, x, y, z, w, h, d, detail = 0) {
    put(new T.IcosahedronGeometry(1, detail).scale(w, h, d), c, x, y, z)
  }
  function rod(c, a, b, r, s = 0, n = 6) {
    const A = new T.Vector3(...a),
      B = new T.Vector3(...b),
      dir = B.clone().sub(A)
    const g = new T.CylinderGeometry(s, r, dir.length(), n)
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()),
    )
    put(g, c, ...A.lerp(B, 0.5).toArray())
  }
  function face(c, ...points) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3))
    g.computeVertexNormals()
    put(g, c)
  }
  fn({ ball, rod, face, put })
  const geometry = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  return mesh(parent, geometry, glow ? lit : metal)
}
