import * as T from 'three'

const { sin, cos, PI } = Math,
  tau = 2 * PI
const { smoothstep: step, lerp, clamp } = T.MathUtils
export function skillTime(u) {
  if (u < 0.38) return u * 1.14
  if (u < 0.47) return 0.4332 + (u - 0.38) * 0.17
  return 0.4485 + (u - 0.47) * (0.5515 / 0.53)
}
const delta = (a, b) => Math.atan2(sin(b - a), cos(b - a))
export const span = (skill, form) =>
  skill === 0 ? (form ? 0.293 : 0.416) : [0, 0.415, 0.54, 0.63, 0.41][skill]

// Track the planted ankle in the hip frame, then solve the two equal-length links.
function stride(b, s, cycle, run, h, stance, kneel, air) {
  const phase = cycle + (s === 1 ? 0 : PI)
  const forward = sin(phase)
  const swing = Math.max(0, cos(phase))
  const z = lerp(s * stance, forward * 0.455, run)
  const lift = run * swing * (0.32 - 0.14 * forward) + air * (s < 0 ? 0.16 : 0.052)
  const dy = h - 0.12 - lift
  const bend = Math.acos(clamp(Math.hypot(dy, z) / 0.94, 0.05, 0.999))
  const hip = -Math.atan2(z, dy) - bend
  b['leg' + s].rotation.set(hip, 0, s * (0.125 + 0.085 * kneel - 0.06 * run))
  b['shin' + s].rotation.x = 2 * bend
  b['foot' + s].rotation.set(-hip - 2 * bend + 0.53 * swing * run, s * 0.123, -s * 0.116)
}
function cloth(geo, t, wind, turn) {
  const { position, uv } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const x = uv.getX(i) - 0.5,
      k = 1 - uv.getY(i),
      u = k * k
    const length = 1.49 - 0.39 * Math.abs(x)
    const wave = sin(8 * k - 6 * t + 4 * x)
    const angle = 0.23 + 0.53 * wind + 0.11 * wave
    position.setXYZ(
      i,
      -x * (0.61 + 0.53 * k) + u * (0.075 * sin(t * 3 - 5 * k) + turn * 0.29),
      -length * k * cos(angle) + 0.044 * u * wave,
      -0.054 -
        0.116 * sin(PI * k) -
        length * k * sin(angle) +
        (0.022 + 0.035 * k) * sin(32 * x + 2 * k + t * 1.3),
    )
  }
  position.needsUpdate = true
  geo.computeVertexNormals()
}
export function animateRig(root, b, kind) {
  let cycle = 0,
    run = 0,
    turn = 0,
    previousYaw,
    form = 0,
    fall = 0,
    sway = 0,
    previousPose
  const demon = kind !== 'hero'
  const relative = new T.Quaternion(),
    target = new T.Quaternion(),
    euler = new T.Euler()
  return function animate(t, p, dt, motion, flinch = 0) {
    const damp = 1 - Math.exp(-dt * 14)
    run = lerp(run, p.moving ? 1 : 0, damp)
    cycle += dt * (demon ? 7.2 : 14.5) * run
    if (previousYaw === undefined) previousYaw = root.rotation.y
    const angular = delta(previousYaw, root.rotation.y) / Math.max(0.001, dt)
    previousYaw = root.rotation.y
    turn = lerp(turn, clamp(angular * 0.2, -1, 1), damp * 0.65)
    form = lerp(form, p.form ? 1 : 0, damp * 0.65)
    fall = lerp(fall, p.dead ? 1 : 0, damp * 0.62)
    const phase = motion ? clamp(motion.age / motion.duration, 0, 1) : 1
    // Hold the contact pose briefly, then accelerate through recovery.
    const u = skillTime(phase)
    const skill = motion?.i,
      hit = motion?.step
    const action = step(u, 0, 0.225) * (1 - step(u, 0.64, 1))
    const swing = step(u, 0.21, 0.66)
    const cut = skill === 0 ? action : 0,
      side = hit === 2 ? -1 : 1
    const arc = side * (2 * swing - 1),
      rise = skill === 2 ? action : 0
    const dash = skill === 1 ? action : 0,
      dodge = skill === 4 ? action : 0,
      ascend = skill === 3 ? action : 0
    const spin = hit === 4 ? tau * step(u, 0.05, 0.9) : 0
    const smash = hit === 3 ? cut : 0
    const slash = hit === 4 ? 0 : cut - smash
    const recoil = sin(u * PI) * sin(u * PI * 2)
    const twist =
      slash * arc * 1.01 + (demon ? 0.35 : 0.22) * sin(cycle) * run + 0.5 * rise - 0.48 * dash
    const jump = rise * 0.35 + ascend * 0.17 + 0.125 * smash
    const kneel = clamp(dodge + 0.58 * dash + 0.51 * cut + 0.38 * flinch, 0, 1)
    const idle = sin(t * 2.9)
    const height =
      1.009 + idle * 0.009 + run * (0.042 * cos(2 * cycle) - 0.065) - 0.165 * kneel - 0.33 * fall
    b.hips.position.set(
      0.03 * run * sin(cycle) + 0.059 * arc * cut,
      height,
      0.225 * cut * swing + 0.122 * dash,
    )
    b.hips.rotation.set(
      0,
      spin + 0.08 * run * sin(cycle) - 0.13 * (1 - run) * (1 - action),
      -0.06 * run * cos(cycle),
    )
    b.chest.rotation.set(
      (demon ? 0.2 : 0.057) +
        0.012 * idle +
        0.22 * run +
        0.45 * dash +
        0.73 * dodge +
        0.16 * cut -
        0.27 * rise -
        0.35 * flinch +
        fall * 0.97,
      twist + 0.1 * turn + 0.036 * sin(2 * t) + 0.32 * (1 - run) * (1 - action),
      -0.12 * turn + 0.15 * slash * arc + 0.29 * dodge,
      'YXZ',
    )
    b.head.rotation.set(
      -0.04 - run * 0.15 - 0.26 * dash + 0.026 * sin(t * 2),
      -0.64 * twist + 0.09 * sin(t * 1.7) - 0.17 * (1 - run) * (1 - action),
      0.061 * turn - 0.075 * cut * arc,
    )
    for (const s of [-1, 1]) {
      stride(b, s, cycle, run, height, 0.107 + 0.14 * kneel, kneel, jump + form)
      const primary = s < 0
      const arm = b['arm' + s],
        elbow = b['elbow' + s],
        hand = b['hand' + s]
      const pump = s * sin(cycle) * run
      const reach = primary || demon ? cut : 0
      const guard = primary ? 0 : cut
      const env = action
      arm.rotation.set(
        0.161 +
          0.65 * pump * (1 - env) -
          reach * (0.76 + 0.3 * swing) -
          smash * 1.27 -
          0.12 * guard -
          1.35 * rise -
          0.54 * dash -
          0.1 * ascend +
          0.36 * dodge +
          flinch * 0.3,
        -s * 0.09 + reach * (arc * 0.72) + guard * 0.41,
        s *
          (0.239 +
            0.028 * idle +
            0.22 * run +
            reach * (0.45 + 0.21 * recoil) +
            0.42 * guard +
            0.51 * rise +
            ascend * 1.13 +
            0.23 * dodge),
        'YXZ',
      )
      elbow.rotation.x =
        -0.49 -
        (primary ? 0.15 : 0.34) * (1 - env) -
        0.59 * run * (1 - env) -
        0.024 * idle -
        0.72 * guard +
        0.37 * reach * swing -
        0.24 * rise +
        0.24 * ascend
      hand.rotation.z = s * 0.16
      const w = b['wing' + s]
      if (w) {
        const size = demon ? 1 : form
        w.visible = size > 0.02
        w.scale.set(size, size * (1 - 0.23 * run), size)
        w.rotation.set(
          -0.17 * run,
          s * (0.29 + 0.16 * sin(t * 4) + 0.27 * run),
          s * (0.12 + 0.18 * cos(t * 4) + 0.24 * ascend),
        )
      }
    }
    if (b.blade) {
      // Express the blade direction in the waist frame. Wrist follows the arc independently of the elbow.
      const yaw = lerp(-1.88 - run * 0.45, hit === 3 ? -0.16 : hit === 4 ? -0.63 : arc * 1.65, cut)
      const pitch = lerp(0.364 - 0.1 * run, hit === 3 ? lerp(-1.47, 0.48, swing) : arc * 0.24, cut)
      target.setFromEuler(
        euler.set(
          pitch - 0.95 * dash - 1.8 * rise - 1.27 * ascend - 0.5 * dodge,
          yaw + 1.83 * dash + 0.98 * rise,
          cut * 0.65 + run * 0.29,
          'YXZ',
        ),
      )
      relative
        .copy(b.chest.quaternion)
        .multiply(b['arm-1'].quaternion)
        .multiply(b['elbow-1'].quaternion)
        .multiply(b['hand-1'].quaternion)
      if (!previousPose) previousPose = target.clone()
      // Keep the blade from snapping back to rest when a skill cancels a swing.
      previousPose.slerp(target, 1 - Math.exp(-dt * (action ? 66 : 24)))
      b.blade.quaternion.copy(relative.invert().multiply(previousPose))
      sway = lerp(sway, turn + 0.72 * slash * arc + 0.42 * sin(spin), 1 - Math.exp(-dt * 7))
      b.mane.rotation.set(
        -0.17 * run - 0.075 * sin(t * 4) + 0.28 * kneel,
        sway * 0.72 + 0.104 * sin(t * 2.6),
        sway * 0.18,
      )
      b.cloak.rotation.y = -0.61 * twist
      cloth(b.cloth.geometry, t, run + form * 0.3 + dash, sway)
    }
    root.position.y = jump + form * (0.17 + 0.061 * sin(t * 4))
  }
}
