// 「逐鹿」沙盘的界面。规则在 src/world.js，这里只负责画和把点击翻译成规则里的动作。
// 一屏从上到下：旬数和粮木、主线的一句话、七列九行的地图、军师的话、三支队伍和两个大按钮。
// 点一块地、一支队伍或者主城，从屏幕底下升起一页；战斗用的还是 replay.js 的回放。
// 第一次玩的人看军师那一句话：每句话都带一个「照办」。
import * as W from '../world.js'
import {
  buildings,
  capitals,
  landNames,
  perks,
  resNames,
  rules,
  seals,
  tiles,
} from '../data/world.js'
import { generals, factionNames } from '../data/generals.js'
import { card, info, stars, kind, grade } from './view.js'
import { createReplay } from './replay.js'

let host = null // main.js 给的：{ app, store, speed(), setSpeed(n) }
let state = null // 正在打的这一盘
let best = {} // 每位主公最快几旬攻下洛阳
let player = null // 正在放的战报
let tip = null // 军师这一刻的建议，画一次算一次
const v = {
  open: false,
  sheet: null, // 升起来的那一页：{ kind, … }
  sel: null, // 编队时选中的位置：{ team, slot }
  march: null, // 正在看的一次出征：{ out, n, shown }
  quick: false, // 不看战报
  note: '', // 刚发生的事，一句话
  confirm: null, // 大厅里想另起一盘的主公，再点一次才算
}
const order = ['liubei', 'caocao', 'sunquan']
const teamNames = ['一队', '二队', '三队']
const nums = '零一二三四五六七八九'
const verdicts = { safe: '稳赢', close: '险胜', lose: '打不过' }
const whys = {
  locked: '校场还没升级',
  marched: '这一旬出征过了',
  empty: '队里没有能打的人',
  far: '还没连上',
  wood: `木不够造云梯（要 ${rules.siege}）`,
  offer: '先把招来的人挑了',
}

// ── 存档 ──────────────────────────────────────────────────────
export function init(h, data) {
  host = h
  const saved = data ?? h.store.get('jzlz.world') ?? {}
  state = saved.state?.v === 1 ? saved.state : null
  best = saved.best || {}
  v.quick = !!saved.quick
  v.open = !!data?.open && !!state
}
export const save = () => host.store.set('jzlz.world', { state, best, quick: v.quick })
export const snapshot = () => ({ state, best, quick: v.quick, open: v.open })
export const active = () => v.open
export const scene = () => (v.march ? 'battle' : 'world')

// ── 小零件 ────────────────────────────────────────────────────
const pct = (hp, max) => Math.max(0, Math.min(100, Math.round((hp / max) * 100)))
const hpBar = (u) =>
  `<span class="zhp${u.hp <= 0 ? ' out' : ''}"><i style="width:${pct(u.hp, u.max)}%"></i></span>`
const unitCard = (u, o = {}) => card({ key: u.key, star: u.star }, { ...o, extra: hpBar(u) })
const lordFaction = (key) => generals[key].faction
const ownerLabel = (who) => (who === 'me' ? '你的' : who ? generals[who].name + '的' : '董卓军的')
function tileTitle(i) {
  const t = tiles[i]
  return t.kind === 'land' ? `${nums[t.level]}级${landNames[t.res]}` : W.tileName(state, i)
}
const gainText = (g) =>
  [g.grain ? `粮 +${g.grain}` : '', g.wood ? `木 +${g.wood}` : ''].filter(Boolean).join('，')
function advice() {
  return (tip ??= W.advice(state))
}
// 把规则攒下的消息（主线完成、对手占地）说成话
function drain() {
  const lines = state.news.map((n) =>
    n.t === 'income'
      ? `第 ${state.turn} 旬：${gainText(n) || '没有进项'}`
      : n.t === 'rival'
        ? `${generals[n.who].name}占了一块${tileTitle(n.tile)}`
        : `主线「${n.name}」完成${gainText(n) ? '，' + gainText(n) : ''}`,
  )
  state.news = []
  return lines
}
function say(...lines) {
  v.note = [...lines, ...drain()].filter(Boolean).join('。')
}

