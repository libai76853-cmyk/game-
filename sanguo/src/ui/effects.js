// 演出从战报取人和目标。独立浮层跨过两块九宫格，不受格子的裁切和层叠顺序影响。
import { generals } from '../data/generals.js'
import { stratagems } from '../data/stratagems.js'
import { itemCard } from './view.js'
import { portrait } from './portraits.js'
import './effects.css'

const plans = new Map(Object.entries(stratagems).map(([k, v]) => [v.name, k]))
const colors = { cavalry: '#ffc069', archer: '#c6fcae', spear: '#c4ebff', sage: '#bfb2ff' }
const center = (node) => {
  const { x, y, width, height } = node.getBoundingClientRect()
  return [x + width / 2, y + height / 2]
}
const mount = `<svg viewBox="0 0 60 46" fill="currentColor">
 <path d="M2 22q7-9 16-4l10-1-3-6 5-4 5 10 6-4 3-6 2 4 5-3-1 5 8 7-3 3-8-3-5 10 11 2 5 8-4 1-4-6-12-1-10 8-2-2 6-8-12-2-4 5-13-3 1-3 10 1 3-6q-4-5-15-2M23 30l-12 13H6L18 29"/>
 <circle cx="28" cy="5" r="4"/><path d="M29 10L60 2M26 13L6 6" stroke="currentColor" stroke-width="2"/>
 </svg>`
