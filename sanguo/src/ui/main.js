// 界面入口。规则都在 src/run.js 和 src/engine/ 里，这里只负责画出来、把点击翻译成规则里的动作。
// 画法很直接：每做一个动作，整页重画一遍。只有战斗回放是逐条改画面的（见 replay.js）。
// 手机优先，卡牌式：看得见的东西都是牌（见 view.js）。整军界面从上到下是：敌人的牌、我的牌、
// 几个标签（招人、阵法、计策、羁绊），屏幕底部粘着一条「军师的话 + 手牌 + 开战」。
// 点任何一张牌都是先看它是谁，要做的事是底栏里的按钮；手牌也可以直接拖到阵上。
// 第一次玩的人由军师一步一步带（见 guide.js），没教到的东西先不显示。
import './style.css'
import './dynasty.css'
import './world.css'
import { hall, remember, award, seal } from './hall.js'
import { advise, applyMoves } from '../engine/adviser.js'
import { foes as encounters, drills, campaigns } from '../expeditions.js'
import * as R from '../run.js'
import { fight, formed, synergies } from '../engine/battle.js'
import { generals, typeNames, factionNames } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { factions, bonds } from '../data/bonds.js'
import { stratagems } from '../data/stratagems.js'
import { economy } from '../data/campaign.js'
import { card, itemCard, itemName, sprite, board, lanes, info, brief, stars, esc } from './view.js'
import { portrait } from './portraits.js'
import { createReplay } from './replay.js'
import * as G from './guide.js'
import { debrief } from './review.js'
import * as Z from './world.js' // 「逐鹿」沙盘：自己管自己的状态和画面，这里只接进来

const app = document.getElementById('app')
// 有的环境不给 localStorage（比如被沙箱关掉了），那就只在这一次打开期间记着。
const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key))
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* 存不了就算了 */
    }
  },
}

let run = null
let parked = null
let player = null // 正在放的战斗回放
let tipDone = null // 回放停下来讲解的时候，往下放要叫的函数
let pointer = null // 军师现在指着哪里（给那里加一圈亮边）
let guide = G.fresh()
let record = { runs: 0, wins: {} }
const ui = {
  title: true,
  mode: 'world',
  story: 'dong',
  group: '',
  honors: false,
  collapsed: false,
  sel: null,
  tab: 'shop',
  msg: '',
  speed: 2,
  watched: false,
  confirm: false,
  sheet: null,
  taught: 0, // 这一次整军已经点了几回「知道了」
  flip: null, // 刚被探马翻开的牌：{ foe, cells }，画一次就清掉
  fly: {}, // 这一次重画里，哪张牌是从哪张牌变来的（招来的牌从「招人」那一排飞进手里）
}
const dealt = {} // 每一处的牌是哪一批：换了一批才放发牌的动作

function save() {
  Z.save()
  if (run?.drill) return
  if (remember(record, run)) store.set('jzlz.record', record)
  store.set('jzlz.run', ['won', 'lost'].includes(run?.phase) ? null : run)
}
const saveGuide = () => !run?.drill && store.set('jzlz.guide', guide)
const tell = (msg) => (ui.msg = msg)
const byId = (id) => run.roster.find((u) => u.id === id)
const mark = (name) => (pointer === name ? ' pulse' : '')
const rowNames = ['前', '中', '后']
const colNames = ['左', '中', '右']
const cellName = (c) => `${rowNames[Math.floor(c / 3)]}排${colNames[c % 3]}路`
const finished = () => ['won', 'lost'].includes(run?.phase)
function setScreen() {
  Object.assign(ui, {
    title: false,
    sel: null,
    tab: 'shop',
    sheet: null,
    taught: 0,
    collapsed: false,
    watched: run?.phase === 'result',
  })
  scrollTo(0, 0)
}
function leaveRun() {
  if (run?.drill) {
    run = parked.run
    guide = parked.guide
    parked = null
  } else if (finished()) run = null
  ui.title = true
  ui.sheet = null
  scrollTo(0, 0)
}

