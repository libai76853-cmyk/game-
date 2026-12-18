import {grid,map,HOME,CAPITAL,arms,goods,heroes,terrain,buildings,kinds,start,level,counter,advantage,capacity,rescue,available,lineup,improve,cost,enough,income,output,govern,connected,objective,reachable,route,defense,simulate,battle,strategies,reinforce,nextDay} from './world.mjs'
import {animateBattle} from './units.mjs'
import {board} from './map.mjs'

const el=id=>document.getElementById(id)
const hud=el('hud'),panel=el('panel'),veil=el('veil'),fight=el('fight')
const key='shanhe-yi-v1'
let game=start(),sound=true,fast=false,canSave=true
try{
  const old=JSON.parse(localStorage.getItem(key))
  if(old?.game?.v===1)({game,sound,fast}=old)
}catch{canSave=false}
function save(){
  try{ localStorage.setItem(key,JSON.stringify({game,sound,fast})) }
  catch{canSave=false}
}
let audio
function tone(freq=400,seconds=.08,volume=.055,kind='sine'){
  if(!sound||!window.AudioContext)return
  try{
    audio??=new AudioContext()
    const osc=audio.createOscillator(),v=audio.createGain()
    osc.type=kind
    osc.frequency.setValueAtTime(freq,audio.currentTime)
    osc.frequency.exponentialRampToValueAtTime(freq*.64,audio.currentTime+seconds)
    v.gain.setValueAtTime(volume,audio.currentTime)
    v.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+seconds)
    osc.connect(v);v.connect(audio.destination)
    osc.start();osc.stop(audio.currentTime+seconds)
  }catch{}
}
const svgs={
  close:'M6 6l12 12M18 6L6 18',
  right:'M8 4l8 8-8 8',plus:'M4 12h16M12 4v16',minus:'M4 12h16',
  home:'M4 10v10h16V10M1 11L12 2l11 9M9 20v-7h6v7',
  focus:'M2 12h5m10 0h5M12 2v5m0 10v5 M12 4a8 8 0 1 0 .1 0M12 11a1 1 0 1 0 .1 0',
  menu:'M3 5h18M3 12h18M3 19h18',
  help:'M8 8a4 4 0 1 1 6 3.5c-2 1-2 2-2 3.5M12 19v.2',
  sun:'M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M12 6a6 6 0 1 0 .01 0',
  compass:'M12 2a10 10 0 1 0 .01 0 M16.8 6.8l-3 7-6.8 3 3-7zM10 10l4 4'
}
const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${svgs[name]}"/></svg>`
const img=(cl,i,n=3,attr='')=>`<span class="${cl}" style="background-position:${i%n*100/(n-1)}% ${Math.floor(i/n)*50}%" ${attr}></span>`
const art=i=>img('art',i)
const face=i=>img('face',i,4,`role="img" aria-label="${heroes[i][0]}"`)
const site=i=>i===9?art(4):img('site',i)
const num=n=>n.toLocaleString('en-US')
const btn=(act,txt,cl='',attr='')=>`<button class="${cl}" data-act="${act}" ${attr}>${txt}</button>`
const round=(act,icon,title,cl='')=>btn(act,svg(icon),'round '+cl,`title="${title}" aria-label="${title}"`)
const action=(act,txt,main=false)=>btn(act,txt,'btn'+(main?' primary':''))
const pay=(a,prefix='',compare=false)=>`<span class="pay">${a.map((n,i)=>n?`<i title="${goods[i]}" class="${compare&&game.goods[i]<n?'bad':''}">${art(4+i)}${prefix}${num(n)}</i>`:'').join('')}</span>`
const note=txt=>`<div class="notice"><div>${txt}</div></div>`
const stat=(text,n)=>`<div><small>${text}</small><b>${n}</b></div>`
const actions=(...buttons)=>`<div class="actions">${buttons.join('')}</div>`
const armyText=()=>`${num(game.army)} / ${num(capacity(game))}`
const armInfo=()=>`<div class="between"><b>${heroes[game.lineup[0]][0]}军 · ${armyText()}</b>${btn('fill','一键补兵','recommend')}</div>`
const incomeText=()=>`<div class="stats">${pay(game.goods)}</div>`
let messageTimer
function toast(msg){
  el('toast').textContent=msg
  el('toast').className='show'
  clearTimeout(messageTimer)
  messageTimer=setTimeout(()=>el('toast').className='',2200)
}
let page='',chosen=null,plan=1,busy=false,unread=false,member=0
let view
function display(){
  const s=game
  const [task,id]=objective(s),daily=income(s),alarm=s.raid?.id===id
  hud.innerHTML=`<header>
    ${btn('profile',face(0)+`<div><b>刘备</b><small>领地 ${s.owned.length}</small></div>`,'lord')}
    ${btn('economy',s.goods.map((n,i)=>`<span class="res" title="${goods[i]}">${art(4+i)}<span><b>${num(n)}</b><small>+${daily[i]}/日</small></span></span>`).join(''),'stocks','aria-label="资源与产量"')}
    <div class="tools">${btn('day',svg('sun')+`第 ${s.day} / ${s.limit} 日`,'daymark')}
    ${round('help','help','玩法说明')}${round('menu','menu','设置')}</div>
  </header>
  ${btn('locate:'+id,`<div><small>${alarm?'曹军来袭 · 今夜':'荆襄烽火 · 主线'}</small><b>${task}</b></div>${svg('right')}`,'task'+(alarm?' alarm':''))}
  <div class="forces">
    ${btn('army',face(s.lineup[0])+`<div><small>${heroes[s.lineup[0]][0]}军 · ${arms[s.type]}</small><b>${num(s.army)} <small>/ ${num(capacity(s))}</small></b></div>`)}
    ${round('fill','plus','一键补兵',s.army===capacity(s)?'full':'')}
  </div>
  <div class="side">${round('in','plus','放大','zoom')}${round('out','minus','缩小','zoom')}${round('overview','compass','全境舆图')}${round('home','focus','返回主城')}</div>
  <nav><div class="navs">${['主城','武将','部队','战报'].map((n,i)=>btn(['city','heroes','army','reports'][i],art(i)+n,i===3&&unread?'unread':'')).join('')}</div>
  <div class="order"><div class="pips"><span>军令</span>${[1,2].map(n=>`<i class="${s.orders>=n?'on':''}"></i>`).join('')}</div>
  ${btn('day',art(7)+(s.day===s.limit?'终局':'下一日'),'turn'+(!s.orders?' ready':''))}</div></nav>`
}
function show(name,title,body,extra='',plain=false){
  const scroll=page===name?panel.scrollTop:0
  page=name
  view.pause(!plain)
  veil.className='show'+(plain?' clear':'')
  panel.className='show'+(plain?'':' middle')
  panel.innerHTML=`<div class="brow"><h2>${title}</h2><small>${extra}</small>${round('close','close','关闭')}</div>${body}`
  panel.scrollTop=scroll
}
function close(){
  page='';chosen=null;veil.className=panel.className=''
  view.pause(false)
  view.select(null)
}
function chooseArms(foe){
  return `<div class="choice">${arms.map((n,i)=>btn('type:'+i,n+(foe?['<small class="bad">不利</small>','','<small>克制</small>'][advantage(i,foe.type)+1]:''),i===game.type?'on':'')).join('')}</div>`
}
function tileInfo(t){
  const s=game, mine=s.owned.includes(t.id), supply=connected(s)
  return `<div class="info">${site(t.kind)}<div><b>${mine?(supply.has(t.id)?'我军领地':'补给中断'):s.foes.includes(t.id)?'曹军据点':'在野'} · ${kinds[t.kind]} ${t.lv} 级</b>
    ${t.id===CAPITAL?'<small>攻下宛城，赢得战役</small>':pay(output(t),'+')+' <small style="display:inline">/ 日</small>'}</div>${t.id!==CAPITAL?btn('locate:4','宛城方位','recommend'):''}</div>`
}
function inspect(id,reset=true){
  if(id==null){toast('此处山河险阻，请点选有边界的地块');return}
  if(id===HOME){city();return}
  const s=game,t=grid[id],mine=s.owned.includes(id),supply=connected(s)
  chosen=id
  if(reset){plan=1;view.select(id);view.focus(id,true)}
  const raid=s.raid?.id===id?s.raid:null
  const fort=s.forts.includes(id)
  let body=tileInfo(t)
  const open=reachable(s,id)
  if(!mine||raid){
    const foe=raid||defense(s,t)
    body+=`<div class="row">${face(foe.hero)}<div><b>${raid?'今夜来袭 · ':''}${heroes[foe.hero][0]} <span class="bad">${arms[foe.type]} ${num(foe.count)}</span></b>
      <small>${heroes[foe.hero][2]||'地方守军，无特殊战法'}</small></div>${open||raid?btn('adopt','军师建议','btn compact'):''}</div>`
    if(id===CAPITAL){
      const bases=[34,47].filter(x=>!supply.has(x))
      body+=note(bases.length?bases.map(x=>btn('locate:'+x,grid[x].name,'recommend')).join('、')+' 各增援 '+num(Math.round(2300*(s.hard?1.19:1)))+' 兵，夺城可断援。':'两路援军已断，正是破城之机。')
    }
    if(open||raid&&!fort) {
      const preview=simulate(s,t,raid?1:plan,raid)
      body+=armInfo()+chooseArms(foe)+`<div class="fine">地利 · ${arms[terrain(t)]}在此增伤 20%</div>`
      if(open)body+=`<div class="choice">${strategies.map(([n],i)=>btn('plan:'+i,n,plan===i?'on':'')).join('')}</div><div class="fine">${strategies[plan][1]}</div>`
      body+=`<div class="between prediction"><span>${raid?'今夜固守':'战前推演'} · ${preview.win?'<em>可胜</em>':'<span class="bad">不利</span>'}</span>
        <small>预计损兵 ${num(s.army-preview.remain)}${preview.left?' · 敌余 '+num(preview.left):''}</small></div>`
    }
    if(open){
      body+=actions(action('army','调整部队'),s.orders?action('march','出征 · 1 军令',true):action('day','军令已尽 · 下一日',true))
    }else if(!raid){
      const next=route(s,id).find(n=>!supply.has(n))
      body+=note('先攻取相邻的地块，打通从新野出发的补给线。')
      body+=actions(action('overview','查看全境'),action('locate:'+next,'前往'+grid[next].name,true))
    }
  }
  if(mine){
    if(!supply.has(id)){
      const next=route(s,id).find(n=>!supply.has(n))
      body+=note('未与新野相连，重新接通补给后恢复产出。')+actions(action('locate:'+next,'打通补给',true))
    }else{
      body+=note(fort?'已筑垒，可挡住一次夜袭。':raid?'天黑后自动固守。可花 1 军令、木石各 200 筑垒，抵御一次夜袭。':'屯田可立即获得该地三日产出。筑垒消耗木石各 200，可抵御一次夜袭。')
      body+=s.orders?actions(action('farm','屯田 · 1 令'),fort?'':action('fort','筑垒 · 1 令',true)):actions(action('day','军令已尽 · 下一日',true))
      if(raid)body+=`<div class="between">${btn('day','查看今夜军情 ›','recommend')}${s.orders?btn('locate:'+objective({...s,raid:null})[1],'继续拓地 ›','recommend'):''}</div>`
    }
  }
  show('tile',t.name,body,`军令 ${s.orders}/2`,true)
}
function advice(){
  const s=game,t=grid[chosen],raid=s.raid?.id===chosen?s.raid:null,foe=raid||defense(s,t)
  const type=counter(foe.type)
  const plans=(raid?[1]:[0,1,2]).map(p=>simulate({...s,type},t,p,raid))
  plans.sort((a,b)=>Number(b.win)-Number(a.win)||(a.win?b.remain-a.remain:a.left-b.left))
  const best=plans[0]
  show('advice','军师献策',`<div class="info">${face(4)}<div><b>诸葛亮</b><small>知彼知己，百战不殆。</small></div></div>`+
    note(`敌军以${arms[foe.type]}为主，换用<strong>${arms[type]}</strong>可克之。${['趁敌阵脚未稳，强攻抢占先机。','固守能缓解前两轮的战损，保留兵力反击。','以火计抢攻，削弱敌军后续反击。'][best.plan]}`)+
    `<p class="fine">${best.win?'按当前兵力，预计战后可留 '+num(best.remain)+' 人。':'此战仍较危险。可回主城升兵营、补兵或先攻其他据点。'}</p>`+
    actions(action('backtile','再议'),action('adviceok:'+(type*3+best.plan),'一键采纳',true)))
}
function city(){
  const s=game,values=[num(capacity(s)),num(400+s.city[1]*220),9*(s.city[2]-1)+'%',rescue(s)+'%']
  const rows=buildings.map(([name,desc],i)=>{
    const lv=s.city[i],bill=cost(s,i)
    return `<div class="row">${site([6,3,5,7][i])}<div><b>${name} <strong>${lv} 级</strong></b><small>${desc} · ${values[i]}</small>
    ${lv<5?pay(bill,'',true):''}</div>${lv<5?btn('upgrade:'+i,'升级','btn compact'+(enough(s,bill)?' primary':'')):'已满级'}</div>`
  }).join('')
  show('city','新野城',incomeText()+rows+actions(action('economy','资源收支'),action('fill','一键补兵',true)),`兵力 ${armyText()}`)
}
function economy(){
  const s=game,daily=income(s)
  show('economy','府库收支',goods.map((name,i)=>`<div class="row">${art(i+4)}<div><b>${name} · ${num(s.goods[i])}</b><small>${i?'用于建设主城、筑垒':'每 1 粮草可补 1 兵'}</small></div><em>+${num(daily[i])}/日</em></div>`).join('')+
    note(`补给连通 ${connected(s).size} / ${s.owned.length} 块。每日结算一次，点选已占领地，花费军令屯田可提前获得三倍日产。`)+
    actions(action('overview','查看领地'),action('city','建设主城',true)))
}
function roster(i=member){
  const s=game
  member=i
  const unlocked=available(s),hero=heroes[i],pos=s.lineup.indexOf(i)
  const cards=heroes.slice(0,7).map(([name,skill,desc,need],n)=>{
    const idx=s.lineup.indexOf(n)
    const status=idx!==-1?['主将','副将','副将'][idx]:unlocked.includes(n)?'待命':need+' 地'
    return btn('member:'+n,`${face(n)}<i>${status}</i><span>${name}<small>Lv.${level(s.xp[n])}</small></span>`,'general'+(i===n?' on':'')+(unlocked.includes(n)?'':' off'))
  }).join('')
  const join=!unlocked.includes(i)?note(`累计占领 ${hero[3]} 块不同土地后自动来投，尚需 ${hero[3]-s.seen.length} 块。`):pos===-1?
    `<small>选择要替换的武将</small><div class="choice">${s.lineup.map((n,k)=>btn('replace:'+k,heroes[n][0])).join('')}</div>`:
    note(`已任${pos===0?'主将':'副将'}。选择待命武将可替换上阵，三人战法均生效。`)
  show('heroes','武将录',`<div class="roster">${cards}<div class="recruit">${art(8)}<span>累计拓地 <strong>${s.seen.length}</strong> 块<small>${unlocked.length===7?'群英已聚':'开疆拓土，名将来投'}</small></span></div></div><b>${hero[0]} · <strong>${hero[1]}</strong></b>
  <p class="fine">${hero[2]}　历练 ${level(s.xp[i])===10?'已满':s.xp[i]%3+'/3'}</p>${join}`+actions(action('army','查看部队',true)),`已招募 ${unlocked.length} / 7`)
}
function army(){
  const s=game
  const list=s.lineup.map((n,i)=>`<div class="row">${face(n)}<div><b>${heroes[n][0]} <strong>Lv.${level(s.xp[n])}</strong> <small style="display:inline">${i?'副将':'主将'}</small></b><small>${heroes[n][1]} · ${heroes[n][2]}</small></div>${btn('member:'+n,'换将','btn compact')}</div>`).join('')
  show('army','部队编成',armInfo()+list+`<h3>出征兵种</h3>${chooseArms()}<p class="fine">枪克骑，骑克弓，弓克枪。克制时增伤 32%，并减少受到的伤害。</p>`+
    actions(action('city','升级兵营'),action(chosen!=null?'backtile':'close',chosen!=null?'返回地块':'确认编成',true)),`粮草 ${num(s.goods[0])}`)
}
function reports(){
  unread=false;display()
  const list=game.log.map((r,i)=>btn('report:'+i,`<span class="seal ${r.win?'':'loss'}">${r.win?'胜':'败'}</span><div><b>第 ${r.day} 日 · ${grid[r.id].name}${r.raid?'防守':'之战'}</b><small>${heroes[r.foe.hero][0]} · 歼敌 ${num(r.foe.count-r.left)} · 损兵 ${num(r.army-r.remain)}</small></div>${svg('right')}`,'ticket')).join('')
  show('reports','战报',list||note('尚未交锋。点选新野西北的良田，打响第一战。')+actions(action('locate:44','前往良田',true)),`${game.battles} 战 ${game.wins} 胜`)
}
function profile(){
  const s=game
  show('profile','玄德公',`<div class="info">${face(0)}<div><b>刘备 · 新野</b><small>${s.hard?'孤军深入':'初定荆襄'} · 第 ${s.day} 日</small></div></div>
   <div class="stats">${stat('累计拓地',s.seen.length)}${stat('武将',available(s).length)}${stat('交战',s.battles)}${stat('取胜',s.wins)}</div>`+
   note(`曹操据守宛城。限 ${s.limit} 日内破城，解荆襄之围。占据棘阳、湖阳可断其援。`)+actions(action('heroes','查看武将'),action('locate:4','查看宛城',true)))
}
function menu(){
  show('menu','山河弈',`<div class="row">${art(7)}<div><b>战鼓音效</b></div>${btn('sound',sound?'已开启':'已关闭','btn compact')}</div>
    <div class="row">${art(2)}<div><b>快速结算</b><small>跳过行军与战斗演示</small></div>${btn('fast',fast?'已开启':'已关闭','btn compact')}</div>`+
    note(canSave?'每次操作后自动保存在本机当前浏览器。':'此浏览器禁止本地存储，关闭页面会失去进度。')+
    actions(action('help','玩法说明'),action('restart','重开战役')),game.hard?'孤军深入':'初定荆襄')
}
function restart(){
  show('restart','重开战役',note('选择难度后会覆盖当前进度。')+
    `<p class="help">初定荆襄有 18 日，适合熟悉军务。孤军深入只有 13 日，敌军兵力更强，每夜还会从前哨向外扩张一格。</p>`+
    actions(action('new:0','初定荆襄'),action('new:1','孤军深入',true)))
}
function help(){
  show('help','荆襄烽火',`<div class="help">
    <h3>一 · 立足新野</h3>拖动沙盘，双指或滚轮缩放。点左上角军令可定位目标。先占良田、林场与采石场，升兵营，再点部队旁的加号补兵。
    <h3>二 · 进军宛城</h3>每天有两道军令。沿相邻地块扩张，从白河渡或博望关北上。在第 ${game.limit} 日结束前占领宛城即获胜。棘阳和湖阳能为宛城增兵，夺下它们可断援。
    <h3>三 · 排兵布阵</h3>枪克骑，骑克弓，弓克枪。战斗限六轮，未歼灭守军就撤回。残敌次日恢复满编的一成。拓地自动招募武将，历练每升一级全军增伤 1.8%。
    <h3>四 · 守住补给</h3>每三日曹军夜袭。筑垒可免战一次，否则全军自动固守。孤立地块停产，重新连通即可恢复。</div>`+actions(action('overview','全境舆图'),action('locate:'+objective(game)[1],'前往目标',true)))
}
function overview(){
  const supply=connected(game),target=objective(game)[1]
  const dots=map.map(t=>btn('locate:'+t.id,`${[0,1,2,8].includes(t.kind)?t.name:t.kind===9?'·':kinds[t.kind][0]}`,
    'dot '+(game.owned.includes(t.id)?supply.has(t.id)?'mine':'cut':game.foes.includes(t.id)?'hostile':'')+(target===t.id?' next':''),
    `style="left:${t.x/15.36}%;top:${t.y/10.24}%" title="${t.name} ${t.lv}级"`)).join('')
  show('overview','南阳舆图',`<div class="overview">${dots}</div><div class="stats"><em>我军 ${game.owned.length}</em><span class="bad">曹军 ${game.foes.length}</span><strong>金圈为目标</strong></div>`+
  `<p class="fine">点选任一地块查看详情。白河横贯东西，北上需经两处渡口之一。</p>`+
  actions(action('locate:13','白河渡'),action('locate:15','博望关'),action('locate:4','宛城',true)))
}
function day(){
  const s=game
  let body=s.orders?note('今日还剩 '+s.orders+' 道军令，未用的军令不会带到明日。'):''
  if(s.raid){
    const r=s.raid,fort=s.forts.includes(r.id),t=grid[r.id]
    const forecast=simulate(s,t,1,r)
    body+=`<div class="row">${face(r.hero)}<div><b class="bad">张辽夜袭${t.name}</b><small>${arms[r.type]} · ${num(r.count)} 人</small></div>${btn('locate:'+r.id,'查看','btn compact')}</div>`+
      note(fort?'城垒将抵挡今晚的进攻。':forecast.win?'预计能守住据点，损兵约 '+num(s.army-forecast.remain)+' 人。':'按当前兵力和兵种，预计将失守。可补兵、调整兵种或筑垒御敌。')
  }
  if(s.day===s.limit)body+=note('今日是最后期限。此时结束，宛城未破，战役将判负。')
  else body+=`<h3>明日预计收成</h3><div class="stats">${pay(income(s),'+')}</div><small>次日军令恢复至 2 道。${s.raid?'实际收入依夜袭后的领地结算。':''}</small>`
  if(s.hard&&s.day<s.limit)body+=note('曹军将在今夜抢占一处边境空地，派兵驻守。')
  show('day','第 '+s.day+' 日暮',body+actions(action('close','继续调度'),action('advance',s.day===s.limit?'结束战役':'鸣金收兵',true)),`余 ${s.orders} 令`)
}
function ending(){
  const s=game,win=s.end==='victory'
  show('ending',win?'一统南阳':'北伐未竟',`<div class="ending">${site(win?0:2)}<h3>${win?'宛城告捷，荆襄之围已解':'援军已至，退守新野'}</h3>
  <small>${s.hard?'孤军深入':'初定荆襄'} · 第 ${s.day} 日</small></div>
  <div class="stats">${stat('战斗',s.battles)}${stat('取胜',s.wins)}${stat('领地',s.owned.length)}${stat('麾下',available(s).length)}</div>`+
  actions(action('reports','回顾战报'),action('restart','再战一局',true)))
}
let timer,again=false,active=null
function play(r,replay=false){
  again=replay;active=r;busy=true
  el('toast').className=''
  const name=grid[r.id].name
  const forces=(left)=>{
    const i=left?r.team[0]:r.foe.hero, count=left?r.army:r.foe.count
    return `<div class="flank ${left?'friend':'enemy'}">${face(i)}<div><b>${heroes[i][0]}</b> · ${arms[left?r.type:r.foe.type]}<div class="bar"><i id="${left?'ab':'bb'}"></i></div><strong id="${left?'ac':'bc'}">${num(count)}</strong></div></div>`
  }
  view.pause(true)
  fight.className='show'
  fight.innerHTML=`<div class="war"><canvas id="fighters"></canvas><div class="battlehead">${forces(true)}<span>战</span>${forces(false)}</div>
    <div class="clash"><small>第 ${r.day} 日 · ${name}${r.raid?'守卫战':'之战'}</small><h2 id="volley">${strategies[r.plan][0]}出阵</h2><div id="fx"></div></div>
    <div class="combattext" id="reportlines"></div><div class="between"><small>我军 ${r.team.map(i=>heroes[i][0]).join(' · ')}</small>${action('skip','跳过')}</div></div>`
  if(!replay&&fast){finish();return}
  const updateLines=animateBattle(el('fighters'),r)
  let round=0
  function strike(){
    if(round===r.rounds.length){finish();return}
    const q=r.rounds[round++]
    updateLines(round)
    el('ab').style.width=q.a/r.army*100+'%'
    el('bb').style.width=q.b/r.foe.count*100+'%'
    el('ac').textContent=num(q.a);el('bc').textContent=num(q.b)
    el('volley').textContent=q.act
    el('fx').innerHTML=`<div class="impact"></div><b>−${q.loss}</b><b>−${q.cut}</b>`
    el('reportlines').insertAdjacentHTML('afterbegin',`<div class="between"><small>第 ${round} 轮</small><em>杀敌 ${q.cut}</em><span class="bad">${q.rival} −${q.loss}</span></div>`)
    tone(112,.42,.26,'triangle')
    timer=setTimeout(strike,930)
  }
  timer=setTimeout(strike,690)
}
function finish(){
  clearTimeout(timer)
  const r=active
  if(!r)return
  active=null
  const news=r.join>=0&&!again?note('新将来投 · '+heroes[r.join][0]+' 已加入，可在武将录中上阵。'):''
  const word=r.win?r.raid?'守城成功':'成功占领':r.raid?'据点失守':'暂且撤军'
  const lines=r.rounds.map((q,i)=>`<div class="between"><small>${i+1} 轮</small><span>${q.act}</span><em>−${q.cut}</em><span class="bad">−${q.loss}</span></div>`).join('')
  fight.innerHTML=`<div class="war results"><small>第 ${r.day} 日 · ${heroes[r.team[0]][0]} 对阵 ${heroes[r.foe.hero][0]}</small><h1>${r.win?'大捷':'战败'}</h1>
    <b>${grid[r.id].name} · ${word}</b>
    <div class="stats">${stat('歼敌',num(r.foe.count-r.left))}${stat('折损',num(r.army-r.remain))}${stat('救治',num(r.healed))}${stat('余兵',num(r.remain))}</div>
    ${r.loot?pay(r.loot,'+'):'<small>残敌 '+num(r.left)+' 人</small>'}${news}
    <details><summary>战斗明细 · ${strategies[r.plan][0]} · ${r.rounds.length} 轮</summary>
      <div class="between"><small>回合</small><small>战法</small><small>敌损</small><small>我损</small></div>${lines}</details>
    ${actions(action('again','回放'),action('done',again?'返回战报':game.end?'查看结局':'返回沙盘',true))}</div>`
  fight.latest=r
  tone(r.win?730:178,.7,.11)
}
async function march(){
  if(!game.army){toast('兵力不足，先一键补兵');return}
  const id=chosen,path=route(game,id)
  if(!reachable(game,id)||!game.orders)return
  busy=true
  close()
  hud.className='off'
  view.focus(id)
  if(!fast)await view.march(path)
  const result=battle(game,id,plan)
  unread=true;save();display()
  hud.className=''
  play(result)
}
function redraw(){
  save();display()
  if(page==='tile')inspect(chosen,false)
  else if(page==='army')army()
  else if(page==='city')city()
  else if(page==='menu')menu()
}
function done(){
  view.pause(false)
  fight.className='';fight.innerHTML='';busy=false
  if(again){reports();return}
  if(game.end){ending();return}
  if(game.raid)toast('张辽今夜来袭，注意防守'+grid[game.raid.id].name)
  else if(!game.orders)toast('今日军令已尽，点右下角结算本日')
}
function dispatch(raw){
  const [a,arg]=raw.split(':'),i=Number(arg)
  if(busy&&!['done','again','skip'].includes(a))return
  tone(530)
  if(game.end&&!['report','reports','again','done','skip','restart','new'].includes(a)){
    if(page==='reports'||page==='restart'||page==='ending'){close();return}
    ending();return
  }
  switch(a){
    case 'close': close();break
    case 'home':close();view.home();break
    case 'in':view.zoom(1.22);break
    case 'out':view.zoom(.82);break
    case 'locate':inspect(i);break
    case 'city':city();break
    case 'economy':economy();break
    case 'army':army();break
    case 'profile':profile();break
    case 'heroes':roster(game.lineup[0]);break
    case 'reports':reports();break
    case 'menu':menu();break
    case 'overview':overview();break
    case 'help':help();break
    case 'day':day();break
    case 'adopt':advice();break
    case 'adviceok':game.type=Math.floor(i/3);plan=i%3;save();display();inspect(chosen,false);break
    case 'member':roster(i);break
    case 'replace':{
      const ids=[...game.lineup];ids[i]=member
      if(lineup(game,ids)){save();display();army();toast(heroes[member][0]+' 已上阵')}
      break
    }
    case 'backtile':inspect(chosen,false);break
    case 'type':game.type=i;redraw();break
    case 'plan':plan=i;inspect(chosen,false);break
    case 'fill':{
      const n=reinforce(game)
      toast(n?'已补充 '+num(n)+' 兵，消耗等量粮草':game.army===capacity(game)?'兵力已满':'粮草不足，可在良田屯田或进入下一日')
      redraw();break
    }
    case 'upgrade':
      if(improve(game,i)){redraw();toast(buildings[i][0]+' 升至 '+game.city[i]+' 级')}
      else toast('木材或石料不足，可占地、屯田或等待次日')
      break
    case 'farm':case 'fort':
      if(govern(game,chosen,a==='fort')){
        close();save();display();toast(a==='fort'?'已筑垒，可抵挡一次夜袭':'屯田完成，已获得该地三日产出')
      }else toast('军令、木材或石料不足')
      break
    case 'march':march();break
    case 'advance':{
      const news=nextDay(game)
      close();save();display()
      if(news.battle){unread=true;display();play(news.battle)}
      else if(game.end)ending()
      else if(game.raid)toast('曹军将于今夜进攻'+grid[game.raid.id].name+'，可提前筑垒')
      else toast((news.blocked?'城垒挡住了夜袭。':'')+'第 '+game.day+' 日，粮草、木石已入库'+(news.invaded?'。曹军夺取'+grid[news.invaded].name:'' ))
      break
    }
    case 'report':close();play(game.log[i],true);break
    case 'again':play(fight.latest,again);break
    case 'skip':finish();break
    case 'done':done();break
    case 'fast':fast=!fast;redraw();break
    case 'sound':sound=!sound;redraw();break
    case 'restart':restart();break
    case 'new':game=start(!!i);unread=false;member=0;view.home();close();save();display();break
  }
}
async function boot(){
  const images={}
  await Promise.all(Object.entries({towns:'assets/towns.webp',heroes:'assets/heroes.webp',valley:'assets/valley.webp',items:'assets/items.webp',battle:'assets/battle.webp'}).map(async([key,url])=>{
    const im=new Image();im.src=url;await im.decode();images[key]=im
  }))
  view=board(el('map'),images,()=>game,id=>{
    if(busy)return
    if(game.end){ending();return}
    tone(415)
    inspect(id)
  })
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-act]')
    if(b)dispatch(b.dataset.act)
    else if(e.target===veil)dispatch('close')
  })
  addEventListener('keydown',e=>{if(e.key==='Escape'&&page)dispatch('close')})
  display();save()
  el('loading').remove()
  if(game.end)ending()
  if(!canSave)toast('当前浏览器不允许保存，请保持页面打开')
}
boot().catch(err=>{el('loading').textContent='地图加载失败，请打开完整离线版或刷新页面';console.error(err)})