// ── 军师的一句话 ──────────────────────────────────────────────
function coach() {
  const a = advice()
  const g = (k) => `<b>${generals[k].name}</b>`
  let text = ''
  let label = '照办'
  if (a.do === 'march') {
    const where = `<b>${tileTitle(a.tile)}</b>`
    const who = teamNames[a.team]
    text =
      a.verdict === 'relay'
        ? `${a.order.map((t) => teamNames[t]).join('、')}接力，能拿下${where}。${who}先上。`
        : a.verdict === 'wear'
          ? `${where}一次啃不下来。${who}去磨掉它 <b>${a.kill}</b> 兵：守军每旬只回一小半。`
          : a.verdict === 'close'
            ? `${who}去打${where}，能赢，要折不少兵。`
            : `${who}去打${where}，稳赢。`
    label = '出征'
  } else if (a.do === 'assign')
    text = a.out
      ? `${g(a.key)}比${g(a.out)}强，换进${teamNames[a.team]}。`
      : `${g(a.key)}还闲着，编进${teamNames[a.team]}。`
  else if (a.do === 'levy')
    text = `${teamNames[a.team]}兵不到六成，花 <b>${a.cost}</b> 粮征兵再出征。`
  else if (a.do === 'build') text = `木够了，把<b>${buildings[a.key].name}</b>升一级。`
  else if (a.do === 'recruit') text = `粮够了，去主城招一名武将（${W.recruitCost(state)} 粮）。`
  else if (a.do === 'end') {
    text = a.idle
      ? '眼下能打的地都啃不动。结束这一旬，攒粮、养兵、招人。'
      : '这一旬能做的都做了，结束这一旬，收粮收木。'
    label = '过旬'
  }
  return `<div class="coach zcoach" role="status"><span class="sage" aria-hidden="true">师</span><p>${text}</p><span class="coach-acts"><button class="btn small gold" data-act="zfollow" data-k="zfollow">${label}</button></span></div>`
}

// ── 顶栏 ──────────────────────────────────────────────────────
export function bar() {
  if (!state) return ''
  const inc = W.income(state)
  const mid = v.march
    ? `<b class="bar-sub">${tileTitle(v.march.out.tile)}</b>`
    : `<b class="zturn">第 ${state.turn} 旬</b>
    <div class="res zres">
      <span class="res-item"><em>粮</em><b>${state.grain}</b><small>+${inc.grain}</small></span>
      <span class="res-item"><em>木</em><b>${state.wood}</b><small>+${inc.wood}</small></span>
    </div>`
  return `<header class="bar zbar">
    <button class="seal" data-act="zhome" data-k="zhome" aria-label="九州列阵，回到大厅"><span>列</span><span>九</span><span>阵</span><span>州</span></button>
    ${mid}
    <button class="btn ghost small" data-act="zhelp" data-k="zhelp" aria-label="怎么玩">？</button>
  </header>`
}

