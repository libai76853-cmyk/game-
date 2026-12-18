// 山河弈 · 南阳沙盘。十位为行，个位为列，奇数行向右偏半格。
export const HOME = 54, CAPITAL = 4
export const arms = ['枪兵','骑兵','弓兵']
export const goods = ['粮草','木材','石料']
export const heroes = [
  ['刘备','仁德','全军减伤 15%',0],
  ['关羽','威震','第二轮伤害 +55%',0],
  ['赵云','龙胆','骑兵增伤 24%，其他增伤 8%',0],
  ['孙尚香','弓腰姬','弓兵增伤 30%',3],
  ['诸葛亮','八阵','全军减伤 22%',10],
  ['张飞','燕人咆哮','前两轮枪兵增伤 40%',5],
  ['黄忠','破城','攻打城池和渡口增伤 36%',7],
  ['曹操','坚壁','首轮减伤 35%'],
  ['夏侯惇','拔矢','第二轮伤害 +30%'],
  ['郭嘉','奇谋','首轮伤害 +30%'],
  ['张辽','突袭','前两轮伤害 +15%'],
  ['黄巾余部','散勇','']
]
export const buildings = [
  ['兵营','提高带兵上限', [0,440,380]],
  ['农庄','增加每日粮草', [0,200,150]],
  ['工坊','提高全军伤害', [0,360,400]],
  ['医馆','战后救治伤兵', [0,270,220]]
]
export const kinds = ['都城','主城','城池','良田','林场','采石场','营寨','哨塔','渡口','野地']
export const grid = {}, map = []
const sites = {
  2:[6,4], 3:[5,4], 4:[0,6,'宛城',7,1], 5:[3,4], 6:[7,4],
  10:[4,3],11:[2,4,'穰县',9],13:[8,4,'白河渡',10,0],15:[8,4,'博望关',8,2],
  22:[3,3],24:[7,3,'烽燧',9,2],26:[4,3],
  30:[7,2],32:[4,2],34:[2,3,'棘阳',8,1],36:[5,2],38:[6,3],
  41:[5,3],44:[3,1,'良田',11,1],47:[2,3,'湖阳',10],49:[4,3],
  51:[6,2],53:[5,1,'采石场',11,0],54:[1,1,'新野',0],55:[4,1,'林场',11,2],57:[3,2],
  62:[3,2],65:[6,1,'营寨',11,0],68:[7,3],
  71:[4,2],73:[7,2],75:[3,2],77:[5,2],
  82:[6,3],84:[5,2],86:[4,3]
}
const playable = ['23456','012345','123456','012345678','123456789','012345678','12345678','1234567','23456']
playable.forEach((cols,r) => [...cols].forEach(ch => {
  const c = +ch, id = r*10+c
  const [kind,lv,name=kinds[kind],hero=kind===9||lv<3?11:10,type=(r*2+c)%3] = sites[id] || [9,r<3?2:1]
  const tile = {id,kind,lv,name,hero,type,x:108+c*144+r%2*72,y:99+r*102,
    fortified:[0,2,8].includes(kind), resource:kind>=3&&kind<=5}
  grid[id]=tile
  map.push(tile)
}))
for(const t of map){
  t.near = map.filter(b=>{
    if(Math.abs(b.y-t.y)+Math.abs(b.x-t.x)>174 || b===t) return false
    // Two narrow crossings. North and south communicate only through either port.
    if((b.id<20)!==(t.id<20)) return (b.id<20?b:t).kind===8
    return true
  }).map(b=>b.id)
}
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const advantage=(mine,theirs)=>mine===theirs?0:(mine+1)%3===theirs?1:-1
export const counter=type=>(type+2)%3
export function start(hard=false) {
  return {v:1, hard, day:1, limit:hard?13:18, orders:2, army:2000, type:0, lineup:[0,1,2],
    goods:[2300,600,500], city:[1,1,1,1], xp:[0,0,0,0,0,0,0],
    owned:[HOME], seen:[HOME], forts:[], hurt:{}, foes:map.filter(t=>t.hero>=7&&t.hero<11).map(t=>t.id),
    log:[], battles:0, wins:0, raid:null, end:''}
}
export function connected(s) {
  const supply=new Set([HOME])
  for(const id of supply) for(const n of grid[id].near) if(s.owned.includes(n)) supply.add(n)
  return supply
}
export function route(s,id) {
  // Shortest chain from the capital, including any missing plots.
  const from={[HOME]:null}, queue=[HOME], supply=connected(s)
  for(const k of queue) {
    if(k===id) break
    for(const n of grid[k].near) if(!(n in from) && supply.has(n)) {from[n]=k; queue.push(n)}
  }
  if(!supply.has(id)){
    const any=[...queue]
    for(const k of any) {
      if(k===id) break
      for(const n of grid[k].near) if(!(n in from)) {from[n]=k; any.push(n)}
    }
  }
  const path=[]
  for(let k=id;k!=null;k=from[k]) path.unshift(k)
  return path
}
export function reachable(s,id){
  const supply=connected(s)
  return !s.owned.includes(id)&&grid[id].near.some(n=>supply.has(n))
}
export const capacity=s=>1300+s.city[0]*700
export const level=xp=>Math.min(10,Math.floor(xp/3)+1)
export const rescue=s=>15+s.city[3]*7
export const available=s=>heroes.slice(0,7).map((h,i)=>i).filter(i=>heroes[i][3]<=s.seen.length)
export const cost=(s,i)=>buildings[i][2].map(n=>Math.round(n*(1+(s.city[i]-1)*.65)))
export const enough=(s,bill)=>s.goods.every((n,i)=>n>=bill[i])
export function output(t){
  const a=[0,0,0]
  if(t.resource) a[t.kind-3]=(t.kind===3?240:115)*t.lv
  if(t.kind===9) a[0]=55
  if(t.kind===2) return [260,90,90]
  if(t.kind===6) a[0]=170*t.lv
  if(t.kind===7||t.kind===8) return [0,60*t.lv,60*t.lv]
  return a
}
export function income(s){
  const a=[400+220*s.city[1],140,140]
  for(const id of connected(s)) output(grid[id]).forEach((v,i)=>a[i]+=v)
  return a
}
export function improve(s,i) {
  const bill=cost(s,i)
  if(s.end||s.city[i]>=5||!enough(s,bill))return false
  s.city[i]++
  s.goods=s.goods.map((n,j)=>n-bill[j])
  return true
}
export function reinforce(s){
  if(s.end)return 0
  const n=Math.min(s.goods[0],capacity(s)-s.army)
  s.goods[0]-=n
  s.army+=n
  return n
}
export function lineup(s,ids){
  if(s.end||ids.length!==3||new Set(ids).size!==3||ids.some(i=>!available(s).includes(i))) return false
  s.lineup=ids.slice()
  return true
}
export function govern(s,id,fort){
  if(s.end || !s.orders || !connected(s).has(id)||id===HOME)return false
  if(fort){
    if(s.forts.includes(id)||s.goods[1]<200||s.goods[2]<200)return false
    s.forts.push(id)
    s.goods[1]-=200
    s.goods[2]-=200
  }else{
    s.goods=s.goods.map((n,i)=>n+output(grid[id])[i]*3)
  }
  s.orders--
  return true
}
export function garrison(s,t) {
  const base= t.kind===0?7100+[34,47].filter(id=>!connected(s).has(id)).length*2300 : t.kind===2? (t.lv===4?3500:2700) : t.kind===8?4700 :
    t.kind===9?300*t.lv:t.lv*780+(t.kind===6?220:0)
  return Math.round((base+(s.foes.includes(t.id)&&t.hero===11?(s.hard?1100:450):0))*(s.hard?1.19:1))
}
export function defense(s,t){
  return {count:Math.max(1,garrison(s,t)-(s.hurt[t.id]||0)), type:t.type,
    hero:s.foes.includes(t.id)&&t.hero===11?10:t.hero}
}
export const strategies=[['强攻','前两轮增伤 30%，承伤 +20%'],['固守','减伤 22%，第三轮起增伤 20%'],['火计','首轮奇袭，林场、营寨及城关效果翻倍']]
// The mobile force can adapt its formation to the plot it is fighting on.
export const terrain=t=>[0,0,0,1,0,2,1,2,2,1][t.kind]
export const fireBonus=t=>t.fortified||[4,6].includes(t.kind)
// Simultaneous volleys. Every number displayed by the scout comes from this simulation.
export function simulate(s,t,plan=0,raid=null){
  const foe=raid||defense(s,t), troops=s.lineup
  const adv=advantage(s.type,foe.type)
  const attack=1+(s.type===terrain(t)?.20:0)+.09*(s.city[2]-1)+troops.reduce((v,i)=>v+.018*(level(s.xp[i])-1),0)
  const morale=(adv===1?1.32:adv===0?1:.76)
  const aid=troops.includes(0)?.85:1
  let a=s.army,b=foe.count
  const rounds=[]
  for(let i=1;i<=6&&a&&b;i++){
    let bonus=1, shield=aid, act=[], rival=''
    function skill(id,value){
      if(troops.includes(id)){bonus+=value;act.push(heroes[id][1])}
    }
    if(i===2)skill(1,.55)
    if(i===1)skill(2,s.type===1?.24:.08)
    if(i>1&&troops.includes(2))bonus+=s.type===1?.24:.08
    if(s.type===2)skill(3,.3)
    if(troops.includes(4))shield*=.78
    if(i<=2&&s.type===0)skill(5,.4)
    if(!raid&&t.fortified)skill(6,.36)
    if(i===1&&troops.includes(0))act.push(heroes[0][1])
    if(i===1&&troops.includes(4))act.push(heroes[4][1])
    if(plan===0){if(i<=2)bonus+=.30;shield*=1.20}
    if(plan===1){if(i>=3)bonus+=.20;shield*=.78}
    if(plan===2&&i===1){bonus+=fireBonus(t)?1.32:.66;act.unshift('火计')}
    if(foe.hero===7&&i===1){bonus*=.65;rival=heroes[7][1]}
    if(foe.hero===8&&i===2){shield*=1.3;rival=heroes[8][1]}
    if(foe.hero===9&&i===1){shield*=1.3;rival=heroes[9][1]}
    if(foe.hero===10&&i<=2){shield*=1.15;rival=heroes[10][1]}
    // Tactics cut the enemy's retaliation if the line breaks within a volley.
    const hit=Math.max(1,Math.round((a*.18+s.army*.06)*attack*bonus*morale))
    const cut=Math.min(hit,b)
    const loss=Math.min(a,Math.max(1,Math.round((b*.17+foe.count*.06)*shield/morale*(hit>=b?.48:1))))
    a-=loss;b-=cut
    rounds.push({a,b,cut,loss,act:act.join(' · ')||arms[s.type]+'齐攻',rival:rival||'反击'})
  }
  const healed=Math.floor((s.army-a)*rescue(s)/100)
  return {id:t.id,day:s.day,team:[...troops],army:s.army,type:s.type,foe,raid:!!raid,rounds,plan,win:b===0&&a>0,
    remain:a+healed,left:b,healed}
}
export function battle(s,id,plan=0,defend=false){
  if(s.end||!grid[id]||![0,1,2].includes(plan))return
  const t=grid[id]
  if(defend?s.raid?.id!==id:(!s.orders||!s.army||!reachable(s,id)))return
  const result=simulate(s,t,plan,defend?s.raid:null)
  s.battles++
  s.army=result.remain
  if(!defend)s.orders--
  if(result.win){
    s.wins++
    if(!defend) {
      s.owned.push(id)
      s.foes=s.foes.filter(x=>x!==id)
      if(!s.seen.includes(id)) {
        s.seen.push(id)
        result.loot=output(t).map((n,i)=>n+(i?50:120))
        s.goods=s.goods.map((n,i)=>n+result.loot[i])
        result.join=heroes.slice(0,7).findIndex(h=>h[3]===s.seen.length)
      }
      delete s.hurt[id]
      if(id===CAPITAL)s.end='victory'
    }
  }else if(defend) {
    s.owned=s.owned.filter(x=>x!==id)
    s.foes.push(id)
  }else {
    s.hurt[id]=Math.max(0,garrison(s,t)-Math.max(1,result.left))
  }
  s.lineup.forEach(i=>s.xp[i]+=result.win?2:1)
  s.log.unshift(result)
  s.log.length=Math.min(s.log.length,30)
  if(defend)s.raid=null
  return result
}
export function nextDay(s) {
  if(s.end)return
  const news={before:s.day}
  if(s.raid){
    const id=s.raid.id
    if(s.forts.includes(id)){
      s.forts=s.forts.filter(x=>x!==id)
      s.raid=null
      news.blocked=id
    }else news.battle=battle(s,id,1,true)
  }
  if(s.day>=s.limit){s.end='defeat';return news}
  s.day++
  s.orders=2
  news.income=income(s)
  s.goods=s.goods.map((v,i)=>v+news.income[i])
  for(const k in s.hurt) s.hurt[k]=Math.max(0,s.hurt[k]-Math.floor(.1*garrison(s,grid[k])))
  if(s.hard){
    // The invader expands one tile from an actual outpost, starting with border plots.
    const supply=connected(s)
    const score=t=>t.near.filter(id=>supply.has(id)).length*8+t.lv+(t.resource?2:0)
    const next=map.filter(t=>!s.owned.includes(t.id)&&!s.foes.includes(t.id)
      &&t.near.some(n=>s.foes.includes(n))).sort((a,b)=>score(b)-score(a)||a.id-b.id)[0]
    if(next){
      s.foes.push(next.id)
      news.invaded=next.id
    }
  }
  // Prefer rich, exposed property on our supply line over empty plots.
  if(s.day%3===0){
    const target=[...connected(s)].filter(k=>k!==HOME&&grid[k].near.some(n=>!s.owned.includes(n)))
      .sort((a,b)=>grid[b].lv-grid[a].lv||a-b)[0]
    if(target!==undefined)s.raid={id:target,hero:10,type:(s.day/3)%3,count:Math.floor((1500+s.day*250)*(s.hard?1.22:1))}
  }
  return news
}
export function objective(s){
  if(s.raid&&!s.forts.includes(s.raid.id))return ['守住'+grid[s.raid.id].name,s.raid.id]
  if(s.seen.length===1)return ['占领一块良田',44]
  if(s.seen.length<4) {
    const target=[55,53,65].find(k=>!s.owned.includes(k))
    if(target)return ['夺取'+grid[target].name,target]
  }
  const supply=connected(s)
  // Guide a new player through the relief cities. Both crossings stay open to a direct rush.
  const wings=[34,47].filter(id=>!supply.has(id))
  const destination=s.day<s.limit-3&&!supply.has(13)&&!supply.has(15)&&wings.length?wings[0]:CAPITAL
  const next=route(s,destination).find(k=>!supply.has(k))
  if(next===undefined)return ['旗开得胜',HOME]
  return [grid[next].kind===9?'向'+grid[destination].name+'进军':'攻取'+grid[next].name,next]
}
