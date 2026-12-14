import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { node, mesh } from './models.js'
import { animateRig } from './motion.js'

const tau = Math.PI * 2,
  clamp = T.MathUtils.clamp
const ink = 0x10152a,
  steel = 0x53617e,
  gold = 0xf1b461,
  bronze = 0x93552e,
  white = 0xf2f6ff,
  ice = 0x5afaff
function fabric(src) {
  if (typeof document === 'undefined') return null
  const map = new T.TextureLoader().load(src)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
const plate = new T.MeshPhongMaterial({
  map: fabric('/art/armor.webp'),
  vertexColors: true,
  side: T.DoubleSide,
  shininess: 60,
  specular: 0x858392,
})
// One material per joint. UVs outside the atlas distinguish trim and emissive gems.
plate.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <map_fragment>',
      `
   #ifdef USE_MAP
    if(vMapUv.x>=0.0)diffuseColor*=texture2D(map,vMapUv);
   #endif
 `,
    )
    .replace(
      '#include <opaque_fragment>',
      `
   float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0), 3.0);
   vec3 reflected=reflect(-normalize(vViewPosition), normal);
   float glint=pow(max(0.,1.-abs(reflected.y-.45)),12.);
   outgoingLight+=edge*vec3(.165,.275,.42)+glint*(diffuseColor.rgb+.045)*.75;
   #ifdef USE_MAP
     if(vMapUv.x < -1.5)outgoingLight = diffuseColor.rgb*1.4;
   #endif
   #include <opaque_fragment>
 `,
    )
}
const robe = new T.MeshPhongMaterial({
  map: fabric('/art/robe.webp'),
  side: T.DoubleSide,
  shininess: 14,
  specular: 0x303354,
  color: new T.Color(1.48, 1.42, 1.35),
})
function part(joint, build) {
  const batch = []
  function add(g, c, style = 0) {
    const uv = g.attributes.uv,
      colors = new Float32Array(uv.count * 3),
      color = new T.Color(c)
    for (let i = 0; i < uv.count; i++) {
      if (style !== 1) uv.setXY(i, style === 2 ? -2 : -1, 0)
      color.toArray(colors, 3 * i)
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    batch.push(g)
  }
  function ball(c, x, y, z, a, b, d, style = 0, n = 12) {
    add(new T.SphereGeometry(1, n, 8).scale(a, b, d).translate(x, y, z), c, style)
  }
  // Cross sections of custom-fitted, fluted plate. The last column shapes the hem.
  function shell(c, rings, style = 0, n = 24, ridge = 0) {
    const pos = [],
      uv = [],
      idx = []
    rings.forEach(([y, w, d, x = 0, z = 0, hem = 0], k) => {
      for (let j = 0; j <= n; j++) {
        const a = (tau * j) / n,
          f = 1 + ridge * Math.cos(8 * a)
        pos.push(
          x + w * Math.sin(a) * f,
          y + hem * Math.abs(Math.cos(a)) ** 5,
          z + d * Math.cos(a) * f,
        )
        uv.push(j / n, k / (rings.length - 1))
        const i = k * (n + 1) + j
        if (j && k) idx.push(i - n - 2, i - n - 1, i, i - n - 2, i, i - 1)
      }
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g, c, style)
  }
  // Smooth swept, tapered strips for raised tracery, hair, horns, feathers.
  function trace(c, points, r = 0.01, end = r, style = 0, flat = 1) {
    const path = points.map((v) => new T.Vector3(...v))
    if (points.length === 2) path.splice(1, 0, path[0].clone().lerp(path[1], 0.5))
    const steps = (points.length - 1) * 3
    const g = new T.TubeGeometry(new T.CatmullRomCurve3(path), steps, 1, 6, false)
    const pos = g.attributes.position
    for (let i = 0; i <= steps; i++) {
      const k = i / steps,
        v = g.parameters.path.getPointAt(k),
        w = r + (end - r) * k
      for (let j = 0; j <= 6; j++) {
        const m = i * 7 + j
        pos.setXYZ(
          m,
          v.x + (pos.getX(m) - v.x) * w,
          v.y + (pos.getY(m) - v.y) * w,
          v.z + (pos.getZ(m) - v.z) * w * flat,
        )
      }
    }
    if (flat !== 1) g.computeVertexNormals()
    add(g, c, style)
  }
  build({ add, ball, shell, trace })
  const g = mergeGeometries(batch)
  batch.forEach((b) => b.dispose())
  const obj = mesh(joint, g, plate)
  obj.castShadow = true
  return obj
}
function joint(base, name, ...at) {
  const j = node(base, ...at)
  j.name = name
  return j
}
function helm(head, demon, boss) {
  const trim = demon ? 0xae5066 : gold
  part(head, ({ shell, trace, ball }) => {
    shell(
      ink,
      [
        [-0.17, 0.058, 0.07, 0, 0.034],
        [-0.09, 0.143, 0.132],
        [0.008, 0.159, 0.155],
        [0.083, 0.16, 0.17],
        [0.158, 0.112, 0.133],
        [0.2, 0.01, 0.015],
      ],
      1,
    )
    shell(steel, [
      [-0.16, 0.045, 0.069, 0, 0.053],
      [-0.105, 0.121, 0.097, 0, 0.041],
      [-0.04, 0.156, 0.15, 0, 0.02],
      [0.009, 0.157, 0.164, 0, 0.024, -0.033],
    ])
    shell(
      white,
      [
        [0.018, 0.173, 0.185, 0, -0.003, -0.01],
        [0.105, 0.165, 0.17],
        [0.18, 0.119, 0.13],
        [0.21, 0.01, 0.027],
      ],
      1,
    )
    for (const s of [-1, 1]) {
      trace(
        trim,
        [
          [0, 0.008, 0.183],
          [s * 0.082, 0.038, 0.166],
          [s * 0.153, 0.057, 0.07],
          [s * 0.156, 0.08, -0.057],
        ],
        0.016,
        0.009,
      )
      trace(
        demon ? 0xff3b61 : ice,
        [
          [s * 0.01, -0.003, 0.184],
          [s * 0.08, 0.012, 0.162],
          [s * 0.135, 0.033, 0.097],
        ],
        0.013,
        0.004,
        2,
      )
      trace(
        trim,
        [
          [0, -0.166, 0.124],
          [s * 0.102, -0.09, 0.137],
          [s * 0.157, -0.012, 0.068],
          [s * 0.177, 0.097, -0.053],
        ],
        0.008,
        0.016,
      )
      for (let j = 0; j < 4; j++) {
        let x = s * (0.03 + j * 0.019)
        trace(
          ink,
          [
            [x, -0.052 + j * 0.005, 0.175 - 0.008 * j],
            [x * 0.83, -0.127 + j * 0.012, 0.15 - j * 0.006],
          ],
          0.007,
          0.004,
        )
      }
      ball(trim, s * 0.16, 0.012, -0.018, 0.027, 0.07, 0.07)
      ball(ink, s * 0.181, 0.012, -0.018, 0.018, 0.054, 0.053)
      ball(demon ? 0xff2956 : ice, s * 0.193, 0.012, -0.018, 0.012, 0.028, 0.028, 2)
      if (demon) {
        trace(
          trim,
          [
            [s * 0.13, 0.06, 0],
            [s * 0.32, 0.18, -0.03],
            [s * 0.37, 0.39, -0.075],
            [s * 0.25, 0.54, 0.01],
          ],
          0.082,
          0.001,
        )
        if (boss)
          trace(
            bronze,
            [
              [s * 0.09, 0.1, 0.11],
              [s * 0.174, 0.33, 0.19],
              [s * 0.12, 0.59, 0.16],
            ],
            0.056,
            0.002,
          )
      } else {
        for (let j = 0; j < 4; j++)
          trace(
            j % 2 ? gold : white,
            [
              [s * 0.152, 0.046 - j * 0.013, 0.01],
              [s * 0.191, 0.15 - j * 0.04, -0.095],
              [s * (0.22 + j * 0.009), 0.332 - j * 0.075, -0.24 - j * 0.028],
            ],
            0.029,
            0.001,
          )
      }
    }
    trace(
      trim,
      [
        [0, -0.17, 0.12],
        [0, -0.018, 0.196],
        [0, 0.083, 0.18],
        [0, 0.209, 0.06],
        [0, 0.22, -0.093],
      ],
      0.01,
      0.023,
    )
    trace(
      trim,
      [
        [0, 0.082, 0.187],
        [0, 0.19, 0.155],
        [0, 0.345, 0.072],
      ],
      0.027,
      0.001,
    )
    ball(demon ? 0xff3866 : ice, 0, 0.092, 0.194, 0.017, 0.039, 0.014, 2)
  })
  if (demon) return
  part(head, ({ ball }) => ball(gold, 0, 0.224, -0.107, 0.069, 0.082, 0.086))
  const mane = joint(head, 'mane', 0, 0.15, -0.08)
  part(mane, ({ trace }) => {
    for (let j = -16; j <= 16; j++) {
      const q = j / 16,
        f = Math.sin(9 * j) * 0.037,
        h = 0.59 + 0.13 * Math.cos(j * 1.7)
      trace(
        [0xb4cbe7, 0xf1f6ff, 0xdbebff, 0x93a8c8][(j + 16) % 4],
        [
          [q * 0.041, 0.011, 0.02],
          [q * 0.058, 0.136 + f * 0.76, -0.151],
          [q * 0.072 + 0.039, 0.069 + f, -0.269],
          [q * 0.109 + 0.115, -0.224, -0.355 + f],
          [q * 0.183 + 0.24, -h, -0.47 + f],
        ],
        0.026,
        0.001,
        0,
        0.78,
      )
    }
  })
}
function torso(chest, demon, boss) {
  const trim = demon ? 0x994457 : gold
  part(chest, ({ shell, trace, ball }) => {
    shell(ink, [
      [0, 0.176, 0.124],
      [0.28, 0.21, 0.15],
      [0.53, 0.292, 0.157],
      [0.62, 0.147, 0.119],
    ])
    shell(ink, [
      [0.53, 0.105, 0.1],
      [0.81, 0.092, 0.094],
    ])
    for (let i = 0; i < 4; i++) {
      const y = i * 0.073,
        w = 0.19 + 0.014 * i
      shell(
        white,
        [
          [y, w, 0.148 + i * 0.012, 0, 0, -0.056],
          [y + 0.11, w + 0.02, 0.15 + i * 0.013],
        ],
        1,
        24,
        0.05,
      )
      shell(trim, [
        [y - 0.01, w + 0.003, 0.15 + i * 0.012, 0, 0, -0.056],
        [y + 0.014, w + 0.007, 0.157 + i * 0.012, 0, 0, -0.056],
      ])
    }
    shell(
      white,
      [
        [0.31, 0.24, 0.166, 0, 0, -0.1],
        [0.39, 0.298, 0.21, 0, 0.014],
        [0.463, 0.319, 0.216, 0, 0.017],
        [0.55, 0.31, 0.18],
        [0.62, 0.164, 0.144],
      ],
      1,
      32,
      0.025,
    )
    shell(trim, [
      [0.566, 0.223, 0.175],
      [0.64, 0.23, 0.192],
      [0.66, 0.245, 0.189],
    ])
    shell(ink, [
      [0.585, 0.233, 0.18],
      [0.64, 0.24, 0.193],
    ])
    for (let s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        trace(
          i === 1 ? bronze : trim,
          [
            [0, 0.244 + i * 0.071, 0.207 + i * 0.015],
            [s * 0.125, 0.312 + i * 0.066, 0.19],
            [s * 0.26, 0.424 + i * 0.05, 0.14],
            [s * 0.306, 0.54, 0.07],
          ],
          0.013,
          0.005,
        )
        trace(
          trim,
          [
            [s * 0.135, 0.368 + i * 0.048, 0.197],
            [s * 0.197, 0.407 + i * 0.039, 0.19],
            [s * 0.226, 0.484 + i * 0.027, 0.167],
          ],
          0.008,
          0.001,
        )
      }
    }
    trace(
      trim,
      [
        [0, 0.025, 0.187],
        [0, 0.293, 0.226],
        [0, 0.46, 0.245],
        [0, 0.604, 0.165],
      ],
      0.011,
      0.023,
    )
    ball(trim, 0, 0.463, 0.244, 0.083, 0.118, 0.038)
    ball(demon ? 0xff2458 : ice, 0, 0.46, 0.267, 0.047, 0.079, 0.031, 2)
    if (boss)
      for (let i = -2; i <= 2; i++)
        trace(
          bronze,
          [
            [i * 0.09, 0.45, -0.121],
            [i * 0.2, 0.744, -0.29],
            [i * 0.25, 0.97, -0.347],
          ],
          0.08,
          0.002,
        )
  })
}
function shoulder(arm, s, demon, boss) {
  const trim = demon ? 0xbd5261 : gold
  part(arm, ({ shell, trace, ball }) => {
    ball(ink, 0, -0.13, 0, 0.099, 0.219, 0.106)
    for (let j = 2; j >= 0; j--) {
      const y = 0.018 - 0.071 * j,
        x = s * (0.061 + j * 0.013),
        r = 0.19 - 0.015 * j
      shell(
        white,
        [
          [y - 0.021, r, 0.199, x, 0, -0.062],
          [y + 0.06, r * 1.07, 0.194, x],
          [y + 0.146, r * 0.81, 0.159, x],
          [y + 0.185, 0.07, 0.088, x],
          [y + 0.192, 0.003, 0.003, x],
        ],
        1,
        20,
        0.035,
      )
      shell(
        trim,
        [
          [y - 0.03, r + 0.003, 0.201, x, 0, -0.062],
          [y - 0.007, r + 0.009, 0.209, x, 0, -0.062],
        ],
        0,
        20,
        0.035,
      )
    }
    for (let i = -1; i <= 1; i++) {
      const z = i * 0.102
      trace(
        trim,
        [
          [s * 0.008, 0.159, z],
          [s * 0.161, 0.177 - 0.032 * Math.abs(i), z],
          [s * 0.28, 0.212, z],
          [s * (0.4 - 0.037 * Math.abs(i)), 0.356 - 0.08 * Math.abs(i), z - 0.074],
        ],
        0.035,
        0.001,
      )
      if (demon)
        trace(
          steel,
          [
            [s * 0.105, 0.112, z],
            [s * 0.262, 0.209, z],
            [s * 0.46, boss ? 0.609 : 0.429, z - 0.12],
          ],
          0.071,
          0.001,
        )
    }
    for (const t of [-1, 1]) {
      trace(
        trim,
        [
          [s * -0.082, 0.105, t * 0.135],
          [s * 0.045, 0.076, t * 0.207],
          [s * 0.17, 0.143, t * 0.14],
        ],
        0.013,
        0.008,
      )
      ball(trim, s * 0.074, 0.034, t * 0.2, 0.048, 0.062, 0.019)
      ball(demon ? 0xff2b68 : ice, s * 0.074, 0.034, t * 0.218, 0.025, 0.036, 0.013, 2)
    }
  })
}

function limb(parent, s, demon, boss) {
  const trim = demon ? 0xb84464 : gold
  const arm = joint(parent.chest, 'arm' + s, s * 0.324, 0.527, 0)
  shoulder(arm, s, demon, boss)
  const elbow = joint(arm, 'elbow' + s, 0, -0.35, 0)
  part(elbow, ({ shell, trace, ball }) => {
    ball(steel, 0, -0.013, 0, 0.102, 0.11, 0.103)
    shell(
      white,
      [
        [-0.3, 0.073, 0.071],
        [-0.16, 0.096, 0.093],
        [-0.065, 0.118, 0.102],
        [0.049, 0.117, 0.109, 0, 0, -0.054],
      ],
      1,
      16,
      0.04,
    )
    for (let y of [-0.291, -0.248, -0.034]) {
      const w = y > -0.1 ? 0.122 : 0.085
      shell(trim, [
        [y, w, w],
        [y + 0.016, w, w],
      ])
    }
    trace(
      trim,
      [
        [s * 0.072, -0.29, 0],
        [s * 0.119, -0.118, 0],
        [s * 0.172, 0.077, -0.07],
      ],
      0.008,
      0.014,
    )
  })
  const hand = joint(elbow, 'hand' + s, 0, -0.304, 0)
  part(hand, ({ ball, trace }) => {
    ball(ink, 0, -0.066, 0, 0.065, 0.105, 0.079)
    for (let j = 0; j < 4; j++) {
      const y = -0.025 - j * 0.035
      ball(steel, s * 0.02, y, 0.027, 0.063, 0.024, 0.066)
      if (demon)
        trace(
          0xff7086,
          [
            [0, y, 0.051],
            [s * 0.076, y - 0.029, 0.177],
            [s * 0.102, y - 0.162, 0.326],
          ],
          0.026,
          0.001,
        )
    }
    ball(trim, -s * 0.048, -0.059, 0.059, 0.036, 0.054, 0.033)
  })
  if (s < 0 && !demon) weapon(hand)

  const leg = joint(parent.hips, 'leg' + s, s * 0.134, 0, 0)
  part(leg, ({ shell, trace }) => {
    shell(ink, [
      [-0.466, 0.085, 0.092],
      [-0.208, 0.125, 0.129],
      [0.054, 0.147, 0.152],
    ])
    for (let j = 2; j >= 0; j--) {
      const y = -0.081 * j
      shell(
        white,
        [
          [y - 0.127, 0.134, 0.156, s * 0.033, 0, -0.036],
          [y, 0.136, 0.143],
        ],
        1,
        16,
      )
      shell(
        trim,
        [
          [y - 0.14, 0.136, 0.159, s * 0.035, 0, -0.036],
          [y - 0.123, 0.138, 0.162, s * 0.035, 0, -0.036],
        ],
        0,
        16,
      )
    }
    trace(
      trim,
      [
        [s * 0.17, -0.19, 0.102],
        [s * 0.128, -0.3, 0.079],
        [s * 0.059, -0.441, 0.083],
      ],
      0.014,
      0.004,
    )
  })
  const shin = joint(leg, 'shin' + s, 0, -0.47, 0)
  part(shin, ({ ball, shell, trace }) => {
    shell(
      white,
      [
        [-0.46, 0.079, 0.081],
        [-0.32, 0.086, 0.086],
        [-0.16, 0.11, 0.121],
        [-0.06, 0.102, 0.116],
        [0, 0.085, 0.084],
      ],
      1,
      18,
      0.05,
    )
    ball(ink, 0, 0, 0, 0.105, 0.104, 0.114)
    ball(trim, 0, 0, 0.072, 0.118, 0.146, 0.092)
    ball(steel, 0, 0, 0.098, 0.105, 0.14, 0.082)
    trace(
      trim,
      [
        [0, -0.415, 0.085],
        [0, -0.171, 0.13],
        [0, 0.039, 0.182],
        [0, 0.156, 0.109],
      ],
      0.012,
      0.003,
    )
  })
  const foot = joint(shin, 'foot' + s, 0, -0.47, 0)
  part(foot, ({ ball, shell }) => {
    ball(ink, 0, -0.027, 0.055, 0.098, 0.092, 0.197)
    ball(steel, 0, -0.04, 0.14, 0.102, 0.076, 0.154)
    shell(trim, [
      [-0.029, 0.107, 0.125],
      [-0.008, 0.108, 0.114],
      [0.004, 0.097, 0.106],
    ])
  })
}
function weapon(hand) {
  const blade = joint(hand, 'blade', 0, -0.075, 0.032)
  part(blade, ({ trace, ball, add }) => {
    trace(
      ink,
      [
        [0, 0, -0.32],
        [0, 0, 0.19],
      ],
      0.036,
    )
    for (let j = 0; j < 7; j++)
      trace(
        gold,
        [
          [0, 0, -0.29 + j * 0.066],
          [0, 0, -0.275 + j * 0.066],
        ],
        0.038,
      )
    ball(gold, 0, 0, -0.32, 0.063, 0.063, 0.088)
    for (let t of [-1, 1]) {
      // A diamond-section blade with a recessed luminous fuller.
      for (let s of [-1, 1]) {
        const g = new T.BufferGeometry()
        g.setAttribute(
          'position',
          new T.Float32BufferAttribute(
            [
              s * 0.036,
              0,
              0.19,
              0,
              t * 0.138,
              0.33,
              0,
              t * 0.059,
              1.49,
              s * 0.019,
              0,
              1.49,
              0,
              0,
              1.85,
            ],
            3,
          ),
        )
        g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(10), 2))
        g.setIndex([0, 1, 2, 0, 2, 3, 2, 3, 4])
        g.computeVertexNormals()
        add(g, t === 1 ? white : steel)
        trace(
          lightGold,
          [
            [0, t * 0.138, 0.33],
            [0, t * 0.059, 1.49],
            [0, 0, 1.85],
          ],
          0.011,
          0.002,
        )
        trace(
          ice,
          [
            [s * 0.039, 0, 0.27],
            [s * 0.021, 0, 1.49],
            [0, 0, 1.85],
          ],
          0.014,
          0.005,
          2,
        )
        trace(
          gold,
          [
            [0, t * 0.021, 0.193],
            [0, t * 0.175, 0.178],
            [0, t * 0.338, 0.301],
            [0, t * 0.375, 0.4],
          ],
          0.048,
          0.001,
        )
        trace(
          gold,
          [
            [0, t * 0.153, 0.19],
            [0, t * 0.105, 0.367],
            [0, t * 0.073, 0.59],
          ],
          0.031,
          0.001,
        )
      }
    }
    ball(gold, 0, 0, 0.223, 0.092, 0.111, 0.185)
    ball(ice, 0, 0, 0.235, 0.099, 0.064, 0.091, 2)
  })
}
const lightGold = 0xffe5a7
function wing(chest, s, demon) {
  const w = joint(chest, 'wing' + s, s * 0.158, 0.529, -0.214)
  part(w, ({ trace }) => {
    trace(
      demon ? 0xaa294d : gold,
      [
        [0, 0, 0],
        [s * 0.73, 0.53, -0.31],
        [s * 1.19, 0.94, -0.44],
        [s * 2.2, 1.43, -0.66],
      ],
      0.108,
      0.001,
    )
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 14; i++) {
        const u = i / 13,
          k = 1 - j * 0.23,
          x = 1.21 - u * 1.1,
          y = 0.93 - u * 0.91
        const z = -0.4 + u * 0.3 - 0.085 * j
        const d = k * (1.37 - 0.32 * u),
          rise = k * (0.53 - 2.14 * u)
        trace(
          demon ? (j % 2 ? 0x99244e : 0x461331) : [0xffb52b, 0xffdf78, 0xfff8cc][j],
          [
            [s * x, y, z],
            [s * (x + d * 0.32), y + rise * 0.35 - 0.154, z - 0.27],
            [s * (x + d * 0.72), y + rise * 0.71 - 0.175, z - 0.48],
            [s * (x + d), y + rise, z - 0.71],
          ],
          0.115 - 0.012 * j,
          0.003,
          demon ? 0 : 2,
          0.36,
        )
      }
  })
}
function cape(chest) {
  const c = joint(chest, 'cloak', 0, 0.608, -0.175)
  const g = new T.PlaneGeometry(1, 1, 26, 20)
  const obj = mesh(c, g, robe)
  obj.name = 'cloth'
  obj.castShadow = true
}
function buildRig(kind) {
  const demon = kind !== 'hero',
    boss = kind === 'boss'
  if (kind === 'hound') return hound()
  const root = new T.Group()
  const hips = joint(root, 'hips', 0, 1.04, 0),
    chest = joint(hips, 'chest', 0, 0.022, 0)
  torso(chest, demon, boss)
  const head = joint(chest, 'head', 0, 0.799, 0.025)
  helm(head, demon, boss)
  for (const s of [-1, 1]) {
    limb({ hips, chest }, s, demon, boss)
    if (!demon || boss) wing(chest, s, demon)
  }
  if (!demon) cape(chest)
  if (kind === 'mage') {
    part(chest, ({ shell, ball, trace }) => {
      shell(
        0x984dcd,
        [
          [-0.955, 0.42, 0.41, 0, 0, 0.13],
          [-0.566, 0.32, 0.27],
          [0, 0.229, 0.212],
          [0.21, 0.203, 0.211],
        ],
        1,
      )
      shell(0x9937ac, [
        [-0.92, 0.42, 0.41],
        [-0.881, 0.405, 0.402],
      ])
      for (let s of [-1, 1]) {
        trace(
          0xd992ff,
          [
            [s * 0.236, 0.45, -0.1],
            [s * 0.42, 0.68, -0.14],
            [s * 0.56, 1.12, -0.17],
          ],
          0.046,
          0.002,
          2,
        )
        ball(0xff66ec, s * 0.53, 0.82, -0.09, 0.048, 0.09, 0.048, 2)
      }
    })
    const staff = root.getObjectByName('hand1')
    part(staff, ({ trace, ball }) => {
      trace(
        bronze,
        [
          [0, -0.88, 0],
          [0, 0.86, 0.5],
        ],
        0.028,
        0.031,
      )
      ball(0xf348ff, 0, 0.904, 0.514, 0.105, 0.17, 0.105, 2)
      for (let s of [-1, 1])
        trace(
          gold,
          [
            [0, 0.688, 0.43],
            [s * 0.16, 0.85, 0.497],
            [s * 0.119, 1.12, 0.59],
          ],
          0.047,
          0.005,
        )
    })
  }
  if (demon) root.scale.setScalar(boss ? 1.72 : 0.95)
  return root
}
const library = new Map()
export function actor(kind) {
  if (!library.has(kind)) library.set(kind, buildRig(kind))
  const root = library.get(kind).clone()
  const bones = {}
  root.traverse((b) => {
    if (b.name) bones[b.name] = b
  })
  if (bones.cloth) bones.cloth.geometry = bones.cloth.geometry.clone()
  return {
    root,
    bones,
    animate: kind === 'hound' ? animateHound(root, bones) : animateRig(root, bones, kind),
    dispose: () => bones.cloth?.geometry.dispose(),
  }
}