// ── 地图 ──────────────────────────────────────────────────────
function tileHtml(t, i) {
  if (t.kind === 'peak' || t.kind === 'water')
    return `<span class="zt k-${t.kind}" aria-hidden="true">${t.kind === 'peak' ? '山' : '水'}</span>`
  const who = W.ownerOf(state, i)
  const open = W.reach(state, i) === 'open'
  const a = advice()
  const cls = [
    'zt',
    'k-' + t.kind,
    who === 'me' ? 'mine' : who ? 'theirs' : 'wild',
    'f-' + (who === 'me' ? lordFaction(state.lord) : who ? lordFaction(who) : 'qun'),
    open && 'open',
    a.do === 'march' && a.tile === i && 'pulse',
    state.hurt[i] && 'hurt',
  ]
    .filter(Boolean)
    .join(' ')
  const face =
    t.kind === 'land'
      ? `<b class="zg r-${t.res}">${resNames[t.res]}</b><i class="zlv">${t.level}</i>`
      : `<b class="znm n${W.tileName(state, i).length}">${W.tileName(state, i)}</b>`
  const flag =
    who && who !== 'me' && t.kind === 'land' ? `<u>${factionNames[lordFaction(who)]}</u>` : ''
  const label = `${tileTitle(i)}，${ownerLabel(who)}${open ? '，可以打' : ''}`
  return `<button class="${cls}" data-act="ztile" data-arg="${i}" data-k="t${i}" aria-label="${label}">${face}${flag}</button>`
}
function chip(t) {
  if (t >= W.teamsOpen(state))
    return `<div class="zchip lock" data-act="zcity" role="button" tabindex="0" aria-label="${teamNames[t]}，校场 ${t + 1} 级解锁"><em>${teamNames[t]}</em><span class="zchip-lock">校场${nums[t + 1]}级</span></div>`
  const s = W.strength(state, t)
  const ready = W.canMarch(state, t)
  const a = advice()
  const lit = (a.do === 'levy' || a.do === 'assign') && a.team === t
  const faces = state.teams[t]
    .map((key) => (key ? card({ key, star: state.gens[key].star }) : '<i class="zgap"></i>'))
    .join('')
  return `<div class="zchip${ready ? ' ready' : ' done'}${lit ? ' pulse' : ''}" data-act="zteam" data-arg="${t}" data-k="team${t}" role="button" tabindex="0" aria-label="${teamNames[t]}，兵力 ${s.hp}/${s.max}，${ready ? '可以出征' : '这一旬出征过了'}">
    <em>${teamNames[t]}<small>${state.marched[t] ? '已出征' : '待命'}</small></em>
    <span class="zfaces">${faces}</span>
    <span class="zhp"><i style="width:${s.max ? pct(s.hp, s.max) : 0}%"></i></span>
  </div>`
}
function mapView() {
  const q = W.quest(state)
  const a = advice()
  const reward = q ? gainText(q) : ''
  return `<section class="zworld">
    ${q ? `<p class="zquest"><b>主线 · ${q.name}</b><span>${q.text}</span>${reward ? `<small>${reward}</small>` : ''}</p>` : ''}
    <div class="zmap-wrap"><div class="zmap" role="group" aria-label="地图">${tiles.map(tileHtml).join('')}</div></div>
    <div class="dock zdock"><div class="dock-in">
      ${v.note ? `<p class="msg znote" role="status">${v.note}</p>` : ''}
      ${coach()}
      <div class="zrow">
        ${[0, 1, 2].map(chip).join('')}
        <button class="btn zbtn${a.do === 'build' || a.do === 'recruit' ? ' pulse' : ''}" data-act="zcity" data-k="zcity">主城</button>
        <button class="btn primary zbtn${a.do === 'end' ? ' pulse' : ''}" data-act="zend" data-k="zend">过旬</button>
      </div>
    </div></div>
  </section>`
}

// ── 一块地 ────────────────────────────────────────────────────
function tileSheet(i) {
  const t = tiles[i]
  const who = W.ownerOf(state, i)
  const r = W.reach(state, i)
  const y = W.yieldOf(i)
  const first =
    t.kind === 'land' ? `，第一次占下再给 ${t.level * rules.first} ${resNames[t.res]}` : ''
  const head = `<h2 class="h2">${tileTitle(i)}<small>${ownerLabel(who).replace('的', '')}</small></h2>
    <p class="fine">每旬 ${gainText(y).replaceAll('，', ' ')}${who === 'me' ? '' : first}</p>`
  if (who === 'me') return head + '<p class="rule">这块地是你的了。</p>'
  const foes = W.garrison(state, i)
  const lines = foes
    .map(
      (g, n) =>
        `<div class="zline${g.down ? ' down' : ''}"><em>${foes.length > 1 ? `第${nums[n + 1]}阵 · ` : ''}${g.name}${g.down ? ' · 已破' : ''}</em><div class="zcards">${g.units
          .map((u) =>
            unitCard(u, {
              act: 'zinfo',
              arg: u.key + ':' + u.star,
              k: `g${n}-${u.key}`,
              chief: u.slot === 2 && g.units.length > 1,
            }),
          )
          .join('')}</div></div>`,
    )
    .join('')
  let acts
  if (r === 'far') acts = '<p class="rule">还没连上。只能打挨着自己地盘的地，先一块一块打过去。</p>'
  else {
    const rows = [0, 1, 2]
      .filter((n) => n < W.teamsOpen(state))
      .map((n) => {
        const why = W.whyNot(state, n, i)
        if (why)
          return `<button class="btn zgo" disabled>${teamNames[n]}<small>${whys[why] || ''}</small></button>`
        const f = W.forecast(state, n, i)
        return `<button class="btn zgo ${f.verdict}${f.verdict === 'safe' ? ' primary' : ''}" data-act="zmarch" data-arg="${n},${i}" data-k="go${n}">${teamNames[n]}出征<small>军师看：${verdicts[f.verdict]}${f.won ? `，折 ${f.lost} 兵` : `，能磨掉 ${f.kill} 兵`}</small></button>`
      })
      .join('')
    acts = `<p class="fine">${foes.length > 1 ? '守军一阵一阵打，几支队伍可以接力。' : ''}打残的守军每旬只回四分之一的兵，一次打不下来可以磨。${W.siegeCost(i) ? `攻城要云梯，每次出征 ${W.siegeCost(i)} 木。` : ''}</p>
      <div class="zgos">${rows}</div>
      <label class="zquick"><input type="checkbox" data-act="zquick" ${v.quick ? 'checked' : ''}/> 不看战报，直接出结果</label>`
  }
  return `${head}<div class="zfoes">${lines}</div>${acts}`
}

