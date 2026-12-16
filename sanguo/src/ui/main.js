// 界面入口。规则都在 src/run.js 和 src/engine/ 里，这里只负责画出来、把点击翻译成规则里的动作。
// 画法很直接：每做一个动作，整页重画一遍。只有战斗回放是逐条改画面的（见 replay.js）。
// 手机优先。整军界面从上到下是：敌阵、我阵、营帐、几个标签（招人、阵法、计策、羁绊），
// 底下粘着一条「军师 + 开战」。点任何一个人都是先看他是谁，要做的事是底栏里的按钮。
// 第一次玩的人由军师一步一步带（见 guide.js），没教到的东西先不显示。
import './style.css'
import * as R from '../run.js'
import { fight, formed, synergies } from '../engine/battle.js'
import { generals, lords, typeNames, factionNames } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { factions, bonds } from '../data/bonds.js'
import { stratagems } from '../data/stratagems.js'
import { economy, acts, encounters, battles } from '../data/campaign.js'
import { tok, board, lanes, info, brief, shape, stars, grade, kind, esc } from './view.js'
import { createReplay } from './replay.js'
import * as G from './guide.js'
import { debrief } from './review.js'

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
let player = null // 正在放的战斗回放
let tipDone = null // 回放停下来讲解的时候，往下放要叫的函数
let pointer = null // 军师现在指着哪里（给那里加一圈亮边）
let guide = G.fresh()
let record = { runs: 0, wins: {} }
const ui = {
  title: true,
  sel: null,
  tab: 'shop',
  msg: '',
  speed: 2,
  watched: false,
  confirm: false,
  sheet: null,
  taught: 0, // 这一次整军已经点了几回「知道了」
}

const save = () => store.set('jzlz.run', run)
const saveGuide = () => store.set('jzlz.guide', guide)
const tell = (msg) => (ui.msg = msg)
const byId = (id) => run.roster.find((u) => u.id === id)
const mark = (name) => (pointer === name ? ' pulse' : '')
const rowNames = ['前', '中', '后']
const colNames = ['左', '中', '右']
const cellName = (c) => `${rowNames[Math.floor(c / 3)]}排${colNames[c % 3]}路`
const lordPlain = {
  liubei: ['耐打', '每回合给伤得最重的自己人回血'],
  caocao: ['抢先手', '你最快的那个人，一定全场第一个出手'],
  sunquan: ['会过日子', '每仗免费换一批卡；遣散武将全额退粮'],
}

