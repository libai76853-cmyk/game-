export function inputs(send, yaw, active) {
  const keys = new Set(),
    pad = document.getElementById('joystick')
  let pointer = -1,
    dx = 0,
    dz = 0,
    prev = '',
    press = -1
  function move() {
    const x = dx + keys.has('KeyD') - keys.has('KeyA'),
      z = dz + keys.has('KeyS') - keys.has('KeyW')
    const c = Math.cos(yaw()),
      s = Math.sin(yaw())
    const msg = { t: 'move', x: +(x * c + z * s).toFixed(2), z: +(z * c - x * s).toFixed(2) }
    const hash = JSON.stringify(msg)
    if (hash !== prev) send(msg)
    prev = hash
  }
  setInterval(() => {
    if (active()) move()
  }, 50)
  function stick(e) {
    if (pointer !== e.pointerId) return
    const rect = pad.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2,
      z = e.clientY - rect.top - rect.height / 2
    const r = rect.width * 0.35,
      l = Math.max(r, Math.hypot(x, z))
    dx = x / l
    dz = z / l
    pad.lastChild.style.transform = 'translate(' + dx * r + 'px,' + dz * r + 'px)'
  }
  function reset() {
    pointer = -1
    dx = 0
    dz = 0
    pad.lastChild.style.transform = ''
    move()
  }
  pad.onpointerdown = (e) => {
    if (pointer === -1) {
      pointer = e.pointerId
      pad.setPointerCapture(pointer)
      stick(e)
      move()
    }
  }
  pad.onpointermove = stick
  pad.onlostpointercapture = (e) => {
    if (pointer === e.pointerId) reset()
  }
  document.querySelectorAll('.skill').forEach((b, i) => {
    b.onpointerdown = (e) => {
      if (!active()) return
      b.setPointerCapture(e.pointerId)
      if (i === 0) press = e.pointerId
      send({ t: 'skill', i, hold: i === 0 })
    }
    b.onlostpointercapture = (e) => {
      if (press === e.pointerId) {
        press = -1
        send({ t: 'release' })
      }
    }
    b.onclick = (e) => {
      if (!e.detail && active()) send({ t: 'skill', i })
    }
  })
  const actions = ['KeyJ', 'KeyK', 'KeyL', 'KeyR', 'Space']
  addEventListener('keydown', (e) => {
    if (!active() || e.repeat) return
    const i = actions.indexOf(e.code)
    if (i !== -1) {
      e.preventDefault()
      send({ t: 'skill', i, hold: i === 0 })
    }
    if (e.code === 'KeyF') send({ t: 'auto' })
    keys.add(e.code)
    move()
  })
  addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (!active()) return
    if (e.code === 'KeyJ') send({ t: 'release' })
    move()
  })
  function stop() {
    keys.clear()
    reset()
    press = -1
    send({ t: 'release' })
  }
  addEventListener('blur', stop)
  return { stop }
}