// ── 一支队伍 ──────────────────────────────────────────────────
function teamSheet(t) {
  const s = W.strength(state, t)
  const cost = W.levyCost(state, t)
  const locked = state.marched[t]
  const tabs =
    W.teamsOpen(state) > 1
      ? `<div class="ztabs">${[0, 1, 2]
          .filter((n) => n < W.teamsOpen(state))
          .map(
            (n) =>
              `<button class="chip${n === t ? ' on' : ''}" data-act="zteam" data-arg="${n}" data-k="tab${n}">${teamNames[n]}</button>`,
          )
          .join('')}</div>`
      : ''
  const slots = state.teams[t]
    .map((key, slot) => {
      const sel = v.sel?.team === t && v.sel.slot === slot
      const u = key && {
        key,
        star: state.gens[key].star,
        hp: state.gens[key].hp,
        max: W.maxOf(state, key),
      }
      return `<div class="zslot${sel ? ' sel' : ''}" data-act="zslot" data-arg="${t},${slot}" data-k="slot${t}-${slot}" role="button" tabindex="0" aria-label="${W.slotNames[slot]}${u ? '，' + generals[key].name : '，空着'}">
        <em>${W.slotNames[slot]}</em>
        ${u ? unitCard(u, { chief: slot === 2, sel }) : '<span class="zempty">空</span>'}
        <small>${u ? `${u.hp}/${u.max}` : '—'}</small>
      </div>`
    })
    .join('')
  const picked = v.sel?.team === t ? state.teams[t][v.sel.slot] : null
  const idle = W.reserve(state)
  const hand = idle.length
    ? `<div class="zhand">${idle
        .map((key) => {
          const g = state.gens[key]
          return unitCard(
            { key, star: g.star, hp: g.hp, max: W.maxOf(state, key) },
            { act: 'zput', arg: key, k: 'r-' + key },
          )
        })
        .join('')}</div>`
    : '<p class="fine">营里没有闲着的人。去主城招募。</p>'
  return `<h2 class="h2">${teamNames[t]}<small>兵力 ${s.hp} / ${s.max}</small></h2>
    ${tabs}
    <div class="zslots">${slots}</div>
    <p class="fine">敌人的枪兵打前锋，骑兵绕后打主将，弓兵打兵最少的。三个人齐了成长蛇阵：头尾挨了普攻会反击。</p>
    ${locked ? '<p class="rule">这一旬已经出征，下一旬才能换人。</p>' : ''}
    <div class="sheet-acts">
      <button class="btn ${cost && state.grain ? 'gold' : ''}" data-act="zlevy" data-arg="${t}" data-k="zlevy" ${cost && state.grain ? '' : 'disabled'}>${cost ? `征兵补满 · ${Math.min(cost, state.grain)} 粮` : '兵是满的'}</button>
      ${picked ? `<button class="btn" data-act="zinfo" data-arg="${picked}:${state.gens[picked].star}" data-k="zdetail">看${generals[picked].name}</button><button class="btn" data-act="zput" data-arg="" data-k="zout" ${locked ? 'disabled' : ''}>撤下</button>` : ''}
    </div>
    <h3 class="h3">营里的人</h3>
    <p class="fine">${v.sel?.team === t ? `点一张，换到${W.slotNames[v.sel.slot]}。` : '先点上面一个位置，再点这里的人。点两个位置是对调。'}</p>
    ${hand}`
}

