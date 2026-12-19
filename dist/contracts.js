/* Simulated gold contracts. Prices and cash in cents, quantity in hundredths of oz. */
(function(root){
const s=V.gold
const defaults={contract:100,leverage:10,spread:30}
const sign=o=>o.dir===-1?-1:1
const lots=o=>o.qty/(100*o.contract)
function quote(mid,spread){
 const bid=mid-Math.floor(spread/2)
 return {bid,ask:bid+spread}
}
function entry(o,mid){const q=quote(mid,o.spread);return o.dir===1?q.ask:q.bid}
function exit(o,mid){const q=quote(mid,o.spread);return o.dir===1?q.bid:q.ask}
const notional=o=>V.cost(s,o.e,o.qty)
const margin=o=>Math.ceil(o.e*o.qty/(100*o.leverage))
const pnl=(o,p)=>sign(o)*(V.cost(s,p,o.qty)-notional(o))||0
const floating=(o,mid)=>mid?pnl(o,exit(o,mid)):0
function state(ac,mid){
 const pos=ac.positions[s],pending=ac.pending[s]
 const reserved=V.sum(Object.values(ac.pending).filter(o=>o.s!==s).map(o=>V.cost(o.s,o.e,o.qty)))
 const used=pos?margin(pos):0,held=pending?margin(pending):0
 const unreal=pos?floating(pos,mid):0
 const equity=ac.cash-reserved+unreal
 return {equity,unreal,used,held,free:equity-used-held,level:used?100*equity/used:null}
}
function config(c){
 return [1,10,100].includes(c.contract)&&[1,2,5,10,20,50,100].includes(c.leverage)&&Number.isInteger(c.spread)&&c.spread>=0&&c.spread<=5000
}
function capacity(ac,o,bps){
 const cash=state(ac,0).free,diff=(o.e-o.sl)*o.dir
 if(!config(o)||cash<=0||diff<=o.spread||o.e<=0||!Number.isInteger(bps)||bps<1||bps>200)return 0
 const maxRisk=Math.floor(cash*bps/10000)
 let steps=Math.max(0,Math.min(10000,Math.floor(100*maxRisk/(diff*o.contract)),Math.floor(100*cash/(o.contract*(o.e/o.leverage+o.spread)))))
 while(steps>0){
  const test={...o,qty:steps*o.contract}
  if(margin(test)-pnl(test,o.e-o.dir*o.spread)<=cash&&-pnl(test,o.sl)<=maxRisk)break
  steps--
 }
 return steps*o.contract
}
function check(ac,o,mid,bps,lock=false){
 if(lock)return 'พักเปิดสถานะช่วงประกาศข่าว • ปิดสถานะเดิมได้'
 if(ac.positions[s]||ac.pending[s])return 'มีสถานะหรือคำสั่งทองอยู่แล้ว'
 if(!config(o)||o.s!==s||![-1,1].includes(o.dir)||![mid,o.e,o.sl,o.tp,o.qty].every(x=>Number.isSafeInteger(x)&&x>0&&x<=1e9)||o.qty%o.contract||o.qty>10000*o.contract)return 'ตรวจราคาและ Lot (0.01–100.00 ขั้นละ 0.01)'
 if(quote(mid,o.spread).bid<=0)return 'ราคาไม่ถูกต้อง'
 if(o.broker){
  const b=o.broker
  if(!b.ok||o.contract!==b.contract)return 'ขนาดสัญญาไม่ตรงกับ MT5 Demo'
  const volume=lots(o),steps=(volume-b.min)/b.step
  if(volume<b.min||volume>b.max||Math.abs(steps-Math.round(steps))>1e-7)return 'Lot ไม่ตรงขั้นต่ำหรือขั้นเพิ่มของ MT5 Demo'
  const aligned=v=>Math.abs(v/(100*b.tick)-Math.round(v/(100*b.tick)))<1e-6
  if(![o.e,o.sl,o.tp].every(aligned))return 'ราคาไม่ตรง Tick Size ของ MT5 Demo'
  const exitRef=o.limit?o.e:exit(o,mid)
  if(Math.min((exitRef-o.sl)*o.dir,(o.tp-exitRef)*o.dir)<b.stop*100-1e-7||
    (o.limit&&Math.abs(entry(o,mid)-o.e)<b.stop*100-1e-7))return 'ระยะคำสั่งสั้นกว่า Stop Level ของ MT5 Demo'
 }
 const expected=entry(o,mid)
 if(o.limit?(expected-o.e)*o.dir<=0:o.e!==expected)return o.limit?(o.dir===1?'Buy Limit ต้องต่ำกว่า Ask':'Sell Limit ต้องสูงกว่า Bid'):'ราคาขยับแล้ว โปรดตรวจอีกครั้ง'
 if((o.e-o.sl)*o.dir<=o.spread||(o.tp-o.e)*o.dir<=0)return (o.dir===1?'SL < ราคาเข้า < TP':'TP < ราคาเข้า < SL')+' และระยะ SL ต้องมากกว่า Spread'
 if(margin(o)-pnl(o,o.e-o.dir*o.spread)>state(ac,mid).free)return 'Free Margin ไม่พอรวมต้นทุน Spread'
 if(o.qty>capacity(ac,o,bps))return 'ความเสี่ยงที่ SL เกินงบต่อคำสั่ง'
 return ''
}
function submit(ac,o,mid,t,bps,lock=false){
 const err=check(ac,o,mid,bps,lock)
 if(err)return err
 const item={...o,t,cf:true,bps}
 if(o.limit)ac.pending[s]=item
 else ac.positions[s]=item
 V.log(ac,item,o.limit?'LIMIT':o.dir===1?'LONG':'SHORT',o.e,t)
 return ''
}
function close(ac,mid,t,why='CLOSE',fill){
 const o=ac.positions[s]
 if(!o||!Number.isSafeInteger(mid)||mid<=0)return
 const p=fill??exit(o,mid)
 if(p<1)return
 const net=pnl(o,p)
 ac.cash+=net;delete ac.positions[s]
 V.log(ac,o,why,p,t,net)
}
function tick(ac,mid,t,lock=false,bar=false){
 if(!Number.isSafeInteger(mid)||mid<=0)return
 const l=ac.pending[s]
 if(l&&t>l.t){
  const e=entry(l,mid)
  if(lock)V.cancel(ac,s,t)
  else if((e-l.e)*l.dir<=0){
   delete ac.pending[s]
   const err=submit(ac,{...l,limit:false,e},mid,t,l.bps)
   if(err){ac.pending[s]=l;V.cancel(ac,s,t)}
  }
 }
 const o=ac.positions[s]
 if(!o||t<o.t)return
 const p=exit(o,mid)
 if(p<=0)return
 const hit=(p-o.sl)*o.dir<=0
 if(bar&&hit)close(ac,mid,t,'SL',o.sl)
 else if(state(ac,mid).level<=50)close(ac,mid,t,'STOP OUT')
 else if(hit)close(ac,mid,t,'SL')
 else if((p-o.tp)*o.dir>=0)close(ac,mid,t,'TP',o.tp)
}
function plan(bars,mid,c,bps,rr,context={},features){
 const q=V.plan(bars,bps,rr,false,features)
 if(!q)return null
 const high=Math.max(...bars.slice(-6).map(b=>b.h))
 const short=q.f<q.s&&q.entry<q.s&&q.rsi>22&&q.down>=17&&q.edge<-.0002&&q.pat.dir<=0
 const dir=q.side==='BUY'?1:short?-1:0
 const guard=!!context.block||!!(dir&&context.dir&&context.dir!==dir)
 const side=guard||q.shock||!dir?'WAIT':dir===1?'BUY':'SHORT'
 const longGap=Math.max(q.entry-q.sl,c.spread+2)
 const shortGap=Math.max(c.spread+2,Math.ceil(Math.max(1.6*q.atr,high-q.entry+.15*q.atr)))
 const d=dir||(q.f<q.s?-1:1),gap=d===1?longGap:shortGap
 const e=entry({...c,dir:d},mid)
 return {...q,mid:q.entry,entry:e,dir:d,side,sl:e-d*gap,tp:e+d*Math.round(rr*gap),longGap,shortGap,guard}
}
function draft(ac,q,mid,c,bps,rr,dir,limit=false,limitPrice=null){
 const o={s,cf:true,...c,dir,limit}
 const e=entry(o,mid)
 o.e=limit?(limitPrice??e-dir*Math.max(2,Math.round(e*.002))):e
 const gap=(dir>0?q?.longGap:q?.shortGap)??Math.max(c.spread+2,Math.ceil(mid*.01))
 o.sl=o.e-dir*gap;o.tp=o.e+dir*Math.round(gap*rr)
 o.qty=capacity(ac,o,bps)
 return o
}
function decide(ac,q,mid,c,bps,rr,t){
 const pos=ac.positions[s]
 if(!q||q.side==='WAIT'||Math.abs(mid-q.mid)>q.atr)return
 if(pos?.auto&&pos.dir!==q.dir){close(ac,mid,t,'EXIT');return}
 if(!pos&&!ac.pending[s]){
  const o=draft(ac,q,mid,c,bps,rr,q.dir)
  if(o.qty)submit(ac,{...o,auto:true},mid,t,bps)
 }
}
function backtest(bars,bps,rr,c,events=[]){
 const ac=V.account(),features=V.indicators(bars),curve=[ac.cash],trades=[]
 let dd=0,peak=ac.cash,skipped=0
 for(let i=90;i<bars.length;i++){
  const b=bars[i],ctx=Macro.context(events,b.t),prev=ac.log[0]
  const q=plan(bars.slice(0,i),b.o,c,bps,rr,ctx,features)
  if(q.guard)skipped++
  tick(ac,b.o,b.t)
  if(prev===ac.log[0])decide(ac,q,b.o,c,bps,rr,b.t)
  const pos=ac.positions[s]
  if(pos){
   tick(ac,pos.dir===1?b.l:b.h,b.t,false,true)
   tick(ac,pos.dir===1?b.h:b.l,b.t,false,true)
   if(i===bars.length-1)close(ac,b.c,b.t,'END')
  }
  if(ac.log[0]!==prev&&ac.log[0]?.pnl!=null)trades.push(ac.log[0])
  const value=state(ac,b.c).equity
  peak=Math.max(peak,value);dd=Math.max(dd,1-value/peak);curve.push(value)
 }
 return {curve,dd,trades,skipped,net:ac.cash-curve[0],wins:trades.filter(t=>t.pnl>0).length}
}
root.X={defaults,config,lots,quote,entry,exit,notional,margin,pnl,floating,state,capacity,check,submit,close,tick,plan,draft,decide,backtest}
})(globalThis)
