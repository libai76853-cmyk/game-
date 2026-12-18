// 战斗回放：把引擎给的记录一条一条放出来。不算任何规则，只照着记录改画面。
// 两边的阵上都是牌：出手的牌冲过去，挨打的牌晃一下，放绝技的牌亮起来，倒下的牌盖上「败」字。
import { generals } from '../data/generals.js'
import { card, board } from './view.js'
import { effects } from './effects.js'

const PACE = {
  round: 520,
  act: 400,
  hit: 250,
  miss: 250,
  heal: 220,
  shield: 200,
  status: 140,
  mod: 160,
  die: 320,
  note: 520,
  intro: 480,
  move: 260,
}
const STATUS = { stun: '晕', burn: '火', taunt: '嘲', confuse: '乱', hidden: '隐' }
const STAT = { wu: '武力', zhi: '智力', spd: '速度', dealt: '伤害', taken: '受伤' }
// 这几种伤害是一张牌亲手打出去的：出手的牌要朝挨打的牌冲一下
const LUNGE = new Set(['attack', 'skill', 'counter', 'bonus'])
const calm =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const gauge = (u) =>
  `<span class="hpn">${u.hp}</span><span class="hp"><i style="width:${Math.round((u.hp / u.max) * 100)}%"></i><b style="width:0"></b></span><span class="pips">${'<i></i>'.repeat(u.need)}</span><span class="tags"></span>`