// ── 动作 ─────────────────────────────────────────────────────────
// 返回 false 的动作不重画整页（战斗回放正放着的时候，重画会让它从头再来）。
const actions = {
  mode(m) {
    ui.mode = m
    scrollTo(0, 0)
  },
  story(key) {
    ui.story = key
  },
  book(tab) {
    if (!ui.title) leaveRun()
    ui.mode = 'album'
    ui.honors = tab === 'honors'
    scrollTo(0, 0)
  },
  group(key) {
    ui.group = key
  },
  drill(key) {
    if (!run?.drill) parked = { run, guide }
    guide = { ...G.fresh(), off: true }
    run = R.newDrill(key)
    setScreen()
  },
  lord(key) {
    if (run && !finished()) {
      ui.sheet = { kind: 'replace', key }
      return drawSheet()
    }
    actions.launch(key)
  },
  launch(key) {
    run = R.newRun(key, (Date.now() % 2147483646) + 1, ui.story)
    setScreen()
  },
  resume() {
    setScreen()
  },
  home() {
    stopReplay()
    leaveRun()
  },
  counsel() {
    ui.sheet = { kind: 'counsel', plan: advise(run) }
    return drawSheet()
  },
  adopt() {
    const p = ui.sheet.plan
    if (applyMoves(run, p.moves)) tell(p.swap ? '已换位 · ' + p.path : p.path)
    else tell('阵容已有变化，请重新推演。')
    ui.sheet = null
    ui.sel = null
  },
  drop() {
    if (!ui.confirm) return (ui.confirm = true)
    run = null
    ui.title = true
  },
  help() {
    ui.sheet = { kind: 'help' }
    return drawSheet()
  },
  peek(arg) {
    const [key, star] = arg.split(':')
    ui.sheet = { kind: 'info', key, star: +star || 1 }
    return drawSheet()
  },
  what(arg) {
    const [type, key] = arg.split(':')
    const it =
      type === 'formation'
        ? { name: formations[key].name + '阵', meta: '阵法', text: formations[key].text }
        : type === 'stratagem'
          ? { name: stratagems[key].name, meta: '计策', text: stratagems[key].text }
          : {
              name: '扣着的牌',
              meta: '没看清的敌人',
              text: '只看得见这里有一张牌。派探马就能翻开；跟他打过一次，也就认得了。',
            }
    ui.sheet = { kind: 'note', ...it }
    return drawSheet()
  },
  close() {
    ui.sheet = null
    return drawSheet()
  },
  ok(id) {
    guide.seen[id] = 1
    ui.taught++
    saveGuide()
  },
  noguide() {
    guide.off = true
    saveGuide()
    ui.sheet = null
    if (!run || ui.title || run.phase !== 'result') return
    // 回放正放着：不重画，只把停着的讲解放过去
    tipDone?.(false)
    return drawSheet()
  },
  reguide() {
    guide = G.fresh()
    saveGuide()
    ui.sheet = null
    if (run && !ui.title && run.phase === 'result') return drawSheet()
  },
  tipok() {
    tipDone?.(true)
    return false
  },
  tab(name) {
    ui.collapsed = ui.tab === name && !ui.collapsed && !ui.sel
    ui.tab = name
    ui.sel = null
  },
  scout(id) {
    const hid = R.intel(run, id)
      .units.filter((u) => !u.known)
      .map((u) => u.cell)
    if (!R.scout(run, id)) return tell(run.scouts < 1 ? '探马用完了。' : '这一路已经探过了。')
    ui.flip = { foe: id, cells: hid }
    if (ui.sel?.kind === 'foe') ui.sel = null
  },
  choose(id) {
    ui.collapsed = false
    R.choose(run, id)
    G.did(guide, 'choose')
    saveGuide()
    ui.sel = null
    ui.taught = 0
    scrollTo(0, 0)
  },
  unit(arg) {
    const id = +arg
    const a = ui.sel?.kind === 'unit' ? byId(ui.sel.id) : null
    const b = byId(id)
    if (!a || a === b || (a.cell === null && b.cell === null)) {
      ui.sel = a === b ? null : { kind: 'unit', id }
      return
    }
    // 两张牌里至少一张在阵上：换位置
    const ok = a.cell === null ? R.place(run, a.id, b.cell) : R.place(run, b.id, a.cell)
    if (ok) ui.sel = null
    else tell('主公必须在阵上，不能换下去。')
  },
  cell(arg) {
    const u = ui.sel?.kind === 'unit' ? byId(ui.sel.id) : null
    if (!u) return tell('先点你的一张牌，再点要去的格子。')
    if (R.place(run, u.id, +arg)) ui.sel = null
    else tell(`这一仗最多上 ${R.command(run)} 人。点阵上的一张牌，和他对调。`)
  },
  bench() {
    const u = ui.sel?.kind === 'unit' ? byId(ui.sel.id) : null
    if (!u || u.cell === null) return
    if (R.place(run, u.id, null)) ui.sel = null
    else tell('主公必须在阵上。')
  },
  benchit(arg) {
    if (R.place(run, +arg, null)) ui.sel = null
    else tell('主公必须在阵上。')
  },
  field(arg) {
    const u = byId(+arg)
    if (R.field(run).length >= R.command(run))
      return tell(`这一仗最多上 ${R.command(run)} 人，阵上满了。再点阵上的一张牌，和他对调。`)
    if (R.place(run, u.id, R.seat(run, u.key))) ui.sel = null
  },
  // 让手牌上阵，填满空位
  fill() {
    const n = R.muster(run)
    if (!n) return
    G.did(guide, 'fill')
    saveGuide()
    tell(`${n} 人上阵了。位置可以再调。`)
  },
  // 军师代摆：最强的人上场，站成摆得出的最大的阵
  array() {
    R.array(run)
    ui.sel = null
    tell(
      `摆好了${run.formation ? '，' + formations[run.formation].name + '阵' : ''}。想自己调：点一张牌，再点格子。`,
    )
  },
  shop(arg) {
    const i = +arg
    if (ui.sel?.kind === 'shop' && ui.sel.i === i) return actions.buy(arg)
    ui.sel = { kind: 'shop', i }
  },
  buy(arg) {
    const i = +arg
    const item = run.shop[i]
    const before = new Set(run.roster.map((u) => u.id))
    if (!R.buy(run, i))
      return tell(
        run.grain < generals[item.key].cost ? '军粮不够。' : '手牌满了。先遣散一张，或者让人上阵。',
      )
    G.did(guide, 'buy')
    saveGuide()
    ui.sel = null
    const fresh = run.roster.find((u) => !before.has(u.id))
    const name = generals[item.key].name
    if (fresh) ui.fly['u' + fresh.id] = 's' + i
    if (!fresh) {
      const top = Math.max(...run.roster.filter((u) => u.key === item.key).map((u) => u.star))
      return tell(`两张${name}合成了 ${stars(top)}，属性大涨。`)
    }
    if (R.field(run).length < R.command(run) && R.place(run, fresh.id, R.seat(run, fresh.key)))
      tell(`${name}上阵了，站在${cellName(fresh.cell)}。`)
    else tell(`${name}进了手牌。阵上满了，要换人才能上。`)
  },
  sell(arg) {
    const u = byId(+arg)
    const back = R.refund(run, u)
    if (R.sell(run, u.id)) {
      ui.sel = null
      tell(`遣散了${generals[u.key].name}，收回 ${back} 军粮。`)
    }
  },
  refresh() {
    if (!R.refresh(run)) tell('军粮不够。')
    else if (ui.sel?.kind === 'shop') ui.sel = null
  },
  formation(key) {
    R.setFormation(run, key || null)
  },
  stratagem(key) {
    R.setStratagem(run, key || null)
  },
  foe(arg) {
    const cell = +arg
    ui.sel = ui.sel?.kind === 'foe' && ui.sel.cell === cell ? null : { kind: 'foe', cell }
  },
  clear() {
    ui.sel = null
  },
  fight() {
    if (!R.battle(run)) return tell('阵上没有人。')
    G.did(guide, 'fight')
    saveGuide()
    ui.sel = null
    ui.watched = false
    scrollTo(0, 0)
  },
  speed(arg) {
    ui.speed = +arg
    store.set('jzlz.speed', ui.speed)
    player?.setSpeed(ui.speed)
    for (const b of app.querySelectorAll('[data-act="speed"]'))
      b.classList.toggle('on', +b.dataset.arg === ui.speed)
    return false
  },
  pause() {
    const b = app.querySelector('#b-pause')
    const on = b.textContent === '暂停'
    player?.pause(on)
    b.textContent = on ? '继续' : '暂停'
    b.classList.toggle('on', on)
    return false
  },
  skip() {
    player?.skip()
    tipDone?.(false)
    return false
  },
  rewatch() {
    ui.watched = false
  },
  proceed() {
    stopReplay()
    R.proceed(run)
    ui.watched = false
    if (finished()) {
      award(record, run)
      if (!run.drill) {
        record.runs++
        if (run.phase === 'won') record.wins[run.lord] = (record.wins[run.lord] || 0) + 1
      }
      store.set('jzlz.record', record)
    }
    scrollTo(0, 0)
  },
  // 战利品：点一下是看，再点一下（或者点「拿这张」）才拿走
  loot(arg) {
    const i = +arg
    if (ui.sel?.kind === 'loot' && ui.sel.i === i) return actions.claim(arg)
    ui.sel = { kind: 'loot', i }
  },
  claim(arg) {
    const item = run.loot[+arg]
    if (!R.claim(run, +arg)) return
    G.did(guide, 'claim')
    saveGuide()
    ui.sel = null
    if (item.type === 'general') tell(`${generals[item.key].name}来了，先在手牌里。`)
    scrollTo(0, 0)
  },
  again() {
    leaveRun()
  },
}

Object.assign(actions, Z.actions)

app.addEventListener('click', (e) => {
  if (swallow) return (swallow = false)
  const el = e.target.closest('[data-act]')
  if (!el || el.disabled) return
  // 点说明页里面不算点到了后面的遮罩
  if (el.classList.contains('sheet-wrap') && e.target !== el) return
  const act = el.dataset.act
  ui.msg = ''
  if (act !== 'drop') ui.confirm = false
  const before = snap()
  if (actions[act]?.(el.dataset.arg) === false) return
  save()
  render()
  glide(before)
})
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.sheet) actions.close()
})