// ── 主城 ──────────────────────────────────────────────────────
const buildMarks = { camp: '校', hall: '贤', clinic: '医', palace: '府' }
function citySheet() {
  const a = advice()
  const cost = W.recruitCost(state)
  const cards = Object.entries(buildings)
    .map(([key, b]) => {
      const lv = state.build[key]
      const next = W.buildCost(state, key)
      return `<div class="zbuild${a.do === 'build' && a.key === key ? ' pulse' : ''}">
        <span class="zbuild-mark">${buildMarks[key]}</span>
        <b>${b.name}<small>${nums[lv]}级</small></b>
        <p>${b.text[lv]}</p>
        ${
          next === undefined
            ? '<span class="fine">满级</span>'
            : `<button class="btn small ${W.canBuild(state, key) ? 'gold' : ''}" data-act="zbuild" data-arg="${key}" data-k="b-${key}" ${W.canBuild(state, key) ? '' : 'disabled'}>升级 · ${next} 木</button><span class="fine">→ ${b.text[lv + 1]}</span>`
        }
      </div>`
    })
    .join('')
  return `<h2 class="h2">${capitals[state.lord]}<small>主城</small></h2>
    <p class="fine">粮 ${state.grain}　木 ${state.wood}　·　${perks[state.lord]}</p>
    <h3 class="h3">招贤</h3>
    <div class="zrecruit">
      <button class="btn primary${a.do === 'recruit' ? ' pulse' : ''}" data-act="zrecruit" data-k="zrecruit" ${W.canRecruit(state) ? '' : 'disabled'}>招募 · ${cost} 粮</button>
      <p class="fine">翻几张牌挑一张。已经有的人再挑到，升一星。每招一次贵 ${rules.recruitStep} 粮。</p>
    </div>
    <h3 class="h3">建设</h3>
    <div class="zbuilds">${cards}</div>`
}
function offerSheet() {
  const pickKey = W.bestPick(state)
  const opts = state.offer
    .map((key) => {
      const g = generals[key]
      const have = state.gens[key]
      return `<div class="zopt${key === pickKey ? ' best' : ''}">
        ${card({ key, star: have ? have.star + 1 : 1 }, { act: 'zinfo', arg: `${key}:${have ? have.star + 1 : 1}`, k: 'o-' + key })}
        <b>${g.name}</b>
        <small>${have ? `已有，升到 ${stars(have.star + 1)}` : `新人 · ${grade(g.cost)}${kind(g.type)}`}</small>
        <button class="btn small ${key === pickKey ? 'primary' : ''}" data-act="zpick" data-arg="${key}" data-k="pick-${key}">${key === pickKey ? '选 · 军师荐' : '选'}</button>
      </div>`
    })
    .join('')
  return `<h2 class="h2">招贤<small>挑一张</small></h2>
    <div class="zoffer n${state.offer.length}">${opts}</div>
    <p class="fine">点牌面看他的绝技。没挑的两张不留。</p>`
}
const helpSheet = () => `<h2 class="h2">逐鹿怎么玩</h2>
  <ol class="zhelp">
    <li><b>占地。</b>点一块挨着自己地盘的地，派一支队伍去打。占下来，每旬给粮或者木。</li>
    <li><b>一支队伍三个人：</b>前锋、中军、主将。每支队伍每旬出征一次。</li>
    <li><b>兵力不会自己满。</b>打完剩多少就是多少，花粮征兵（一份粮一百兵），伤兵营每旬也回一点。</li>
    <li><b>主城：</b>花粮招武将（挑到已有的就升星），花木升建筑（多一支队伍、招到更好的人、主公升星）。</li>
    <li><b>关隘和城池</b>有好几阵守军，一阵一阵打，几支队伍可以接力。打残的守军每旬只回四分之一，啃不动就磨。</li>
    <li><b>攻下洛阳就赢。</b>另外两位主公也在抢地，打下他们的主城，地盘和人都归你。</li>
  </ol>
  <p class="fine">拿不准的时候，看军师那一句，点「照办」。</p>`