// 路径沿 x 轴绘制，再转向目标。骑阵保持向上，弓箭在途中散开。
const marks = {
  cavalry: mount,
  spear:
    '<svg viewBox="0 0 100 20"><path d="M0 9H69L76 4 100 10 76 16 69 11H0Z" fill="white"/><path d="M69 9Q58 7 47 18L69 13Z" fill="#f7542e"/></svg>',
  archer:
    '<svg viewBox="0 0 60 12"><path d="M0 0L11 5H46L44 1 60 6 44 11 46 7H11L0 12 4 6Z" fill="currentColor"/></svg>',
  sage: '<svg viewBox="0 0 48 48"><use href="#em-sage"/></svg>',
}
export function effects(tick, reduced) {
  const active = new Set()
  const disabled = reduced || !tick.animate
  function play(node, frames, duration, remove = true) {
    const anim = node.animate(frames, { duration, fill: 'both' })
    active.add(anim)
    anim.oncancel = anim.onfinish = () => {
      active.delete(anim)
      if (remove) node.remove()
      else if (anim.playState === 'finished') anim.cancel()
    }
    return anim
  }
  function spawn(cls, [x, y], color, markup = '') {
    const el = document.createElement('div')
    el.className = 'fx ' + cls
    el.setAttribute('aria-hidden', 'true')
    el.style.left = x + 'px'
    el.style.top = y + 'px'
    el.style.color = color
    el.innerHTML = markup
    document.body.append(el)
    return el
  }
  function launch(from, to, ms) {
    if (disabled || !from || from === to) return
    const [x, y] = center(from.node),
      [tx, ty] = center(to.node)
    const type = generals[from.key].type
    const dx = tx - x,
      dy = ty - y,
      angle = Math.atan2(dy, dx)
    const distance = Math.hypot(dx, dy)
    const near = type === 'cavalry' || type === 'spear'
    const ratio = near ? Math.min(0.49, 135 / distance) : -0.06
    const tile = from.node.parentElement
    play(
      tile,
      [
        { transform: 'translate(0,0)', zIndex: 8 },
        {
          transform: `translate(${dx * ratio}px,${dy * ratio}px) scale(1.07)`,
          zIndex: 8,
          offset: 0.46,
        },
        { transform: 'translate(0,0)', zIndex: 8 },
      ],
      ms * 1.88,
      false,
    )
    const tracks = type === 'archer' || type === 'cavalry' ? [-1, 0, 1] : [0]
    for (const lane of tracks) {
      const p = spawn('shot ' + type, [x, y], colors[type], marks[type])
      const facing = type === 'cavalry' ? Math.sign(dy) * 0.32 : type === 'sage' ? 0 : angle
      if (type === 'cavalry' && dx < 0) p.firstChild.style.scale = '-1 1'
      const frame = (t, w, opacity) => ({
        transform: `rotate(${angle}rad) translate(${distance * t}px,${lane * w}px) rotate(${facing - angle}rad)`,
        opacity,
      })
      play(
        p,
        [
          frame(0, 4, 0),
          frame(0.18, 21, 1),
          frame(0.46, 36, 1),
          frame(0.74, 32, 1),
          frame(1, 12, 0.9),
        ],
        ms,
      )
    }
    const streak = spawn('streak', [x, y], colors[type])
    streak.style.width = distance + 'px'
    streak.style.rotate = angle + 'rad'
    play(
      streak,
      [
        { transform: 'scaleX(.01)', opacity: 0 },
        { transform: 'scaleX(.7)', opacity: 0.85 },
        { transform: 'scaleX(1)', opacity: 0 },
      ],
      ms * 1.25,
    )
  }
  function burst(unit, color, ms, death = false) {
    if (disabled) return
    const target = center(unit.node)
    const halo = spawn('burst', target, color)
    play(
      halo,
      [
        { scale: '.24', opacity: 1 },
        { scale: '1.3', opacity: 0 },
      ],
      ms,
    )
    for (let i = 0; i < 8; i++) {
      const spark = spawn('spark', target, color)
      const base = `rotate(${45 * i + 15}deg)`
      play(
        spark,
        [
          { transform: base + ' translateX(4px)', opacity: 1 },
          {
            transform: base + ` translateX(${(death ? 62 : 34) + (i % 3) * 8}px) scaleX(.15)`,
            opacity: 0,
          },
        ],
        ms,
      )
    }
    if (death) {
      const seal = spawn('defeat', target, color, '败')
      play(
        seal,
        [
          { scale: '2', opacity: 0 },
          { scale: '.93', opacity: 1, offset: 0.32 },
          { scale: '1', opacity: 1, offset: 0.7 },
          { scale: '1.1', opacity: 0 },
        ],
        ms,
      )
    }
  }
  function banner(side, content, ms) {
    if (disabled) return
    const el = spawn('banner', center(tick.parentElement), side ? '#ff9c7c' : '#97e6ce', content)
    play(
      el,
      [
        { translate: side ? '50px' : '-50px', opacity: 0 },
        { translate: '0px', opacity: 1, offset: 0.18 },
        { translate: '0px', opacity: 1, offset: 0.8 },
        { translate: side ? '-16px' : '16px', opacity: 0 },
      ],
      ms,
    )
  }
  return {
    launch,
    impact(u, e, ms) {
      burst(
        u,
        e.tag === 'burn' || e.tag === 'plan' ? '#ff722c' : e.kind === 'zhi' ? '#ccaeff' : '#ffdd85',
        ms,
      )
    },
    down(u, ms) {
      burst(u, '#ff5833', ms, true)
    },
    skill(u, name, ms) {
      banner(
        u.side,
        `<span class="face">${portrait(u.key)}</span><span><small>${u.name} · 绝技</small><b>${name}</b></span>`,
        ms,
      )
    },
    plan(side, name, ms) {
      const key = plans.get(name)
      if (!key) return
      banner(
        side,
        `${itemCard({ type: 'stratagem', key })}<span><small>${side ? '敌' : '我'}方 · 计策</small><b>${name}</b></span>`,
        ms,
      )
    },
    pause(on) {
      for (const a of active) on ? a.pause() : a.play()
    },
    clear() {
      for (const a of active) {
        const node = a.effect.target
        a.cancel()
        if (node.classList.contains('fx')) node.remove()
      }
      active.clear()
    },
  }
}