// ── 动作 ─────────────────────────────────────────────────────────
// 返回 false 的动作不重画整页（战斗回放正放着的时候，重画会让它从头再来）。
const actions = {
  lord(key) {
    run = R.newRun(key, (Date.now() % 2147483646) + 1)
    Object.assign(ui, { title: false, sel: null, watched: false, tab: 'shop', taught: 0 })
    scrollTo(0, 0)
  },
  resume() {
    ui.title = false
  },
  home() {
    ui.title = true
    stopReplay()
    if (run?.phase === 'result') ui.watched = true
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
              name: '没看清',
              meta: '',
              text: '只看得见这里站着一个人。派探马就能看清是谁；跟他打过一次，也就认得了。',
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
    ui.tab = name
    if (ui.sel?.kind === 'shop') ui.sel = null
  },
  scout(id) {
    if (!R.scout(run, id)) tell(run.scouts < 1 ? '探马用完了。' : '这一路已经探过了。')
    else if (ui.sel?.kind === 'foe') ui.sel = null
  },
  choose(id) {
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
    // 两个人里至少一个在场上：换位置
    const ok = a.cell === null ? R.place(run, a.id, b.cell) : R.place(run, b.id, a.cell)
    if (ok) ui.sel = null
    else tell('主公必须在场，不能换下去。')
  },
  cell(arg) {
    const u = ui.sel?.kind === 'unit' ? byId(ui.sel.id) : null
    if (!u) return tell('先点你的一个人，再点要去的格子。')
    if (R.place(run, u.id, +arg)) ui.sel = null
    else tell(`这一仗最多上 ${R.command(run)} 人。先点场上的一个人，和他对调。`)
  },
  bench() {
    const u = ui.sel?.kind === 'unit' ? byId(ui.sel.id) : null
    if (!u || u.cell === null) return
    if (R.place(run, u.id, null)) ui.sel = null
    else tell('主公必须在场。')
  },
  benchit(arg) {
    if (R.place(run, +arg, null)) ui.sel = null
    else tell('主公必须在场。')
  },
  field(arg) {
    const u = byId(+arg)
    if (R.field(run).length >= R.command(run))
      return tell(`这一仗最多上 ${R.command(run)} 人，场上满了。再点场上的一个人，和他对调。`)
    if (R.place(run, u.id, R.seat(run, u.key))) ui.sel = null
  },
  // 让营帐里的人上阵，填满空位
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
      `摆好了${run.formation ? '，' + formations[run.formation].name + '阵' : ''}。想自己调：点人，再点格子。`,
    )
  },
  shop(arg) {
    const i = +arg
    if (ui.sel?.kind === 'shop' && ui.sel.i === i) return actions.buy(arg)
    ui.sel = { kind: 'shop', i }
  },
  buy(arg) {
    const i = +arg
    const card = run.shop[i]
    const before = new Set(run.roster.map((u) => u.id))
    if (!R.buy(run, i))
      return tell(
        run.grain < generals[card.key].cost
          ? '军粮不够。'
          : '营帐满了。先遣散一个人，或者让人上阵。',
      )
    G.did(guide, 'buy')
    saveGuide()
    ui.sel = null
    const fresh = run.roster.find((u) => !before.has(u.id))
    const name = generals[card.key].name
    if (!fresh) {
      const top = Math.max(...run.roster.filter((u) => u.key === card.key).map((u) => u.star))
      return tell(`两张${name}合成了 ${stars(top)}，属性大涨。`)
    }
    if (R.field(run).length < R.command(run) && R.place(run, fresh.id, R.seat(run, fresh.key)))
      tell(`${name}上阵了，站在${cellName(fresh.cell)}。`)
    else tell(`${name}进了营帐。场上满了，要换人才能上。`)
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
    if (!R.battle(run)) return tell('场上没有人。')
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
    if (run.phase === 'won' || run.phase === 'lost') {
      record.runs++
      if (run.phase === 'won') record.wins[run.lord] = (record.wins[run.lord] || 0) + 1
      store.set('jzlz.record', record)
    }
    scrollTo(0, 0)
  },
  claim(arg) {
    const item = run.loot[+arg]
    if (!R.claim(run, +arg)) return
    G.did(guide, 'claim')
    saveGuide()
    if (item.type === 'general') tell(`${generals[item.key].name}来了，先在营帐里。`)
    scrollTo(0, 0)
  },
  again() {
    run = null
    ui.title = true
    scrollTo(0, 0)
  },
}

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (!el || el.disabled) return
  // 点说明页里面不算点到了后面的遮罩
  if (el.classList.contains('sheet-wrap') && e.target !== el) return
  const act = el.dataset.act
  ui.msg = ''
  if (act !== 'drop') ui.confirm = false
  if (actions[act]?.(el.dataset.arg) === false) return
  save()
  render()
})
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.sheet) actions.close()
})

// ── 顶栏 ─────────────────────────────────────────────────────────
function bar() {
  const inRun = run && !ui.title
  return `<header class="bar">
    <button class="seal" data-act="home" data-k="home" aria-label="九州列阵，回到首页"><span>列</span><span>九</span><span>阵</span><span>州</span></button>
    ${inRun ? track() + res() : '<p class="bar-sub">讨伐董卓</p>'}
    <button class="btn ghost small" data-act="help" data-k="help" aria-label="怎么玩">${inRun ? '？' : '怎么玩'}</button>
  </header>`
}
function track() {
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
  return `<div class="res">
    <span class="res-item"><em>军心</em><span class="flags" aria-label="${run.morale} 点">${[0, 1, 2].map((i) => `<i class="${i < run.morale ? 'on' : ''}"></i>`).join('')}</span></span>
    <span class="res-item"><em>军粮</em><b>${run.grain}</b></span>
  </div>`
}