// Quadruped with opposing leg pairs, a flexible spine and a trailing tail.
function hound() {
  const root = new T.Group(),
    spine = joint(root, 'spine', 0, 0.772, 0)
  part(spine, ({ trace, ball }) => {
    ball(ink, 0, 0, 0, 0.263, 0.262, 0.67)
    ball(steel, 0, 0.05, 0.338, 0.307, 0.317, 0.343, 1)
    for (let s of [-1, 1])
      for (let j = 0; j < 6; j++) {
        const z = 0.46 - j * 0.16
        trace(
          0xb1294a,
          [
            [s * 0.12, 0.14, z],
            [s * 0.209, 0.31, z - 0.08],
            [s * 0.27, 0.396 - j * 0.019, z - 0.226],
          ],
          0.093,
          0.002,
        )
      }
  })
  const head = joint(spine, 'jaw', 0, 0.104, 0.567)
  part(head, ({ trace, ball }) => {
    ball(steel, 0, 0, 0.09, 0.216, 0.236, 0.292, 1)
    ball(ink, 0, -0.066, 0.31, 0.161, 0.116, 0.174)
    ball(0xff4118, 0, -0.146, 0.29, 0.114, 0.048, 0.147, 2)
    for (let s of [-1, 1]) {
      trace(
        0x6c425e,
        [
          [s * 0.11, 0.148, 0.07],
          [s * 0.21, 0.39, -0.078],
        ],
        0.09,
        0.006,
      )
      trace(
        0xff5123,
        [
          [s * 0.064, 0.032, 0.333],
          [s * 0.198, 0.114, 0.194],
        ],
        0.034,
        0.018,
        2,
      )
      trace(
        0xffdfb8,
        [
          [s * 0.105, -0.074, 0.379],
          [s * 0.096, -0.24, 0.39],
        ],
        0.038,
        0.002,
      )
    }
  })
  const tail = joint(spine, 'tail', 0, 0.062, -0.507)
  part(tail, ({ trace }) =>
    trace(
      0x981e48,
      [
        [0, 0, 0],
        [0, 0.072, -0.36],
        [0, 0.31, -0.52],
        [0, 0.393, -0.73],
      ],
      0.114,
      0.001,
    ),
  )
  for (let s of [-1, 1])
    for (let j of [-1, 1]) {
      const leg = joint(spine, 'limb' + s + j, s * 0.2, -0.035, j * 0.394)
      part(leg, ({ ball, trace }) => {
        ball(ink, 0, -0.14, 0, 0.133, 0.246, 0.132)
        trace(
          steel,
          [
            [0, 0, 0],
            [0, -0.35, -j * 0.072],
          ],
          0.125,
          0.078,
        )
      })
      const ankle = joint(leg, 'paw' + s + j, 0, -0.35, -j * 0.072)
      part(ankle, ({ trace, ball }) => {
        trace(
          0x61273c,
          [
            [0, 0, 0],
            [0, -0.316, j * 0.066],
          ],
          0.084,
          0.059,
        )
        ball(ink, 0, -0.313, 0.095, 0.094, 0.079, 0.152)
      })
    }
  return root
}
function animateHound(root, b) {
  let run = 0,
    tick = 0
  return (t, p, dt, motion, flinch = 0) => {
    run += (Number(p.moving) - run) * (1 - Math.exp(-dt * 12))
    tick += dt * 10
    const bite = motion ? Math.sin((PI2 * motion.age) / motion.duration) : 0
    b.spine.position.y = 0.767 + 0.061 * run * Math.cos(tick * 2)
    b.spine.rotation.x = -0.19 * flinch + 0.11 * bite + 0.08 * run * Math.sin(tick)
    b.jaw.rotation.x = 0.55 * bite
    b.tail.rotation.y = Math.sin(t * 5) * 0.62
    for (let s of [-1, 1])
      for (let j of [-1, 1]) {
        const a = s * j * Math.sin(tick) * run
        b['limb' + s + j].rotation.x = 0.64 * a + 0.19 * j
        b['paw' + s + j].rotation.x = -0.39 * j - 0.49 * Math.max(0, a)
      }
  }
}
const PI2 = Math.PI * 2
