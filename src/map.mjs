import {map,grid,connected,HOME,objective,route,clamp} from './world.mjs'

// The same projection is used for drawing, picking and plotting a supply route.
export function board(canvas,images,state,onpick){
  const ctx=canvas.getContext('2d',{alpha:false})
  let w,h,dpi,cx,cy,z,low,high,selected=null,hover=null,aim=null,travel=null,clock=0
  const points=new Map()
  let drag,last,span,moved=false,screen=[]
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches
  const hex=[[0,-68],[72,-34],[72,34],[0,68],[-72,34],[-72,-34]]
  const boundary=()=>{
    cx=clamp(cx,w/2/z,1536-w/2/z)
    cy=clamp(cy,h/2/z-255,1024-h/2/z+210)
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight
    dpi=Math.min(devicePixelRatio||1,2)
    canvas.width=w*dpi;canvas.height=h*dpi
    low=Math.max(w/1536,h/1250,.52)
    high=Math.max(2.35,low*1.8)
    home()
  }
  function home(){
    z=Math.max(low,w<620?clamp(w/449,.73,1.12):clamp(w/1120,1.03,1.6))
    cx=grid[HOME].x; cy=grid[HOME].y-h*(w<620?.035:.09)/z
    aim=null;boundary()
  }
  function zoom(k,x=w/2,y=h/2){
    const nz=clamp(z*k,low,high)
    cx+=(x-w/2)*(1/z-1/nz)
    cy+=(y-h/2)*(1/z-1/nz)
    z=nz;aim=null;boundary()
  }
  function focus(id,top=false){
    const t=grid[id]
    aim={x:t.x,y:t.y+(top?h*(w>=820?0:.21)/z:0)}
    if(top&&w>=820)aim.x+=165/z
  }
  function project(p){return {x:(p.x-cx)*z+w/2,y:(p.y-cy)*z+h/2}}
  function pick(x,y){
    const u=(x-w/2)/z+cx,v=(y-h/2)/z+cy
    for(let j=screen.length-1;j>=0;j--){
      const [id,a,b,c,d]=screen[j]
      if(x>a&&x<c&&y>b&&y<d)return id
    }
    return map.find(t=>Math.abs(u-t.x)<=72&&Math.abs(v-t.y)+Math.abs(u-t.x)*34/72<=68)?.id
  }
  const dist=()=>{const [a,b]=points.values();return Math.hypot(b.x-a.x,b.y-a.y)}
  canvas.onpointerdown=e=>{
    const p={x:e.clientX,y:e.clientY}
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId,p)
    aim=null
    if(points.size===1){last=drag=p;moved=false}
    else {span=dist();moved=true}
  }
  canvas.onpointermove=e=>{
    const p={x:e.clientX,y:e.clientY}
    if(!points.has(e.pointerId)){
      hover=e.pointerType==='mouse'?pick(p.x,p.y):null
      canvas.style.cursor=hover==null?'grab':'pointer'
      return
    }
    points.set(e.pointerId,p)
    if(points.size>1){
      const [a,b]=points.values()
      const next=dist()
      if(span>0&&next>0)zoom(next/span,(a.x+b.x)/2,(a.y+b.y)/2)
      span=next
    }else{
      if(Math.hypot(p.x-drag.x,p.y-drag.y)>5)moved=true
      if(moved){cx-=(p.x-last.x)/z;cy-=(p.y-last.y)/z;boundary()}
    }
    last=p
  }
  canvas.onpointerleave=()=>{hover=null}
  canvas.onpointerup=canvas.onpointercancel=e=>{
    points.delete(e.pointerId)
    if(!points.size&&!moved&&e.type==='pointerup')onpick(pick(e.clientX,e.clientY))
    else if(points.size)last=[...points.values()][0]
    hover=null
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0014),e.clientX,e.clientY)}
  const path=(pts,x=0,y=0,k=1)=>{
    ctx.beginPath()
    for(const [a,b] of pts)ctx.lineTo(x+a*k,y+b*k)
    ctx.closePath()
  }
  function line(a,b,color,width){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath()
    ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()
  }
  function style(fill,stroke,width=1){
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  function flag(x,y,allied,big){
    const k=big?1.18:.76
    ctx.save();ctx.translate(x,y);ctx.scale(k,k)
    line([0,0],[0,-72],'#352411',3)
    line([-.5,-2],[-.5,-75],'#ffda82',1)
    path([[-3,-72],[0,-80],[3,-72],[0,-69]])
    style('#ffd880','#49290b')
    const wave=j=>Math.sin(clock*.003+j*.125+x)*2+j*.08
    const shape=[]
    for(let j=0;j<33;j++)shape.push([j,-68+wave(j)])
    for(let j=32;j>=0;j--)shape.push([j,-27+wave(j)-Math.max(0,6-Math.abs(32-j))])
    path(shape)
    const g=ctx.createLinearGradient(0,0,32,0)
    const colors=allied?['#063238','#068e84','#085053','#057572']:['#681c14','#c83f26','#761b0f','#bc371c']
    colors.forEach((c,i)=>g.addColorStop(i/3,c))
    style(g,'#efbf69',1.3)
    ctx.fillStyle='#ffebae';ctx.font='23px Brush,serif';ctx.textAlign='center'
    ctx.fillText(allied?'刘':'曹',15,-39+wave(15))
    ctx.restore()
  }
  function label(t,p,ally,enemy,capital){
    const s=state(), critical=s.raid?.id===t.id, mine=s.forts.includes(t.id)
    const shown=t.id===HOME?s.city[0]:t.lv
    const name=critical?'⚔ '+t.name:mine?'垒 · '+t.name:t.name
    const size=clamp(z*14,12,17)+(capital?6:t.fortified?3:0)
    const k=size/16
    const y=Math.round(p.y+(capital?45:t.fortified?37:31)*z)
    const len=name.length*size+size*2,hh=size*1.5
    const color=ally?'#88ead7':enemy?'#ff9a71':'#f9df9f'
    ctx.save();ctx.translate(Math.round(p.x),y)
    const dark=ally?'#063935':enemy?'#621d15':'#191c16'
    const g=ctx.createLinearGradient(0,-hh*.5,0,hh*.5)
    g.addColorStop(0,dark+'ee');g.addColorStop(1,'#101311ef')
    const d=len/2,r=hh/2
    path([[-d-4,-r],[d+4,-r],[d,0],[d+4,r],[-d-4,r],[-d,0]])
    ctx.shadowColor='#100a02a0';ctx.shadowBlur=4;ctx.shadowOffsetY=2
    style(g,capital||t.fortified?color:'#ecd39a9a',capital?1.4:.8)
    ctx.shadowBlur=0;ctx.shadowOffsetY=0
    path([[-d+1,0],[-d+10*k,-10*k],[-d+19*k,0],[-d+10*k,10*k]])
    style(ally?'#0b6861':enemy?'#a4351a':'#79572b',color,.85)
    ctx.fillStyle='#fff4c5';ctx.font='bold '+(size*.82)+'px Georgia';ctx.textAlign='center'
    ctx.fillText(shown,-d+10*k,.28*size)
    ctx.font=(capital||t.fortified?'':'600 ')+size+'px '+(capital||t.fortified?'Brush,serif':'serif')
    ctx.fillStyle=ally?'#e0fff2':enemy?'#ffdfbb':'#fff5da'
    ctx.fillText(name,9*k,.34*size)
    ctx.restore()
    screen.push([t.id,p.x-d,y-r,p.x+d,y+r])
  }
  function land(t,s,goal,supply){
    const {id,x,y}=t
    const ally=s.owned.includes(id),red=s.foes.includes(id)
    path(hex,x,y)
    style(ally?(supply.has(id)?'#04c7b342':'#24182688'):red?'#bb2c242f':null,'#fff1ad55',.95/z)
    if(ally||red){
      const edges=[(x%144===108?-10:-9),1,(x%144===108?10:11),(x%144===108?9:10),-1,(x%144===108?-11:-10)]
      for(let i=0;i<6;i++){
        if((ally?s.owned:s.foes).includes(t.id+edges[i]))continue
        const a=hex[i],b=hex[(i+1)%6]
        const pos=([u,v])=>[x+u,y+v]
        line(pos(a),pos(b),ally?'#033c33a3':'#6e1c10a8',4)
        line(pos(a),pos(b),ally?'#78ffd8':'#ff9671',1.7)
      }
    }
    if(id===hover||id===selected||id===goal){
      path(hex,x,y,.967)
      ctx.shadowColor='#ffbf34';ctx.shadowBlur=12
      style(id===hover?'#ffefa645':'#ffdf594f','#ffef94',2.5/z)
      ctx.shadowBlur=0
    }
  }
  function pieces(t,s,goal){
    const p=project(t)
    if(p.x<-170*z||p.x>w+170*z||p.y<-130*z||p.y>h+210*z)return
    const ally=s.owned.includes(t.id),red=s.foes.includes(t.id)
    const main=t.id===HOME||t.id===4
    const wide=(main?157:t.kind===2?113:t.kind===8?105:t.kind===7?74:85)*z
    const tall=wide*(t.kind===7?.94:.846)
    const base=p.y+(main?43:t.fortified?32:29)*z
    if(t.kind!==9){
      const index=ally&&t.kind===2?1:t.kind
      const sx=(index%3)*418,sy=Math.floor(index/3)*418
      ctx.save()
      ctx.translate(p.x,base-10*z);ctx.scale(wide*.61,tall*.27)
      const shade=ctx.createRadialGradient(0,0,0,0,0,1)
      shade.addColorStop(0,'#101608df');shade.addColorStop(1,'#09160500')
      ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2)
      ctx.restore()
      ctx.drawImage(images.towns,sx+6,sy+7,406,404,p.x-wide*.5,base-tall,wide,tall)
      screen.push([t.id,p.x-wide*.4,Math.max(p.y-61*z,base-tall+10*z),p.x+wide*.4,base])
    }
    ctx.save()
    ctx.translate(p.x,p.y);ctx.scale(z,z)
    if(main||t.fortified||ally||red){
      flag(main?28:t.fortified?20:t.kind===9?0:18,main?-49:t.fortified?-24:-4,ally,main)
    }
    if(t.id===goal){
      ctx.save()
      ctx.translate(0,-(t.kind===9?5:t.fortified?76:54)+Math.sin(clock*.005)*5)
      ctx.shadowColor='#f19e13';ctx.shadowBlur=15
      for(const j of [-12,0]){
        path([[-16,j-15],[0,j-9],[16,j-15],[0,j]])
        style('#ffdd63','#fff2ad',1.8)
      }
      ctx.restore()
    }
    ctx.restore()
    if(t.kind!==9||ally||red)label(t,p,ally,red,main)
  }
  function plot(ids,progress){
    const coords=ids.map(k=>project(grid[k]))
    ctx.beginPath()
    for(const p of coords)ctx.lineTo(p.x,p.y)
    ctx.strokeStyle='#4a250ac0';ctx.lineWidth=5*z;ctx.stroke()
    ctx.setLineDash([9*z,5*z]);ctx.lineDashOffset=-clock*.03
    ctx.strokeStyle='#ffe69b';ctx.lineWidth=3*z;ctx.stroke();ctx.setLineDash([])
    if(progress===undefined)return
    const v=(coords.length-1)*progress
    const index=Math.min(coords.length-2,Math.floor(v)),a=coords[index],b=coords[index+1]
    const x=a.x+(b.x-a.x)*(v-index),y=a.y+(b.y-a.y)*(v-index)
    ctx.save();ctx.translate(x,y)
    ctx.fillStyle='#103c3c';ctx.strokeStyle='#ffdc8a';ctx.lineWidth=2
    ctx.beginPath();ctx.arc(0,0,25,0,Math.PI*2);ctx.fill();ctx.stroke()
    ctx.clip()
    const u=state().lineup[0]
    ctx.drawImage(images.heroes,u%4*362,Math.floor(u/4)*362,362,362,-23,-23,46,46)
    ctx.restore()
  }
  function background(){
    // Extend terrain beyond the north/south limits when inspecting a border city.
    ctx.drawImage(images.valley,0,0)
    ctx.save();ctx.scale(1,-1)
    ctx.drawImage(images.valley,0,0)
    ctx.drawImage(images.valley,0,-2048)
    ctx.restore()
    for (const [edge,dir] of [[0,-1],[1024,1]]){
      const g=ctx.createLinearGradient(0,edge-dir*62,0,edge+dir*155)
      g.addColorStop(0,'#19323700');g.addColorStop(.4,'#1a353abe');g.addColorStop(1,'#10282af7')
      ctx.fillStyle=g;ctx.fillRect(0,edge-dir*62,1536,dir*350)
    }
  }
  function wind(){
    ctx.save()
    for(let i=0;i<66;i++){
      const x=(clock*.01*(1+i%3)+i*137.8)%(w+12),y=(i*93.2+Math.sin(i+clock*.001)*14)%h
      ctx.globalAlpha=Math.max(0,.6*Math.sin(clock*.002+i))
      ctx.fillStyle='#ffffc0';ctx.fillRect(x,y,1.5+i%3,1.7)
    }
    for(let i=0;i<5;i++){
      const x=(clock*.032+i*13+57)%(w+230)-110,y=h*.3+20*Math.sin(x*.008)+i%3*11
      const flap=Math.cos(clock*.006+i)*4
      ctx.globalAlpha=.55
      line([x-6,y+flap],[x,y],'#291e12',1.4)
      line([x+6,y+flap],[x,y],'#291e12',1.4)
    }
    ctx.restore()
  }
  let prev=-100,paused=false
  function paint(now){
    requestAnimationFrame(paint)
    if(paused||document.hidden)return
    if(now-prev<(travel||aim||points.size?15:39))return
    prev=now
    clock=motion?now:0
    if(aim){
      cx+=(aim.x-cx)*(motion?.17:1);cy+=(aim.y-cy)*(motion?.17:1)
      boundary()
      if(!aim.t)aim.t=now
      if(now-aim.t>520)aim=null
    }
    const s=state(),goal=selected??objective(s)[1]
    screen=[]
    ctx.setTransform(dpi,0,0,dpi,0,0)
    ctx.save()
    ctx.translate(w/2-cx*z,h/2-cy*z);ctx.scale(z,z)
    background()
    const supply=connected(s)
    for(const t of map)land(t,s,goal,supply)
    ctx.restore()
    if(selected!=null&&!s.owned.includes(selected)&&!travel)plot(route(s,selected))
    for(const t of map)pieces(t,s,goal)
    wind()
    if(travel){
      const p=clamp((now-travel.start)/travel.duration,0,1)
      plot(travel.path,p)
      if(p>=1){const done=travel.resolve;travel=null;done()}
    }
  }
  resize()
  addEventListener('resize',resize)
  requestAnimationFrame(paint)
  return {home,zoom,focus,pause:value=>paused=value,select:id=>selected=id,
    march:path=>new Promise(resolve=>{travel={path,start:performance.now(),duration:motion?Math.min(1500,path.length*315):1,resolve}})}
}