// ── 说明页：怎么玩、一张卡的详情、一条阵法或计策 ─────────────────
function helpBody() {
  return `<h2 class="h2">怎么玩</h2>
    <ol class="howto">
      <li><b>招人</b>花军粮招武将。两张同名的自动合成高一星。</li>
      <li><b>摆阵</b>点你的人，再点格子。前排先挨打。</li>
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
    <h3 class="h3">一局</h3>
    <p class="fine">九场仗。输一场扣一点军心，三点扣完就败。关隘必须打赢才能过。每仗打完发军粮，存着的军粮还会多生一点。</p>
    <div class="sheet-acts">
      <button class="btn small" data-act="reguide" data-k="reguide">从头再教一遍</button>
      ${guide.off ? '' : '<button class="btn small ghost" data-act="noguide" data-k="noguide2">不用教了</button>'}
    </div>`
}
function sheetHtml() {
  const s = ui.sheet
  if (!s) return ''
  const body =
    s.kind === 'help'
      ? helpBody()
      : s.kind === 'info'
        ? info(s.key, s.star)
        : `<div class="info"><div class="info-head"><span class="nm">${s.name}</span><span class="meta">${s.meta}</span></div><p class="rule">${s.text}</p></div>`
  return `<div class="sheet-wrap" data-act="close"><div class="sheet" role="dialog" aria-modal="true" aria-label="${s.kind === 'help' ? '怎么玩' : '说明'}">${body}<button class="btn sheet-close" data-act="close" data-k="close">关上</button></div></div>`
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
  const cont = run
    ? `<div class="resume">
        <p><b>有一局没打完</b>${generals[run.lord].name} · 第 ${run.battle + 1} 战 · ${acts[battles[run.battle].act].name}</p>
        <button class="btn primary" data-act="resume" data-k="resume">接着打</button>
        <button class="btn ghost" data-act="drop" data-k="drop">${ui.confirm ? '再点一次，确认放弃' : '放弃这一局'}</button>
      </div>`
    : ''
  return `<section class="hero">
      <h1 class="h1 huge">九州列阵</h1>
      <p class="lead">招人，摆阵，开打。<br>九场仗，一路打到董卓面前。</p>
      ${cont}
    </section>
    <section>
      <h2 class="h2">${run ? '或者另起一局' : '选一位主公'}</h2>
      <div class="lords">${['liubei', ...lords.filter((k) => k !== 'liubei')].map(lordCard).join('')}</div>
    </section>`
}
function lordCard(key) {
  const g = generals[key]
  const won = record.wins[key] || 0
  const [style, plain] = lordPlain[key]
  const badge = won
    ? `<em class="badge">通关 ${won} 次</em>`
    : key === 'liubei' && !record.runs
      ? '<em class="badge new">第一次玩选他</em>'
      : ''
  return `<button class="lord f-${g.faction}" data-act="lord" data-arg="${key}" data-k="lord-${key}">
    <span class="nm">${g.name}</span>
    <span class="what"><b>${factionNames[g.faction]} · ${style}</b>${badge}<span>${plain}</span></span>
    <span class="go" aria-hidden="true">起兵</span>
  </button>`
}