export function sheet() {
  if (!state || !v.open) return ''
  const s =
    state.offer && !v.march ? (v.sheet?.kind === 'info' ? v.sheet : { kind: 'offer' }) : v.sheet
  if (!s) return ''
  const body =
    s.kind === 'offer'
      ? offerSheet()
      : s.kind === 'tile'
        ? tileSheet(s.tile)
        : s.kind === 'team'
          ? teamSheet(s.team)
          : s.kind === 'city'
            ? citySheet()
            : s.kind === 'info'
              ? info(s.key, s.star)
              : helpSheet()
  const modal = s.kind === 'offer'
  return `<div class="sheet-wrap zsheet-wrap"${modal ? '' : ' data-act="zclose"'}><div class="sheet zsheet k-${s.kind}" role="dialog" aria-modal="true">${body}${modal ? '' : `<button class="btn sheet-close" data-act="zclose" data-k="zclose">${s.back ? '返回' : '关上'}</button>`}</div></div>`
}

// ── 战报 ──────────────────────────────────────────────────────
function battleView() {
  const m = v.march
  const b = m.out.battles[m.n]
  const speed = host.speed()
  const many = m.out.battles.length > 1 || W.isFort(m.out.tile)
  return `<section class="arena zarena">
    <div class="b-stage">
      <div class="side-head foe"><b>敌 · ${b.name}</b><span>${many ? `第 ${m.n + 1} 阵` : ''}</span></div>
      <div id="b-foe"></div>
      <div class="river"><b id="b-round">开战</b><span id="b-tick" aria-live="off"></span></div>
      <div id="b-mine"></div>
      <div class="side-head mine"><b>我 · ${teamNames[m.out.team]}</b><span></span></div>
    </div>
    <div class="dock b-dock"><div class="dock-in">
      <div class="ctrl">
        <span class="mute">速度</span>
        ${[1, 2, 4].map((n) => `<button class="chip${speed === n ? ' on' : ''}" data-act="zspeed" data-arg="${n}" data-k="speed${n}">×${n}</button>`).join('')}
        <button class="chip" data-act="zpause" id="b-pause" data-k="pause">暂停</button>
        <button class="chip" data-act="zskip" data-k="skip">跳到结果</button>
      </div>
      <div id="b-result" role="status"></div>
    </div></div>
    <details class="blog-wrap"><summary>战报（每一下的记录）</summary><ol class="blog" id="b-log"></ol></details>
  </section>`
}
// 一次出征的结果，说成一两句话
function outcome(out) {
  const where = tileTitle(out.tile)
  if (!out.won) return `${teamNames[out.team]}没打下${where}，折了 ${out.lost} 兵`
  const g = out.gain
  return [
    `${teamNames[out.team]}占下${where}，折了 ${out.lost} 兵`,
    gainText(g),
    g.lands ? `${capitals[g.joined] || '那座城'}一破，${g.lands} 块地归你` : '',
    g.joined ? `${generals[g.joined].name}来投` : '',
  ]
    .filter(Boolean)
    .join('，')
}
function verdictHtml() {
  const m = v.march
  const b = m.out.battles[m.n]
  const last = m.n === m.out.battles.length - 1
  const lines = last ? [outcome(m.out), ...drain()] : [`${b.name}已破，后面还有一阵。`]
  return `<div class="verdict ${b.win ? 'win' : 'lose'}">
    <h2 class="h1">${b.win ? '胜' : '败'}</h2>
    <ul class="debrief">${lines.map((s) => `<li>${s}</li>`).join('')}</ul>
    <div class="verdict-acts">
      <button class="btn primary big" data-act="znext" data-k="znext">${last ? (state.over ? '看结局' : '回地图') : '下一阵'}</button>
    </div>
  </div>`
}
// 画完以后叫：正在看战报的话，把回放接上
export function after() {
  if (!v.open || !v.march) return
  const m = v.march
  const $ = (id) => host.app.querySelector(id)
  player?.stop()
  const end = () => {
    m.shown = true
    $('.arena')?.classList.add('over')
    $('#b-result').innerHTML = verdictHtml()
    $('[data-k="znext"]')?.focus({ preventScroll: true })
  }
  player = createReplay(
    {
      mine: $('#b-mine'),
      foe: $('#b-foe'),
      round: $('#b-round'),
      tick: $('#b-tick'),
      log: $('#b-log'),
    },
    m.out.battles[m.n].result,
    { speed: host.speed(), onEnd: end },
  )
  if (m.shown) player.skip()
}

