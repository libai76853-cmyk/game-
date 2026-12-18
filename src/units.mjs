// Draw the two formations in local coordinates, with the forward direction at +x.
// Phase is synchronized to the volley in the battle report.
function soldier(c,type,side,phase,charge,standard){
  const ink='#1c1613',metal='#6b6758',gold='#f5bd6d'
  const silk=side?'#a1321b':'#126360',rim=side?'#f58b50':'#51af9b'
  function line(col,width,...p){
    c.beginPath()
    for(let j=0;j<p.length;j+=2)c.lineTo(p[j],p[j+1])
    c.strokeStyle=col;c.lineWidth=width;c.stroke()
  }
  function form(color,...p){
    c.beginPath()
    for(let j=0;j<p.length;j+=2)c.lineTo(p[j],p[j+1])
    c.closePath();c.fillStyle=color;c.fill()
  }
  function oval(x,y,a,b,color){
    c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fillStyle=color;c.fill()
  }
  const rider=type===1,step=Math.sin(phase),lunge=charge*5
  c.save()
  oval(0,1,rider?24:14,2.2,'#170e0b96')
  if(rider){
    for(let j=0;j<4;j++){
      const s=j%2?-1:1,x=s*10,d=Math.sin(phase+j*1.92)
      line(ink,3,x,-17,x+5*d,-9-Math.abs(d)*2,x+9*d,-Math.max(0,d)*6)
    }
    c.translate(0,Math.sin(phase*2)*1.5)
    form(ink,-10,-23,-21,-24,-28,-18,-34,-20,-26,-15,-15,-17)
    oval(0,-19,17,7,ink)
    oval(-8,-21,8,6,'#472e20')
    form('#322016',5,-19,12,-34,22,-38,21,-33,29,-26,26,-22,19,-26,13,-16)
    line(ink,3,6,-24,11,-33,19,-36)
    line('#af7545',1.4,13,-34,20,-34,28,-25)
    line(gold,1,22,-31,20,-26,4,-25)
    oval(22,-31,1,1,gold)
    form(silk,-13,-23,6,-23,6,-12,-9,-11)
    line(rim,1,-10,-11,6,-12)
    c.translate(0,-13)
  }else{
    for(const a of [step,-step])line(ink,4,-1,-13,3+a*2,-7,a*8,-Math.max(0,a)*3)
    c.translate(0,Math.abs(step)*1.5)
  }
  if(standard){
    line('#583c25',1.7,-7,0,-7,-65)
    form(gold,-9,-63,-7,-72,-5,-63)
    const wave=Math.cos(phase*.4)*4
    form(silk,-7,-62,-20,-62+wave,-38,-65,-45,-61+wave,-39,-50,-48,-42+wave,-20,-42+wave,-7,-43)
    line(gold,1,-8,-61,-20,-61+wave,-38,-64)
    form(gold,-18,-57+wave,-13,-52+wave,-18,-47+wave,-23,-52+wave)
  }
  c.translate(lunge*.5,0)
  form(silk,-5,-26,1,-22,-7,-10,-17-lunge,-13+step*2)
  form(ink,-7,-12,-5,-26,3,-29,7,-22,6,-10)
  line(metal,1.5,-5,-14,5,-14,-3,-17,5,-17)
  oval(1,-30,4.4,5,ink)
  form('#bd8150',2,-33,5,-32,6,-29,3,-27)
  form('#343437',-6,-31,0,-38,4,-36,7,-32)
  line(gold,1.2,-3,-31,7,-32)
  form(silk,1,-37,-3,-41,-10,-39,-6,-39,-11,-35)
  oval(-2,-24,5,3.5,metal)
  line(gold,.9,-6,-25,-2,-27,3,-26)
  line(ink,3,-2,-22,5,-18,11,-21)
  if(type===2){
    const x=13+lunge*.45
    line('#d9a25c',1.6,x-3,-35,x+3,-29,x+4,-20,x,-10,x-4,-8)
    line('#e4daba',.6,x-3,-35,-4+charge*15,-21,x-4,-8)
    line('#875f3b',2,-3,-22,x+2,-21)
  }else{
    const y= -43+charge*19+step*2,tip=(rider?43:32)+lunge
    line('#312114',2.4,-6,-16,tip,y)
    line('#d09f62',.8,-5,-17,tip,y-1)
    form('#fff5d9',tip-2,y-2,tip+9,y-3,tip,y+2)
    form('#aa3319',tip-3,y,tip-10,y+8,tip-3,y+4)
    if(!rider){
      oval(6,-18,6,9,'#302c28')
      line('#b8803b',1.7,2,-24,7,-27,11,-23,11,-15,6,-10)
      oval(6,-19,2,2,gold)
    }
  }
  c.restore()
}

export function animateBattle(canvas,report){
  const c=canvas.getContext('2d')
  let stamp=performance.now(),round=0,last=-100
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches
  function frame(now){
    if(!canvas.isConnected)return
    requestAnimationFrame(frame)
    if(now-last<30)return
    last=now
    const d=Math.min(2,devicePixelRatio),w=canvas.clientWidth,h=canvas.clientHeight
    if(canvas.width!==Math.round(d*w)||canvas.height!==Math.round(d*h)){
      canvas.width=Math.round(d*w);canvas.height=Math.round(d*h)
    }
    c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h)
    const size=Math.min(w/430,h/530,1.7)
    const t=still?0:Math.min(1,(now-stamp)/930)
    const charge= Math.pow(Math.sin(Math.PI*t),2)
    const q=round?report.rounds[round-1]:null
    for(let j=0;j<3;j++)for(const side of [0,1]){
      const type=side?report.foe.type:report.type
      const life=q?(side?q.b/report.foe.count:q.a/(report.army||1)):1
      const dir=side?-1:1, front=type===2?.26:.33
      const count=Math.ceil(12*life)
      for(let k=0;k<4;k++){
        if(k*3+j>=count)continue
        const gap=type===1?38:27
        const heave=charge*(type===2?9:type===1?53:44)*size
        const x0=w*front-(k*gap+j*8)*size+heave
        const x=side?w-x0:x0,y=.64*h+(j*19+k%2*4)*size
        const stride=still?0:now*.015+k*1.5+j*.7
        c.save()
        c.translate(x,y)
        c.scale(dir*size*(.84+j*.11),size*(.84+j*.11))
        soldier(c,type,side,stride,charge,j===1&&k===1)
        c.restore()
        if(type===2&&t>.12&&t<.82){
          const p=(t-.12)/.7,dx=dir*(w*.55)*p
          const base=y-20*size-h*.17*Math.sin(p*Math.PI)
          c.beginPath();c.moveTo(x+dx,base)
          c.lineTo(x+dx-dir*size*17,base+Math.cos(p*Math.PI)*size*12)
          c.strokeStyle='#ffe6af';c.lineWidth=1.5;c.stroke()
        }
      }
    }
    for(let i=0;i<32;i++){
      const a=(i*.37+t)%1,wind=Math.sin(i*3.2)
      const x=w*.5+size*wind*a*146,y=h*.67-(Math.sin(a*Math.PI)*29+a*(i%5)*12)*size
      c.fillStyle='rgba(255,201,109,'+((1-a)*.85)+')'
      c.fillRect(x,y,size*2,size*1.7)
    }
  }
  requestAnimationFrame(frame)
  return i=>{stamp=performance.now();round=i}
}