// ── 军情：挑一路敌人 ─────────────────────────────────────────────
function foeBoard(f, o = {}) {
  return board('foe', f.units, {
    cls: o.cls,
    cellCls: (c) => (o.aim === c ? 'aim' : ''),
    tok: (u) =>
      tok(u, {
        chief: u.known && u.key === f.chief,
        act: o.act?.(u),
        arg: o.arg?.(u),
        k: `${f.id}-${u.cell}`,
        sel: o.sel === u.cell,
      }),
  })
}
function intelView() {
  const b = R.current(run)
  const act = acts[b.act]
  const gate = b.options.length === 1
  const coach = G.lesson(run, guide, 'intel')
  pointer = coach?.target || null
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · 共 ${battles.length} 战 · ${act.name}</p>
      <h1 class="h1">${gate ? '闯关' : '挑一路打'}</h1>
    </section>
    <div class="foes${gate ? ' one' : ''}">${b.options.map(foeCard).join('')}</div>
    ${coach || ui.msg ? `<div class="dock"><div class="dock-in">${msgHtml()}${coachHtml(coach)}</div></div>` : ''}`
}
function foeCard(id) {
  const f = R.intel(run, id)
  const count = {}
  for (const u of f.units) {
    const t = u.known ? typeNames[generals[u.key].type] : '没看清'
    count[t] = (count[t] || 0) + 1
  }
  const mix = Object.entries(count)
    .map(([t, n]) => `${t} ${n}`)
    .join(' · ')
  const hidden = f.units.some((u) => !u.known)
  return `<article class="foe-card${f.gate ? ' gate' : ''}">
    <header><h2 class="nm">${f.name}</h2><span class="meta">${f.count} 人：${mix}</span></header>
    ${foeBoard(f, {
      cls: 'mini',
      act: (u) => (u.known ? 'peek' : 'what'),
      arg: (u) => (u.known ? `${u.key}:${u.star}` : 'unknown'),
    })}
    ${f.habit ? `<p class="habit">${f.habit}</p>` : ''}
    <footer>
      ${hidden ? `<button class="btn small" data-act="scout" data-arg="${id}" data-k="scout-${id}" ${run.scouts < 1 ? 'disabled' : ''}>探马看清（剩 ${run.scouts}）</button>` : '<span></span>'}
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
  const coach = G.lesson(run, guide, 'prep', ui.taught >= G.pace.prep) || G.advice(run, guide)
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
        ? '<span class="tag dim">计策没看清</span>'
        : f.stratagem
          ? `<button class="tag" data-act="what" data-arg="stratagem:${f.stratagem}" data-k="fs">计策：${stratagems[f.stratagem].name}</button>`
          : '<span class="tag dim">没带计策</span>',
    )
  const hidden = f.units.some((u) => !u.known)
  const myTags = []
  if (shapes && run.formation)
    myTags.push(
      `<button class="tag ${done ? 'ok' : 'no'}" data-act="tab" data-arg="formation" data-k="mf">${formations[run.formation].name}阵${done ? ' ✓' : ' 没成'}</button>`,
    )

  const myBoard = board('mine', mine, {
    cellCls: (c) =>
      `${want.includes(c) ? (done ? 'shape formed' : 'shape' + mark('shape')) : ''} ${aimMine === c ? 'aim' : ''}`,
    tok: (u) =>
      tok(u, {
        chief: u.key === run.lord,
        sel: selUnit === u,
        act: 'unit',
        arg: u.id,
        k: 'u' + u.id,
      }),
    empty: (c) =>
      `<button class="slot" data-act="cell" data-arg="${c}" data-k="c${c}" aria-label="${cellName(c)}，空位"></button>`,
  })

  let benchRow = ''
  if (G.open.shop(guide, run)) {
    const benched = R.bench(run)
    let slots = benched
      .map(
        (u) =>
          `<div class="cell${mark('bench')}">${tok(u, { sel: selUnit === u, act: 'unit', arg: u.id, k: 'u' + u.id })}</div>`,
      )
      .join('')
    for (let i = benched.length; i < economy.bench; i++)
      slots += `<div class="cell"><button class="slot" data-act="bench" data-k="bench${i}" aria-label="营帐空位"></button></div>`
    benchRow = `<div class="bench" aria-label="营帐：没上阵的人"><span class="row-tag">营</span><div class="bench-cells">${slots}</div></div>`
  }

  return `<div class="prep">
    <section class="field" aria-label="沙盘">
      <div class="side-head foe"><b>敌 · ${f.name}</b>${foeTags.join('')}
        ${hidden ? `<button class="btn small scout${mark('scout')}" data-act="scout" data-arg="${f.id}" data-k="scout" ${run.scouts < 1 ? 'disabled' : ''}>探马（剩 ${run.scouts}）</button>` : ''}</div>
      ${foeBoard(f, {
        cls: 'compact',
        act: () => 'foe',
        arg: (u) => u.cell,
        aim: aimFoe,
        sel: sel?.kind === 'foe' ? sel.cell : -1,
      })}
      ${lanes()}
      ${myBoard}
      <div class="side-head mine"><b>我</b><span class="count">上阵 ${mine.length}/${cmd}</span>${myTags.join('')}</div>
      ${benchRow}
    </section>
    ${office()}
  </div>
  <div class="dock"><div class="dock-in">${msgHtml()}${
    selection() ||
    `${coachHtml(coach)}<button class="btn primary big fight${mark('fight')}" data-act="fight" data-k="fight">开战</button>`
  }</div></div>`
}

