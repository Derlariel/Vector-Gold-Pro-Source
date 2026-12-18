const opts={fast:true,slow:true,volume:true,levels:false,line:false},canvas=$('graph'),ctx=canvas.getContext('2d')
let pointer=null,visible=76,currentBars=[],currentPlan=null
const time=t=>new Date(t+7*3600000).toISOString().slice(11,16)
function draw(){
 const a=currentBars.slice(-visible),n=a.length,w=canvas.clientWidth,h=canvas.clientHeight
 $('empty').hidden=n>0
 if(!n){$('empty').textContent='รอข้อมูลราคา';return}
 const dpr=window.devicePixelRatio||1
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
 const hasVolume=opts.volume&&sym!==GOLD
 const f=V.indicators(currentBars.slice(-visible-65)).slice(-visible),last=a[n-1],right=w-68,bottom=h-30,ch=bottom*(hasVolume?.8:.96),step=(right-12)/(n+2)
 const green='#35d6ae',red='#fa6578',grid='#222830',white='#919ba9',fast='#f2b459',slow='#9e8cff'
 const levels=opts.levels&&currentPlan?[[currentPlan.sl,red,'SL'],[currentPlan.tp,green,'TP']]:[]
 const top=Math.max(...a.map(b=>b.h),...levels.map(l=>l[0])),low=Math.min(...a.map(b=>b.l),...levels.map(l=>l[0])),range=Math.max(1,top-low)
 const X=i=>10+step*(i+.5),Y=p=>21+(top-p)/range*(ch-36),vol=Math.max(1,...a.map(b=>b.v))
 function line(x,y,u,v,col,width=1,dash=[]){ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();ctx.setLineDash([])}
 function label(t,x,y,c=white,align='left'){ctx.fillStyle=c;ctx.textAlign=align;ctx.textBaseline='middle';ctx.font='12px Segoe UI, sans-serif';ctx.fillText(t,x,y)}
 function tag(t,y,col,bg='#0b1716'){ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(right+1,y-10,63,20,4);ctx.fill();label(t,right+32,y,bg,'center')}
 const inc=[1,2,5,10,20,25,50,100,200,250,500,1000,2000,5000,10000,20000,50000,100000,500000,1e6,1e7,1e8].find(z=>z>=range/Math.max(3,(ch-30)/43))||1e9
 for(let p=Math.ceil(low/inc)*inc;p<=top+inc;p+=inc){const y=Y(p);if(y<10)continue;line(0,y,right,y,grid);label(num(p),right+10,y)}
 const every=Math.max(1,Math.ceil(n/Math.max(3,right/78)))
 for(let i=3;i<n-1;i+=every){let x=X(i);line(x,0,x,bottom,grid);label(tf===60?stamp(a[i].t).slice(0,6):time(a[i].t),x,bottom+15,white,'center')}
 line(0,bottom,right,bottom,grid);line(right,0,right,bottom,grid);label('ICT',right+32,bottom+15,white,'center')
 const width=Math.max(1,step*.68)
 ctx.save();ctx.beginPath();ctx.rect(0,0,right,bottom);ctx.clip()
 a.forEach((b,i)=>{
  const col=b.c>=b.o?green:red,x=X(i)
  if(!opts.line){line(x,Y(b.h),x,Y(b.l),col,1.1);ctx.fillStyle=col;ctx.fillRect(x-width/2,Math.min(Y(b.o),Y(b.c)),width,Math.max(1.4,Math.abs(Y(b.o)-Y(b.c))))}
  if(hasVolume){ctx.fillStyle=col+'66';const v=b.v/vol*bottom*.15;ctx.fillRect(x-width/2,bottom-v,width,v)}
 })
 function trace(values,c,sw){ctx.beginPath();values.forEach((p,i)=>i?ctx.lineTo(X(i),Y(p)):ctx.moveTo(X(i),Y(p)));ctx.strokeStyle=c;ctx.lineWidth=sw;ctx.stroke()}
 if(opts.line){trace(a.map(b=>b.c),green,2.2);ctx.lineTo(X(n-1),ch);ctx.lineTo(X(0),ch);let g=ctx.createLinearGradient(0,0,0,ch);g.addColorStop(0,green+'40');g.addColorStop(1,green+'00');ctx.fillStyle=g;ctx.fill()}
 if(opts.fast)trace(f.map(b=>b.f),fast,1.5)
 if(opts.slow)trace(f.map(b=>b.s),slow,1.55)
 ctx.restore()
 for(const [p,c,title] of levels){line(0,Y(p),right,Y(p),c,1,[6,6]);tag(num(p),Y(p),c);label(title,6,Y(p)-9,c)}
 const col=last.c>=last.o?green:red
 line(0,Y(last.c),right,Y(last.c),col,1,[3,4]);tag(num(last.c),Y(last.c),col)
 $('legend').innerHTML=(opts.fast?'<span style="--c:'+fast+'">EMA 9</span>':'')+(opts.slow?'<span style="--c:'+slow+'">EMA 21</span>':'')
 $('hover').hidden=!pointer
 if(pointer){
  const [x,y]=pointer,i=Math.min(n-1,Math.max(0,Math.round((x-10)/step-.5))),b=a[i]
  line(X(i),0,X(i),bottom,'#85939d',1,[4,4]);line(0,y,right,y,'#85939d',1,[4,4])
  tag(num(top-(y-21)*range/(ch-36)),y,'#485361','white')
  $('hover').textContent=stamp(b.t)+'  O '+num(b.o)+'  H '+num(b.h)+'  L '+num(b.l)+'  C '+num(b.c)+(hasVolume?'  Vol '+b.v.toLocaleString():'')
 }
}
canvas.onpointermove=e=>{pointer=[e.offsetX,e.offsetY];draw()}
canvas.onpointerleave=()=>{pointer=null;draw()}
canvas.onwheel=e=>{e.preventDefault();visible=Math.min(220,Math.max(26,visible+Math.sign(e.deltaY)*8));draw()}
canvas.ondblclick=()=>{visible=76;draw()}
$('expand').onclick=()=>$('chart').classList.toggle('full')
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('chart').classList.remove('full')})
$('ind').onclick=()=>{
 modal('ตัวชี้วัดบนกราฟ',Object.entries({fast:'EMA 9',slow:'EMA 21',volume:'ปริมาณซื้อขาย',levels:'ระดับ SL และ TP จากแผน AI'}).map(([k,v])=>'<label class="check"><input type="checkbox" data-flag="'+k+'" '+(opts[k]?'checked':'')+'>'+v+'</label>').join('')+'<p>เลื่อนล้อเมาส์เพื่อซูมกราฟ ดับเบิลคลิกเพื่อคืนค่า เวลาในกราฟเป็นเวลาไทย</p>')
 all('[data-flag]').forEach(el=>el.onchange=()=>{opts[el.dataset.flag]=el.checked;draw()})
}
for(const k of ['candles','line'])$(k).onclick=()=>{opts.line=k==='line';$('candles').classList.toggle('selected',!opts.line);$('line').classList.toggle('selected',opts.line);draw()}
new ResizeObserver(draw).observe($('plot'))