// ── 拖牌 ─────────────────────────────────────────────────────────
// 整军的时候，手牌可以直接拖到阵上：拖到空位是放下，拖到另一张牌上是对调，拖回手牌区是收回。
// 没拖出十个像素就松手，算点了一下，走上面的点击。阵上和手牌均支持触摸换位。
let drag = null
let swallow = false // 拖完松手以后浏览器还会补一个点击，吃掉它
function endDrag() {
  drag?.ghost?.remove()
  drag?.el.classList.remove('lifted')
  if (drag?.ghost) app.querySelector('.board.mine')?.classList.remove('placing', 'swap')
  drag = null
}
app.addEventListener('pointerdown', (e) => {
  swallow = false
  if (e.button > 0 || ui.title || run?.phase !== 'prep') return
  const el = e.target.closest('.card[data-act="unit"]')
  if (!el) return
  drag = { el, id: +el.dataset.arg, x: e.clientX, y: e.clientY, pid: e.pointerId, ghost: null }
})
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pid) return
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (!drag.ghost) {
    if (Math.hypot(dx, dy) < 10) return
    const r = drag.el.getBoundingClientRect()
    const g = drag.el.cloneNode(true)
    g.className = g.className.replace(/\b(sel|pulse)\b/g, '') + ' drag'
    for (const a of ['data-act', 'data-k', 'data-fid']) g.removeAttribute(a)
    Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', height: r.height + 'px' })
    g.style.setProperty('--cw', r.width + 'px')
    app.append(g)
    drag.ghost = g
    drag.el.classList.add('lifted')
    // 阵上还有空位（或者拖的本来就是阵上的牌）：空格亮起来。满了：只能和阵上的牌对调，那些牌亮起来
    const u = byId(drag.id)
    const room = u && (u.cell !== null || R.field(run).length < R.command(run))
    app.querySelector('.board.mine')?.classList.add(room ? 'placing' : 'swap')
  }
  drag.ghost.style.transform = `translate(${dx}px, ${dy}px)`
})
addEventListener('pointercancel', endDrag)
// 手牌上写了 touch-action: none。这里再拦一道：拖着牌的时候页面不跟着滚
addEventListener('touchmove', (e) => drag && e.cancelable && e.preventDefault(), { passive: false })
addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pid) return
  if (!drag.ghost) return (drag = null)
  const u = byId(drag.id)
  const at = drag.ghost.getBoundingClientRect()
  const under = document.elementFromPoint(e.clientX, e.clientY)
  const cell = under?.closest('.board.mine .cell')
  const before = snap()
  before.map.set('u' + drag.id, at)
  endDrag()
  swallow = true
  setTimeout(() => (swallow = false), 400)
  if (!u) return
  ui.msg = ''
  if (cell) {
    if (R.place(run, u.id, +cell.dataset.cell)) ui.sel = null
    else if (u.cell === null && R.field(run).length >= R.command(run))
      tell(`这一仗最多上 ${R.command(run)} 人。拖到阵上的一张牌上，和他对调。`)
    else if (u.cell !== +cell.dataset.cell) tell('主公必须在阵上。')
  } else if (under?.closest('.hand') && u.cell !== null) {
    if (R.place(run, u.id, null)) ui.sel = null
    else tell('主公必须在阵上。')
  } else ui.sel = { kind: 'unit', id: u.id }
  save()
  render()
  glide(before)
})

// ── 顶栏 ─────────────────────────────────────────────────────────
function bar() {
  if (Z.active()) return Z.bar()
  if (ui.title || !run) return ''
  return `<header class="bar">
    <button class="seal" data-act="home" data-k="home" aria-label="九州列阵，回到首页"><span>列</span><span>九</span><span>阵</span><span>州</span></button>
    ${run.drill ? `<b class="bar-sub">${drills[run.lord].title}</b>` : track() + res()}
    <button class="btn ghost small" data-act="help" data-k="help" aria-label="怎么玩">？</button>
  </header>`
}
function track() {
  const { battles } = R.campaignOf(run)
  const nodes = battles
    .map((b, n) => {
      const done = n < run.battle || run.phase === 'won'
      const cls = done ? (run.trail[n] === false ? 'lostn' : 'done') : n === run.battle ? 'now' : ''
      return `<i class="node${b.options.length === 1 ? ' gate' : ''} ${cls}"></i>`
    })
    .join('')
  return `<div class="track" role="img" aria-label="第 ${run.battle + 1} 战，共 ${battles.length} 战">${nodes}</div>`
}
function res() {
  const hidden = run.phase === 'result' && !ui.watched
  const morale = run.morale + (hidden && !run.last.win ? 1 : 0)
  const grain = run.grain - (hidden ? Object.values(run.last.income).reduce((s, n) => s + n, 0) : 0)

  return `<div class="res">
    <span class="res-item"><em>军心</em><span class="flags" aria-label="${morale} 点">${[0, 1, 2].map((i) => `<i class="${i < morale ? 'on' : ''}"></i>`).join('')}</span></span>
    <span class="res-item"><em>军粮</em><b>${grain}</b></span>
  </div>`
}