// 棋盘下面的几个标签。没教到的不显示；只有一个的时候不画标签条。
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
      '<button class="btn small gold array" data-act="array" data-k="array">军师代摆：最强的人上场，站成阵</button>',
    stratagem: () =>
      choicePanel(
        'stratagem',
        run.stratagems,
        stratagems,
        run.stratagem,
        '每仗带一条，开打以后自己发动。',
      ),
    bonds: bondPanel,
  }[ui.tab]()
  const bar =
    tabs.length > 1
      ? `<div class="tabs" role="tablist">${tabs
          .map(
            ([k, name]) =>
              `<button class="tab${ui.tab === k ? ' on' : ''}${mark('tab-' + k)}" role="tab" aria-selected="${ui.tab === k}" data-act="tab" data-arg="${k}" data-k="tab-${k}">${name}</button>`,
          )
          .join('')}</div>`
      : `<h2 class="office-title">${tabs[0][1]}</h2>`
  return `<section class="office" aria-label="军务">${bar}<div class="tab-body">${body}</div></section>`
}
function shopPanel() {
  const cards = run.shop
    .map((card, i) => {
      if (card.sold) return '<div class="card sold">已招</div>'
      const g = generals[card.key]
      const twin = run.roster.some((u) => u.key === card.key && u.star === 1)
      const own = run.roster.some((u) => u.key === card.key)
      const sel = ui.sel?.kind === 'shop' && ui.sel.i === i
      const poor = run.grain < g.cost
      return `<button class="card f-${g.faction}${sel ? ' sel' : ''}${poor ? ' poor' : mark('shop') || mark('shop-' + i)}" data-act="shop" data-arg="${i}" data-k="s${i}" aria-label="${g.name}，${kind(g.type)}，${g.cost} 军粮">
        <span class="nm${g.name.length > 3 ? ' long' : ''}">${g.name}</span>
        <span class="ty">${typeNames[g.type]}</span>
        <span class="cost">${g.cost} 粮</span>
        ${twin ? '<span class="up">可升星</span>' : own ? '<span class="up dim">已有</span>' : ''}
      </button>`
    })
    .join('')
  return `<div class="shop">${cards}</div>
    <div class="shop-foot"><span class="mute">两张同名的自动合成高一星</span>
      <button class="btn small" data-act="refresh" data-k="refresh">换一批（${run.freeRefresh ? '免费' : economy.refresh + ' 粮'}）</button></div>`
}
function choicePanel(act, known, table, current, hint) {
  const chips = known
    .map(
      (k) =>
        `<button class="chip${current === k ? ' on' : ''}" data-act="${act}" data-arg="${k}" data-k="${act}-${k}" aria-pressed="${current === k}">${table[k].cells ? shape(table[k].cells) : ''}${table[k].name}</button>`,
    )
    .join('')
  return `<div class="chips">${chips}<button class="chip${current ? '' : ' on'}" data-act="${act}" data-arg="" data-k="${act}-none" aria-pressed="${!current}">不用</button></div>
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
    <p class="fine">只算上阵的人。亮着的是已经生效的。</p>`
}

