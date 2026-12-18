import test from 'node:test'
import assert from 'node:assert/strict'
import * as w from '../src/world.mjs'

test('六十四块领地均能由新野抵达，跨河必经渡口',()=>{
  const s=w.start()
  assert.equal(w.map.length,64)
  for(const t of w.map){
    const path=w.route(s,t.id)
    assert.equal(path[0],w.HOME)
    assert.equal(path.at(-1),t.id)
    for(const id of t.near){
      assert.ok(w.grid[id].near.includes(t.id))
      if((id<20)!==(t.id<20))assert.ok([13,15].includes(Math.min(t.id,id)))
    }
  }
  assert.equal(w.battle(s,4),undefined)
  assert.equal(s.orders,2)
})
test('攻占、屯田、筑垒遵守军令与主城补给限制',()=>{
  const s=w.start()
  assert.equal(w.govern(s,44,false),false)
  const r=w.battle(s,44,1)
  assert.ok(r.win)
  const food=s.goods[0]
  assert.ok(w.govern(s,44,false))
  assert.equal(s.goods[0],food+3*w.output(w.grid[44])[0])
  assert.equal(w.battle(s,55),undefined)
  assert.equal(w.govern(s,44,true),false)
  s.owned.push(15)
  assert.equal(w.connected(s).has(15),false)
  assert.equal(w.reachable(s,4),false)
  const a=w.income(s)
  w.nextDay(s)
  assert.deepEqual(a,[860,140,140])
  assert.ok(w.govern(s,44,true))
  assert.equal(w.govern(s,44,true),false)
})
test('征兵按粮草一比一结算，建筑不能透支',()=>{
  const s=w.start()
  assert.ok(w.improve(s,0))
  assert.equal(w.reinforce(s),700)
  assert.equal(w.reinforce(s),0)
  assert.equal(w.improve(s,0),false)
  s.goods[0]=13;s.army=0
  assert.equal(w.reinforce(s),13)
  assert.equal(s.goods[0],0)
})
test('兵种克制与行军推演均对战损生效',()=>{
  for(const t of w.map.filter(t=>t.id!==w.HOME)){
    const s=w.start()
    const a=w.simulate({...s,type:w.counter(t.type)},t,1)
    const b=w.simulate({...s,type:(t.type+1)%3},t,1)
    assert.ok(a.remain>=b.remain&&a.left<=b.left)
  }
  for(let i=0;i<3;i++){
    const s=w.start(),a=w.simulate(s,w.grid[55],i)
    const r=w.battle(s,55,i)
    assert.deepEqual(r.rounds,a.rounds)
    assert.equal(r.remain,s.army)
    assert.equal(r.army-r.rounds.reduce((n,x)=>n+x.loss,0)+r.healed,s.army)
  }
})
test('三人编队要求武将已招募且互异',()=>{
  const s=w.start()
  assert.ok(!w.lineup(s,[0,1,1]))
  assert.ok(!w.lineup(s,[0,1,3]))
  w.battle(s,44,1);w.battle(s,55,2)
  assert.ok(w.lineup(s,[0,1,3]))
  assert.equal(s.log[0].join,3)
  assert.deepEqual(s.log[0].team,[0,1,2])
})
test('首占奖励、伤兵恢复、失守和重新连通',()=>{
  const s=w.start()
  s.army=120
  const lost=w.battle(s,44,1)
  assert.equal(lost.win,false)
  assert.ok(lost.healed>0)
  assert.equal(w.defense(s,w.grid[44]).count,lost.left)
  w.nextDay(s)
  assert.ok(w.defense(s,w.grid[44]).count>lost.left)
  w.reinforce(s);w.battle(s,44,1);w.nextDay(s)
  assert.equal(s.raid.id,44)
  s.owned.push(34)
  s.army=0
  assert.equal(w.nextDay(s).battle.win,false)
  assert.ok(!w.connected(s).has(34))
  assert.ok(s.foes.includes(44))
  w.reinforce(s)
  assert.equal(w.battle(s,44,1).loot,undefined)
  assert.ok(w.connected(s).has(34))
})
test('筑垒抵挡一次夜袭，无兵力损失',()=>{
  const s=w.start()
  w.battle(s,44,1)
  w.nextDay(s);w.nextDay(s)
  assert.ok(w.govern(s,s.raid.id,true))
  const prev=s.army
  assert.equal(w.nextDay(s).blocked,44)
  assert.equal(s.army,prev)
  assert.deepEqual(s.forts,[])
})
test('两城断援只在补给连通时有效',()=>{
  const s=w.start()
  const n=()=>w.garrison(s,w.grid[4])
  assert.equal(n(),11700)
  s.owned.push(34,47)
  assert.equal(n(),11700)
  s.owned.push(44,45,46)
  assert.equal(n(),7100)
})
for(const hard of [false,true])test('完整战役从新野到宛城 · '+(hard?'孤军深入':'初定荆襄'),()=>{
  let s=w.start(hard)
  for(const id of [44,55,53,34,45,46,47,24,25,15,5,4]){
    if(!w.improve(s,0))w.improve(s,2)
    w.reinforce(s)
    s.type=w.counter(w.grid[id].type)
    assert.ok(w.battle(s,id,1)?.win,'攻取 '+w.grid[id].name)
    if(!s.orders&&!s.end){
      w.reinforce(s)
      if(s.raid)s.type=w.counter(s.raid.type)
      w.nextDay(s)
    }
    s=JSON.parse(JSON.stringify(s))
  }
  assert.equal(s.end,'victory')
  assert.equal(w.available(s).length,7)
  assert.equal(w.nextDay(s),undefined)
})
test('到达最后一日仍可出征，超时结束且不能修改战局',()=>{
  const s=w.start()
  for(let i=1;i<s.limit;i++)w.nextDay(s)
  assert.ok(w.battle(s,44,1)?.win)
  w.nextDay(s)
  assert.equal(s.end,'defeat')
  const copy=structuredClone(s)
  w.nextDay(s);w.battle(s,55);w.improve(s,1);w.govern(s,44,false);w.reinforce(s)
  assert.deepEqual(copy,s)
})

test('孤军深入的曹军每夜只能占据与己方连通的空地',()=>{
  const s=w.start(true)
  w.battle(s,44,1)
  const bases=s.foes.slice(),n=w.nextDay(s).invaded
  assert.equal(s.foes.length,bases.length+1)
  assert.ok(s.foes.includes(n)&&!s.owned.includes(n))
  assert.ok(w.grid[n].near.some(k=>bases.includes(k)))
  assert.equal(w.nextDay(w.start()).invaded,undefined)
})
test('枪、骑、弓分别在林场、良田和采石场有地利',()=>{
  assert.deepEqual([55,44,53].map(id=>w.terrain(w.grid[id])),[0,1,2])
  const s=w.start(),t=w.grid[55]
  assert.ok(w.simulate(s,t,1).rounds[0].cut>w.simulate(s,{...t,kind:5},1).rounds[0].cut)
})
