import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/guard.js'
import './dist/decision-core.js'
import './dist/capital.js'
const C=Capital,t=Date.UTC(2026,5,3,8),minute=60000
const quote={t:t+2000,session:'1_2',symbol:'XAUUSD',bid:364985,ask:365000}
const cfg=C.defaults
function signal(q=quote,dir=1,gap=500){
 const s={session:q.session,symbol:q.symbol,m:1,t:Math.floor(q.t/minute)*minute,asof:q.t-1000,
  gap,p:dir===1?.8:.2,scores:dir===1?[.7,.8,.9]:[.3,.2,.1],vote:dir,regime:dir}
 return Decision.record(Decision.book(),s,q,{},q.t)
}
function start(c=cfg,dir=1,gap=500){
 const b=C.create(c)
 assert(C.accept(b,signal(quote,dir,gap),quote,quote.t))
 return b
}
test('4 isolated baht accounts start at 1% with 0.01-lot steps',()=>{
 const b=start()
 assert.deepEqual(b.accounts.map(a=>a.cash),[30000,50000,100000,300000])
 assert.deepEqual(b.accounts.map(a=>a.pos.budget),[300,500,1000,3000])
 assert.deepEqual(b.accounts.map(a=>a.pos.steps),[1,2,5,17])
 assert.deepEqual(b.accounts.map(a=>a.pos.risk),[171,341,852,2896])
 assert.deepEqual(b.accounts.map(a=>C.floating(a.pos,quote)),[-6,-11,-26,-87])
})
test('one real decision row can be rejected by 3 portfolios while 1 qualifies',()=>{
 const b=start({...cfg,contract:10})
 assert.deepEqual(b.accounts.map(a=>a.denied),[1,1,1,0])
 assert.deepEqual(b.log.map(v=>v.reason),['PASS','RISK','RISK','RISK'])
 assert.equal(b.accounts[3].pos.steps,1)
 const normal=start({...cfg,contract:100})
 assert.deepEqual(normal.log.map(v=>v.reason),['RISK','BOTH','BOTH','BOTH'])
 assert(normal.accounts.every(a=>!a.pos))
})
test('risk and margin boundaries reject a single satang over budget',()=>{
 const a=C.create().accounts[0],c={...cfg,fx:300000}
 const plan=gap=>C.plan(a,c,quote,1,gap)
 assert.equal(plan(1000).steps,1)
 assert.equal(plan(1001).reason,'RISK')
 assert.equal(plan(1001).minRisk,301)
 assert.equal(plan(15).reason,'STOP')
 assert.equal(C.plan(a,{...cfg,leverage:1},quote,1,500).reason,'MARGIN')
 assert.equal(C.plan(a,{...cfg,bps:0},quote,1,500).reason,'INVALID')
 assert.equal(C.plan(a,{...cfg,bps:201},quote,1,500).reason,'INVALID')
})
test('property check: no accepted risk or margin exceeds available budget',()=>{
 for(const contract of [1,10,100])for(const leverage of [2,20,100])for(const bps of [10,50,100,200]){
  const c={...cfg,contract,leverage,bps}
  for(const a of C.create().accounts)for(let gap=16;gap<2000;gap+=61)for(const dir of [1,-1]){
   const p=C.plan(a,c,quote,dir,gap)
   if(!p.steps)continue
   assert(p.risk<=p.budget&&p.budget<=Math.floor(a.cash*bps/10000))
   assert(p.margin+p.spread<=a.cash)
   const n=p.steps+1
   const amount=v=>Math.ceil(v*n*contract*c.fx/1e6)
   assert(amount(gap)>p.budget||Math.ceil(p.entry*n*contract*c.fx/(1e6*leverage))+amount(15)>a.cash)
  }
 }
})
test('gaps use executable prices and freeze the original contract and FX on both sides',()=>{
 for(const dir of [1,-1]){
  const b=start(cfg,dir)
  const a=b.accounts[0],p=a.pos,exit=p.sl-200*dir
  b.cfg={...cfg,contract:100,fx:500000}
  const bid=dir===1?exit:exit-15
  assert(C.tick(b,{...quote,t:quote.t+1000,bid,ask:bid+15}))
  assert.equal(a.cash,30000-239)
  assert.equal(a.closed,1);assert.equal(a.pos,null)
  assert.equal(b.log[0].reason,'SL')
  assert.equal(b.log[0].contract,1)
 }
})
test('paused entries still track existing positions and do not charge spread twice',()=>{
 const b=start()
 b.enabled=false
 for(let i=1;i<=6;i++)C.tick(b,{...quote,t:quote.t+i*minute})
 assert.equal(b.accounts[0].cash,29994)
 assert.equal(b.log[0].reason,'TIME')
 const q={...quote,t:quote.t+7*minute}
 assert(!C.accept(b,signal(q),q,q.t))
 assert(b.accounts.every(a=>!a.pos))
})
test('sell TP is evaluated against ask and gains are rounded down',()=>{
 const b=start(cfg,-1,501)
 const tp=b.accounts[0].pos.tp
 assert(!C.tick(b,{...quote,t:quote.t+1000,bid:tp-1,ask:tp+14}))
 assert(C.tick(b,{...quote,t:quote.t+2000,bid:tp-30,ask:tp-15}))
 assert.equal(b.accounts[0].cash,30341)
 assert.equal(b.log[0].reason,'TP')
})
test('daily and streak protection survives reload, limits sizing, resets next ICT day',()=>{
 const b=start({...cfg,bps:200})
 const a=b.accounts[0]
 const stop=a.pos.sl
 C.tick(b,{...quote,t:quote.t+1000,bid:stop,ask:stop+15})
 assert.equal(a.cash,29489)
 assert.equal(C.allowance(a,b.cfg,quote.t+2000),389)
 a.guard={...a.guard,losses:3,reason:'STREAK'}
 const copy=JSON.parse(JSON.stringify(a))
 assert.equal(C.plan(copy,b.cfg,quote,1,500).reason,'STREAK')
 assert.equal(C.plan(copy,b.cfg,{...quote,t:t+9*3600000},1,500).reason,'PASS')
 const other=b.accounts[1]
 other.guard={...other.guard,net:-other.limit,reason:''}
 assert.equal(C.plan(other,b.cfg,quote,1,500).reason,'DAILY')
})
test('stale, duplicated, mismatched and WAIT decisions do not open or double count',()=>{
 const b=C.create(),row=signal()
 assert(!C.accept(b,row,quote,quote.t+15001))
 assert(!C.accept(b,row,{...quote,session:'other'},quote.t))
 assert(C.accept(b,{...row,reason:'NEWS',action:'WAIT',dir:0,outcome:'SKIP'},quote,quote.t))
 assert(!C.accept(b,row,quote,quote.t))
 assert(b.accounts.every(a=>!a.pos&&!a.denied));assert.equal(b.total,4)
 const c=C.create()
 assert(C.accept(c,{...row,sl:row.sl+10},quote,quote.t))
 assert(c.accounts.every(a=>!a.pos&&a.denied===1))
})
test('open positions are not replaced and a valid price after a gap settles only once',()=>{
 const b=start(),q={...quote,t:quote.t+minute}
 assert(C.accept(b,signal(q),q,q.t))
 assert.equal(b.log[0].reason,'OPEN')
 assert(C.tick(b,null))
 assert(b.accounts.every(a=>a.pos.recovering&&!a.closed&&a.cash===a.seed*100))
 assert(C.tick(b,{...q,t:quote.t+91000}))
 assert(b.accounts.every(a=>!a.pos&&!a.closed&&a.cash<a.seed*100&&a.recovered===1))
 assert.equal(b.log[0].reason,'RECOVERY')
 assert(!C.tick(b,null))
})
test('CSV and storage retain recent events without leaking broker session identifiers',()=>{
 const b=start()
 const csv=C.csv(b)
 assert(!csv.includes(quote.session))
 assert(csv.split('\r\n').every(r=>r.split(',').length===26))
 C.tick(b,null)
 C.tick(b,{...quote,t:quote.t+2000})
 for(let i=1;i<=205;i++){
  const q={...quote,t:quote.t+i*minute}
  C.accept(b,{...signal(q),reason:'SCORE',action:'WAIT'},q,q.t)
 }
 assert.equal(b.log.length,800)
 assert.equal(b.total,828)
})
