import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/engine.js'
import './dist/data.js'
import './dist/contracts.js'
import './dist/macro.js'
const s=V.gold,mid=350000,t=Date.UTC(2027,0,1),bps=50
const order=(dir=1,c=X.defaults,m=mid)=>{
 const e=X.entry({...c,dir},m)
 return {...c,s,dir,e,sl:e-dir*1000,tp:e+dir*2000,qty:c.contract,cf:true}
}
test('Long and short pay one spread on a round trip',()=>{
 for(const d of [1,-1]){
  const ac=V.account(),o=order(d)
  assert.equal(X.submit(ac,o,mid,t,bps),'')
  assert.equal(ac.cash,2500000)
  assert.equal(X.state(ac,mid).unreal,-30)
  X.close(ac,mid,t+1)
  assert.equal(ac.cash,2499970)
  assert.equal(ac.log[0].pnl,-30)
  assert.equal(X.state(ac,mid).used,0)
 }
})
test('P/L follows direction and contract size for 0.10 lot',()=>{
 for(const dir of [-1,1]){
  const o={...order(dir),qty:1000}
  assert.equal(X.lots(o),.1)
  assert.equal(X.pnl(o,o.e+200),dir*2000)
  assert.equal(X.pnl(o,o.sl),-10000)
  assert.equal(X.pnl(o,o.tp),20000)
 }
})
test('higher leverage cuts used margin but cannot inflate the stop risk budget',()=>{
 const a=V.account(),o=order(),x={...o,leverage:100}
 assert.equal(X.margin(o),35002)
 assert.equal(X.margin(x),3501)
 assert.equal(X.capacity(a,o,bps),1200)
 assert.equal(X.capacity(a,x,bps),1200)
 assert(X.check(a,{...x,qty:1300},mid,bps))
 assert(X.check(a,{...x,qty:55},mid,bps))
 assert(X.check(a,{...o,leverage:1,qty:800},mid,bps))
})
test('odd-cent spreads and fractional contract ounces reconcile',()=>{
 for(const c of [1,10,100])for(const d of [1,-1])for(const spread of [0,1,3,17,30,137]){
  const a=V.account(),o=order(d,{leverage:20,contract:c,spread})
  o.qty=3*c
  const q=X.quote(mid,spread)
  assert.equal(q.ask-q.bid,spread)
  assert.equal(X.submit(a,o,mid,t,bps),'')
  const floating=X.state(a,mid).unreal
  X.close(a,mid,t+1)
  assert.equal(a.cash-2500000,floating)
 }
})
test('wrong stop side, instant stop and bad limits are blocked',()=>{
 const a=V.account()
 for(const d of [1,-1]){
  const o=order(d)
  for(const patch of [{sl:o.tp},{tp:o.sl},{sl:o.e-d*30},{limit:true},{leverage:0},{qty:-1},{spread:NaN}])assert(X.check(a,{...o,...patch},mid,bps))
 }
})
test('both limits trigger on the correct side and release reserved margin',()=>{
 for(const d of [1,-1]){
  const ac=V.account(),o={...order(d,X.defaults,mid-d*100),limit:true}
  assert.equal(X.submit(ac,o,mid,t,bps),'')
  assert.equal(X.state(ac,mid).held,X.margin(o))
  X.tick(ac,mid-d*99,t+1)
  assert(ac.pending[s])
  X.tick(ac,mid-d*100,t+2)
  assert.equal(ac.positions[s].e,o.e);assert.equal(X.state(ac,mid).held,0)
  X.tick(ac,mid+d*3000,t+3)
  assert.equal(ac.log[0].type,'TP');assert.equal(ac.log[0].pnl,2000)
 }
})
test('short loss uses current ask after gap, exits only once',()=>{
 const a=V.account();X.submit(a,order(-1),mid,t,bps)
 X.tick(a,mid+1100,t+1);X.tick(a,mid+1200,t+2)
 assert.equal(a.log[0].type,'SL');assert.equal(a.log[0].pnl,-1130);assert.equal(a.log.length,2)
})
test('forced liquidation after extreme gap leaves realised balance',()=>{
 const a=V.account(),o={...order(1,{...X.defaults,leverage:1}),qty:700}
 assert.equal(X.submit(a,o,mid,t,bps),'')
 X.tick(a,120000,t+1)
 assert.equal(a.log[0].type,'STOP OUT');assert.equal(X.state(a,120000).level,null)
 assert.equal(a.cash,2500000+a.log[0].pnl)
})
test('calendar lock cancels pending entries but never blocks protective exits',()=>{
 const ac=V.account(),o=order()
 assert(X.submit(ac,o,mid,t,bps,true))
 X.submit(ac,{...order(-1,X.defaults,mid+100),limit:true},mid,t,bps)
 X.tick(ac,mid+100,t+1,true);assert.equal(ac.log[0].type,'CANCEL')
 X.submit(ac,o,mid,t+2,bps)
 X.tick(ac,mid-1200,t+3,true)
 assert.equal(ac.log[0].type,'SL')
})
test('ET calendar switches to daylight time, revised Fed schedule excludes October',()=>{
 assert.equal(Macro.eastern('2027-01-08','08:30'),Date.parse('2027-01-08T20:30:00+07:00'))
 assert.equal(Macro.eastern('2027-06-04','08:30'),Date.parse('2027-06-04T19:30:00+07:00'))
 assert.equal(Macro.eastern('2027-06-09','14:00'),Date.parse('2027-06-10T01:00:00+07:00'))
 assert.equal(Macro.schedule.filter(e=>e.type==='FOMC'&&new Date(e.t).getUTCFullYear()===2027).length,7)
})
test('surprises are signed, contradictory secondary signals are flagged',()=>{
 assert.equal(Macro.assess({type:'CPI',values:[[.2,.4],[.2,.3]]}).dir,-1)
 assert.equal(Macro.assess({type:'NFP',values:[[150,75],[4,4.1],[.3,.2]]}).dir,1)
 assert.equal(Macro.assess({type:'NFP',values:[[150,225],[4,4.2]]}).conflict,true)
 assert.equal(Macro.assess({type:'FOMC',values:[[4,4]],tone:-1}).dir,1)
 assert.equal(Macro.assess({type:'FOMC',values:[[4,4.25]],tone:-1}).conflict,true)
 assert.equal(Macro.assess({type:'CPI',values:[[null,0]]}).incomplete,true)
})
test('manual forecast combines with BLS actuals at matching times only',()=>{
 const actual={type:'NFP',source:'BLS',t,known:t,values:[[null,150]]}
 const user={type:'NFP',source:'manual',t,known:t-5000,values:[[125,null]]}
 assert.deepEqual(Macro.merge([actual],[user])[0].values[0],[125,150])
 assert.equal(Macro.merge([actual],[{...user,t:t+10000}])[0].values[0][1],null)
})
test('macro windows use only information available by decision time',()=>{
 const events=[{type:'FOMC',t,values:[[4,4.25]],known:t+95*60000}]
 const ctx=min=>Macro.context(events,t+min*60000)
 assert.equal(ctx(-31).block,false)
 assert(ctx(-30).lock);assert(ctx(89).lock)
 assert.equal(ctx(91).dir,0);assert.equal(ctx(96).dir,-1);assert.equal(ctx(180).dir,0)
})
test('backtest exercises both sides, reconciles net and blocks event bars',()=>{
 const bars=V.aggregate(D.demo(s,t),5).slice(0,-1)
 const r=X.backtest(bars,bps,2,X.defaults,[{type:'CPI',t:bars[300].t,known:Infinity}])
 assert(r.trades.some(o=>o.dir===1));assert(r.trades.some(o=>o.dir===-1))
 assert.equal(r.skipped,9)
 assert.equal(r.trades.reduce((sum,v)=>sum+v.pnl,0),r.net)
 assert.equal(r.curve.at(-1),2500000+r.net)
})

