import { chapters, chapterDone } from './story.js'
import { corridorMode, corridorProgress, weeklyLimit, roomCount } from './corridor.js'
import {
  corridorIntro,
  corridorResult,
  prophecyChoices,
  prophecySummary,
  roomTrack,
} from './corridor-ui.js'
import { blessing } from './blessing.js'
import { profileStream } from './sync.js'
import { touch } from './economy.js'
import { nurturePlan } from './companions.js'
import { lootLabel } from './gear-ui.js'
import { pages } from './growth-ui.js'
import { rewards, forgePlan, bulkActions, actions } from './progression.js'
import { equipmentPlan } from './equipment.js'
import { modes, validMode } from './trials.js'
import { storage } from './storage.js'
import { icon } from './icons.js'
import * as audio from './audio.js'
import { inputs } from './input.js'
import { calls, realms, World, skills, profile, away, stats, xpGoal, cap } from './world.js'
const standalone = !!import.meta.env.SINGLE_PLAYER
const $ = (s) => document.getElementById(s)
let realm = Number(storage.get('realm')) || 0,
  quality = Number(storage.get('quality') ?? 1)
let socket,
  view,
  frame,
  self,
  me,
  dialog = '',
  toastTimer,
  dropTimer,
  offline,
  interval,
  online,
  joining = false
