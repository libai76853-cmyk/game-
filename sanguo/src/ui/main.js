// 界面入口。规则都在 src/run.js 和 src/engine/ 里，这里只负责画出来、把点击翻译成规则里的动作。
// 画法很直接：每做一个动作，整页重画一遍。只有战斗回放是逐条改画面的（见 replay.js）。
import './style.css'
import * as R from '../run.js'
import { fight, formed, synergies } from '../engine/battle.js'
import { generals, lords, typeNames } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { factions, bonds } from '../data/bonds.js'
import { stratagems } from '../data/stratagems.js'
import { economy, acts, encounters, battles, retinue } from '../data/campaign.js'
import { tok, board, info, shape, stars, grade, esc } from './view.js'
import { createReplay } from './replay.js'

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
const ui = {
  title: true,
  sel: null,
  help: false,
  msg: '',
  speed: 2,
  watched: false,
  confirm: false,
}
let record = { runs: 0, wins: {} }

const save = () => store.set('jzlz.run', run)
const tell = (msg) => (ui.msg = msg)
const byId = (id) => run.roster.find((u) => u.id === id)
const rowNames = ['前', '中', '后']
const colNames = ['左', '中', '右']
const cellName = (c) => `${rowNames[Math.floor(c / 3)]}排${colNames[c % 3]}路`
const lordStyle = { liubei: '能续航', caocao: '抢先手', sunquan: '会过日子' }

// 新来的人自动站到一个顺眼的空位：阵法缺的格子优先，其次按兵种。
const seats = {
  spear: [1, 0, 2, 4, 3, 5, 7, 6, 8],
  cavalry: [0, 2, 3, 5, 1, 4, 6, 8, 7],
  archer: [7, 6, 8, 4, 3, 5, 1, 0, 2],
  sage: [7, 8, 6, 4, 5, 3, 1, 2, 0],
}
function freeSeat(key) {
  const taken = new Set(R.field(run).map((u) => u.cell))
  const order = seats[generals[key].type].filter((c) => !taken.has(c))
  const wanted = run.formation ? formations[run.formation].cells : []
  return order.find((c) => wanted.includes(c)) ?? order[0]
}

// ── 动作 ─────────────────────────────────────────────────────────
const actions = {
  lord(key) {
    run = R.newRun(key, (Date.now() % 2147483646) + 1)
    Object.assign(ui, { title: false, sel: null, watched: false })
    scrollTo(0, 0)
  },
  resume() {
    ui.title = false
  },
  home() {
    ui.title = true
    ui.help = false
    player?.stop()
    if (run?.phase === 'result') ui.watched = true
  },
  drop() {
    if (!ui.confirm) return (ui.confirm = true)
    run = null
    ui.title = true
  },
  help() {
    ui.help = !ui.help
  },
  scout(id) {
    if (!R.scout(run, id)) tell(run.scouts < 1 ? '探马用完了。' : '这一路已经探过了。')
  },
  choose(id) {
    R.choose(run, id)
    ui.sel = null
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
    if (!u) return tell('先点一名武将，再点要去的格子。')
    if (R.place(run, u.id, +arg)) ui.sel = null
    else
      tell(`统率 ${R.command(run)}：这一战最多上阵 ${R.command(run)} 人。先点场上的人把他换下来。`)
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
      return tell(`统率 ${R.command(run)}：场上满了。点场上的一个人，和他交换。`)
    if (R.place(run, u.id, freeSeat(u.key))) ui.sel = null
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
        run.grain < generals[card.key].cost ? '军粮不够。' : '营帐满了。先遣散一人，或者让人上阵。',
      )
    ui.sel = null
    const fresh = run.roster.find((u) => !before.has(u.id))
    const name = generals[card.key].name
    if (!fresh) return tell(`${name}升星了。`)
    if (R.field(run).length < R.command(run) && R.place(run, fresh.id, freeSeat(fresh.key)))
      tell(`${name}已上阵，站在${cellName(fresh.cell)}。位置可以再调。`)
    else tell(`${name}进了营帐。`)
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
    return false
  },
  rewatch() {
    ui.watched = false
  },
  proceed() {
    player?.stop()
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
    R.claim(run, +arg)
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
  const act = el.dataset.act
  ui.msg = ''
  if (act !== 'drop') ui.confirm = false
  if (actions[act]?.(el.dataset.arg) === false) return
  save()
  render()
})