test('measured gold reaction excludes future closes and missing baselines',()=>{
 const bars=Array.from({length:61},(_,i)=>({t:t+(i-1)*60000,c:300000+100*i}))
 const r=Macro.reaction(bars,t,t+15*60000)
 assert.equal(r[0],300500/300000-1)
 assert.equal(r[1],301500/300000-1)
 assert.equal(r[2],null)
 assert.deepEqual(Macro.reaction(bars.slice(1),t,t+61*60000),[null,null,null])
})
test('bearish AI opens short, rejects conflicting news and protects manual trades',()=>{
 const bars=V.aggregate(D.demo(s,t),5),f=V.indicators(bars),c=X.defaults
 let q,i
 for(i=100;i<bars.length;i++){
  q=X.plan(bars.slice(0,i),bars[i].o,c,50,2,{},f)
  if(q.side==='SHORT'&&Math.abs(bars[i].o-q.mid)<=q.atr)break
 }
 assert(i<bars.length)
 const a=V.account(),p=bars[i].o
 const bad=X.plan(bars.slice(0,i),p,c,50,2,{dir:1},f)
 assert.equal(bad.side,'WAIT')
 X.decide(a,bad,p,c,50,2,t);assert(!a.positions[s])
 X.decide(a,q,p,c,50,2,t)
 assert.equal(a.positions[s].dir,-1);assert(a.positions[s].auto)
 a.positions[s].auto=false
 X.decide(a,{...q,dir:1,side:'BUY'},p,c,50,2,t+1)
 assert.equal(a.positions[s].dir,-1)
})
