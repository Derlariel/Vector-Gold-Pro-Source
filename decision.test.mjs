import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/data.js'
import './dist/decision-core.js'
import {predict} from './decision.mjs'
import {decision} from './decision-service.mjs'
const t=Date.UTC(2026,0,2,12),minute=60000
const q={session:'1_2',symbol:'XAUUSD',t:t+3000,bid:350000,ask:350015,contract:100,leverage:100}
const s={...q,m:5,t,asof:t+1000,scores:[.7,.8,.6],vote:1,p:.7,regime:1,confirmed:t,higher:15,train:300,gap:100}
const data={...q,bars:D.demo(V.gold,t).filter(v=>v.t<=t).slice(-2000)}
const record=(b,v=s,x=q,macro={})=>Decision.record(b,v,x,macro,x.t)
const mock=async(rows,folds,exe,only)=>{
 assert.equal(only,true)
 assert.equal(rows.at(-1).y,null)
 assert(rows.slice(0,-1).every(r=>r.end<=t&&r.y!==null))
 assert.deepEqual(folds,[{stop:rows.length-1,start:rows.length-1,until:rows.length}])
 return {status:'READY',models:{'XGBoost + Structure':[[.75]],'LightGBM + Structure':[[.61]]}}
}
test('forming candle is excluded from all three models and the higher trend',async()=>{
 const r=await predict(data,5,mock)
 assert.equal(r.t,t);assert(r.confirmed<=r.t);assert.equal(r.trainEnd,t)
 const altered=structuredClone(data)
 altered.bars.at(-1).c+=6000;altered.bars.at(-1).h+=6000
 assert.deepEqual(await predict(altered,5,mock),r)
})
test('wait for the next M1 row and reject holes, stale feeds or incomplete models',async()=>{
 await assert.rejects(predict({...data,bars:data.bars.slice(0,-1)},5,mock),/PENDING/)
 await assert.rejects(predict({...data,bars:data.bars.filter(v=>v.t!==t-minute)},5,mock),/GAP/)
 await assert.rejects(predict({...data,t:t-1},5,mock),/STALE/)
 await assert.rejects(predict({...data,stale:true},5,mock),/STALE/)
 await assert.rejects(predict(data,5,async()=>({status:'NOT_INSTALLED'})),/NOT_INSTALLED/)
 await assert.rejects(predict(data,5,async()=>({status:'READY',models:{}})),/INVALID_MODELS/)
})
test('API rejects unsupported, disconnected, stale or busy feeds before fitting',async()=>{
 assert.equal((await decision(60)).error,'TIMEFRAME')
 assert.equal((await decision(1,async()=>{throw Error()})).error,'NO_FEED')
 const request=decision(5,async()=>({...data,stale:true}))
 assert.equal((await decision(1)).error,'BUSY')
 assert.equal((await request).error,'STALE')
 assert.equal((await decision(5,async()=>({...data,bars:data.bars.slice(0,-1)}))).error,'PENDING')
})
test('no cross-session, late, duplicate or stale entries',()=>{
 const b=Decision.book()
 assert.equal(record(b,s,{...q,session:'3_4'}),null)
 assert.equal(record(b,s,{...q,t:t+5*minute}),null)
 assert.equal(Decision.record(b,s,q,{},t+19000),null)
 assert.equal(record(b,s,{...q,t:t+94000}).reason,'LATE')
 assert.equal(record(b),null)
 assert.equal(b.total,1)
})
test('each direction respects voting, higher frame, spread and macro safeguards',()=>{
 for(const [change,macro,reason] of [
  [{p:.52},{},'SCORE'],[{regime:0},{},'SIDEWAYS'],[{regime:null},{},'CONTEXT'],[{vote:-1},{},'VOTE'],
  [{regime:-1},{},'TREND'],[{gap:15},{},'SPREAD'],[{}, {block:true},'NEWS'],[{}, {dir:-1},'NEWS_DIR']
 ]){
  const row=record(Decision.book(),{...s,...change},q,macro)
  assert.equal(row.reason,reason);assert.equal(row.action,'WAIT');assert.equal(row.sl,undefined)
 }
})
test('buy follows next ask, exits on bid even after another logged WAIT',()=>{
 const b=Decision.book(),r=record(b)
 assert.deepEqual([r.action,r.entry,r.sl,r.tp],['BUY',350015,349915,350215])
 for(let i=1;i<=5;i++)Decision.tick(b,{...q,t:q.t+i*minute})
 const next=t+5*minute
 assert.equal(record(b,{...s,t:next,asof:next+1},{...q,t:next+5000}).reason,'OPEN')
 assert(Decision.tick(b,{...q,t:next+7000,bid:350300,ask:350315}))
 assert.equal(r.outcome,'TP');assert.equal(b.net,200);assert.equal(b.closed,1)
 const lines=Decision.csv(b).split('\r\n')
 assert.equal(lines.length,3);assert(lines.every(x=>x.split(',').length===23))
 assert(!lines.join('').includes(q.session))
})
test('short exits at ask including adverse gap, and loss guard blocks new entries',()=>{
 const b=Decision.book(),r=record(b,{...s,p:.25,regime:-1,vote:-1})
 assert.deepEqual([r.action,r.entry,r.sl,r.tp],['SELL',350000,350100,349800])
 Decision.tick(b,{...q,t:q.t+1000,bid:352500,ask:352515})
 assert.equal(r.outcome,'SL');assert.equal(r.pnl,-2515)
 assert.equal(record(b,{...s,t:t+5*minute},{...q,t:q.t+5*minute}).reason,'DAILY')
})
test('time exit realizes spread only once and missing quotes never manufacture fills',()=>{
 const b=Decision.book(),r=record(b,{...s,m:1})
 for(let i=1;i<=6;i++)Decision.tick(b,{...q,t:q.t+i*minute})
 assert.equal(r.outcome,'TIME');assert.equal(r.pnl,-15)
 const other=Decision.book(),x=record(other)
 Decision.tick(other,{...q,t:q.t+91000,bid:360000})
 assert.equal(x.outcome,'OPEN');assert(x.recovering);assert.equal(other.closed,0)
 Decision.tick(other,{...q,t:q.t+92000,bid:349800,ask:349815})
 assert.equal(x.outcome,'RECOVERY');assert.equal(other.recoveryNet,-215)
 assert.equal(other.closed,0);assert.equal(other.recovered,1)
})
test('baht example separates margin, opening spread and risk, handles zero inputs',()=>{
 const a={...q,baht:300,rate:34.06,gap:500,risk:1}
 const b=Decision.budget(a)
 assert.equal(b.oz,1);assert.equal(b.allowance,3);assert.equal(b.spread.toFixed(2),'5.11')
 assert.equal(b.margin.toFixed(2),'1192.15');assert.equal(b.loss.toFixed(2),'170.30')
 assert.equal(b.reason,'MARGIN');assert.equal(Decision.budget({...a,baht:2000}).reason,'RISK')
 assert.equal(Decision.budget({...a,baht:18000}).reason,'CHECK')
 assert.equal(Decision.budget({...a,leverage:0}),null)
 assert.equal(Decision.budget({...a,rate:0}),null)
})