// ── 顶栏 ─────────────────────────────────────────────────────────
function bar() {
  const inRun = run && !ui.title
  return `<header class="bar">
    <button class="seal" data-act="home" data-k="home" aria-label="九州列阵，回到首页"><span>列</span><span>九</span><span>阵</span><span>州</span></button>
    ${inRun ? track() + res() : '<p class="bar-sub">讨伐董卓 · 三幕九战</p>'}
    <button class="btn ghost small" data-act="help" data-k="help" aria-expanded="${ui.help}">兵书</button>
  </header>`
}
function track() {
  const at = battles[run.battle].act
  return `<ol class="track" aria-label="战役进度：第 ${run.battle + 1} 战，共 9 战">${acts
    .map(
      (a, i) =>
        `<li class="act${at === i ? ' here' : ''}"><span class="act-name">${a.name}</span><span class="nodes">${[
          0, 1, 2,
        ]
          .map((j) => {
            const n = i * 3 + j
            const done = n < run.battle || run.phase === 'won'
            const cls = done
              ? run.trail[n] === false
                ? 'lostn'
                : 'done'
              : n === run.battle
                ? 'now'
                : ''
            return `<i class="node${j === 2 ? ' gate' : ''} ${cls}"></i>`
          })
          .join('')}</span></li>`,
    )
    .join('')}</ol>`
}
function res() {
  return `<div class="res">
    <span class="res-item" title="军心：输一战扣一点，归零就兵败"><em>军心</em><span class="flags" aria-label="${run.morale} 点">${[0, 1, 2].map((i) => `<i class="${i < run.morale ? 'on' : ''}"></i>`).join('')}</span></span>
    <span class="res-item" title="军粮：招武将、换一批"><em>军粮</em><b>${run.grain}</b></span>
    <span class="res-item" title="探马：看清一路敌军的全部底细"><em>探马</em><b>${run.scouts}</b></span>
  </div>`
}
function helpPanel() {
  return `<section class="panel help" aria-label="兵书">
    <header><h2>兵书</h2><button class="btn ghost small" data-act="help" data-k="help2">合上</button></header>
    <div class="help-cols">
      <div><h3>打谁</h3><p><b>枪打头</b>：打本路最前的敌人。<br><b>骑打尾</b>：打本路最后的敌人。<br><b>弓打弱</b>：打兵力最少的敌人，不管在哪。<br><b>谋士</b>打本路最前的，按智力算伤害。<br>本路没有敌人，就去最近的一路。</p></div>
      <div><h3>克制</h3><p><b>枪克骑，骑克弓，弓克枪</b>，伤害 +25%。谋士不在这个圈里。<br>计策伤害会被目标的智力减免，所以智力低的猛将怕计策。</p></div>
      <div><h3>行动</h3><p>每回合所有人各动一次，速度高的先动。每到第 N 次行动放一次<b>绝技</b>，其余时候普攻。<br>最多八回合。打不完，剩余兵力比例高的赢。</p></div>
      <div><h3>主将</h3><p>你的主公必须上阵。主将阵亡不直接判负，但全军武力、智力 −30%。敌人也一样：<b>擒贼先擒王</b>。</p></div>
      <div><h3>阵法、羁绊、计策</h3><p>阵法是九宫格上的一个形状，<b>每一格都站了人才算成</b>。<br>同阵营上阵 2 人、4 人各有一档加成；有些名将凑在一起另有羁绊。<br>每战埋一条计策，条件到了自己触发。</p></div>
      <div><h3>一局</h3><p>三幕九战。军心 3 点，输一战扣 1 点；关隘必须打赢才能过。<br>每战后得 5 军粮，赢了多 1；每存 5 军粮多得 1（最多 2）。<br>两张同名的武将合成高一星，属性 ×1.5。</p></div>
    </div>
  </section>`
}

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
      <p class="eyebrow">单机 · 卡牌布阵 · 一局十来分钟</p>
      <h1 class="h1 huge">九州列阵</h1>
      <p class="lead">选一位主公，带着一手武将打九场仗。每一战之前看军情、招人、在九宫格上摆阵；开战以后全自动。<b>胜负在开战之前就定了。</b></p>
      ${cont}
    </section>
    <section>
      <h2 class="h2">${run ? '或者另起一局' : '选一位主公'}</h2>
      <div class="lords">${lords.map(lordCard).join('')}</div>
    </section>
    <section class="primer">
      <div><b>枪打头，骑打尾，弓打弱</b><span>每个兵种打谁是固定的，所以站位就是战术。</span></div>
      <div><b>枪克骑，骑克弓，弓克枪</b><span>克制 +25% 伤害。谋士不在圈里，但怕被近身。</span></div>
      <div><b>站满才成阵</b><span>阵法是九宫格上的形状。人不够，阵就不成。</span></div>
    </section>`
}
function lordCard(key) {
  const g = generals[key]
  const won = record.wins[key] || 0
  const mates = retinue[key].units.filter(([k]) => k !== key).map(([k]) => generals[k].name)
  return `<article class="lord f-${g.faction}">
    <header><span class="nm">${g.name}</span><span class="meta">${factions[g.faction].name} · ${typeNames[g.type]} · ${lordStyle[key]}</span></header>
    <p class="rule"><b>主公技 · ${g.lordSkill.name}</b>${g.lordSkill.text}</p>
    <p class="rule"><b>绝技 · ${g.skill.name}</b>${g.skill.text}</p>
    <p class="rule dim"><b>随从</b>${mates.join('、')}</p>
    <footer><span class="mute">${won ? `通关 ${won} 次` : '还没通关过'}</span>
    <button class="btn primary" data-act="lord" data-arg="${key}" data-k="lord-${key}">以${g.name}起兵</button></footer>
  </article>`
}

// ── 军情 ─────────────────────────────────────────────────────────
function facts(f) {
  const s =
    f.stratagem === undefined
      ? '<i class="unknown-t">不明</i>'
      : f.stratagem
        ? `<b>${stratagems[f.stratagem].name}</b>${stratagems[f.stratagem].text}`
        : '没有'
  return `<dl class="facts">
    <div><dt>主将</dt><dd>${f.chief ? `<b>${generals[f.chief].name}</b>打掉他，余下的人武力智力 −30%` : '没有'}</dd></div>
    <div><dt>阵法</dt><dd>${f.formation ? `<b>${formations[f.formation].name}</b>${formations[f.formation].text}` : '没有'}</dd></div>
    <div><dt>计策</dt><dd>${s}</dd></div>
  </dl>`
}
function foeBoard(f, o = {}) {
  return board('foe', f.units, {
    cls: o.cls,
    cellCls: (c) => (o.aim === c ? 'aim' : ''),
    tok: (u) =>
      tok(u, {
        chief: u.known && u.key === f.chief,
        act: o.act,
        arg: u.cell,
        k: o.act ? `${f.id}-${u.cell}` : '',
        sel: o.sel === u.cell,
      }),
  })
}
function intelView() {
  const b = R.current(run)
  const act = acts[b.act]
  const gate = b.options.length === 1
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · ${act.name}${gate ? ' · 关隘' : ''}</p>
      <h1 class="h1">军情</h1>
      <p class="lead">${act.text}${gate ? '<b>关隘战必须打赢才能过。</b>输了扣一点军心，重打。' : '两路敌军，择一而战。输了扣一点军心，照样往前走。'}</p>
    </section>
    ${ui.msg ? `<p class="msg" role="status">${esc(ui.msg)}</p>` : ''}
    <div class="foes${gate ? ' one' : ''}">${b.options.map(foeCard).join('')}</div>`
}
function foeCard(id) {
  const f = R.intel(run, id)
  return `<article class="foe-card${f.gate ? ' gate' : ''}">
    <header><h2 class="nm">${f.name}</h2><span class="meta">${f.count} 人${f.gate ? ' · 关隘' : ''}</span></header>
    <p class="quote">${f.text}</p>
    ${foeBoard(f, { cls: 'compact' })}
    ${facts(f)}
    ${f.scouted ? `<p class="habit"><b>探马回报</b>${f.habit}</p>` : '<p class="habit dim">后排只看得见站位，认不出是谁。计策不明。</p>'}
    <footer>
      <button class="btn" data-act="scout" data-arg="${id}" data-k="scout-${id}" ${f.scouted || run.scouts < 1 ? 'disabled' : ''}>${f.scouted ? '已探明' : `派探马（剩 ${run.scouts}）`}</button>
      <button class="btn primary" data-act="choose" data-arg="${id}" data-k="choose-${id}">迎战</button>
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
  const want = run.formation ? formations[run.formation].cells : []
  const done = R.isFormed(run)
  const missing = want.filter((c) => !mine.some((u) => u.cell === c)).length
  const status = run.formation
    ? `<b>${formations[run.formation].name}阵</b>${done ? '<em class="ok">阵成</em>' : `<em class="no">未成，还差 ${missing} 格</em>`}`
    : '<b>没用阵法</b>'
  const myBoard = board('mine', mine, {
    cellCls: (c) =>
      `${want.includes(c) ? (done ? 'shape formed' : 'shape') : ''} ${aimMine === c ? 'aim' : ''}`,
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
  const benched = R.bench(run)
  let slots = benched
    .map(
      (u) =>
        `<div class="cell">${tok(u, { sel: selUnit === u, act: 'unit', arg: u.id, k: 'u' + u.id })}</div>`,
    )
    .join('')
  for (let i = benched.length; i < economy.bench; i++)
    slots += `<div class="cell"><button class="slot" data-act="bench" data-k="bench${i}" aria-label="营帐空位"></button></div>`

  return `<div class="prep">
    <section class="field" aria-label="沙盘">
      <div class="side-head foe"><b>敌 · ${f.name}</b><span>${f.count} 人${f.formation ? ' · ' + formations[f.formation].name + '阵' : ''} · 计策${f.stratagem === undefined ? '不明' : f.stratagem ? '：' + stratagems[f.stratagem].name : '：无'}</span>
        ${f.scouted ? '' : `<button class="btn small" data-act="scout" data-arg="${f.id}" data-k="scout" ${run.scouts < 1 ? 'disabled' : ''}>派探马（剩 ${run.scouts}）</button>`}</div>
      ${foeBoard(f, { cls: 'compact', act: 'foe', aim: aimFoe, sel: sel?.kind === 'foe' ? sel.cell : -1 })}
      ${f.scouted ? `<p class="habit"><b>探马回报</b>${f.habit}</p>` : ''}
      <div class="river"><span>${status}</span><span>上阵 <b>${mine.length}</b>/${cmd}</span></div>
      ${myBoard}
      <div class="side-head mine"><b>营帐</b><span>点一个人，再点格子或另一个人，就能换位置</span></div>
      <div class="bench">${slots}</div>
    </section>
    <section class="office" aria-label="军务">
      ${shopPanel()}
      ${choicePanel('阵法', '形状上每一格都站了人才算成', 'formation', run.formations, formations, run.formation)}
      ${choicePanel('计策', '每战埋一条，条件到了自己触发', 'stratagem', run.stratagems, stratagems, run.stratagem)}
      ${bondPanel()}
    </section>
  </div>
  ${dock(mine.length, cmd, done, benched.length)}`
}
function shopPanel() {
  const cards = run.shop
    .map((card, i) => {
      if (card.sold) return '<div class="card sold">已招募</div>'
      const g = generals[card.key]
      const twin = run.roster.some((u) => u.key === card.key && u.star === 1)
      const own = run.roster.some((u) => u.key === card.key)
      const sel = ui.sel?.kind === 'shop' && ui.sel.i === i
      return `<button class="card f-${g.faction}${sel ? ' sel' : ''}${run.grain < g.cost ? ' poor' : ''}" data-act="shop" data-arg="${i}" data-k="s${i}" aria-label="${g.name}，${typeNames[g.type]}，${g.cost} 军粮${sel ? '，再点一次招募' : ''}">
        <span class="nm">${g.name}</span><span class="ty">${typeNames[g.type]}</span>
        <span class="sk">${g.skill.name}</span>
        <span class="cost">${g.cost} 粮</span>${twin ? '<span class="up">可升星</span>' : own ? '<span class="up dim">已有</span>' : ''}
        ${sel ? '<span class="again">再点一次招募</span>' : ''}
      </button>`
    })
    .join('')
  return `<section class="panel">
    <header><h2>招贤馆</h2><span class="mute">两张同名的合成高一星</span>
      <button class="btn small" data-act="refresh" data-k="refresh">换一批（${run.freeRefresh ? '免费' : economy.refresh + ' 粮'}）</button></header>
    <div class="shop">${cards}</div>
  </section>`
}
function choicePanel(name, hint, act, known, table, current) {
  const chips = known
    .map(
      (k) =>
        `<button class="chip${current === k ? ' on' : ''}" data-act="${act}" data-arg="${k}" data-k="${act}-${k}" aria-pressed="${current === k}">${table[k].cells ? shape(table[k].cells) : ''}${table[k].name}</button>`,
    )
    .join('')
  return `<section class="panel">
    <header><h2>${name}</h2><span class="mute">${hint}</span></header>
    <div class="chips">${chips}<button class="chip${current ? '' : ' on'}" data-act="${act}" data-arg="" data-k="${act}-none" aria-pressed="${!current}">不用</button></div>
    ${current ? `<p class="note">${table[current].text}</p>` : ''}
  </section>`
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
            ? `${two}<i>（4 人：${four}）</i>`
            : `<i>2 人：${two}</i>`
      return `<li class="f-${f}${tier ? ' on' : ''}"><b>${factions[f].name} ${syn.count[f]}</b><span>${text}</span></li>`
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
  return `<section class="panel">
    <header><h2>羁绊</h2><span class="mute">只算上阵的人</span></header>
    <ul class="bonds">${rows || '<li><span>还没有。</span></li>'}</ul>
  </section>`
}
function aimLine(side, cell) {
  const t = R.firstTarget(run, side, cell)
  if (t === null) return '<p class="aim-line dim">开战第一下打谁：敌情不明，算不出。</p>'
  const list = side ? R.field(run) : R.intel(run, run.foe).units
  const u = list.find((x) => x.cell === t)
  const name = u.key ? generals[u.key].name : '那个没看清的人'
  return `<p class="aim-line">开战第一下打：<b>${name}</b>（${side ? '我方' : '敌方'}${cellName(t)}）</p>`
}
function detail() {
  const s = ui.sel
  if (!s) return ''
  let body = ''
  let acts = ''
  if (s.kind === 'unit') {
    const u = byId(s.id)
    if (!u) return ''
    body = info(u.key, u.star) + (u.cell !== null ? aimLine(0, u.cell) : '')
    acts =
      u.key === run.lord
        ? '<span class="mute">主公必须在场</span>'
        : `<button class="btn" data-act="${u.cell === null ? 'field' : 'benchit'}" data-arg="${u.id}" data-k="move">${u.cell === null ? '上阵' : '下场'}</button>
           <button class="btn" data-act="sell" data-arg="${u.id}" data-k="sell">遣散（+${R.refund(run, u)} 粮）</button>`
  } else if (s.kind === 'shop') {
    const card = run.shop[s.i]
    if (!card || card.sold) return ''
    body = info(card.key, 1)
    acts = `<button class="btn primary" data-act="buy" data-arg="${s.i}" data-k="buy" ${R.canBuy(run, s.i) ? '' : 'disabled'}>招募（${generals[card.key].cost} 粮）</button>`
  } else {
    const u = R.intel(run, run.foe).units.find((x) => x.cell === s.cell)
    if (!u) return ''
    body = u.known
      ? info(u.key, u.star) + aimLine(1, u.cell)
      : '<div class="info"><p class="rule"><b>旗号不明</b>只看得见这里站着人。派探马才能看清是谁。</p></div>'
  }
  return `<div class="dock-detail">${body}<div class="detail-acts">${acts}<button class="btn ghost small" data-act="clear" data-k="clear">收起</button></div></div>`
}
function dock(n, cmd, done, benched) {
  const hint =
    n < cmd && benched
      ? `还能再上阵 ${cmd - n} 人。`
      : run.formation && !done
        ? '阵还没摆成：金色虚线的格子要站满。'
        : ''
  return `<div class="dock"><div class="dock-in">${detail()}
    <div class="dock-bar">
      <p class="msg" role="status">${esc(ui.msg) || hint}</p>
      <button class="btn primary big" data-act="fight" data-k="fight">开战<small>上阵 ${n}/${cmd}</small></button>
    </div></div></div>`
}

// ── 战斗 ─────────────────────────────────────────────────────────
function tags(army, foe) {
  const syn = synergies(army, foe)
  const out = []
  if (army.formation) out.push(formations[army.formation].name + (formed(army) ? '阵' : '阵未成'))
  if (army.stratagem) out.push('计策：' + stratagems[army.stratagem].name)
  for (const f in syn.tiers)
    if (syn.tiers[f]) out.push(`${factions[f].name} ${syn.tiers[f] === 2 ? 4 : 2}`)
  for (const id of syn.bonds) out.push(bonds[id].name)
  return out.join(' · ') || '无阵无计'
}
function battleView() {
  const L = run.last
  return `<section class="arena">
    <div class="b-stage">
      <div class="side-head foe"><b>敌 · ${encounters[L.foe].name}</b><span>${tags(L.theirs, L.mine)}</span></div>
      <div id="b-foe"></div>
      <div class="river live"><b id="b-round">开战</b><span id="b-tick" aria-hidden="true"></span></div>
      <div id="b-mine"></div>
      <div class="side-head mine"><b>我 · ${generals[run.lord].name}</b><span>${tags(L.mine, L.theirs)}</span></div>
    </div>
    <div class="b-side">
      <div class="ctrl">
        <span class="mute">速度</span>
        ${[1, 2, 4].map((n) => `<button class="chip${ui.speed === n ? ' on' : ''}" data-act="speed" data-arg="${n}" data-k="speed${n}">×${n}</button>`).join('')}
        <button class="chip" data-act="pause" id="b-pause" data-k="pause">暂停</button>
        <button class="chip" data-act="skip" data-k="skip">跳到结果</button>
      </div>
      <div id="b-result" role="status"></div>
      <h2 class="h3">战报</h2>
      <ol class="blog" id="b-log"></ol>
    </div>
  </section>`
}
function verdict() {
  const L = run.last
  const i = L.income
  const parts = [`战后 ${i.base}`]
  if (i.win) parts.push(`得胜 ${i.win}`)
  if (i.interest) parts.push(`屯田 ${i.interest}`)
  if (i.extra) parts.push(`糜竺 ${i.extra}`)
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
            ? '整军再战'
            : '继续行军'
  const lose =
    run.morale <= 0
      ? '军心散尽。'
      : `军心 −1，还剩 ${run.morale}。${L.gate ? '关隘必须打赢，回去整军再来。' : '遭遇战输了也照样往前走。'}`
  return `<div class="verdict ${L.win ? 'win' : 'lose'}">
    <h2 class="h1">${L.win ? '胜' : '败'}</h2>
    <div>
      <p>打了 ${L.rounds} 回合。我方剩余兵力 ${Math.round(L.left[0] * 100)}%，敌方 ${Math.round(L.left[1] * 100)}%。${L.win ? '' : lose}</p>
      <p class="mute">军粮 +${total}（${parts.join('，')}）</p>
      <div class="verdict-acts">
        <button class="btn primary big" data-act="proceed" data-k="proceed">${next}</button>
        <button class="btn ghost" data-act="rewatch" data-k="rewatch">重看一遍</button>
      </div>
    </div>
  </div>`
}
function startReplay() {
  const L = run.last
  const $ = (id) => app.querySelector(id)
  player?.stop()
  const end = () => {
    ui.watched = true
    $('#b-result').innerHTML = verdict()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('#b-result').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  player = createReplay(
    {
      mine: $('#b-mine'),
      foe: $('#b-foe'),
      round: $('#b-round'),
      tick: $('#b-tick'),
      log: $('#b-log'),
    },
    fight(L.mine, L.theirs),
    { speed: ui.speed, onEnd: end },
  )
  if (ui.watched) player.skip()
}

// ── 战利品、结局 ─────────────────────────────────────────────────
function lootView() {
  const cards = run.loot
    .map((o, i) => {
      let kind = ''
      let body = ''
      let cls = ''
      if (o.type === 'general') {
        const g = generals[o.key]
        const twin = run.roster.some((u) => u.key === o.key && u.star === 1)
        kind = `武将 · ${grade(g.cost)}`
        cls = 'f-' + g.faction
        body = `<span class="nm">${g.name}</span><span class="meta">${factions[g.faction].name} · ${typeNames[g.type]}${twin ? ' · <em>可升星</em>' : ''}</span>
          <span class="txt"><b>${g.skill.name}</b>${g.skill.text}</span>${g.trait ? `<span class="txt"><b>${g.trait.name}</b>${g.trait.text}</span>` : ''}`
      } else if (o.type === 'formation') {
        kind = '阵法'
        body = `<span class="nm">${formations[o.key].name}${shape(formations[o.key].cells)}</span><span class="txt">${formations[o.key].text}</span>`
      } else if (o.type === 'stratagem') {
        kind = '计策'
        body = `<span class="nm">${stratagems[o.key].name}</span><span class="txt">${stratagems[o.key].text}</span>`
      } else if (o.type === 'grain') {
        kind = '军粮'
        body = `<span class="nm num">+${o.n}</span><span class="txt">存着能生息：每 5 军粮每战多得 1。</span>`
      } else {
        kind = '探马'
        body = `<span class="nm num">+${o.n}</span><span class="txt">看清一路敌军的全部底细，包括他埋的计策。</span>`
      }
      return `<button class="loot-card ${cls}" data-act="claim" data-arg="${i}" data-k="loot${i}"><span class="kind">${kind}</span>${body}</button>`
    })
    .join('')
  return `<section class="head">
      <p class="eyebrow">第 ${run.battle + 1} 战 · 得胜</p>
      <h1 class="h1">战利品</h1>
      <p class="lead">三样里挑一样。</p>
    </section>
    <div class="loot">${cards}</div>`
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
      <div class="bench final">${team}</div>
      <button class="btn primary big" data-act="again" data-k="again">再来一局</button>
    </section>`
}

