import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/data.js'
import {regimes,attach,splitIndexes,compareEnsemble} from './ensemble.mjs'
import {simulate,trainingSet,optimize} from './strategy.mjs'
import {runStrategy} from './strategy-service.mjs'
const minute=60000,t=Date.UTC(2025,1,1)
const limits={loss:2500,streak:3}
const options={months:12,spread:15,fee:0,slip:2,...limits}
const signals=Array.from({length:5},(_,i)=>({t:t+i*5*minute,p:.57}))
test('signals cannot see an unfinished higher bar or rely on an expired one',()=>{
 const ctx=[{t:t+5*minute,dir:1},{t:t+25*minute,dir:-1}]
 const a=attach(signals,ctx,5,signals.map(()=>.45),signals.map(()=>.78))
 assert.deepEqual(a.map(v=>v.regime),[null,1,1,1,null])
 assert(a.every(v=>v.vote===1&&Math.abs(v.p-.60)<1e-12))
 assert.deepEqual(a,attach(signals,ctx.slice(0,1),5,signals.map(()=>.45),signals.map(()=>.78)))
})
test('missing and invalid scores cannot silently substitute a different model',()=>{
 for(const arr of [null,[],[NaN],[1.2]])assert.throws(()=>attach(signals.slice(0,1),[],5,arr,[.7]),/INVALID_MODELS/)
})
test('rising, falling and flat markets use full higher bars only',()=>{
 for(const dir of [1,-1,0]){
  const raw=Array.from({length:23*3+2},(_,i)=>{
   const o=200000+i*dir*10
   return {o,h:o+2,l:o-2,c:o,t:t+i*5*minute,v:0}
  })
  const a=regimes(raw,5,5)
  assert.equal(a.length,3);assert.equal(a.at(-1).dir,dir)
  assert.deepEqual(a,regimes(raw.slice(0,-2),5,5))
  assert.equal(a.at(-1).t,t+23*15*minute)
 }
})
test('native model fold boundaries match logistic training even across gaps',()=>{
 const rows=Array.from({length:100},(_,i)=>({t:i,end:i+6,y:i%7===0?null:i%2}))
 const edges=[50,65,80,100]
 for(const [i,s] of splitIndexes(rows,edges).entries()){
  assert.deepEqual(rows.slice(0,s.stop).filter(v=>v.y!==null),trainingSet(rows,edges[i]))
  assert.equal(s.start,edges[i]);assert.equal(s.until,edges[i+1])
 }
})
test('daily realized loss latches, remains latched on settings changes, resets at ICT midnight',()=>{
 const at=Date.UTC(2026,4,8,16,59)
 let state=LossGuard.settle(null,at,-2500,limits,420)
 assert.equal(state.reason,'DAILY')
 state=LossGuard.settle(state,at,5500,{...limits,loss:5000},420)
 assert.equal(state.reason,'DAILY')
 assert.equal(LossGuard.state(state,at+minute,limits,420).reason,'')
})
test('paper accounts keep auto streak across reloads and ignore manual exits and opening events',()=>{
 const ac=V.account(),auto={auto:true,s:V.gold}
 V.log(ac,auto,'BUY',110,t)
 for(const pnl of [-10,-10,10,-30,-30])V.log(ac,auto,'EXIT',100,t,pnl)
 V.log(ac,{s:V.gold},'SL',90,t,-80000)
 assert.equal(ac.autoLoss.net,-70);assert.equal(ac.autoLoss.losses,2)
 V.log(ac,auto,'SL',80,t,-5)
 assert.equal(LossGuard.account(JSON.parse(JSON.stringify(ac)),t).reason,'STREAK')
 assert.equal(LossGuard.account(V.account(),t).net,0)
})
test('historical guard skips new entries after a realized exit, without truncating losses',()=>{
 const bars=Array.from({length:6},(_,i)=>({t:t+i*minute,o:10000,c:10000,l:9700,h:10200}))
 const inputs=bars.map((b,k)=>({t:b.t,k,atr:100,p:.8,regime:k?1:0,vote:k===1?-1:1}))
 const r=simulate(bars,inputs,minute,minute,t+6*minute,{threshold:60,atr:1,rr:2},options,{loss:150,streak:3})
 assert.equal(r.filtered,2);assert.equal(r.pausedDays,1);assert.equal(r.blocked,2)
 assert.equal(r.trades[1].pause,'DAILY');assert.equal(r.stats.net,-2.04)
})
const bars=D.demo(V.gold,Date.UTC(2025,1,1,12)).slice(-1500)
const input={bars,source:'feed',base:1}
const mock=async(rows,splits,exe,only)=>{
 assert(only)
 const probs=splits.map(s=>rows.slice(s.start,s.until).map(v=>v.x[0]>.2?.8:.2))
 return {status:'READY',models:{'XGBoost + Structure':probs,'LightGBM + Structure':probs}}
}
test('phase 5 paired results match, and holdout price changes cannot influence selection',async()=>{
 const a=await compareEnsemble(input,options,mock),plain=optimize(input,options)
 for(const r of a.results.filter(v=>v.holdout)){
  const ref=plain.results.find(v=>v.m===r.m)
  assert.deepEqual(r.rule,ref.rule);assert.deepEqual(r.reference,ref.holdout)
  assert(r.trades.every(v=>v.confirmed<=v.t&&v.scores.length===3))
 }
 const changed=structuredClone(input)
 for(const b of changed.bars)if(b.t>=a.edges[2])for(const k of ['o','h','l','c'])b[k]+=1000
 const b=await compareEnsemble(changed,options,mock)
 assert.equal(a.selected,b.selected)
 assert.deepEqual(a.results.map(v=>v.validation),b.results.map(v=>v.validation))
})
test('missing Python and malformed limits produce explicit errors',async()=>{
 await assert.rejects(compareEnsemble(input,options,async()=>({status:'NOT_INSTALLED'})),/NOT_INSTALLED/)
 for(const params of [{streak:0},{loss:-1},{streak:21},{mode:'automatic'}]){
  const q=new URLSearchParams({mode:'ensemble',source:'feed',...options,...params})
  assert.equal((await runStrategy({headers:{}},q)).error,'SETTINGS')
 }
})