// ── 说明页：怎么玩、一张牌的详情、一条阵法或计策 ─────────────────
function helpBody() {
  return `<h2 class="h2">怎么玩</h2>
    <ol class="howto">
      <li><b>招人</b>花军粮招武将牌。两张同名的自动合成高一星。</li>
      <li><b>摆阵</b>点你的一张牌，再点格子；手牌和阵上的牌都能拖动。点「问军师」可预览换位，确认后才会生效。</li>
      <li><b>开战</b>仗是自动打的。一方全倒，或者打满八回合，就结束。</li>
    </ol>
    <h3 class="h3">谁打谁</h3>
    <ul class="who-hits">
      <li><i class="ty">枪</i>打正对面那一路最前面的</li>
      <li><i class="ty">骑</i>绕后，打正对面那一路最后面的</li>
      <li><i class="ty">弓</i>打兵力最少的，不管他站在哪</li>
      <li><i class="ty">谋</i>打正对面最前面的，伤害看智力</li>
    </ul>
    <p class="fine">正对面那一路没人，就打最近的一路。</p>
    <p class="tri"><b>枪</b>克<b>骑</b>，<b>骑</b>克<b>弓</b>，<b>弓</b>克<b>枪</b>：克制多打两成半。</p>
    <h3 class="h3">一张牌怎么看</h3>
    <p class="fine">看角标辨别兵种，星表示武将星级，边框从铁、铜、银到金。扣着的牌是没看清的敌人。</p>
    <h3 class="h3">一局</h3>
    <p class="fine">九场仗。输一场扣一点军心，三点扣完就败。关隘必须打赢才能过。每仗打完发军粮，存着的军粮还会多生一点。</p>
    <p class="fine">演武固定五人，只能调整位置，过关后在将册留下印记。</p>
    <p class="fine">征战整局或单场演武获胜可得通关印。全程不采纳军师换位，还可获得亲征印。只看建议、手动换位、快速成阵均不影响。</p>
    <p class="fine">整军时点「问军师」，可以先看换位原因，再决定是否采纳。探马能查明暗牌和计策。</p>
    <div class="sheet-acts" ${run?.drill ? 'hidden' : ''}>
      <button class="btn small" data-act="reguide" data-k="reguide">从头再教一遍</button>
      ${guide.off ? '' : '<button class="btn small ghost" data-act="noguide" data-k="noguide2">不用教了</button>'}
    </div>`
}
function counselSheet(p) {
  const moves = p.moves
  const optional = p.winning && moves.length
  const status = p.winning
    ? p.complete
      ? '此阵可胜'
      : '按现有军情推演占优'
    : p.flip
      ? '换位有望翻盘'
      : moves.length
        ? '调整后仍有风险'
        : '暂不换位'
  let preview = ''
  if (p.swap) {
    preview = `<div class="exchange">${card(byId(moves[0].id))}<span>⇄</span>${card(byId(moves[1].id))}</div><p class="route">${p.path}</p>`
  } else if (moves.length) {
    preview = `<ol class="march">${moves
      .map((m) => {
        const u = byId(m.id)
        return `<li><span class="mini-face">${portrait(u.key)}</span><b>${generals[u.key].name}</b><span>${cellName(m.cell)}</span><i>→</i><strong>${cellName(m.to)}</strong></li>`
      })
      .join('')}</ol>`
  }
  return `<div class="advice">
    <p class="eyebrow">军师 · ${p.complete ? '已探明敌阵' : '军情不全'}</p>
    <h2 class="h2">${status}</h2>
    ${moves.length ? `<p class="plan-title">${optional ? '可选 · ' : ''}${p.title}</p>` : ''}
    ${preview}
    <p class="reason">${p.why}${p.benefit || ''}</p>
    ${p.complete ? '' : `<p class="fine">${p.masked ? '暗牌按一星枪卒估算，' : ''}未计入敌方计策。探明后可重新推演。</p>`}
    ${
      run.adoptions === 0
        ? `<p class="qualification">${seal(true)}${moves.length ? '采纳后，本局只能获得通关印。' : '本局仍可获得亲征印。'}</p>`
        : run.adoptions == null
          ? '<p class="fine">旧局未记录采纳次数，亲征印从新局开始计算。</p>'
          : `<p class="fine">本局已采纳 ${run.adoptions} 次，下局可再挑战亲征。</p>`
    }
    ${moves.length ? `<button class="btn ${optional ? 'gold' : 'primary'}" data-act="adopt">${p.swap ? '采纳换位' : '采纳整套站位'}</button>` : ''}
    </div>`
}

function sheetHtml() {
  const s = ui.sheet
  if (!s) return ''
  const body =
    s.kind === 'counsel'
      ? counselSheet(s.plan)
      : s.kind === 'replace'
        ? `<h2 class="h2">另起一局？</h2><p>当前战役进度会被替换，武将图鉴和印记保留。</p><button class="btn primary" data-act="launch" data-arg="${s.key}">开始新战役</button>`
        : s.kind === 'help'
          ? helpBody()
          : s.kind === 'info'
            ? info(s.key, s.star)
            : `<div class="info"><div class="info-head"><span class="nm">${s.name}</span><span class="meta">${s.meta}</span></div><p class="rule">${s.text}</p></div>`
  return `<div class="sheet-wrap" data-act="close"><div class="sheet" role="dialog" aria-modal="true" aria-label="${s.kind === 'help' ? '怎么玩' : '说明'}">${body}<button class="btn sheet-close" data-act="close" data-k="close">${s.kind === 'counsel' && s.plan.moves.length ? '保持原位' : '关上'}</button></div></div>`
}
function drawSheet() {
  const box = app.querySelector('#sheet')
  if (box) box.innerHTML = sheetHtml()
  box?.querySelector('.sheet-close')?.focus({ preventScroll: true })
  return false
}

// ── 军师的一句话 ─────────────────────────────────────────────────
// c 是 guide.js 给的：要教的一句（有 id），或者一句提醒（可能带一个按钮）。
function coachHtml(c, okAct = 'ok') {
  if (!c) return ''
  let btns = ''
  if (c.act)
    btns = `<button class="btn small gold" data-act="${c.act}" data-arg="${c.arg ?? ''}" data-k="advice">${c.label}</button>`
  else if (c.ok)
    btns = `<button class="btn small gold" data-act="${okAct}" data-arg="${c.id}" data-k="ok">知道了</button>`
  if (c.id) btns += '<button class="link" data-act="noguide" data-k="noguide">不用教了</button>'
  return `<div class="coach${c.id ? ' lesson' : ''}" role="status"><span class="sage" aria-hidden="true">师</span><p>${c.text}</p>${btns ? `<span class="coach-acts">${btns}</span>` : ''}</div>`
}
const msgHtml = () => (ui.msg ? `<p class="msg" role="status">${esc(ui.msg)}</p>` : '')

// ── 首页 ─────────────────────────────────────────────────────────
function title() {
  return hall({ ...ui, lobby: Z.lobby }, run, record)
}

