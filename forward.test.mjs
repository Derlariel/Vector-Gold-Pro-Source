import {test} from 'node:test'
import assert from 'node:assert/strict'
import './dist/engine.js'
import './dist/contracts.js'
import './dist/data.js'
import './dist/macro.js'
import './dist/forward.js'
const s=V.gold,t=Date.UTC(2026,11,18,10),cfg={...X.defaults,spread:15}
const bars=D.demo(s,t).slice(-720)
const latest=bars.at(-1),time=latest.t
const frame=(delta=0,mid=latest.c,spread=15)=>({t:time+delta,mid,spread})
function make(){return Forward.start(time,cfg,50,2,[1])}
function position(run,dir=1){
 const ac=run.tracks[0].ac,o=X.draft(ac,null,latest.c,cfg,50,2,dir)
 o.qty=100;o.sl=o.e-dir*200;o.tp=o.e+dir*400
 assert.equal(X.submit(ac,{...o,auto:true},latest.c,time,50),'')
 return o
}
test('independent portfolios with no retroactive trades at startup',()=>{
 const r=Forward.start(time,cfg,50,2)
 assert.equal(r.tracks.length,4)
 position(r);assert(!r.tracks[1].ac.positions[s])
 assert.equal(r.count,0);assert.equal(r.ticks,0)
})
test('one evaluation per closed candle despite duplicate or out-of-order ticks',()=>{
 const r=make()
 for(const n of [100,60000,60000,45000,61000])Forward.sample(r,frame(n),bars)
 assert.equal(r.ticks,3);assert.equal(r.tracks[0].checks,1)
 assert.equal(r.rows.length,1);assert.equal(r.rows[0].bar,time)
})
test('new forming bar does not leak into the signal',()=>{
 const a=make(),b=make()
 Forward.sample(a,frame(60000),bars)
 Forward.sample(b,frame(60000),[...bars,{...latest,t:time+60000,c:1,h:9e7}])
 assert.deepEqual(a.rows,b.rows)
})
test('gold calendar lock produces a decision log and no orders',()=>{
 const r=make()
 Forward.sample(r,frame(60000),bars,{lock:{type:'NFP'},block:true})
 assert.match(r.rows[0].reason,/NFP/);assert.equal(r.tracks[0].ac.log.length,0)
})
test('open mark reflects the current spread, frozen marks never create exits',()=>{
 const r=make();position(r)
 Forward.sample(r,frame(50,latest.c,35),bars)
 const x=Forward.summary(r.tracks[0])
 assert.equal(x.open,-25);assert.equal(x.net,-25);assert.equal(x.realized,0)
 assert.equal(x.rate,null);assert(x.dd>0)
 Forward.stop(r);assert(!Forward.sample(r,frame(100,latest.c+2000),bars))
 assert.equal(r.tracks[0].trades,0)
})
test('long and short stops reconcile with observed gap prices',()=>{
 for(const dir of [1,-1]){
  const r=make();position(r,dir)
  Forward.sample(r,frame(5000,latest.c-dir*300),bars)
  assert.equal(r.rows[0].action,'SL')
  const out=Forward.summary(r.tracks[0])
  assert.equal(out.net,-315);assert.equal(out.open,0)
  assert.equal(out.realized,r.rows[0].net);assert.equal(out.rate,0)
 }
})
test('one TP counted at candle boundary, no reentry on same tick',()=>{
 const r=make();position(r)
 Forward.sample(r,frame(60000,latest.c+700),bars)
 assert.equal(r.rows.length,1);assert.equal(r.rows[0].action,'TP')
 assert.equal(r.tracks[0].wins,1)
 assert.equal(Forward.summary(r.tracks[0]).realized,400)
 assert(!r.tracks[0].ac.positions[s])
})
test('stale feed stops test and does not synthesize missing exits',()=>{
 const r=make();position(r)
 assert.equal(Forward.sample(r,frame(91000,latest.c+900),bars),false)
 assert.equal(r.ended,time);assert.equal(r.tracks[0].trades,0)
})
test('CSV exports journal in time order including signal and execution spread',()=>{
 const r=make();position(r,-1)
 Forward.sample(r,frame(3000,latest.c-800),bars)
 Forward.sample(r,frame(60000),bars,{lock:{type:'CPI'},block:true})
 const lines=Forward.csv(r).split('\r\n')
 assert.equal(lines.length,4);assert.match(lines[3],/summary/);assert(lines.every(l=>l.split(',').length===lines[0].split(',').length));assert.match(lines[1],/TP/);assert.match(lines[1],/"0.15"/);assert.match(lines[2],/CPI/)
})
test('when history is missing, a stale plan never gets traded',()=>{
 const r=make()
 Forward.sample(r,frame(60000),bars.slice(0,-2))
 assert.equal(r.rows[0].action,'SKIP');assert.equal(r.tracks[0].ac.log.length,0)
})