const num = (n) => n.toLocaleString('en-US')
const flag = () => {
  document.querySelector('[data-go=sound]').innerHTML = icon(audio.enabled ? 'sound' : 'mute')
}
flag()
function choose(i) {
  realm = i
  storage.set('realm', i)
  if (standalone) {
    $('chosen').textContent = '本地冒险'
    $('realm').querySelector('small').textContent = '单人'
    $('realm').dataset.go = 'guide'
    return
  }
  $('chosen').textContent = 'S' + (i + 1) + '　' + realms[i]
}
choose(realm)
for (let i = 0; i < 58; i++) {
  const p = document.createElement('i'),
    r = Math.random
  const size = 1 + r() * 2
  p.style.cssText =
    'width:' +
    size +
    'px;height:' +
    size +
    'px;left:' +
    r() * 97 +
    '%;top:' +
    (r() * 90 + 26) +
    '%;animation-duration:' +
    (4 + r() * 9) +
    's;animation-delay:-' +
    r() * 12 +
    's'
  $('embers').append(p)
}
function toast(message, duration = 2150) {
  $('toast').hidden = false
  $('toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), duration)
}
$('skills').innerHTML = skills
  .map(
    (name, i) =>
      `<button class="skill s${i}" aria-label="${name}" data-skill="${i}"><i>${i === 4 ? icon('dash') : ''}</i><em></em><span>${name}</span><kbd>${['J', 'K', 'L', 'R', '空格'][i]}</kbd></button>`,
  )
  .join('')
// A run can advance automatically only while the player opts in. The timer
// never spends currency, equips items or retries a failed floor.
let repeating = false
let nextFloorTimer
let remaining = 0
function repeatHunts(on) {
  clearInterval(nextFloorTimer)
  remaining = 0
  repeating = on
  $('repeat').setAttribute('aria-pressed', String(on))
  $('repeat').lastChild.textContent = on ? '停止连战' : '连续讨伐'
}
function startHunt() {
  clearInterval(nextFloorTimer)
  remaining = 0
  controls.stop()
  dialog = ''
  $('overlay').hidden = true
  $('drop').hidden = true
  send({ t: 'travel', i: 3, auto: true })
}
function scheduleFloor() {
  clearInterval(nextFloorTimer)
  remaining = 5
  nextFloorTimer = setInterval(() => {
    if (!repeating || dialog !== 'result' || !frame?.trial?.result?.win) return repeatHunts(false)
    if (--remaining === 0) return startHunt()
    const button = $('content').querySelector('[data-go=repeat]')
    if (button) button.textContent = '停止连战 · ' + remaining
  }, 1000)
}
function send(msg) {
  if (repeating && (msg.t === 'auto' || (msg.t === 'move' && (msg.x || msg.z)))) repeatHunts(false)
  if (socket?.readyState === 1) socket.send(JSON.stringify(msg))
  else if (offline) {
    if (msg.t === 'travel' && validMode(msg.i)) {
      const p = offline.players.get(1).p
      if (msg.i === corridorMode && offline.mode === corridorMode && !offline.trial.result) return
      const next = new World(msg.i)
      if (!next.add(1, p, msg.auto, Date.now() / 1000)) return toast('本周回廊挑战次数已用完')
      offline = next
      storage.set('localHero', JSON.stringify(p))
      return
    }
    const note = offline.input(offline.players.get(1), msg, Date.now() / 1000)
    if (note) {
      const p = offline.players.get(1).p
      storage.set('localHero', JSON.stringify(p))
      toast(note)
    }
  }
}
const controls = inputs(
  send,
  () => view?.yaw || 0,
  () => !!frame && !dialog,
)
function close() {
  if (frame?.trial?.offers && dialog !== 'prophecy') return panel('prophecy')
  if (dialog === 'prophecy' && frame?.trial?.offers) return
  if (dialog === 'result') repeatHunts(false)
  dialog = ''
  $('overlay').hidden = true
}
function show(key, title, html) {
  const change = dialog !== key
  if (change) controls.stop()
  if (change && ['journey', 'result'].includes(key)) $('toast').hidden = true
  dialog = key
  $('panel').dataset.page = key
  $('heading').textContent = title
  $('content').innerHTML = html
  if (change) $('content').scrollTop = 0
  $('overlay').hidden = false
}
const btn = (go, label, i = 0, disabled = false) =>
  `<button class="small" data-go="${go}" data-i="${i}" ${disabled ? 'disabled' : ''}>${label}</button>`
const row = (key, name, info, action) =>
  `<div class="row">${icon(key)}<div><strong>${name}</strong><small>${info}</small></div>${action}</div>`
function panel(key) {
  const p = frame?.p
  if (frame?.mode === corridorMode && pages[key])
    return toast('回廊内使用统一属性，离开后可继续养成')
  if (key === 'corridor') return show(key, '神谕回廊', corridorIntro(p, btn))
  if (key === 'prophecy' && frame?.trial?.offers)
    return show(key, '选择预言', prophecyChoices(frame.trial))
  if (key === 'omens' && frame?.mode === corridorMode)
    return show(key, '本局预言', prophecySummary(frame.trial))
  if (key === 'retreat')
    return show(
      key,
      '离开神谕回廊',
      '<div class="outcome"><p>已通过 ' +
        frame.trial.cleared +
        ' 间，成绩已保存。离开将结束本次挑战，次数不返还。</p><div class="bottom">' +
        btn('close', '继续挑战') +
        btn('leaveCorridor', '返回圣坛') +
        '</div></div>',
    )
  if ((frame?.mode === 1 || frame?.trial?.result) && ['shop', 'pass'].includes(key)) {
    toast('返回蚀月圣坛后可继续养成')
    return
  }
  const wallet = p
    ? `<div class="wallet">${icon('coin')} ${num(p.gold)} 金币 ${icon('gem')} ${num(p.ore)} 锻晶 ${icon('sun')} ${num(p.gems)} 星钻</div>`
    : ''
  // 养成面板（装备、伙伴、日常、契约、商店、特权）由 growth-ui.js 提供。
  if (pages[key]) {
    const locked = frame.mode === 1 || !!frame.trial?.result
    return show(key, pages[key].title, pages[key].html(p, { wallet, btn, locked, now: frame.now }))
  }
  if (key === 'journey') {
    if (repeating) repeatHunts(false)
    const records = [
      '圣坛进度 · ' + num(p.best) + ' 波',
      p.race ? '最佳 ' + p.race + ' 秒' : '收集刷新闪避',
      p.guard ? '最佳耐久 ' + p.guard + '%' : '优先拦截疾行兽',
      '第 ' + (p.summit + 1) + ' 层 · 单次生命',
      '本周最佳 ' +
        corridorProgress(p).best +
        ' 间 · 余 ' +
        (weeklyLimit - corridorProgress(p).runs) +
        ' 次',
    ]
    const list = modes
      .map(
        (
          m,
          i,
        ) => `<button class="route route${i}" data-go="${i === corridorMode ? 'corridor' : 'travel'}" data-i="${i}">
     <em>${i ? '单人' : '常驻'} · ${m.tag}</em>
     <div><strong>${m.name}</strong>
     <small>${m.goal}</small><span>${m.prize}</span><b>${records[i]}</b></div>
     <i>${i === frame.mode ? (i ? '重新挑战' : '返回战场') : '前往'}　›</i></button>`,
      )
      .join('')
    show(
      key,
      '秘境挑战',
      '<div class="routes">' + list + '</div><p>切换场景保留角色与装备，当前挑战进度将重置。</p>',
    )
  }
  if (key === 'result') {
    if (frame.mode === corridorMode)
      return show(
        key,
        frame.trial.result.win ? '神谕回廊 · 通关' : '回廊试炼结束',
        corridorResult(frame.trial, p, btn),
      )
    const { win, stars, score, record, text } = frame.trial.result
    const race = frame.mode === 1,
      hunt = frame.mode === 3
    const summary = hunt
      ? '第 ' + frame.trial.floor + ' 层 · ' + score + ' 秒'
      : race
        ? win
          ? '用时 ' + score + ' 秒'
          : '收集 ' + frame.trial.found + ' / 8'
        : '核心耐久 ' + score + '%'
    const tip = hunt
      ? frame.trial.time
        ? '角色倒下。请移出红圈，或在陨石落地前闪避。'
        : '时间耗尽。可强化装备，或尝试霜印接星陨。'
      : race
        ? '沿圆形路线穿行，每颗灵晶都能重置闪避。'
        : '优先清除靠近中央的敌人。'
    const again = hunt
      ? btn('hunt', win ? '下一层' : '一键再战')
      : btn('travel', '再来一次', frame.mode)
    const chain =
      hunt && win ? btn('repeat', repeating ? '停止连战 · ' + remaining : '连续讨伐') : ''
    show(
      key,
      win ? '挑战成功' : '挑战未完成',
      `<div class="outcome"><div>${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <strong>${modes[frame.mode].name}　${summary}${record ? ' · 新纪录' : ''}</strong>
      ${frame.trial.drop ? '<div class="spoils">' + lootLabel(frame.trial.drop) + (equipmentPlan(p).upgrades ? btn('equipAll', '一键穿戴') : '') + '</div>' : ''}
      <p>${win ? text : tip}</p>
      <div class="bottom ${chain ? 'hunt-actions' : ''}">${btn('journey', '选择秘境')}${btn('grow', '一键养成', 0, !(equipmentPlan(p).upgrades || rewards(p).count || forgePlan(p).count || nurturePlan(p).count))}${again}${chain}</div>
      <p>${repeating ? '连战将在倒计时后自动进入下一层，战败即停，不消耗养成资源。' : '一键养成会领奖、换装，并消耗金币和材料强化装备、培养伙伴。'}</p></div>`,
    )
  }
  if (key === 'realms') {
    const list = () =>
      realms
        .map(
          (name, i) =>
            `<button data-go="choose" data-i="${i}" class="server ${i === realm ? 'selected' : ''}"><i class="dot"></i>S${i + 1}　${name}<small>${online ? online[i] + ' / ' + cap + ' 在线' : ''}</small>${realm === i ? '当前' : '选择'}</button>`,
        )
        .join('')
    const draw = () =>
      show(key, '选择服务器', list() + '<p>各区共享角色进度，选择同一区即可与好友并肩作战。</p>')
    draw()
    fetch('/api/realms')
      .then((r) => r.json())
      .then((data) => {
        online = data
        if (dialog === key) draw()
      })
      .catch(() => {})
  }
  if (key === 'news')
    show(
      key,
      '永夜公告',
      `<h3>神谕回廊 · 周常试炼</h3><p>从秘境挑战进入，统一属性闯十二间，每两间选择一条预言。每周三次，保留本周最好成绩。本轮试玩暂不发放奖励。</p><h3>陨星王座 · 首领讨伐</h3><p>点击一键讨伐直接自动挑战。连续讨伐会在胜利后自动进下一层，手动移动或战败即停。每层至少掉落史诗装备，每五层保底传说，从第 50 层起每 25 层保底神话。生命降至一半后，君王会召来五重陨石。</p><h3>神佑与伙伴</h3><p>每日基础神佑 20 分钟，之后两小时余晖收益为两成。北京时间 05:00 刷新。角色 12 级结识幼狼，25 级起可培养坐骑，30 级起可培养翅膀。</p><h3>第一幕 · 蚀月圣坛</h3><p>日蚀笼罩了晨星之城。穿过云海，守住最后一座圣坛，每三波迎战一次蚀月领主。</p><h3>启程赠礼</h3><p>初始角色自带 120 星钻、850 金币与 12 锻晶。神临能量已满，首次出战即可化身神使。</p><h3>联机与存档</h3><p>联机版分区最多 12 人同场。联机角色自动保存在服务器，本地冒险有独立存档。清除站点数据会失去访问权限。离线收益初始上限 8 小时，随星辉特权增长。</p>`,
    )
  if (key === 'guide')
    show(
      key,
      '操作指南',
      `<h3>移动与战斗</h3><p>左侧摇杆或 WASD 移动，拖动画面转动视角。长按连斩（J）自动追击，第四击可横扫周围。红圈命中前 0.32 秒内闪避（空格）可刷新突袭，2.5 秒内下一击增伤 80%。</p><h3>神临连招</h3><p>霜刃突袭（K）施加 4 秒霜印。自己或队友接星陨（L）碎冰，额外造成 80% 伤害并打断蓄力。命中积累神能，蓄满后释放神临（R），12 秒内伤害提升 85%。</p><h3>成长与挂机</h3><p>点击自动战斗（F）可持续迎敌，手动移动即可接管。点击日常查看神佑、七日礼物和周常，点击左侧章节查看主线。铭刻和强化保留在部位上，换装后继续生效。一键领取会收齐悬赏、活跃宝箱和已解锁契约奖励。一键穿戴自动比较同部位装备，一键强化优先提升等级最低的部位。点击头像查看六个装备部位、词条和套装。林海产驭印，要塞产灵魄，王座产光羽。</p><h3>陨星王座</h3><p>一键讨伐会自动出战。也可从秘境挑战进入，移动或出招后开始计时。45 秒内击败君王，倒下即挑战失败。联机时打开面板不会暂停战斗。</p>`,
    )
  if (key === 'settings') {
    show(
      key,
      '系统设置',
      row(
        'sun',
        '画面精度',
        '调整 3D 场景的渲染分辨率',
        `<div class="options">${['流畅', '均衡', '精细'].map((s, i) => btn('quality', s, i, quality === i)).join('')}</div>`,
      ) +
        row(
          'sound',
          '音乐与音效',
          '环境旋律、战斗和界面音效',
          btn('sound', audio.enabled ? '已开启' : '已关闭'),
        ) +
        row('book', '操作指南', '查看技能、按键和挂机说明', btn('guide', '查看')) +
        (document.fullscreenEnabled
          ? row(
              'auto',
              '全屏显示',
              '横屏体验更佳',
              btn('full', document.fullscreenElement ? '退出' : '全屏'),
            )
          : '') +
        (p ? '<div class="bottom">' + btn('exit', '返回标题') + '</div>' : ''),
    )
  }
  if (key === 'party') {
    const list = frame.players
      .map((a) =>
        row(
          'shield',
          a.name + (a.id === me ? ' · 我' : ''),
          'Lv.' + a.level + '　' + a.hp + ' / ' + a.max,
          a.auto ? '挂机中' : a.dead ? '复苏中' : '在场',
        ),
      )
      .join('')
    show(
      key,
      '战场小队',
      '<p>' +
        (offline
          ? '本地冒险 · 单人模式'
          : '同区参战共享击杀，装备独立掉落。点击下方口令通知全队。') +
        '</p>' +
        (offline
          ? ''
          : '<div class="callouts">' +
            calls.map((m, i) => btn('signal', m, i)).join('') +
            '</div>') +
        list,
    )
  }
}

function receive(data) {
  if (data.welcome) {
    me = data.welcome
    if (!storage.persistent) {
      toast('当前窗口无法保存进度，刷新或关闭后进度会丢失', 5100)
    } else if (data.income) {
      const { minutes, gold, ore } = data.income
      toast('离线 ' + minutes + ' 分钟 · 金币 +' + gold + '　锻晶 +' + ore, 4200)
    }
    return
  }
  if (data.note) {
    toast(data.note)
    return
  }
  const last = frame
  if (!data.p) data.p = last.p
  const changed = last?.p !== data.p
  frame = data
  self = data.players.find((a) => a.id === me)
  if (!last) {
    close()
    joining = false
    $('title').hidden = true
    $('game').hidden = false
    $('enter').disabled = false
    $('enter').querySelector('span').textContent = '进入世界'
    view.resize(quality)
  }
  const { mode, trial } = data
  if (last?.mode !== mode) {
    $('drop').hidden = true
    $('game').dataset.mode = mode
    $('stage').dataset.go = mode === corridorMode ? 'omens' : mode ? 'journey' : 'party'
    $('quest').dataset.go = mode === corridorMode ? 'omens' : mode ? 'journey' : 'story'
    $('journey').dataset.go = 'journey'
    $('journeyLabel').textContent = '秘境挑战'
    $('radar').hidden = mode !== 1 && mode !== 2
    $('stage').setAttribute(
      'aria-label',
      mode === corridorMode ? '本局预言' : mode ? '秘境挑战' : '战场小队',
    )
  }
  if (mode === corridorMode) {
    if (trial.offers && !last?.trial?.offers) panel('prophecy')
    if (!trial.offers && dialog === 'prophecy') close()
    if (last?.mode !== mode || !!last?.trial?.result !== !!trial.result) {
      $('journey').dataset.go = trial.result ? 'journey' : 'retreat'
      $('journeyLabel').textContent = trial.result ? '秘境挑战' : '离开回廊'
    }
  } else if (dialog === 'prophecy' || dialog === 'retreat') close()
  $('repeat').hidden = mode !== 3 || !!trial?.result
  if (trial?.result && !last?.trial?.result) {
    $('drop').hidden = true
    if (mode === 3 && repeating && trial.result.win) scheduleFloor()
    else repeatHunts(false)
    panel('result')
  }
  view.sync(data, me)
  const { p, wave, players, delay } = data
  const s = stats(p)
  $('name').textContent = p.name
  $('level').textContent = 'Lv.' + p.level
  $('power').textContent = mode === corridorMode ? '均衡属性' : '战力 ' + num(s.power)
  $('hp').style.width = (self.hp / self.max) * 100 + '%'
  $('health').textContent = self.hp + ' / ' + self.max
  $('mp').style.width = (self.form ? (self.form / 12) * 100 : self.mp) + '%'
  $('xp').style.width = (p.xp / xpGoal(p.level)) * 100 + '%'
  if (changed || last?.mode !== mode) {
    const grace = blessing(p)
    $('grace').dataset.state = grace.state
    $('grace').title = grace.detail
    $('income').textContent = grace.text
    const pending = rewards(p).count
    const upgrades = equipmentPlan(p).upgrades
    const ranks = forgePlan(p).count
    for (const [i, n] of [pending, upgrades, ranks].entries()) {
      const button = $('instant').children[i]
      button.disabled = !n
      button.dataset.count = n
    }
    $('hunt').title = '陨星王座 · 第 ' + (p.summit + 1) + ' 层 · 自动挑战'
  }
  const boss = data.mobs.find((enemy) => enemy.boss)
  $('stage').classList.toggle('boss-bar', !!boss)
  if (mode === corridorMode) {
    if (!boss)
      $('stage').innerHTML =
        '<strong>神谕回廊 · 第 ' +
        wave +
        ' 间</strong><small>' +
        (trial.result ? '试炼结束' : delay || trial.offers ? '本间已通过' : '击败所有敌人') +
        '</small>'
    $('quest').innerHTML =
      '<strong>第 ' +
      wave +
      ' / ' +
      roomCount +
      ' 间</strong><small>' +
      (trial.result
        ? '通过 ' + trial.cleared + ' 间'
        : trial.offers
          ? '预言抉择'
          : delay
            ? '准备下一间'
            : '剩余 ' + trial.time.toFixed(1) + ' 秒') +
      '</small>'
    if (
      last?.mode !== mode ||
      last?.wave !== wave ||
      last?.trial?.cleared !== trial.cleared ||
      last?.trial?.picks?.length !== trial.picks.length
    ) {
      $('roomTrack').innerHTML = roomTrack(trial.cleared, wave)
      $('omens').textContent = '本局预言 · ' + trial.picks.length
    }
  } else if (mode === 3) {
    $('quest').innerHTML =
      '<strong>陨星王座 · 第 ' +
      trial.floor +
      ' 层</strong><small>' +
      (trial.result
        ? trial.result.win
          ? '君王已击败'
          : '挑战已结束'
        : '剩余 ' + trial.time.toFixed(1) + ' 秒') +
      '</small>'
    if (!boss) $('stage').innerHTML = '<strong>陨星王座</strong>'
  } else if (mode) {
    const race = mode === 1
    const goal = race ? '灵晶 ' + trial.found + ' / 8' : '第 ' + wave + ' / 3 波'
    const status = race ? '剩余 ' + trial.time.toFixed(1) + ' 秒' : '核心耐久 ' + trial.core + '%'
    $('stage').innerHTML = `<strong>${modes[mode].name} · ${goal}</strong><small>${status}</small>`
    $('quest').innerHTML = race
      ? '<strong>收集翠色灵晶</strong><small>紫色陷阱扣 3 秒</small>'
      : '<strong>守护中央圣核</strong><small>拦截红色标记的敌人</small>'
  } else {
    if (
      last?.mode !== mode ||
      last?.wave !== wave ||
      last?.players.length !== players.length ||
      last?.mobs.some((enemy) => enemy.boss) !== !!boss
    )
      $('stage').innerHTML =
        `<strong>蚀月圣坛 · 第 ${wave} 波</strong><small>${offline ? '本地冒险' : realms[realm] + '　' + players.length + ' 人同场 ›'}</small>`
    if (changed || last?.mode !== mode) {
      const chapter = chapters[p.chapter]
      const done = chapterDone(p)
      const count = chapter?.goals.filter((g) => g.of(p) >= g.need).length
      $('quest').classList.toggle('claimable', done)
      $('quest').innerHTML = chapter
        ? `<strong>第 ${p.chapter + 1} 章 · ${chapter.name}</strong><small>${done ? '点击领取印记或奖励' : '主线进度　' + count + ' / ' + chapter.goals.length}　›</small>`
        : '<strong>主线 · 神谕</strong><small>十章已完成　›</small>'
    }
  }
  if (boss) {
    const pct = Math.ceil((boss.hp * 100) / boss.max)
    const title = boss.name || (boss.sovereign ? '陨星君王' : '蚀月领主')
    const label =
      mode === 2 ? '圣核 ' + trial.core + '%' : boss.hp <= boss.max / 2 ? '狂暴' : '首领'
    $('stage').innerHTML =
      '<strong>' +
      title +
      ' · ' +
      label +
      '　' +
      pct +
      '%</strong><span><i style="width:' +
      pct +
      '%"></i></span>'
  }
  $('combo').innerHTML = self.chain > 1 ? '<b>' + self.chain + '</b> 连击' : ''
  $('notice').textContent = trial?.result
    ? '挑战结束 · 点击秘境挑战'
    : mode === corridorMode && delay
      ? '下一间即将开启'
      : (mode === 3 || mode === corridorMode) && !self.active
        ? '移动或出招开始挑战'
        : trial?.zones?.length
          ? '陨石将至 · 离开红圈'
          : mode === 1 && !trial.elapsed
            ? '移动开始计时'
            : mode === 2 && !self.active
              ? '移动或攻击开始防守'
              : self.counter
                ? '精准闪避 · 反击强化'
                : self.dead
                  ? '复苏中 · ' + Math.ceil(self.dead)
                  : delay
                    ? mode === 2
                      ? '下一波即将来袭'
                      : '圣坛肃清 · 战利品已收取'
                    : self.form
                      ? '神临 · ' + Math.ceil(self.form) + 's'
                      : ''
  $('auto').classList.toggle('active', self.auto)
  $('auto').lastChild.textContent = self.auto ? '挂机中' : '自动战斗'
  document.querySelectorAll('.skill').forEach((el, i) => {
    const cd = self.cd[i],
      gauge = i === 3 && self.mp < 100
    el.querySelector('em').textContent = cd > 0.05 && i ? cd.toFixed(1) : gauge ? self.mp + '%' : ''
    el.classList.toggle('ready', i === 3 && self.mp >= 100 && !cd)
  })
  for (const e of data.events)
    if (e.type === 'signal') toast(e.name + ' · ' + calls[e.i])
    else if (e.id === me) {
      if (e.type === 'pickup') audio.sound(-1)
      if (!dialog && e.type === 'penalty') toast('触发陷阱 · 时间 −3 秒', 820)
      if (e.type === 'cast') audio.sound(e.i)
      if (e.drop && !trial?.result) {
        clearTimeout(dropTimer)
        $('drop').hidden = false
        $('drop').innerHTML =
          lootLabel(e.drop.item) +
          (e.drop.recycled ? '<small>满包回收 · 锻晶 +' + e.drop.recycled + '</small>' : '')
        dropTimer = setTimeout(() => ($('drop').hidden = true), 2800)
        audio.sound(-1)
      }
      if (!trial?.result && e.type === 'loot' && e.level) toast('等级提升 · Lv.' + p.level)
    }
  if (dialog && (pages[dialog] || dialog === 'result') && changed) panel(dialog)
}
function local() {
  if (!standalone) toast('联机不可用，已进入独立的本地存档', 3700)
  const save = storage.get('localHero')
  const p = save ? JSON.parse(save) : profile('独行者')
  const now = () => Math.floor(Date.now() / 1000)
  const changed = profileStream()
  let lastKills = -1
  offline = new World()
  offline.add(1, p)
  receive({ welcome: 1, income: away(p, now()) })
  interval = setInterval(() => {
    const time = Date.now() / 1000
    touch(p, time)
    offline.tick(0.05, time - 0.05)
    offline.tick(0.05, time)
    const state = offline.snapshot()
    receive({
      ...state,
      trial: structuredClone(state.trial),
      p: structuredClone(changed(p)),
      now: now(),
    })
    if (
      p.last !== now() ||
      p.kills !== lastKills ||
      state.events.some((e) => e.type === 'finish' || e.type === 'checkpoint')
    ) {
      p.last = now()
      lastKills = p.kills
      storage.set('localHero', JSON.stringify(p))
    }
  }, 100)
}
function exit(note) {
  repeatHunts(false)
  controls.stop()
  frame = null
  close()
  if (socket) {
    socket.onclose = null
    socket.onmessage = null
    socket.onopen = null
    socket.close()
    socket = null
  }
  clearInterval(interval)
  offline = null
  me = null
  joining = false
  view?.stop()
  $('game').hidden = true
  $('title').hidden = false
  $('enter').disabled = false
  $('enter').querySelector('span').textContent = '进入世界'
  if (note) toast(note)
}
async function enter() {
  if (joining) return
  joining = true
  $('enter').disabled = true
  $('enter').querySelector('span').textContent = '连接中'
  try {
    if (!view) {
      const { createView } = await import('./render.js')
      view = createView($('view'), $('labels'), quality)
    }
  } catch (e) {
    console.error(e)
    exit('无法启动 3D 场景，请检查浏览器 WebGL 2 支持')
    return
  }
  close()
  if (standalone) return local()
  let token = storage.get('oracleToken')
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    storage.set('oracleToken', token)
  }
  const ws = (socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/game',
  ))
  const timeout = setTimeout(() => {
    if (socket === ws && !me) ws.close()
  }, 5000)
  ws.onopen = () => send({ t: 'join', token, realm, compact: true })
  ws.onmessage = (e) => {
    clearTimeout(timeout)
    receive(JSON.parse(e.data))
  }
  ws.onclose = (e) => {
    clearTimeout(timeout)
    if (e.code === 4001) return exit('角色已在其他窗口登录')
    if (e.code === 4002) return exit('当前分区已满，请切换服务器')
    if (me) return exit('连接已断开，请重新进入世界')
    socket = null
    local()
  }
}
document.addEventListener('pointerdown', audio.startSound)
document.addEventListener('click', async (e) => {
  if (e.target === $('overlay')) return close()
  const btn = e.target.closest('[data-go]')
  if (!btn) return
  const go = btn.dataset.go,
    i = Number(btn.dataset.i) || 0
  audio.sound(-1)
  if (bulkActions.includes(go)) return send({ t: go, i: 0 })
  if (actions.includes(go) && !pages[go]) return send({ t: go, i })
  switch (go) {
    case 'enter':
      return enter()
    case 'sound':
      audio.toggle()
      flag()
      if (dialog) panel('settings')
      break
    case 'quality':
      quality = i
      storage.set('quality', i)
      view?.resize(i)
      panel('settings')
      break
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
        panel('settings')
      } catch {
        toast('设备不支持全屏')
      }
      break
    case 'repeat':
      if (frame?.mode !== 3) return
      if (!frame.trial.result && !repeating && !self.auto) send({ t: 'auto' })
      repeatHunts(!repeating)
      if (frame.trial.result) {
        if (repeating) startHunt()
        else panel('result')
      } else {
        toast(repeating ? '已开启连战 · 失败或移动后停止' : '已停止连战')
      }
      break
    case 'hunt':
      startHunt()
      break
    case 'prophecy':
      if (frame?.trial?.offers) send({ t: 'prophecy', i, room: frame.trial.cleared })
      break
    case 'leaveCorridor':
      send({ t: 'travel', i: 0 })
      break
    case 'beginCorridor':
      repeatHunts(false)
      close()
      controls.stop()
      send({ t: 'travel', i: corridorMode, auto: i === 1 })
      break
    case 'travel':
      repeatHunts(false)
      close()
      controls.stop()
      if (i || frame.mode) send({ t: 'travel', i })
      break
    case 'signal':
      close()
      if (self.signal) toast('口令冷却中')
      else send({ t: 'signal', i })
      break
    case 'close':
      close()
      break
    case 'choose':
      choose(i)
      close()
      break
    case 'auto':
    case 'forgeItem':
    case 'passClaim':
      send({ t: { forgeItem: 'forge', passClaim: 'pass' }[go] || go, i })
      break
    case 'exit':
      exit()
      break
    default:
      panel(go)
  }
})
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (dialog) close()
    else panel('settings')
  }
  if (e.key === 'Enter' && !frame && !dialog && document.activeElement === document.body) enter()
})
let pan
$('view').onpointerdown = (e) => {
  if (!pan) {
    pan = e
    $('view').setPointerCapture(e.pointerId)
  }
}
$('view').onpointermove = (e) => {
  if (e.pointerId === pan?.pointerId && frame) {
    view.turn(e.clientX - pan.clientX, e.clientY - pan.clientY)
    pan = e
  }
}
$('view').onlostpointercapture = () => {
  pan = null
}
addEventListener('pagehide', () => exit())