// ── 军情：挑一路敌人 ─────────────────────────────────────────────
function foeBoard(f, o = {}) {
  return board('foe', f.units, {
    cls: o.cls,
    deal: o.deal,
    cellCls: (c) => (o.aim === c ? 'aim' : ''),
    card: (u) =>
      card(u, {
        chief: u.known && u.key === f.chief,
        act: o.act?.(u),
        arg: o.arg?.(u),
        k: `${f.id}-${u.cell}`,
        sel: o.sel === u.cell,
        // 刚被探马翻开的那几张，放一下翻牌的动作
        cls: u.known && ui.flip?.foe === f.id && ui.flip.cells.includes(u.cell) ? 'flipin' : '',
      }),
  })
}
function intelView() {
  const b = R.current(run)
  const act = R.campaignOf(run).acts[b.act]
  const gate = b.options.length === 1
  const coach = G.lesson(run, guide, 'intel')
  pointer = coach?.target || null
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · ${R.campaignOf(run).name} · ${act}</p>
      <h1 class="h1">${gate ? '闯关' : '挑一路打'}</h1>
    </section>
    <div class="foes${gate ? ' one' : ''}">${b.options.map(foeCard).join('')}</div>
    ${coach || ui.msg ? `<div class="dock"><div class="dock-in">${msgHtml()}${coachHtml(coach)}</div></div>` : ''}`
}
function foeCard(id) {
  const f = R.intel(run, id)
  const count = {}
  for (const u of f.units) {
    const t = u.known ? typeNames[generals[u.key].type] : '扣着'
    count[t] = (count[t] || 0) + 1
  }
  const mix = Object.entries(count)
    .map(([t, n]) => `${t} ${n}`)
    .join(' · ')
  const hidden = f.units.some((u) => !u.known)
  return `<article class="foe-card${f.gate ? ' gate' : ''}">
    <header><h2 class="nm">${f.name}</h2><span class="meta">${f.count} 张牌：${mix}</span></header>
    ${foeBoard(f, {
      cls: 'mini',
      deal: `intel-${id}|${run.battle}`,
      act: (u) => (u.known ? 'peek' : 'what'),
      arg: (u) => (u.known ? `${u.key}:${u.star}` : 'unknown'),
    })}
    ${f.habit ? `<p class="habit">${f.habit}</p>` : ''}
    <footer>
      ${hidden ? `<button class="btn small" data-act="scout" data-arg="${id}" data-k="scout-${id}" ${run.scouts < 1 ? 'disabled' : ''}>探马 ×${run.scouts}</button>` : '<span></span>'}
      <button class="btn primary${mark('choose')}" data-act="choose" data-arg="${id}" data-k="choose-${id}">打这路</button>
    </footer>
  </article>`
}

// ── 整军 ─────────────────────────────────────────────────────────
function prepView() {
  const f = R.intel(run, run.foe)
  const mine = R.field(run)
  const cmd = R.command(run)
  const sel = ui.sel
  const selUnit = sel?.kind === 'unit' ? byId(sel.id) : null
  const aimFoe = selUnit && selUnit.cell !== null ? R.firstTarget(run, 0, selUnit.cell) : null
  const aimMine = sel?.kind === 'foe' ? R.firstTarget(run, 1, sel.cell) : null
  const shapes = G.open.formation(guide, run)
  const want = shapes && run.formation ? formations[run.formation].cells : []
  const done = R.isFormed(run)
  const coach = run.drill
    ? { text: drills[run.lord].hint + ' 拖牌换位。' }
    : G.lesson(run, guide, 'prep', ui.taught >= G.pace.prep) || G.advice(run, guide)
  pointer = coach.id || !guide.off ? coach.target || null : null
  if (!coach.id && pointer === 'fight') pointer = null

  const foeTags = []
  if (shapes && f.formation)
    foeTags.push(
      `<button class="tag" data-act="what" data-arg="formation:${f.formation}" data-k="ff">${formations[f.formation].name}阵</button>`,
    )
  if (G.open.stratagem(guide, run))
    foeTags.push(
      f.stratagem === undefined
        ? '<span class="tag dim">计策牌扣着</span>'
        : f.stratagem
          ? `<button class="tag" data-act="what" data-arg="stratagem:${f.stratagem}" data-k="fs">计策：${stratagems[f.stratagem].name}</button>`
          : '<span class="tag dim">没带计策</span>',
    )
  const hidden = !f.scouted && (f.units.some((u) => !u.known) || G.open.stratagem(guide, run))
  const myTags = []
  if (shapes && run.formation && !run.drill)
    myTags.push(
      `<button class="tag ${done ? 'ok' : 'no'}" data-act="tab" data-arg="formation" data-k="mf">${formations[run.formation].name}阵${done ? ' ✓' : ' 没成'}</button>`,
    )

  // 手里拿着一张能放下去的牌：空位亮起来
  const placing = selUnit && (selUnit.cell !== null || mine.length < cmd)
  const myBoard = board('mine', mine, {
    cls: placing ? 'placing' : '',
    deal: `mine|${run.battle}`,
    cellCls: (c) =>
      `${want.includes(c) ? (done ? 'shape formed' : 'shape' + mark('shape')) : ''} ${aimMine === c ? 'aim' : ''}`,
    card: (u) =>
      card(u, {
        chief: u.key === run.lord,
        sel: selUnit === u,
        act: 'unit',
        arg: u.id,
        k: 'u' + u.id,
        fid: 'u' + u.id,
      }),
    empty: (c) =>
      `<button class="slot" data-act="cell" data-arg="${c}" data-k="c${c}" aria-label="${cellName(c)}，空位"></button>`,
  })

  return `<div class="prep">
    <section class="field" aria-label="牌桌">
      <div class="side-head foe"><b>敌 · ${f.name}</b>${foeTags.join('')}
        ${hidden ? `<button class="btn small scout${mark('scout')}" data-act="scout" data-arg="${f.id}" data-k="scout" ${run.scouts < 1 ? 'disabled' : ''}>探马 ×${run.scouts}</button>` : ''}</div>
      ${foeBoard(f, {
        deal: `foe|${run.battle}:${f.id}`,
        act: () => 'foe',
        arg: (u) => u.cell,
        aim: aimFoe,
        sel: sel?.kind === 'foe' ? sel.cell : -1,
      })}
      ${lanes()}
      ${myBoard}
      <div class="side-head mine"><b>我</b><span class="count">上阵 ${mine.length}/${cmd}</span>${myTags.join('')}<button data-act="counsel" class="ask">问军师</button></div>
    </section>
    ${run.drill ? '' : office()}
  </div>
  <div class="dock"><div class="dock-in">${msgHtml()}${selection() || coachHtml(coach)}${tray(selUnit)}</div></div>`
}
// 屏幕底部那一条的下半截：手牌和「开战」。还没教到招人的时候没有手牌，只有「开战」。
function tray(selUnit) {
  const fight = `<button class="btn primary big fight${mark('fight')}" data-act="fight" data-k="fight">开战</button>`
  if (run.drill || !G.open.shop(guide, run)) return `<div class="tray solo">${fight}</div>`
  const hand = R.bench(run)
  const cards = hand
    .map((u) =>
      card(u, {
        sel: selUnit === u,
        act: 'unit',
        arg: u.id,
        k: 'u' + u.id,
        fid: 'u' + u.id,
        cls: mark('bench').trim(),
      }),
    )
    .join('')
  return `<div class="tray${hand.length ? '' : ' bare'}"><div class="hand" style="--n:${Math.max(2, hand.length)}" data-act="bench" aria-label="手牌：没上阵的牌">${cards || '<span class="hand-empty">招来的牌先到这里</span>'}</div>${fight}</div>`
}

// 牌桌下面的几个标签。没教到的不显示；只有一个的时候不画标签条。
function office() {
  const tabs = [
    ['shop', '招人', G.open.shop(guide, run)],
    ['formation', '阵法', G.open.formation(guide, run)],
    ['stratagem', '计策', G.open.stratagem(guide, run)],
    ['bonds', '羁绊', G.open.bonds(guide, run)],
  ].filter((t) => t[2])
  if (!tabs.length) return ''
  if (!tabs.some((t) => t[0] === ui.tab)) ui.tab = tabs[0][0]
  const body = {
    shop: shopPanel,
    formation: () =>
      choicePanel(
        'formation',
        run.formations,
        formations,
        run.formation,
        '金框的格子都站上人，阵才算成。',
      ) +
      '<button class="btn small gold array" data-act="array" data-k="array">快速成阵 · 强将优先</button>',
    stratagem: () =>
      choicePanel(
        'stratagem',
        run.stratagems,
        stratagems,
        run.stratagem,
        '每仗带一张，开打以后自己发动。',
      ),
    bonds: bondPanel,
  }[ui.tab]()
  const bar =
    tabs.length > 0
      ? `<div class="tabs" role="tablist">${tabs
          .map(
            ([k, name]) =>
              `<button class="tab${ui.tab === k ? ' on' : ''}${mark('tab-' + k)}" role="tab" aria-selected="${!ui.collapsed && ui.tab === k}" data-act="tab" data-arg="${k}" data-k="tab-${k}">${name}${ui.tab === k && !ui.collapsed ? ' ﹀' : ''}</button>`,
          )
          .join('')}</div>`
      : `<h2 class="office-title">${tabs[0][1]}</h2>`
  return `<section class="office" aria-label="军务">${bar}<div class="tab-body" ${ui.collapsed ? 'hidden' : ''}>${body}</div></section>`
}
// 「招人」那一排：这一批能招的牌。牌脊最下面的金数字是要花的军粮。
function shopPanel() {
  const cards = run.shop
    .map((item, i) => {
      if (item.sold) return '<div class="gone">已招</div>'
      const g = generals[item.key]
      const twin = run.roster.some((u) => u.key === item.key && u.star === 1)
      const own = run.roster.some((u) => u.key === item.key)
      return card(
        { key: item.key, star: 1 },
        {
          act: 'shop',
          arg: i,
          k: 's' + i,
          fid: 's' + i,
          sel: ui.sel?.kind === 'shop' && ui.sel.i === i,
          cost: true,
          note: twin ? '可升星' : own ? '已有' : '',
          noteDim: !twin,
          cls: run.grain < g.cost ? 'poor' : (mark('shop') || mark('shop-' + i)).trim(),
        },
      )
    })
    .join('')
  return `<div class="shop" data-deal="shop|${run.battle}:${run.shop.map((c) => c.key).join()}">${cards}</div>
    <div class="shop-foot"><span class="mute">同名两张自动升星</span>
      <button class="btn small" data-act="refresh" data-k="refresh">换一批（${run.freeRefresh ? '免费' : economy.refresh + ' 粮'}）</button></div>`
}
// 阵法和计策也是牌：会的都摆出来，亮着金边的是正在用的那张。
function choicePanel(act, known, table, current, hint) {
  const cards = known
    .map((k) =>
      itemCard({ type: act, key: k }, { act, arg: k, k: `${act}-${k}`, on: current === k }),
    )
    .join('')
  return `<div class="cards-row" data-deal="${act}|${known.length}">${cards}<button class="card item k-none${current ? '' : ' on'}" data-act="${act}" data-arg="" data-k="${act}-none" aria-pressed="${!current}">不用</button></div>
    <p class="note">${current ? `<b>${table[current].name}</b>${table[current].text}` : '现在没用。'}</p>
    <p class="fine">${hint}</p>`
}
function bondPanel() {
  const syn = R.bondsOf(run)
  const owned = new Set(run.roster.map((u) => u.key))
  let rows = Object.keys(factions)
    .filter((f) => syn.count[f])
    .map((f) => {
      const tier = syn.tiers[f]
      const [two, four] = factions[f].text
      const text =
        tier === 2
          ? `${two}；${four}`
          : tier === 1
            ? `${two}<i>（上 4 人：${four}）</i>`
            : `<i>上 2 人：${two}</i>`
      return `<li class="f-${f}${tier ? ' on' : ''}"><b>${factions[f].name} ${syn.count[f]} 人</b><span>${text}</span></li>`
    })
    .join('')
  for (const id in bonds) {
    const b = bonds[id]
    if (b.who.some((k) => generals[k].foe) || !b.who.some((k) => owned.has(k))) continue
    const on = syn.bonds.includes(id)
    const names = b.who
      .map((k) => `<u class="${owned.has(k) ? 'have' : ''}">${generals[k].name}</u>`)
      .join('')
    rows += `<li class="${on ? 'on' : ''}"><b>${b.name}</b><span>${b.text}<span class="who">${names}</span></span></li>`
  }
  return `<ul class="bonds">${rows || '<li><span>还没有。</span></li>'}</ul>
    <p class="fine">只算上阵的牌。亮着的是已经生效的。</p>`
}

// 底栏里的「你点的这张牌」：三行说明，加上能对它做的事。
function aimLine(side, cell) {
  const t = R.firstTarget(run, side, cell)
  if (t === null) return '<p class="aim-line dim">第一下打谁：对面有牌扣着，算不出。</p>'
  const list = side ? R.field(run) : R.intel(run, run.foe).units
  const u = list.find((x) => x.cell === t)
  const name = u.key ? generals[u.key].name : '那张扣着的牌'
  return `<p class="aim-line">开战第一下打<b>${side ? '你的' : ''}${name}</b><i>（牌上标着「先打」）</i></p>`
}
const lootText = (it) =>
  it.type === 'formation'
    ? formations[it.key].text
    : it.type === 'stratagem'
      ? stratagems[it.key].text
      : it.type === 'grain'
        ? '拿去招人。'
        : `能多翻开 ${it.n} 路敌人的牌。`
function selection() {
  const s = ui.sel
  if (!s) return ''
  const more = (key, star) =>
    `<button class="btn small" data-act="peek" data-arg="${key}:${star}" data-k="peek">详情</button>`
  let body = ''
  let acts = ''
  if (s.kind === 'unit') {
    const u = byId(s.id)
    if (!u) return ''
    const out = u.cell === null
    body =
      brief(u.key, u.star) +
      (out
        ? '<p class="aim-line dim">还在手牌里，没上阵。点「上阵」，或者点阵上的一张牌和他对调。</p>'
        : aimLine(0, u.cell) +
          (guide.off ? '' : '<p class="fine">再点一个格子，他就过去；点另一张牌，两张对调。</p>'))
    acts =
      (u.key === run.lord || run.drill
        ? ''
        : `<button class="btn small${out ? ' gold' : ''}" data-act="${out ? 'field' : 'benchit'}" data-arg="${u.id}" data-k="move">${out ? '上阵' : '收回手牌'}</button>
           <button class="btn small" data-act="sell" data-arg="${u.id}" data-k="sell">遣散 +${R.refund(run, u)} 粮</button>`) +
      more(u.key, u.star)
  } else if (s.kind === 'shop') {
    const item = run.shop[s.i]
    if (!item || item.sold) return ''
    const g = generals[item.key]
    body = brief(item.key, 1)
    acts = `<button class="btn primary${R.canBuy(run, s.i) ? ' pulse' : ''}" data-act="buy" data-arg="${s.i}" data-k="buy" ${R.canBuy(run, s.i) ? '' : 'disabled'}>招募 · ${g.cost} 粮</button>${more(item.key, 1)}`
  } else if (s.kind === 'loot') {
    const it = run.loot?.[s.i]
    if (!it) return ''
    if (it.type === 'general') {
      const twin = run.roster.some((u) => u.key === it.key && u.star === 1)
      body =
        brief(it.key, 1) + (twin ? '<p class="aim-line">你已经有一张，拿了就合成二星。</p>' : '')
    } else
      body = `<div class="brief"><p class="brief-head"><b class="nm">${itemName(it)}</b></p><p class="brief-line">${lootText(it)}</p></div>`
    acts =
      `<button class="btn primary pulse" data-act="claim" data-arg="${s.i}" data-k="claim">拿这张</button>` +
      (it.type === 'general' ? more(it.key, 1) : '')
  } else {
    const u = R.intel(run, run.foe).units.find((x) => x.cell === s.cell)
    if (!u) return ''
    if (u.known) {
      body = brief(u.key, u.star) + aimLine(1, u.cell)
      acts = more(u.key, u.star)
    } else {
      body =
        '<div class="brief"><p class="brief-head"><b class="nm">扣着的牌</b></p><p class="brief-line">只看得见这里有一张牌。派探马就能翻开。</p></div>'
      acts = `<button class="btn small gold" data-act="scout" data-arg="${run.foe}" data-k="scout2" ${run.scouts < 1 ? 'disabled' : ''}>派探马（剩 ${run.scouts}）</button>`
    }
  }
  return `<div class="pick">${body}<div class="pick-acts">${acts}<button class="btn ghost small" data-act="clear" data-k="clear">收起</button></div></div>`
}

// ── 战斗 ─────────────────────────────────────────────────────────
function tags(army, foe) {
  const syn = synergies(army, foe)
  const out = []
  if (army.formation && G.open.formation(guide, run))
    out.push(formations[army.formation].name + (formed(army) ? '阵' : '阵没成'))
  if (army.stratagem && G.open.stratagem(guide, run))
    out.push('计策：' + stratagems[army.stratagem].name)
  if (G.open.bonds(guide, run)) {
    for (const f in syn.tiers)
      if (syn.tiers[f]) out.push(`${factions[f].name} ${syn.tiers[f] === 2 ? 4 : 2} 人`)
    for (const id of syn.bonds) out.push(bonds[id].name)
  }
  return out.join(' · ')
}
function battleView() {
  const L = run.last
  const slow = guidedBattle()
  const speed = slow ? 1 : ui.speed
  return `<section class="arena">
    <div class="b-stage">
      <div class="side-head foe"><b>敌 · ${encounters[L.foe].name}</b><span>${tags(L.theirs, L.mine)}</span></div>
      <div id="b-foe"></div>
      <div class="river"><b id="b-round">开战</b><span id="b-tick" aria-live="off"></span></div>
      <div id="b-mine"></div>
      <div class="side-head mine"><b>我 · ${generals[run.lord].name}</b><span>${tags(L.mine, L.theirs)}</span></div>
    </div>
    <div class="dock b-dock"><div class="dock-in">
      <div id="b-tip"></div>
      <div class="ctrl">
        <span class="mute">速度</span>
        ${[1, 2, 4].map((n) => `<button class="chip${speed === n ? ' on' : ''}" data-act="speed" data-arg="${n}" data-k="speed${n}">×${n}</button>`).join('')}
        <button class="chip" data-act="pause" id="b-pause" data-k="pause">暂停</button>
        <button class="chip" data-act="skip" data-k="skip">跳到结果</button>
      </div>
      <div id="b-result" role="status"></div>
    </div></div>
    <details class="blog-wrap"><summary>战报（每一下的记录）</summary><ol class="blog" id="b-log"></ol></details>
  </section>`
}
// 第一场仗边打边讲，所以放慢。
const guidedBattle = () => !guide.off && !ui.watched && !guide.seen['b-start']
function verdict(result) {
  const L = run.last
  const i = L.income
  const total = i.base + i.win + i.interest + i.extra
  const last = L.win && run.battle === R.campaignOf(run).battles.length - 1
  const next = run.drill
    ? '演武结算'
    : run.morale <= 0
      ? '看结局'
      : last
        ? '看结局'
        : L.win
          ? '领战利品'
          : L.gate
            ? '重新整军，再打一次'
            : '继续行军'
  const lines = debrief(result, {
    fielded: L.mine.units.length,
    command: economy.command[run.battle],
    grain: run.drill ? 0 : run.grain,
    drill: run.drill,
  })
  if (!L.win && !run.drill)
    lines.unshift(
      run.morale <= 0
        ? '军心散尽。'
        : `军心 −1，还剩 ${run.morale} 点。${L.gate ? '关隘必须打赢才能过。' : '这一仗输了也照样往前走。'}`,
    )
  return `<div class="verdict ${L.win ? 'win' : 'lose'}">
    <h2 class="h1">${L.win ? '胜' : '败'}</h2>
    <ul class="debrief">${lines.map((s) => `<li>${s}</li>`).join('')}</ul>
    <p class="fine">打了 ${L.rounds} 回合 ${run.drill ? '' : `· 军粮 +${total}`}</p>
    <div class="verdict-acts">
      <button class="btn primary big" data-act="proceed" data-k="proceed">${next}</button>
      <button class="btn ghost small" data-act="rewatch" data-k="rewatch">重看一遍</button>
    </div>
  </div>`
}
function stopReplay() {
  player?.stop()
  player = null
  tipDone?.(false)
}
function startReplay() {
  const L = run.last
  const $ = (id) => app.querySelector(id)
  stopReplay()
  const arena = $('.arena')
  const result = fight(L.mine, L.theirs)
  // 还没教到的东西（阵法、计策、羁绊），开场白里也先不提
  const quiet = new Set()
  if (!G.open.formation(guide, run)) quiet.add('formation')
  if (!G.open.stratagem(guide, run)) quiet.add('plan')
  if (!G.open.bonds(guide, run)) quiet.add('bond')
  const shown = { ...result, log: result.log.filter((e) => !quiet.has(e.t)) }
  const end = () => {
    ui.watched = true
    if (!run.drill) app.querySelector('.res').outerHTML = res()
    arena.classList.add('over')
    $('#b-result').innerHTML = verdict(result)
    $('[data-k="proceed"]')?.focus({ preventScroll: true })
  }
  let told = 0
  const teach = (e, who) => {
    const tip = G.battleTip(e, who, guide, told)
    if (!tip) return
    told++
    return new Promise((done) => {
      const src = tip.src != null ? who(tip.src).node : null
      const dst = tip.dst != null ? who(tip.dst).node : null
      src?.classList.add('tip-src')
      dst?.classList.add('tip-dst')
      arena.classList.add('teaching')
      $('#b-tip').innerHTML = coachHtml({ ...tip, ok: true }, 'tipok')
      if (src) reveal(src)
      if (dst) reveal(dst)
      $('#b-tip [data-k="ok"]')?.focus({ preventScroll: true })
      tipDone = (learned) => {
        tipDone = null
        if (learned) {
          guide.seen[tip.id] = 1
          saveGuide()
        }
        src?.classList.remove('tip-src')
        dst?.classList.remove('tip-dst')
        arena.classList.remove('teaching')
        const box = $('#b-tip')
        if (box) box.innerHTML = ''
        done()
      }
    })
  }
  player = createReplay(
    {
      mine: $('#b-mine'),
      foe: $('#b-foe'),
      round: $('#b-round'),
      tick: $('#b-tick'),
      log: $('#b-log'),
    },
    shown,
    { speed: guidedBattle() ? 1 : ui.speed, onEnd: end, onStep: teach },
  )
  if (ui.watched) player.skip()
}

// ── 战利品、结局 ─────────────────────────────────────────────────
function lootView() {
  const coach = G.lesson(run, guide, 'loot')
  pointer = null
  const sel = ui.sel?.kind === 'loot' ? ui.sel.i : -1
  const cards = run.loot
    .map((o, i) =>
      itemCard(o, {
        act: 'loot',
        arg: i,
        k: 'loot' + i,
        sel: sel === i,
        note:
          o.type === 'general' && run.roster.some((u) => u.key === o.key && u.star === 1)
            ? '可升星'
            : '',
      }),
    )
    .join('')
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · 打赢了</p>
      <h1 class="h1">战利品</h1>
      <p class="lead">三张牌，挑一张带走。</p>
    </section>
    <div class="loot" data-deal="loot|${run.battle}">${cards}</div>
    <div class="dock"><div class="dock-in">${msgHtml()}${
      selection() || coachHtml(coach) || '<p class="loot-hint">点一张牌看看，再决定拿不拿。</p>'
    }</div></div>`
}
function endView() {
  const won = run.phase === 'won'
  const team = R.field(run)
    .map((u) =>
      card(u, {
        chief: u.key === run.lord,
        act: 'peek',
        arg: `${u.key}:${u.star}`,
        k: 'end' + u.id,
      }),
    )
    .join('')
  return `<section class="hero end ${won ? 'win' : 'lose'}">
      <p class="eyebrow">${run.drill ? '三军演武' : R.campaignOf(run).name} · ${generals[run.lord].name}</p>
      <h1 class="h1 huge">${won ? '功成' : '兵败'}</h1>
      <p class="lead">${
        run.drill
          ? won
            ? '破阵成功，将册已点亮演武印记。'
            : '换位再试，或在阵前问军师。'
          : won
            ? `九战 ${run.wins} 胜 ${run.losses} 负。${R.campaignOf(run).end}`
            : `止步于第 ${run.battle + 1} 战，${encounters[run.last.foe].name}面前。${run.wins} 胜 ${run.losses} 负。`
      }</p>
      ${
        won
          ? `<button class="rewards" data-act="book" data-arg="honors">${seal(false)}${run.adoptions === 0 ? seal(true) : ''}<span>查看印记 ›</span></button>
      ${run.adoptions === 0 ? '' : '<p class="fine">新开一局，全程不采纳军师换位，获胜可得亲征印。</p>'}`
          : ''
      }
      <div class="final" data-deal="final|${run.battle}">${team}</div>
      ${run.drill ? `<button class="btn primary big" data-act="drill" data-arg="${run.lord}">重试演武</button>` : ''}
<button class="btn big" data-act="again" data-k="again">返回大厅</button>
    </section>`
}