// ── 结局 ──────────────────────────────────────────────────────
function endView() {
  const top = state.teams
    .flat()
    .filter(Boolean)
    .slice(0, 9)
    .map((key) =>
      card(
        { key, star: state.gens[key].star },
        { act: 'zinfo', arg: `${key}:${state.gens[key].star}`, k: 'e-' + key },
      ),
    )
    .join('')
  return `<section class="zend">
    <p class="eyebrow">逐鹿 · ${generals[state.lord].name}</p>
    <h1 class="h1 huge">${state.seal}</h1>
    <p class="lead">第 ${state.turn} 旬，洛阳城破，董卓伏诛。</p>
    <p class="fine">${seals.map((s) => (s.within === Infinity ? `再慢也记「${s.name}」` : `${s.within} 旬以内记「${s.name}」`)).join('，')}。打了 ${state.fights} 仗，招了 ${state.recruits} 次。</p>
    <div class="zend-cards">${top}</div>
    <button class="btn primary big" data-act="zhome" data-k="zhome2">回大厅</button>
  </section>`
}
export function view() {
  tip = null
  if (v.march) return battleView()
  if (state.over) return endView()
  return mapView()
}

// ── 大厅里的那一页 ────────────────────────────────────────────
export function lobby() {
  const going = state && !state.over
  const resume = going
    ? `<div class="continue"><button data-act="zresume" data-k="zresume"><b>继续逐鹿</b><span>${generals[state.lord].name} · 第 ${state.turn} 旬 · ${W.lands(state)} 块地</span> ›</button></div>`
    : ''
  const choices = order
    .map((key) => {
      const g = generals[key]
      const b = best[key]
      const ask = v.confirm === key
      return `<div class="lord f-${g.faction}" data-act="zopen" data-arg="${key}">
        ${card({ key, star: 1 }, { act: 'zopen', arg: key, k: 'zopen-' + key, chief: true })}
        <b>${factionNames[g.faction]} · ${capitals[key]}</b>
        <p>${ask ? '再点一次：放弃现在这一盘，另起一盘' : perks[key].replace(/^主公技「(.+?)」：/, '$1：')}</p>
        ${b ? `<div class="obtained"><span class="medal earned">${seals.find((s) => b <= s.within).name}</span><small>${b} 旬</small></div>` : key === 'liubei' && !Object.keys(best).length && !going ? '<em class="badge new">初战推荐</em>' : ''}
      </div>`
    })
    .join('')
  return `${resume}<h2 class="ribbon">逐鹿中原</h2>
    <p class="synopsis">一座城起家。占地收粮，招贤征兵，一旬一旬打到洛阳。</p>
    <div class="lords">${choices}</div>
    <p class="hint">选一位主公开局　·　每支队伍每旬出征一次，战斗自动</p>`
}

