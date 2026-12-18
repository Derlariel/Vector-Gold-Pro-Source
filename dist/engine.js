/* Vector · all executable amounts are integer US cents. */
(function(root){
'use strict'
const sum=a=>a.reduce((x,y)=>x+y,0),mean=a=>sum(a)/Math.max(a.length,1),clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
function aggregate(bars,minutes){
 const out=[],step=minutes*60000
 for(const b of bars){
  const t=Math.floor(b.t/step)*step,p=out.at(-1)
  if(p&&p.t===t){p.h=Math.max(p.h,b.h);p.l=Math.min(p.l,b.l);p.c=b.c;p.v+=b.v}
  else out.push({...b,t})
 }
 return out
}
function indicators(a){
 let f=a[0].o,s=f,g=0,d=0
 return a.map(({c,h,l,v},i)=>{
  const last=i?a[i-1].c:a[i].o,r=c-last
  f+=(c-f)*2/10;s+=(c-s)*2/22
  g=(g*13+Math.max(0,r))/14;d=(d*13+Math.max(0,-r))/14
  const w=a.slice(Math.max(0,i-20),i),vol=v/Math.max(1,mean(w.map(b=>b.v)))
  const atr=Math.max(1,mean(w.slice(-14).map((b,j,p)=>{const prev=a[i-p.length+j-1]?.c??b.o;return Math.max(b.h,prev)-Math.min(b.l,prev)})))
  const rsi=g+d?100*g/(g+d):50
  const returns=w.map(b=>Math.log(b.c/b.o)),m=mean(returns),sd=Math.sqrt(mean(returns.map(x=>(x-m)**2)))
  const z=(Math.log(c/last)-m)/Math.max(sd,1/last)
  const x=[(f-s)/atr,(c-f)/atr,(rsi-50)/20,(c-(a[i-4]?.c??last))/atr*.5,Math.log(Math.max(.1,vol))].map(x=>clamp(x,-4,4))
  return {f,s,vol,atr,rsi,z,x}
 })
}
// Confirmed swing points only, neckline break required for reversals.
function pattern(a,atr){
 const w=a.slice(-45),end=w.at(-1).c
 for(const sign of [1,-1]){
  const p=w.map(b=>sign*b.c),turn=[]
  for(let i=2;i<p.length-2;i++)if(p[i]===Math.min(...p.slice(i-2,i+3)))turn.push(i)
  const i=turn.at(-3),j=turn.at(-2),k=turn.at(-1),high=(u,v)=>Math.max(...p.slice(u,v)),near=(u,v)=>Math.abs(p[u]-p[v])<=atr*.8
  const label=(up,down)=>({name:sign>0?up:down,dir:sign})
  if(k-j>=4&&near(j,k)&&high(j,k)-Math.max(p[j],p[k])>atr&&sign*end>high(j,k)){
   if(j-i>=4&&near(i,j)&&sign*end>high(i,j))return label('Triple Bottom','Triple Top')
   return label('Double Bottom','Double Top')
  }
  if(k-j>=4&&j-i>=4&&near(i,k)&&p[j]+atr<Math.min(p[i],p[k])&&sign*end>Math.max(high(i,j),high(j,k)))return label('Inverse Head & Shoulders','Head & Shoulders')
 }
 const chunks=[-19,-13,-7].map(i=>w.slice(i,i+6)),hi=chunks.map(z=>Math.max(...z.map(b=>b.h))),lo=chunks.map(z=>Math.min(...z.map(b=>b.l)))
 const slope=x=>(x[2]-x[0])/atr,H=slope(hi),L=slope(lo)
 if(L-H>.8&&end>hi[2]&&Math.abs(H)<.5)return {name:'Ascending Triangle',dir:1}
 if(L-H>.8&&end<lo[2]&&Math.abs(L)<.5)return {name:'Descending Triangle',dir:-1}
 if(L-H>.8&&H<0&&L<0&&end>hi[2])return {name:'Falling Wedge',dir:1}
 if(L-H>.8&&H>0&&L>0&&end<lo[2])return {name:'Rising Wedge',dir:-1}
 return {name:'',dir:0}
}
// kNN trained on analogues whose six-bar outcomes are already known.
function plan(a,risk=50,rr=2,event=false,features=indicators(a)){
 const n=a.length-1;if(n<89)return null
 const b=a[n],q=features[n],neighbors=[]
 for(let j=Math.max(25,n-620);j<=n-6;j++){
  const dist=sum(features[j].x.map((v,k)=>(v-q.x[k])**2))
  neighbors.push({dist,j,r:a[j+6].c/a[j].c-1})
 }
 const set=neighbors.sort((x,y)=>x.dist-y.dist).slice(0,31)
 const up=set.filter(v=>v.r>0).length,edge=mean(set.map(v=>v.r)),pat=pattern(a,q.atr)
 const shock=Math.abs(q.z)>=3||q.vol>=3.5
 const trend=q.f>q.s&&b.c>q.s
 const enter=!event&&!shock&&pat.dir>=0&&trend&&q.rsi<78&&edge>.0002&&up>=17
 const exit=pat.dir<0||(!trend&&q.f<q.s&&edge<0&&up<=14)
 const side=event||shock?'WAIT':exit?'EXIT':enter?'BUY':'WAIT'
 const gap=Math.ceil(Math.max(2,1.6*q.atr,b.c-Math.min(...a.slice(-6).map(b=>b.l))+.15*q.atr))
 const sl=Math.max(1,b.c-gap),tp=b.c+Math.round(rr*(b.c-sl))
 return {...q,down:set.filter(v=>v.r<0).length,entry:b.c,sl,tp,side,pat,up,count:set.length,edge,trend,shock,event,risk,rr,asOf:b.t}
}
function account(){return {cash:2500000,positions:{},pending:{},log:[]}}
// qty stores hundredths of a troy ounce for spot gold, whole shares otherwise.
const gold='XAUUSD',scale=s=>s===gold?100:1
function units(s,n){
 const qty=Math.round(n*scale(s))
 return Number.isSafeInteger(qty)&&qty/scale(s)===n?qty:0
}
function cost(s,p,qty){return Math.round(p*qty/scale(s))}
function profit(o,p){return cost(o.s,p,o.qty)-cost(o.s,o.e,o.qty)}
function free(ac){
 const pos=ac.positions[gold]
 const reserved=pos?.cf?root.X.margin(pos)+Math.max(0,-root.X.pnl(pos,pos.sl)):0
 return ac.cash-reserved-sum(Object.values(ac.pending).map(o=>o.cf?root.X.margin(o)+Math.max(0,-root.X.pnl(o,o.sl)):cost(o.s,o.e,o.qty)))
}
function size(ac,e,sl,bps,s=''){
 const available=free(ac),cap=Math.floor(available*bps/10000)
 if(!(e>sl&&sl>0&&available>0))return 0
 const n=Math.min(Math.floor(available*scale(s)/e),Math.floor(cap*scale(s)/(e-sl)))
 return Math.max(0,n)
}
function validate(ac,o,price,bps){
 const {s,e,sl,tp,qty,limit}=o
 if(!/^[A-Z][A-Z0-9.]{0,7}$/.test(s)||![e,sl,tp,qty,price,bps].every(x=>Number.isSafeInteger(x)&&x>0&&x<=1e9)||bps>200)return s===gold?'ตรวจสอบราคาและน้ำหนัก ขั้นละ 0.01 oz':'ตรวจสอบราคาและจำนวนหุ้นเต็มหน่วย'
 if(ac.positions[s]||ac.pending[s])return 'มีสถานะหรือคำสั่งรออยู่แล้ว'
 if(limit?e>=price:e!==price)return limit?'ราคา Limit ต้องต่ำกว่าราคาล่าสุด':'ราคาเปลี่ยน กรุณาตรวจสอบอีกครั้ง'
 if(!(sl<e&&e<tp))return 'ต้องกำหนด SL < ราคาเข้า < TP'
 if(!Number.isSafeInteger(e*qty)||!Number.isSafeInteger(tp*qty)||cost(s,e,qty)>free(ac))return 'เงินสดไม่พอ'
 if(qty>size(ac,e,sl,bps,s))return 'เกินวงเงินความเสี่ยงต่อคำสั่ง'
 return ''
}
function log(ac,o,type,p,t,pnl=null){root.LossGuard?.record(ac,o,pnl,t);ac.log.unshift({...o,type,p,t,pnl});ac.log.length=Math.min(500,ac.log.length)}
function open(ac,o,p,t){ac.positions[o.s]={...o,e:p,t};ac.cash-=cost(o.s,p,o.qty);log(ac,o,'BUY',p,t)}
function submit(ac,o,p,t,bps){
 const err=validate(ac,o,p,bps);if(err)return err
 if(o.limit){ac.pending[o.s]={...o,t};log(ac,o,'LIMIT',o.e,t)}
 else open(ac,o,p,t)
 return ''
}
function cancel(ac,s,t){const o=ac.pending[s];if(o){delete ac.pending[s];log(ac,o,'CANCEL',o.e,t)}}
function close(ac,s,p,t,type='SELL'){
 const o=ac.positions[s];if(!o||!Number.isSafeInteger(p)||p<=0)return
 ac.cash+=cost(s,p,o.qty);delete ac.positions[s];log(ac,o,type,p,t,profit(o,p))
}
function tick(ac,s,p,t){
 if(!Number.isSafeInteger(p)||p<=0)return
 const l=ac.pending[s]
 if(l&&p<=l.e&&t>l.t){if(p<=l.sl)cancel(ac,s,t);else{delete ac.pending[s];open(ac,l,p,t)}}
 const o=ac.positions[s]
 if(o&&t>o.t){if(p<=o.sl)close(ac,s,p,t,'SL');else if(p>=o.tp)close(ac,s,o.tp,t,'TP')}
}
function backtest(bars,bps,rr,s='TEST'){
 const f=indicators(bars),ac=account(),curve=[ac.cash],trades=[]
 let peak=ac.cash,dd=0
 for(let i=90;i<bars.length;i++){
  const b=bars[i],p=plan(bars.slice(0,i),bps,rr,false,f)
  let o=ac.positions[s]
  if(!o&&p.side==='BUY'&&Math.abs(b.o-p.entry)<=p.atr){
   const e=b.o+1,sl=e-(p.entry-p.sl),tp=e+(p.tp-p.entry),qty=size(ac,e,sl-1,bps,s)
   if(qty)submit(ac,{s,e,sl,tp,qty},e,b.t,bps)
  }
  o=ac.positions[s]
  if(o){
   let price=0
   if(p.side==='EXIT'||b.o<=o.sl)price=b.o
   else if(b.o>=o.tp)price=o.tp
   else if(b.l<=o.sl)price=o.sl
   else if(b.h>=o.tp)price=o.tp
   else if(i===bars.length-1)price=b.c
   if(price){close(ac,s,Math.max(1,price-1),b.t);trades.push(ac.log[0])}
  }
  const pos=ac.positions[s],value=ac.cash+(pos?cost(s,b.c,pos.qty):0)
  peak=Math.max(peak,value);dd=Math.max(dd,1-value/peak);curve.push(value)
 }
 return {curve,dd,trades,net:ac.cash-curve[0],wins:trades.filter(t=>t.pnl>0).length}
}
function parseCSV(str){
 const lines=str.trim().split(/\r?\n/),header=lines.shift().trim().toLowerCase()
 if(header!=='time,open,high,low,close,volume'||lines.length<100||lines.length>3000)throw Error('ต้องมี 100–3,000 แท่ง และหัวตารางตามตัวอย่าง')
 let last=0
 return lines.map((line,i)=>{
  let [time,...fields]=line.split(','),t=Date.parse(time),[o,h,l,c,v]=fields.map((x,j)=>j<4?Math.round(+x*100):+x)
  if(fields.length!==5||fields.some(x=>!x.trim())||!(t>last)||![o,h,l,c,v].every(Number.isFinite)||v<0||l<1||h>1e9||l>Math.min(o,c)||h<Math.max(o,c))throw Error('ข้อมูลไม่ถูกต้องที่บรรทัด '+(i+2))
  last=t;return {t,o,h,l,c,v}
 })
}
root.V={log,gold,scale,units,cost,profit,sum,mean,aggregate,indicators,pattern,plan,account,free,size,validate,submit,cancel,close,tick,backtest,parseCSV}
})(globalThis)