// 底栏里的「你点的这个人」：三行说明，加上能对他做的事。
function aimLine(side, cell) {
  const t = R.firstTarget(run, side, cell)
  if (t === null) return '<p class="aim-line dim">第一下打谁：对面有人没看清，算不出。</p>'
  const list = side ? R.field(run) : R.intel(run, run.foe).units
  const u = list.find((x) => x.cell === t)
  const name = u.key ? generals[u.key].name : '那个没看清的人'
  return `<p class="aim-line">开战第一下打<b>${side ? '你的' : ''}${name}</b><i>（棋盘上标着「先打」）</i></p>`
}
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
        ? '<p class="aim-line dim">在营帐里，不上场。点「上阵」，或者点场上的一个人和他对调。</p>'
        : aimLine(0, u.cell) +
          (guide.off ? '' : '<p class="fine">再点一个格子，他就走过去；点另一个人，两人对调。</p>'))
    acts =
      (u.key === run.lord
        ? ''
        : `<button class="btn small${out ? ' gold' : ''}" data-act="${out ? 'field' : 'benchit'}" data-arg="${u.id}" data-k="move">${out ? '上阵' : '下场'}</button>
           <button class="btn small" data-act="sell" data-arg="${u.id}" data-k="sell">遣散 +${R.refund(run, u)} 粮</button>`) +
      more(u.key, u.star)
  } else if (s.kind === 'shop') {
    const card = run.shop[s.i]
    if (!card || card.sold) return ''
    const g = generals[card.key]
    body = brief(card.key, 1)
    acts = `<button class="btn primary${R.canBuy(run, s.i) ? ' pulse' : ''}" data-act="buy" data-arg="${s.i}" data-k="buy" ${R.canBuy(run, s.i) ? '' : 'disabled'}>招募 · ${g.cost} 粮</button>${more(card.key, 1)}`
  } else {
    const u = R.intel(run, run.foe).units.find((x) => x.cell === s.cell)
    if (!u) return ''
    if (u.known) {
      body = brief(u.key, u.star) + aimLine(1, u.cell)
      acts = more(u.key, u.star)
    } else {
      body =
        '<div class="brief"><p class="brief-head"><b class="nm">没看清</b></p><p class="brief-line">只看得见这里站着一个人。派探马就能看清是谁。</p></div>'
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
  const last = L.win && run.battle === battles.length - 1
  const next =
    run.morale <= 0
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
    grain: run.grain,
  })
  if (!L.win)
    lines.unshift(
      run.morale <= 0
        ? '军心散尽。'
        : `军心 −1，还剩 ${run.morale} 点。${L.gate ? '关隘必须打赢才能过。' : '这一仗输了也照样往前走。'}`,
    )
  return `<div class="verdict ${L.win ? 'win' : 'lose'}">
    <h2 class="h1">${L.win ? '胜' : '败'}</h2>
    <ul class="debrief">${lines.map((s) => `<li>${s}</li>`).join('')}</ul>
    <p class="fine">打了 ${L.rounds} 回合 · 军粮 +${total}</p>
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
  const cards = run.loot
    .map((o, i) => {
      let type = ''
      let body = ''
      let cls = ''
      if (o.type === 'general') {
        const g = generals[o.key]
        const twin = run.roster.some((u) => u.key === o.key && u.star === 1)
        type = `武将 · ${grade(g.cost)}`
        cls = 'f-' + g.faction
        body = `<span class="nm">${g.name}</span><span class="meta">${factions[g.faction].name} · ${kind(g.type)}${twin ? ' · <em>拿了就升星</em>' : ''}</span>
          <span class="txt"><b>${g.skill.name}</b>${g.skill.text}</span>`
      } else if (o.type === 'formation') {
        type = '阵法'
        body = `<span class="nm">${formations[o.key].name}阵${shape(formations[o.key].cells)}</span><span class="txt">${formations[o.key].text}</span>`
      } else if (o.type === 'stratagem') {
        type = '计策'
        body = `<span class="nm">${stratagems[o.key].name}</span><span class="txt">${stratagems[o.key].text}</span>`
      } else if (o.type === 'grain') {
        type = '军粮'
        body = `<span class="nm num">+${o.n}</span><span class="txt">拿去招人。</span>`
      } else {
        type = '探马'
        body = `<span class="nm num">+${o.n}</span><span class="txt">能多看清 ${o.n} 路敌人。</span>`
      }
      return `<button class="loot-card ${cls}" data-act="claim" data-arg="${i}" data-k="loot${i}"><span class="kind">${type}</span>${body}</button>`
    })
    .join('')
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · 打赢了</p>
      <h1 class="h1">战利品</h1>
      <p class="lead">三样里挑一样，点它就拿走。</p>
    </section>
    <div class="loot">${cards}</div>
    ${coach ? `<div class="dock"><div class="dock-in">${coachHtml(coach)}</div></div>` : ''}`
}
function endView() {
  const won = run.phase === 'won'
  const team = R.field(run)
    .map((u) => `<div class="cell">${tok(u, { chief: u.key === run.lord })}</div>`)
    .join('')
  return `<section class="hero end ${won ? 'win' : 'lose'}">
      <p class="eyebrow">讨伐董卓 · ${generals[run.lord].name}</p>
      <h1 class="h1 huge">${won ? '功成' : '兵败'}</h1>
      <p class="lead">${
        won
          ? `九战 ${run.wins} 胜 ${run.losses} 负。董卓伏诛，洛阳的火熄了。`
          : `止步于第 ${run.battle + 1} 战，${encounters[run.last.foe].name}面前。${run.wins} 胜 ${run.losses} 负。`
      }</p>
      <div class="final">${team}</div>
      <button class="btn primary big" data-act="again" data-k="again">再来一局</button>
    </section>`
}

