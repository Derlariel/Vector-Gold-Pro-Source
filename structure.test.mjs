import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/data.js'
import './dist/structure.js'
import {experiment,prepare,evaluate} from './ml-lab.mjs'
const scan=a=>Structure.scan(a.map(([h,l,c,o=c],t)=>({t,h,l,c,o})),1)
const pivot=[[10,7,9],[11,6,8],[14,4,10],[12,7,9],[11,8,10,11]]
const up=[...pivot,[16,9,15,10]]
test('pivot is known only after two closing neighbours and is consumed once',()=>{
 const s=scan([...up,[18,11,17],[17,9,16],[15,9,14]])
 assert.equal(s[3].high,null)
 assert.deepEqual(s[4].high,{price:14,t:4,tag:'H'})
 assert.equal(s[4].low.price,4)
 assert.equal(s[5].events[0].kind,'BOS')
 assert(s[5].high.broken)
 assert.equal(s[6].events.length,0)
 assert.equal(s[8].high.tag,'HH')
})
test('reversals require a close, sweeps do not flip bias',()=>{
 const s=scan([...up,[15,3,6],[10,1,3]])
 assert.equal(s[6].bias,1);assert.equal(s[6].sweep.dir,1)
 assert.equal(s[7].CHoCH.dir,-1);assert.equal(s[7].bias,-1)
 assert.equal(scan([...pivot,[16,7,13]]).at(-1).sweep.dir,-1)
 assert.equal(scan([...pivot,[16,3,12]]).at(-1).sweep.dir,0)
})
test('OB begins at the break and ends on a close through its far side',()=>{
 const s=scan([...up,[13,6,9],[10,5,7]])
 assert.equal(s[4].zones[0],null)
 assert.deepEqual(s[5].zones[0],{kind:'OB',dir:1,i:5,t:5,low:8,high:11})
 assert(s[6].zones[0])
 assert.equal(s[7].zones[0],null)
})
test('bull and bear gaps survive partial fills and expire on full touches',()=>{
 const a=[[5,3,5],[8,4,7],[10,7,9],[9,6,8],[7,5,6]]
 const b=a.map(([h,l,c])=>[20-l,20-h,20-c])
 for(const [bars,index] of [[a,2],[b,3]]){
  const s=scan(bars)
  assert(s[2].zones[index]&&s[3].zones[index]);assert.equal(s[4].zones[index],null)
 }
})
test('60-bar expiry and missing timestamps clear structural state',()=>{
 const s=scan([...up,...Array(60).fill([16,10,12])])
 assert(s.at(-2).zones[0]);assert.equal(s.at(-1).zones[0],null)
 const bars=up.map(([h,l,c,o=c],t)=>({h,l,c,o,t}))
 const last=Structure.scan([...bars,{t:10,h:21,l:20,c:21,o:20}],1).at(-1)
 assert.equal(last.high,null)
 assert.deepEqual(Structure.features(last,1),Array(10).fill(0))
})
const bars=D.demo(V.gold,Date.UTC(2026,0,2,12)).slice(-880)
const snapshot={bars,spread:15,asof:bars.at(-1).t}
test('scanning longer history never revises earlier states or features',()=>{
 const s=Structure.scan(bars,60000)
 for(const n of [5,107,437,815])assert.deepEqual(Structure.scan(bars.slice(0,n),60000),s.slice(0,n))
 const ds=prepare(snapshot,1)
 for(const row of ds.rows){
  assert.equal(row.extra.length,10);assert(row.extra.every(Number.isFinite))
  assert.deepEqual(row.extra,Structure.features(s[row.i],ds.indicators[row.i].atr).map(x=>Math.max(-6,Math.min(6,x))))
 }
})
test('paired candidates see identical windows and signed Brier differences',async()=>{
 const r=await experiment(snapshot,1,async(rows,splits)=>{
  assert(rows.every(x=>x.x.length===23))
  const models={}
  for(const name of ['XGBoost','LightGBM'])for(const suffix of ['',' + Structure']){
   models[name+suffix]=splits.map(f=>f.test.map(()=>suffix?.48:.5))
  }
  return {status:'READY',models}
 })
 assert.equal(r.results.length,8)
 for(const m of r.results.filter(x=>x.change)){
  const b=r.results.find(x=>x.name+' + Structure'===m.name)
  for(const stage of ['v1','v2','holdout'])for(const k of ['n','start','end'])assert.equal(m[stage][k],b[stage][k])
  assert.equal(m.change.holdout,m.holdout.brier-b.holdout.brier)
 }
})
test('thresholds include exactly 40/60 and count signals before overlap',()=>{
 const rows=[0,1,2,3].map(t=>({t,end:t+6,y:1,delta:50}))
 const s=evaluate(rows,[.6,.4,.599,.401],15,1)
 assert.deepEqual([s.minUp,s.maxUp,s.longSignals,s.shortSignals,s.trades],[.4,.6,1,1,1])
})