// ── 画 ───────────────────────────────────────────────────────────
function screen() {
  pointer = null
  if (Z.active()) return Z.view()
  if (!run || ui.title) return title()
  if (run.phase === 'intel') return intelView()
  if (run.phase === 'prep') return prepView()
  if (run.phase === 'result') return battleView()
  if (run.phase === 'loot') return lootView()
  return endView()
}
function render() {
  const world = Z.active()
  app.dataset.scene = world
    ? Z.scene()
    : ui.title
      ? 'hall'
      : run?.phase === 'result'
        ? 'battle'
        : run?.phase || 'hall'
  const focus = document.activeElement?.dataset?.k
  // 到过的最远一战：军师按这个决定哪些东西可以拿出来了
  if (run && !ui.title && run.battle > guide.level) {
    guide.level = run.battle
    saveGuide()
  }
  app.innerHTML = `${sprite}${bar()}<main class="page">${screen()}</main><div id="sheet">${world ? Z.sheet() : sheetHtml()}</div>`
  ui.flip = null
  // 招募与换位反馈暂用提示栏，随后恢复下一条指引，不把牌桌向上挤。
  const feedback = app.querySelector('.prep + .dock .msg')
  if (feedback) setTimeout(() => feedback.remove(), 1800)
  // 换了一批牌的地方，放一下发牌的动作；同一批牌重画的时候不放
  for (const el of app.querySelectorAll('[data-deal]')) {
    const [name, key] = el.dataset.deal.split('|')
    if (dealt[name] === key) continue
    dealt[name] = key
    el.classList.add('deal')
  }
  if (focus) app.querySelector(`[data-k="${focus}"]`)?.focus({ preventScroll: true })
  if (world) Z.after()
  else if (run && !ui.title && run.phase === 'result') startReplay()
  const lit = app.querySelector('.pulse')
  if (lit) reveal(lit)
}
// 牌从哪儿来到哪儿去：重画之前记下每张牌在屏幕上的位置（snap），
// 重画之后让它从老位置滑到新位置（glide）。换了画面或者页面滚动过，就不滑。
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const where = () => (run && !ui.title ? run.phase : 'title')
function snap() {
  const map = new Map()
  for (const el of app.querySelectorAll('[data-fid]'))
    map.set(el.dataset.fid, el.getBoundingClientRect())
  return { map, y: scrollY, where: where() }
}
function glide(before) {
  const from = ui.fly
  ui.fly = {}
  if (calm() || before.y !== scrollY || before.where !== where()) return
  for (const el of app.querySelectorAll('[data-fid]')) {
    const a = before.map.get(from[el.dataset.fid] || el.dataset.fid)
    if (!a || !el.animate) continue
    const b = el.getBoundingClientRect()
    const dx = a.left - b.left
    const dy = a.top - b.top
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue
    el.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${a.width / b.width})`,
          transformOrigin: '0 0',
          zIndex: 9,
        },
        { transform: 'none', transformOrigin: '0 0', zIndex: 9 },
      ],
      { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    )
  }
}
// 把军师指着的东西滚到看得见的地方：底栏是粘在屏幕底下的，会盖住它后面的东西。
function reveal(el) {
  const root = document.documentElement
  const dock = app.querySelector('.dock')
  const top = app.querySelector('.bar')
  root.style.scrollPaddingBottom = (dock ? dock.offsetHeight : 0) + 12 + 'px'
  root.style.scrollPaddingTop = (top ? top.offsetHeight : 0) + 12 + 'px'
  el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
}

function start(data) {
  run = data.run ?? store.get('jzlz.run')
  if (run?.drill)
    parked = { run: store.get('jzlz.run'), guide: { ...G.fresh(), ...store.get('jzlz.guide') } }
  if (run && run.v !== R.VERSION) run = null
  // 打完的一局不留到下次打开
  if (run && !data.run && (run.phase === 'won' || run.phase === 'lost')) run = null
  record = { album: {}, drills: {}, flags: {}, ...record, ...store.get('jzlz.record') }
  if (run?.campaign && !campaigns[run.campaign]) run = null
  if (run?.campaign) ui.story = run.campaign
  if (remember(record, run)) store.set('jzlz.record', record)
  guide = { ...G.fresh(), ...(data.guide ?? store.get('jzlz.guide')) }
  ui.speed = store.get('jzlz.speed') || 2
  Z.init(
    {
      app,
      store,
      speed: () => ui.speed,
      setSpeed: (n) => store.set('jzlz.speed', (ui.speed = n)),
    },
    data.world,
  )
  // 打开先看到哪一页：演武打到一半回演武，只有征战的存档回征战，不然是沙盘
  if (run?.drill) ui.mode = 'drill'
  else if (run && !Z.snapshot().state) ui.mode = 'story'
  ui.title = data.title ?? true
  if (!run) ui.title = true
  if (run?.phase === 'result') ui.watched = true
  render()
}
// 发布成在线页面以后，更新版本时把这一局带过去，不打断正在玩的人。
window.claude?.hot?.snapshot?.(() => ({ run, title: ui.title, guide, world: Z.snapshot() }))
if (window.claude?.hot?.ready) window.claude.hot.ready(start)
else start(window.claude?.hot?.data ?? {})