// ── 画 ───────────────────────────────────────────────────────────
function screen() {
  pointer = null
  if (!run || ui.title) return title()
  if (run.phase === 'intel') return intelView()
  if (run.phase === 'prep') return prepView()
  if (run.phase === 'result') return battleView()
  if (run.phase === 'loot') return lootView()
  return endView()
}
function render() {
  const focus = document.activeElement?.dataset?.k
  // 到过的最远一战：军师按这个决定哪些东西可以拿出来了
  if (run && !ui.title && run.battle > guide.level) {
    guide.level = run.battle
    saveGuide()
  }
  app.innerHTML = `${bar()}<main class="page">${screen()}</main><div id="sheet">${sheetHtml()}</div>`
  if (focus) app.querySelector(`[data-k="${focus}"]`)?.focus({ preventScroll: true })
  if (run && !ui.title && run.phase === 'result') startReplay()
  const lit = app.querySelector('.pulse')
  if (lit) reveal(lit)
}
// 把军师指着的东西滚到看得见的地方：底栏是粘在屏幕底下的，会盖住它后面的东西。
function reveal(el) {
  const root = document.documentElement
  const dock = app.querySelector('.dock')
  const top = app.querySelector('.bar')
  root.style.scrollPaddingBottom = (dock ? dock.offsetHeight : 0) + 12 + 'px'
  root.style.scrollPaddingTop = (top ? top.offsetHeight : 0) + 12 + 'px'
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}

function start(data) {
  run = data.run ?? store.get('jzlz.run')
  if (run && run.v !== R.VERSION) run = null
  // 打完的一局不留到下次打开
  if (run && !data.run && (run.phase === 'won' || run.phase === 'lost')) run = null
  record = store.get('jzlz.record') || record
  guide = { ...G.fresh(), ...(data.guide ?? store.get('jzlz.guide')) }
  ui.speed = store.get('jzlz.speed') || 2
  ui.title = data.title ?? true
  if (run?.phase === 'result') ui.watched = true
  render()
}
// 发布成在线页面以后，更新版本时把这一局带过去，不打断正在玩的人。
window.claude?.hot?.snapshot?.(() => ({ run, title: ui.title, guide }))
if (window.claude?.hot?.ready) window.claude.hot.ready(start)
else start(window.claude?.hot?.data ?? {})