// ── 画 ───────────────────────────────────────────────────────────
function screen() {
  if (!run || ui.title) return title()
  if (run.phase === 'intel') return intelView()
  if (run.phase === 'prep') return prepView()
  if (run.phase === 'result') return battleView()
  if (run.phase === 'loot') return lootView()
  return endView()
}
function render() {
  const focus = document.activeElement?.dataset?.k
  const prep = run && !ui.title && run.phase === 'prep'
  app.innerHTML = `${bar()}<main class="page${prep ? (ui.sel ? ' has-detail' : ' has-dock') : ''}">${ui.help ? helpPanel() : ''}${screen()}</main>`
  if (focus) app.querySelector(`[data-k="${focus}"]`)?.focus({ preventScroll: true })
  if (run && !ui.title && run.phase === 'result') startReplay()
}

function start(data) {
  run = data.run ?? store.get('jzlz.run')
  if (run && run.v !== R.VERSION) run = null
  // 打完的一局不留到下次打开
  if (run && !data.run && (run.phase === 'won' || run.phase === 'lost')) run = null
  record = store.get('jzlz.record') || record
  ui.speed = store.get('jzlz.speed') || 2
  ui.title = data.title ?? true
  if (run?.phase === 'result') ui.watched = true
  render()
}
// 发布成在线页面以后，更新版本时把这一局带过去，不打断正在玩的人。
window.claude?.hot?.snapshot?.(() => ({ run, title: ui.title }))
if (window.claude?.hot?.ready) window.claude.hot.ready(start)
else start(window.claude?.hot?.data ?? {})
