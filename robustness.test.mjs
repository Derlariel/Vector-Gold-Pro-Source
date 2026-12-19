import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {archive,fromCSV,verifyOverlap} from './strategy-data.mjs'
import {historyWindow,monteCarlo,walk} from './robustness.mjs'
import {publicHistory,runStrategy} from './strategy-service.mjs'
const input=await archive(),hour=3600000
const options={mode:'walk',months:36,threshold:55,spread:15,slip:2,fee:0}
test('pinned archive includes full H1 candles, reports real bounds and skips final record',()=>{
 const {info,edges}=historyWindow(input,60)
 assert.equal(info.count,29435)
 assert.equal(info.start,Date.UTC(2017,2,6,1))
 assert.equal(info.end,Date.UTC(2022,2,4,23))
 assert.equal(info.days.at(-1)[1],1967.33)
 assert.equal(info.short,false)
 assert(info.ready)
 assert.equal(edges.length,9)
 assert(historyWindow({...input,bars:input.bars.slice(-18500)},60).info.short)
 assert(!historyWindow({...input,bars:input.bars.slice(-9000)},36).info.ready)
 const gap={...input,bars:input.bars.filter((_,i)=>i<20000||i>20200)}
 assert(!historyWindow(gap,36).info.ready)
})
test('H1 CSV rejects wrong timeframe and incomplete candles do not pass overlap verification',()=>{
 const bars=input.bars.slice(0,110)
 const csv=['<DATE>,<TIME>,<OPEN>,<HIGH>,<LOW>,<CLOSE>',...bars.map(b=>new Date(b.t).toISOString().slice(0,19).replace('T',',')+',1100,1200,1000,1100')].join('\n')
 assert.equal(fromCSV(csv,60).bars.length,109)
 assert.throws(()=>fromCSV(csv),/INVALID_HISTORY/)
 const byMinute=bars.flatMap(b=>Array.from({length:60},(_,i)=>({...b,t:b.t+i*60000})))
 assert.equal(verifyOverlap(byMinute.slice(1),bars,60),109)
 assert.throws(()=>verifyOverlap(byMinute,[{...bars[0],h:1},...bars.slice(1)],60),/CACHE_MISMATCH/)
})
test('Monte Carlo is deterministic, includes first loss and does not infer risk on sparse histories',()=>{
 const series=Array.from({length:25},()=>({pnl:-100}))
 assert.equal(monteCarlo(series.slice(0,9)),null)
 const a=monteCarlo(series)
 assert.equal(a.loss,1);assert.equal(a.p05,-25);assert.equal(a.dd95,25)
 series[3].pnl=3000
 const b=monteCarlo(series)
 assert.deepEqual(b,monteCarlo(series))
 assert(b.loss>0&&b.loss<1&&b.p05<=b.median&&b.median<=b.p95)
})
test('invalid public responses are rejected, with no alternate data substituted',async()=>{
 await assert.rejects(publicHistory(async()=>new Response('bad response')),/DOWNLOAD/)
 await assert.rejects(publicHistory(async()=>new Response('',{headers:{'content-length':'20000000'}})),/DOWNLOAD/)
})
test('historical worker keeps sources, timeframes, and test modes separate',async()=>{
 const run=q=>runStrategy(Object.assign(Readable.from([]),{headers:{}}),new URLSearchParams({...options,mode:'preview',source:'archive',...q}))
 const previews=await Promise.all([run({}),run({})])
 assert(previews.every(r=>r.info?.source==='archive'))
 for(const q of [{mode:'ensemble'},{source:'feed'},{months:12},{threshold:30},{slip:-1}]){
  assert.equal((await run(q)).error,'SETTINGS')
 }
})
test('future prices cannot change earlier results or the final model choice',async()=>{
 const a=await walk(input,options)
 const hold=a.folds.at(-1)
 assert(hold.holdout)
 assert.equal(a.folds.length,3)
 const bars=input.bars.map(b=>{
  if(b.t<hold.from)return b
  const bump=b.t/hour%2?500:-500
  return {...b,o:b.o+bump,h:b.h+bump,l:b.l+bump,c:b.c+bump}
 })
 const b=await walk({...input,bars},options)
 assert.deepEqual(a.folds.slice(0,-1),b.folds.slice(0,-1))
 assert.equal(hold.chosen,b.folds.at(-1).chosen)
 assert.equal(hold.val,b.folds.at(-1).val)
 assert.notEqual(hold.brier,b.folds.at(-1).brier)
 assert(a.trades.every((t,i)=>t.closed<=a.info.end&&(!i||t.t>=a.trades[i-1].closed)))
 assert.equal(a.stats.trades,a.trades.length)
 assert.equal(a.stats.net,a.trades.reduce((s,t)=>s+t.pnl,0)/100)
})
test('native models train only on labels known at the split, absence is reported',async()=>{
 await assert.rejects(walk(input,{...options,mode:'trees'},async(rows,splits)=>{
  assert.equal(splits.length,4)
  for(const {stop,start,until} of splits){
   assert(rows[stop-1].end<=rows[start].t)
   assert(start<until)
  }
  return {status:'NOT_INSTALLED'}
 }),/NOT_INSTALLED/)
})
