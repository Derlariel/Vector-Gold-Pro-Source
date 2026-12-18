import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/data.js'
import {prepare,folds,logistic,experiment,evaluate,nativeModels} from './ml-lab.mjs'
import {requestLab} from './ml-service.mjs'
const bars=D.demo(V.gold,Date.UTC(2026,4,8,12)).slice(-1060)
const data={bars,spread:20,asof:bars.at(-1).t+23000}
const ds=prepare(data,1),parts=folds(ds.rows)
const optionalOff=async()=>({status:'NOT_INSTALLED'})
test('no model sees an unfinished target or current candle',()=>{
 assert.equal(ds.bars.at(-1).t,bars.at(-2).t)
 assert.equal(ds.rows.at(-1).end,ds.bars.at(-1).t)
 assert.deepEqual(prepare({...data,bars:bars.slice(0,-1)},1),ds)
 for(const row of ds.rows)assert.equal(row.end-row.t,360000)
})
test('each validation and holdout boundary drops overlapping labels',()=>{
 for(const f of parts){
  assert.equal(f.start-f.stop,6)
  assert(f.train.at(-1).end<f.test[0].t)
 }
 assert.equal(parts[1].until,parts[2].stop)
 assert(parts[1].test.at(-1).end<parts[2].test[0].t)
 assert.equal(parts.at(-1).until,ds.rows.length)
})
test('perturbing holdout prices cannot affect selection or earlier predictions',async()=>{
 const altered=structuredClone(data)
 for(const bar of altered.bars)if(bar.t>parts[2].test[0].t)for(const k of ['o','c','h','l'])bar[k]+=7500
 const before=await experiment(data,1,optionalOff),after=await experiment(altered,1,optionalOff)
 assert.equal(before.selected,after.selected)
 assert.deepEqual(before.results.map(r=>r.validation),after.results.map(r=>r.validation))
})
test('one missing minute removes any labelled window crossing that gap',()=>{
 const gap=bars[640].t
 const result=prepare({...data,bars:bars.filter(b=>b.t!==gap)},5)
 const bucket=Math.floor(gap/300000)*300000
 assert(!result.bars.some(b=>b.t===bucket))
 assert(!result.rows.some(r=>r.t<=bucket&&r.end>=bucket))
})
test('scores are deterministic and forecast labels are not inputs',()=>{
 const {train,test}=parts[0]
 const p=logistic(train,test)
 assert.deepEqual(p,logistic(train,test.map(r=>({...r,y:1-r.y}))))
 assert(p.every(v=>v>=0&&v<=1))
})
test('Brier, non-overlap and round-trip spread are applied consistently',()=>{
 const sample=[{t:0,end:6,y:1,delta:100},{t:1,end:7,y:0,delta:1200},{t:6,end:12,y:0,delta:-50}]
 const e=evaluate(sample,[1,0,0],20,1)
 assert.equal(e.trades,2);assert.equal(e.net,1.1);assert.equal(e.brier,0);assert.equal(e.balanced,1)
 const no=evaluate(sample,[.5,.5,.5],20,1)
 assert.equal(no.brier,.25);assert.equal(no.net,null);assert.equal(no.winRate,null)
 assert.throws(()=>evaluate(sample,[1,null,1],20,1),/PROBABILITIES/)
})
test('optional libraries are never simulated when missing',async()=>{
 const x=await experiment(data,1,optionalOff)
 assert.deepEqual(x.results.map(r=>r.name),['Base rate','k-NN','Logistic Regression','Logistic Regression + Structure'])
 const r=await nativeModels(ds.rows,parts,'definitely-missing-python')
 assert.equal(r.status,'NOT_INSTALLED')
})
test('inconsistent external outputs fail closed',async()=>{
 await assert.rejects(experiment(data,1,async()=>({status:'READY',models:{XGBoost:[[1],[1],[1]],LightGBM:[]}})),/INVALID_PROBABILITIES/)
})
test('no-feed, stale, invalid timeframe or too few labels are explicit',async()=>{
 assert.equal((await requestLab(0)).error,'TIMEFRAME')
 assert.equal((await requestLab(1,async()=>{throw Error('no csv')})).error,'NO_FEED')
 assert.equal((await requestLab(1,async()=>({stale:true}))).error,'STALE')
 await assert.rejects(experiment(data,60,optionalOff),/TOO_SHORT/)
})
test('ML worker is isolated and rejects concurrent training jobs',async()=>{
 const load=async()=>({bars,t:data.asof,bid:350000,ask:350020})
 const running=requestLab(1,load)
 assert.equal((await requestLab(1,load)).error,'BUSY')
 const report=await running
 assert.equal(report.horizon,6);assert.equal(report.samples,ds.rows.length)
 assert(!('bars' in report));assert(!('model' in report))
})