// ── 动作 ──────────────────────────────────────────────────────
// 返回 false 的不重画整页。
function begin(out) {
  if (v.quick || !out.battles.length) {
    say(outcome(out))
    return
  }
  v.march = { out, n: 0, shown: false }
}
function doMarch(t, i) {
  const out = W.march(state, t, i)
  if (!out.ok) return say(whys[out.why] || '现在打不了')
  v.sheet = null
  if (state.over && !(best[state.lord] <= state.turn)) best[state.lord] = state.turn
  begin(out)
}
function leaveBattle() {
  player?.stop()
  player = null
  if (v.march && !v.march.shown) say(outcome(v.march.out))
  v.march = null
}
export const actions = {
  zopen(lord) {
    if (state && !state.over && v.confirm !== lord) return void (v.confirm = lord)
    state = W.newWorld(lord, (Date.now() % 2147483646) + 1)
    Object.assign(v, { open: true, sheet: null, sel: null, march: null, confirm: null })
    v.note = `从${capitals[lord]}起兵。先占旁边的地：地多了，粮才多`
    scrollTo(0, 0)
  },
  zresume() {
    Object.assign(v, { open: true, sheet: null, sel: null, confirm: null })
    scrollTo(0, 0)
  },
  zhome() {
    if (v.march) leaveBattle()
    if (state?.over) state = null
    Object.assign(v, { open: false, sheet: null, sel: null, confirm: null })
    scrollTo(0, 0)
  },
  zhelp() {
    v.sheet = { kind: 'help' }
  },
  zclose() {
    v.sheet = v.sheet?.back || null
    v.sel = null
  },
  zinfo(arg) {
    const [key, star] = arg.split(':')
    v.sheet = {
      kind: 'info',
      key,
      star: +star || 1,
      back: v.sheet?.kind === 'info' ? v.sheet.back : v.sheet,
    }
  },
  ztile(arg) {
    const i = +arg
    v.sheet = tiles[i].kind === 'home' ? { kind: 'city' } : { kind: 'tile', tile: i }
  },
  zquick() {
    v.quick = !v.quick
  },
  zmarch(arg) {
    const [t, i] = arg.split(',').map(Number)
    doMarch(t, i)
  },
  znext() {
    const m = v.march
    if (m.n < m.out.battles.length - 1) {
      player?.stop()
      Object.assign(m, { n: m.n + 1, shown: false })
      return
    }
    v.note = ''
    leaveBattle()
  },
  zspeed(arg) {
    host.setSpeed(+arg)
    player?.setSpeed(+arg)
    for (const b of host.app.querySelectorAll('[data-act="zspeed"]'))
      b.classList.toggle('on', b.dataset.arg === arg)
    return false
  },
  zpause() {
    const b = host.app.querySelector('#b-pause')
    const on = b.textContent === '暂停'
    player?.pause(on)
    b.textContent = on ? '继续' : '暂停'
    b.classList.toggle('on', on)
    return false
  },
  zskip() {
    player?.skip()
    return false
  },
  zteam(arg) {
    v.sheet = { kind: 'team', team: +arg }
    if (v.sel && v.sel.team !== +arg) return
    const gap = state.teams[+arg].indexOf(null)
    v.sel = gap >= 0 && !state.marched[+arg] ? { team: +arg, slot: gap } : null
  },
  zslot(arg) {
    const [team, slot] = arg.split(',').map(Number)
    const a = v.sel
    if (!a || (a.team === team && a.slot === slot)) return void (v.sel = a ? null : { team, slot })
    const key = state.teams[a.team][a.slot]
    // 选中的位置上有人：两个位置对调。没人：把这一位的人挪过去。
    const ok = key
      ? W.assign(state, team, slot, key)
      : state.teams[team][slot] && W.assign(state, a.team, a.slot, state.teams[team][slot])
    if (!ok) return void (v.sel = { team, slot })
    v.sel = null
    say()
  },
  zput(key) {
    const a = v.sel
    if (!a) return say('先点上面一个位置')
    if (!W.assign(state, a.team, a.slot, key || null)) return say('这一旬出征过的队伍不能换人')
    v.sel = null
    say()
  },
  zlevy(arg) {
    const before = state.grain
    if (W.levy(state, +arg)) say(`${teamNames[+arg]}征兵，花了 ${before - state.grain} 粮`)
  },
  zcity() {
    v.sheet = { kind: 'city' }
  },
  zbuild(key) {
    if (!W.build(state, key)) return
    say(
      `${buildings[key].name}升到${nums[state.build[key]]}级：${buildings[key].text[state.build[key]]}`,
    )
  },
  zrecruit() {
    if (W.recruit(state)) v.sheet = null
  },
  zpick(key) {
    const had = state.gens[key]?.star
    if (!W.pick(state, key)) return
    const t = W.teamOf(state, key)
    v.sheet = null
    say(
      had
        ? `${generals[key].name}升到 ${stars(had + 1)}`
        : `${generals[key].name}来投${t >= 0 ? `，编进了${teamNames[t]}` : '，先在营里候着'}`,
    )
  },
  zend() {
    if (!W.endTurn(state)) return
    v.sheet = null
    say()
  },
  zfollow() {
    const a = advice()
    v.sheet = null
    if (a.do === 'march') return doMarch(a.team, a.tile)
    if (a.do === 'recruit') return actions.zrecruit()
    if (a.do === 'build') return actions.zbuild(a.key)
    if (a.do === 'levy') return actions.zlevy(a.team)
    if (a.do === 'end') return actions.zend()
    if (a.do === 'assign' && W.assign(state, a.team, a.slot, a.key))
      say(`${generals[a.key].name}编进${teamNames[a.team]}，做${W.slotNames[a.slot]}`)
  },
}
