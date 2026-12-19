import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import './dist/guard.js'
import './dist/engine.js'
import './dist/contracts.js'
import './dist/safety.js'
import './dist/decision-core.js'
import './dist/capital.js'
import {quoteOf,requestCheck} from './free-data.mjs'
const t=Date.UTC(2026,11,19,0,0)
const q={t:t+2000,bid:364985,ask:365000,session:'1_2',symbol:'XAUUSD'}
const s={t,m:5,session:q.session,symbol:q.symbol,asof:t+1000,gap:500,p:.7,scores:[.7,.8,.6],regime:1,vote:1}
function start(){
 const live=Decision.book(),small=Capital.create()
 const row=Decision.record(live,s,q,{},q.t)
 assert(Capital.accept(small,row,q,q.t))
 return {live,small}
}
test('a 91 second gap settles at next executable Bid without erasing the loss',()=>{
 const {live,small}=start()
 const next={...q,t:q.t+91000,bid:364500,ask:364515}
 assert(Decision.tick(live,next));assert(Capital.tick(small,next))
 assert.equal(live.net,-500);assert.equal(live.closed,0);assert.equal(live.recovered,1)
 const a=small.accounts[0]
 assert.equal(a.cash,29829);assert.equal(a.recovered,1);assert.equal(a.closed,0)
 assert.equal(Safety.progress(a).missing,1)
 assert.equal(Decision.tick(live,next),false);assert.equal(Capital.tick(small,next),false)
})
test('restart preserves exposure until a fresh same-symbol quote, even after a session change',()=>{
 const {live,small}=structuredClone(start())
 Decision.interrupt(live);Capital.tick(small,null)
 for(const invalid of [{...q,t:q.t+1000,stale:true},{...q,t:q.t+1000,symbol:'GOLD'},q]){
  Decision.tick(live,invalid);Capital.tick(small,invalid)
  assert(small.accounts[0].pos);assert.equal(live.net,0)
 }
 const next={...q,t:q.t+3000,session:'2_2',bid:362000,ask:362015}
 Decision.tick(live,next);Capital.tick(small,next)
 assert.equal(live.net,-3000);assert.equal(live.guard.reason,'DAILY')
 assert.equal(small.accounts[0].cash,28978)
 assert.equal(small.accounts[0].guard.reason,'DAILY')
})
test('short recovery uses Ask, no price improvement on TP',()=>{
 const live=Decision.book()
 const r=Decision.record(live,{...s,p:.2,regime:-1,vote:-1},q,{},q.t)
 Decision.interrupt(live)
 Decision.tick(live,{...q,t:q.t+1000,bid:362000,ask:362015})
 assert.equal(r.exit,r.tp);assert.equal(live.recovered,1)
})
test('pauses stop entries without suppressing exits or accepting duplicate signals',()=>{
 const b=Decision.book()
 const r=Decision.record(b,s,q,{safety:'HALT'},q.t)
 assert.equal(r.reason,'HALT');assert.equal(r.action,'WAIT')
 assert.equal(Decision.record(b,s,q,{},q.t),null)
 const {live}=start()
 assert(Decision.tick(live,{...q,t:q.t+500,bid:364300,ask:364600}))
 assert.equal(live.net,-700)
})
test('auto-bar claims survive a reload, cover rejected and duplicate trigger attempts',()=>{
 const a={}
 assert(Safety.claim(a,'XAUUSD',5,t))
 const b=JSON.parse(JSON.stringify(a))
 assert(!Safety.claim(b,'XAUUSD',5,t));assert(!Safety.claim(b,'XAUUSD',5,t-300000))
 assert(Safety.claim(b,'XAUUSD',5,t+300000))
})
test('spread and outlier filters reject stale and unconfirmed moves',()=>{
 assert.equal(Safety.market(q,q.t),'')
 assert.equal(Safety.market({...q,ask:q.bid+51},q.t),'WIDE')
 assert.equal(Safety.market(q,q.t+15001),'STALE')
 const jump={...q,t:q.t+1000,bid:355000,ask:355020}
 assert(!Safety.check(jump,q));assert(!Safety.check(jump,q))
 assert(Safety.check({...jump,t:jump.t+1000},q))
})
test('review criteria count distinct ICT days and penalize interruptions, mixed settings and drawdown',()=>{
 const a={cash:30000}
 for(let i=0;i<200;i++){
  Safety.observe(a,t+Math.floor(i/4)*86400000,'v1')
  Safety.settle(a,i%2?200:-100,false)
 }
 assert.equal(Safety.progress(a).days,50);assert(!Safety.progress(a).review)
 for(let i=50;i<60;i++)Safety.observe(a,t+i*86400000,'v1')
 assert(Safety.progress(a).review)
 const x=structuredClone(a);Safety.settle(x,0,true);assert(!Safety.progress(x).review)
 const y=structuredClone(a);Safety.equity(y,20000);assert(!Safety.progress(y).review)
 Safety.observe(a,t+61*86400000,'v2');assert(!Safety.progress(a).review)
})
test('demo ticket enforces the reported lot, tick and stop constraints',()=>{
 const ac=V.account()
 const broker={ok:true,min:.01,max:10,step:.01,tick:.01,stop:.10,contract:100}
 const draft={s:V.gold,cf:true,contract:100,leverage:100,spread:15,e:365000,sl:364500,tp:366000,dir:1,qty:100}
 const check=patch=>X.check(ac,{...draft,broker:{...broker,...patch}},364992,50)
 assert.equal(check({}),'')
 assert.match(check({min:.02}),/Lot/)
 assert.match(check({stop:6}),/Stop/)
 assert.match(check({tick:.03}),/Tick/)
 assert.match(check({contract:10}),/สัญญา/)
})
test('legacy and extended demo snapshots are distinguished and stale checks hidden',()=>{
 const prefix='DEMO;1_2;XAUUSD;'+t/1000+';'+t+';3650;3650.2;100;100'
 const spec=';V2;USD;0.01;100;0.01;0.01;0.1;36.5;36.4;'+t/1000+';5;500;5;5'
 assert.equal(quoteOf(prefix,t).spec,null)
 let r=quoteOf(prefix+spec,t)
 assert.equal(r.spec.min,.01);assert.equal(r.spec.check.sellLoss,5)
 assert.equal(quoteOf(prefix+spec.replace('0.01','NaN'),t).spec.ok,false)
 assert.equal(quoteOf(prefix+spec.replace(String(t/1000),String(t/1000-300)),t).spec.check,null)
 assert.throws(()=>quoteOf(prefix.replace('DEMO','REAL')+spec,t))
})
test('only a bounded SL distance is published, never an order',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'vector-test-'))
 try{
  assert(await requestCheck(s,dir))
  assert(!(await requestCheck({...s,session:'../1_2'},dir)))
  assert(!(await requestCheck({...s,gap:0},dir)))
  assert.equal(await readFile(join(dir,'check.csv'),'utf8'),'1_2;XAUUSD;'+t/1000+';5;500')
 }finally{await rm(dir,{recursive:true,force:true})}
 const ea=await readFile(new URL('./VectorSafetyFeed.mq5',import.meta.url),'utf8')
 assert.match(ea,/ACCOUNT_TRADE_MODE_DEMO/);assert.match(ea,/OrderCalcMargin/);assert.match(ea,/OrderCalcProfit/)
 assert.doesNotMatch(ea,/OrderSend|CTrade|#import|ACCOUNT_LOGIN|ACCOUNT_PASSWORD|WebRequest/)
})