// el：{ mine, foe, round, tick, log } 五个容器。返回一个控制器。
// onStep(e, who)：每放完一条记录叫一次。它返回一个 Promise 的话，回放等它完了再往下放
// （讲解就是这么停下来的）。who(id) 给出那个人：{ key, side, chief, node… }。跳到结果时不叫。
export function createReplay(el, result, { speed = 1, onEnd, onStep } = {}) {
  let paused = false
  let skipping = false
  let stopped = false
  let line = null
  const units = new Map()
  const fx = effects(el.tick, calm)
  const plans = new Map()
  const triggered = new Set()
  const duration = (ms) => ms / speed
  // 计策牌只在第一次真正生效时揭示。没有触发的计策只在开局写入战报。
  async function trigger(side, name) {
    if (skipping || stopped || !name || triggered.has(side) || plans.get(side) !== name) return
    triggered.add(side)
    fx.plan(side, name, duration(1000))
    await wait(960)
  }

  for (const side of [0, 1]) {
    const box = side ? el.foe : el.mine
    box.innerHTML = board(
      side ? 'foe' : 'mine',
      result.start.filter((u) => u.side === side),
      { cls: 'battle', card: (u) => card(u, { chief: u.chief, extra: gauge(u), k: 'b' + u.id }) },
    )
    for (const u of result.start.filter((x) => x.side === side)) {
      const node = box.querySelector(`[data-k="b${u.id}"]`)
      node.tabIndex = -1
      units.set(u.id, { ...u, name: generals[u.key].name, shield: 0, node, box })
      pips(units.get(u.id), u.charge, u.need)
    }
  }
  el.log.innerHTML = ''
  el.round.textContent = '开战'
  el.tick.textContent = ''

  // 每次只有一个正在等待的事件。暂停时保留未播完的时长，跳过时立即释放。
  let timer = null
  const wait = (ms) =>
    new Promise((done) => {
      if (skipping || stopped) return done()
      let left = duration(ms),
        start,
        id
      const finish = () => {
        clearTimeout(id)
        timer = null
        done()
      }
      const resume = () => {
        start = performance.now()
        id = setTimeout(finish, left)
      }
      const pause = () => {
        clearTimeout(id)
        left = Math.max(0, left - (performance.now() - start))
      }
      timer = { pause, resume, finish }
      resume()
    })
  function clear() {
    timer?.finish()
    fx.clear()
  }
  const who = (id) => {
    const u = units.get(id)
    return u ? `<b class="s${u.side}">${u.name}</b>` : ''
  }
  function say(html, cls) {
    line = document.createElement('li')
    if (cls) line.className = cls
    line.innerHTML = html
    el.log.append(line)
    el.log.scrollTop = el.log.scrollHeight
    el.tick.innerHTML = html
    return line
  }
  function add(html) {
    if (!line) return say(html)
    line.insertAdjacentHTML('beforeend', html)
    el.tick.innerHTML = line.innerHTML
  }
  function float(u, text, cls) {
    if (skipping || stopped) return
    const f = document.createElement('span')
    f.className = 'float ' + cls
    f.textContent = text
    f.addEventListener('animationend', () => f.remove())
    u.node.parentElement.append(f)
    setTimeout(() => f.remove(), 1600)
  }
  function bars(u) {
    u.node.querySelector('.hp i').style.width = Math.max(0, (u.hp / u.max) * 100) + '%'
    u.node.querySelector('.hp b').style.width = Math.min(100, (u.shield / u.max) * 100) + '%'
    u.node.querySelector('.hpn').textContent = u.hp + (u.shield ? '+' + u.shield : '')
  }
  function pips(u, charge, need) {
    const box = u.node.querySelector('.pips')
    if (box.children.length !== need) box.innerHTML = '<i></i>'.repeat(need)
    ;[...box.children].forEach((p, i) => p.classList.toggle('on', i < charge))
  }
  function flash(u, cls) {
    if (skipping || stopped) return
    u.node.classList.remove(cls)
    void u.node.offsetWidth
    u.node.classList.add(cls)
  }
  // 群攻只冲锋一次，其余目标各自表现受击。
  let lunged = null
  async function attack(a, t) {
    if (skipping || stopped || calm || !a || a === t || a === lunged) return
    lunged = a
    fx.launch(a, t, duration(290))
    await wait(280)
  }

  async function step(e) {
    const u = units.get(e.id ?? e.dst)
    switch (e.t) {
      case 'plan':
        plans.set(e.side, e.name)
        say(
          `${e.side ? '敌方' : '我方'}埋下计策：<em>${e.name}</em>${e.delay ? '（被看破，晚一回合）' : ''}`,
          'intro s' + e.side,
        )
        return wait(PACE.intro)
      case 'formation':
        say(`${e.side ? '敌方' : '我方'}<em>${e.name}阵</em>成`, 'intro s' + e.side)
        for (const id of e.ids) flash(units.get(id), 'glow')
        return wait(PACE.intro)
      case 'bond':
        say(`${e.side ? '敌方' : '我方'}羁绊：<em>${e.name}</em>`, 'intro s' + e.side)
        for (const id of e.ids || []) flash(units.get(id), 'glow')
        return wait(PACE.intro * 0.7)
      case 'round':
        el.round.textContent = `第${'一二三四五六七八'[e.n - 1]}回合`
        say(`第${'一二三四五六七八'[e.n - 1]}回合`, 'rd')
        line = null
        return wait(PACE.round)
      case 'act': {
        for (const o of units.values()) o.node.classList.remove('acting')
        u.node.classList.add('acting')
        lunged = null
        const why = e.why ? `<i>（${e.why}）</i>` : ''
        if (e.kind === 'skill') {
          say(`${who(e.id)} 放<em>【${e.name}】</em>${why}`)
          flash(u, 'cast')
          if (!skipping) fx.skill(u, e.name, duration(1050))
        } else if (e.kind === 'attack') say(`${who(e.id)} 普攻${why}`)
        else if (e.kind === 'stunned') say(`${who(e.id)} 被打晕，跳过这次行动`)
        else if (e.kind === 'idle') say(`${who(e.id)} 按兵不动${e.name ? `（${e.name}）` : ''}`)
        else say(`${who(e.id)} 倒戈一击`)
        return wait(e.kind === 'skill' ? 1000 : PACE.act)
      }
      case 'hit': {
        if (e.src != null && LUNGE.has(e.tag)) await attack(units.get(e.src), u)
        if (stopped) return
        if (!skipping) fx.impact(u, e, duration(450))
        u.hp = e.hp
        u.shield = e.shield
        bars(u)
        flash(u, 'hurt')
        float(
          u,
          '−' + e.n + (e.edge ? ' 克' : ''),
          e.tag === 'burn' ? 'k-burn' : e.kind === 'zhi' ? 'k-zhi' : 'k-wu',
        )
        const n = `<span class="dmg">−${e.n}</span>${e.edge ? '<span class="edge">克</span>' : ''}`
        if (e.tag === 'burn') say(`${who(e.dst)} 灼烧 ${n}`, 'sub')
        else if (e.tag === 'plan')
          say(`计策${e.name ? '·' + e.name : ''}：${who(e.dst)} ${n}`, 'sub')
        else if (e.tag === 'share') add(`，${who(e.dst)} 分担 ${n}`)
        else if (e.tag === 'self') say(`${who(e.dst)} 自损 ${n}`, 'sub')
        else if (e.tag === 'counter') add(`；${who(e.src)} 反击 ${who(e.dst)} ${n}`)
        else add(` → ${who(e.dst)} ${n}`)
        return wait(PACE.hit)
      }
      case 'miss':
        await attack(units.get(e.src), u)
        await trigger(u.side, e.name)
        if (stopped) return
        float(u, '落空', 'k-miss')
        add(` → ${who(e.dst)} <span class="miss">落空${e.name ? '（' + e.name + '）' : ''}</span>`)
        return wait(PACE.miss)
      case 'heal':
        if (!e.n) return
        u.hp = e.hp
        bars(u)
        float(u, '+' + e.n, 'k-heal')
        if (line && !line.className) add(`，${who(e.id)} <span class="heal">+${e.n}</span>`)
        else
          say(`${e.name ? e.name + '：' : ''}${who(e.id)} <span class="heal">+${e.n}</span>`, 'sub')
        return wait(PACE.heal)
      case 'shield':
        u.shield = e.shield
        bars(u)
        float(u, '盾 +' + e.n, 'k-heal')
        add(`，${who(e.id)} 得护盾 ${e.n}`)
        return wait(PACE.shield)
      case 'status': {
        if (e.s === 'confuse' && e.on) await trigger(1 - u.side, e.name)
        const tags = u.node.querySelector('.tags')
        tags.querySelector(`[data-s="${e.s}"]`)?.remove()
        if (e.on) {
          tags.insertAdjacentHTML(
            'beforeend',
            `<i data-s="${e.s}" class="t-${e.s}">${STATUS[e.s]}</i>`,
          )
          if (e.s !== 'hidden' && e.s !== 'taunt')
            float(u, { stun: '眩晕', burn: '点燃', confuse: '离间' }[e.s], 'k-note')
          if (e.name && e.s !== 'burn')
            add(
              `，${who(e.id)} ${{ stun: '被打晕', confuse: '中了' + e.name, hidden: '隐匿', taunt: '嘲讽' }[e.s] || ''}`,
            )
        }
        return wait(e.on ? PACE.status : 0)
      }
      case 'charge':
        u.need = e.need
        pips(u, e.charge, e.need)
        return
      case 'mod':
        if (!e.name) return
        float(
          u,
          `${STAT[e.stat]}${e.pct > 0 ? '+' : '−'}${Math.round(Math.abs(e.pct) * (e.stat === 'spd' ? 1 : 100))}${e.stat === 'spd' ? '' : '%'}`,
          e.pct > 0 === (e.stat !== 'taken') ? 'k-heal' : 'k-note',
        )
        return wait(PACE.mod)
      case 'move':
        u.box.querySelector(`[data-cell="${e.cell}"]`).append(u.node)
        add(`，${who(e.id)} 赶去护主`)
        return wait(PACE.move)
      case 'die':
        if (!skipping) fx.down(u, duration(540))
        u.hp = 0
        bars(u)
        u.node.classList.add('dead')
        u.node.classList.remove('acting')
        u.node.querySelector('.tags').innerHTML = ''
        add(`，${who(e.id)} <span class="dead-t">阵亡</span>`)
        return wait(PACE.die)
      case 'note':
        say(e.text, 'note s' + e.side)
        await trigger(e.side, e.text.split('：')[0])
        return wait(PACE.note)
      case 'end':
        for (const o of units.values()) o.node.classList.remove('acting')
        el.round.textContent = e.winner === 0 ? '胜' : '败'
    }
  }

  ;(async () => {
    for (const e of result.log) {
      if (stopped) return
      await step(e)
      if (onStep && !skipping && !stopped) await onStep(e, (id) => units.get(id))
    }
    clear()
    if (!stopped) onEnd?.()
  })()

  return {
    setSpeed: (n) => (speed = n),
    pause(on) {
      if (paused === on) return
      paused = on
      if (on) timer?.pause()
      else timer?.resume()
      fx.pause(on)
    },
    skip() {
      skipping = true
      clear()
    },
    stop() {
      stopped = true
      clear()
    },
  }
}
