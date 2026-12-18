import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import http from 'node:http'
import {fromCSV,complete,decodeCache,verifyOverlap,monthsBack,windowOf} from './strategy-data.mjs'
import {metrics,simulate,choose,control,trainingSet,optimize} from './strategy.mjs'
import {runStrategy} from './strategy-service.mjs'
import './dist/data.js'
const start=Date.UTC(2025,0,1)
const cost={spread:10,slip:2,fee:4}
const rule={threshold:60,atr:1,rr:2}
const side=(p,k=0)=>({t:k,p,k,atr:100})
const bar=(t,o=10000,h=o,l=o,c=o)=>({t,o,h,l,c,v:0})
const back=(bars,signals)=>simulate(bars,signals,1,1,bars.at(-1).t+1,rule,cost)
test('long and short both pay one spread, two slips and a round trip commission',()=>{
 const flat=[bar(0)]
 for(const p of [.4,.6])assert.equal(back(flat,[side(p)]).trades[0].pnl,-18)
 assert.equal(back(flat,[side(.59)]).trades.length,0)
 assert.equal(back(flat,[{...side(.61),atr:10}]).trades.length,0)
})
test('SL takes precedence on ambiguous bars and uses Ask for short exits',()=>{
 for(const p of [.3,.7]){
  const tr=back([bar(0,10000,10300,9700)],[side(p)]).trades[0]
  assert.equal(tr.reason,'SL');assert.equal(tr.pnl,-106)
 }
 assert.equal(back([bar(0,10000,10088,10000)],[side(.4)]).trades[0].reason,'SL')
 assert.equal(back([bar(0,10000,10212,10000)],[side(.6)]).trades[0].pnl,194)
})
test('a gap through a stop fills at the worse open and an absent entry is skipped',()=>{
 const bars=[bar(0),bar(4,9700)]
 const t=back(bars,[side(.62),side(.8,1)]).trades
 assert.equal(t.length,1);assert.equal(t[0].exit,9698);assert.equal(t[0].pnl,-318)
 assert.equal(back([bar(0),bar(4,10005)],[side(.62)]).trades[0].reason,'GAP')
 assert.equal(back(bars,[side(.7,1)]).trades.length,0)
})
test('six-bar exit, no overlapping trades, no orders past the test edge',()=>{
 const bars=Array.from({length:14},(_,i)=>bar(i))
 const {trades}=simulate(bars,bars.map((b,i)=>side(.6,i)),1,1,8,rule,cost)
 assert.deepEqual(trades.map(x=>[x.t,x.closed,x.reason]),[[0,6,'TIME'],[6,8,'END']])
})
test('profit factor, realized drawdown, expectation and no losses',()=>{
 const m=metrics([200,-150,-50,100].map(pnl=>({dir:1,pnl})))
 assert.equal(m.factor,1.5);assert.equal(m.expectancy,.25);assert.equal(m.drawdown,2);assert.equal(m.winRate,.5)
 assert.equal(metrics([]).expectancy,null);assert(metrics([{pnl:100,dir:1}]).noLoss)
})
test('insufficient candidates revert to control and a weak validation half disqualifies promotion',()=>{
 const c=(a,b,trades=10,rule=control)=>({rule,validation:[a,b].map(net=>({net,trades,drawdown:0}))})
 assert(!choose([c(50,50,9)]).positive)
 assert(!choose([c(-.1,500)]).positive)
 assert.equal(choose([c(100,1),c(5,5,10,rule)]).rule,rule)
 assert.equal(choose([c(100,100,9),c(0,3,10,rule)]).rule,rule)
})
test('historical label purge excludes unknown outcomes across weekends and boundaries',()=>{
 assert.deepEqual(trainingSet([{end:8,y:0},{end:9,y:null},{end:11,y:1}],10),[{end:8,y:0}])
})
test('calendar periods clamp leap days, drop incomplete aggregates and report short windows',()=>{
 assert.equal(monthsBack(Date.UTC(2024,4,31),3),Date.UTC(2024,1,29))
 const bars=[0,1,2,3,5].map(i=>bar(start+i*300000))
 assert.equal(complete(bars,5,15).length,1)
 assert(windowOf({bars,base:5},12).short)
})
const one=Array.from({length:1000},(_,i)=>bar(start+i*60000))
const five=complete(one,1,5)
test('cache must have matching M1 OHLC, enough overlap and supported block lengths',()=>{
 assert.equal(verifyOverlap(one,five),200)
 assert.throws(()=>verifyOverlap(one,five.slice(-50)),/NO_OVERLAP/)
 assert.throws(()=>verifyOverlap(one,[{...five[0],c:10001},...five.slice(1)]),/CACHE_MISMATCH/)
 const n=200,buf=Buffer.alloc(460+60*n),stride=n*8+4
 buf.writeUInt16LE(502);buf.write('HistoryCache',132,'utf16le')
 for(let j=0;j<=6;j++)buf.writeUInt32LE(n,428+j*stride)
 buf.writeUInt32LE(n,428+6*stride+n*4+4)
 for(let i=0;i<n;i++){
  buf.writeBigUInt64LE(BigInt(five[i].t/1000),432+i*8)
  for(let k=1;k<=4;k++)buf.writeDoubleLE(100,432+i*8+k*stride)
 }
 assert.deepEqual(decodeCache(buf,5),five.slice(0,-1))
 assert.throws(()=>decodeCache(buf.subarray(0,500),5),/INVALID_HISTORY/)
 buf.writeUInt16LE(501);assert.throws(()=>decodeCache(buf,5),/INVALID_HISTORY/)
})
const bars=V.aggregate(D.demo(V.gold,Date.UTC(2025,10,1,6)),5).slice(-1200)
const csv=['<DATE>;<TIME>;<OPEN>;<HIGH>;<LOW>;<CLOSE>',...bars.map(b=>[new Date(b.t).toISOString().slice(0,19).replace('T',';').replaceAll('-','.'),b.o/100,b.h/100,b.l/100,b.c/100].join(';'))].join('\n')
test('MT5 CSV accepts tab delimiters, drops last row and rejects malformed prices or order',()=>{
 const input=fromCSV(csv.replaceAll(';','\t'))
 assert.equal(input.bars.length,bars.length-1)
 assert.throws(()=>fromCSV(csv+'\n'+csv.split('\n')[1]),/INVALID_HISTORY/)
 assert.throws(()=>fromCSV(csv.replace('HIGH','ASK')),/INVALID_HISTORY/)
 assert.throws(()=>fromCSV(csv.replace(/;[0-9.]+\n/,';0\n')),/INVALID_HISTORY/)
})
test('changing holdout prices cannot affect selected timeframe, rules or validation scores',()=>{
 const source=fromCSV(csv),options={...cost,months:3}
 const a=optimize(source,options)
 for(const b of source.bars)if(b.t>=a.edges[2])for(const k of ['o','h','l','c'])b[k]+=5000
 const b=optimize(source,options)
 assert.equal(a.selected,b.selected)
 const before=r=>r.results.map(v=>[v.m,v.rule,v.validation])
 assert.deepEqual(before(a),before(b))
 for(const x of a.results)for(const t of x.trades)assert(t.t>=a.edges[2]&&t.closed<=a.end)
})
test('strategy worker validates request limits, runs offline CSV, serializes work and omits raw prices',async()=>{
 const request=()=>Object.assign(Readable.from([Buffer.from(csv)]),{headers:{}})
 const params=new URLSearchParams({source:'csv',months:3,spread:15,fee:0,slip:2})
 assert.equal((await runStrategy({headers:{'content-length':20000000}},params)).error,'TOO_LARGE')
 assert.equal((await runStrategy(request(),new URLSearchParams('source=path'))).error,'SETTINGS')
 const pending=runStrategy(request(),params)
 assert.equal((await runStrategy(request(),params)).error,'BUSY')
 const r=await pending
 assert.equal(r.grid,18);assert(!('bars' in r));assert.equal(r.source,'csv')
})
test('HTTP route rejects cross-origin and unmarked POSTs and serves local strategy assets',async t=>{
 let route
 t.mock.method(http,'createServer',handler=>{route=handler;return {listen(){}}})
 await import('./server.mjs')
 const host='127.0.0.1:'+(process.env.PORT||4147)
 async function request(url,method='GET',extra={}){
  const res={setHeader(){},writeHead(status){this.status=status},end(body){this.body=String(body)}}
  const req=Object.assign(Readable.from([Buffer.from(csv)]),{url,method,headers:{host,origin:'http://'+host,...extra}})
  await route(req,res)
  return res
 }
 const path='/strategy-lab?source=csv&months=3&spread=15&fee=0&slip=2'
 assert.equal((await request(path)).status,403)
 assert.equal((await request(path,'POST')).status,403)
 assert.equal((await request(path,'POST',{'x-vector-lab':'1',origin:'https://other.invalid'})).status,403)
 assert.equal((await request('/decision?minutes=5','POST')).status,403)
 const invalid=await request('/decision?minutes=60','POST',{'x-vector-lab':'1'})
 assert.equal(invalid.status,422)
 assert.equal(JSON.parse(invalid.body).error,'TIMEFRAME')
 for(const f of ['/strategy.css','/strategy.js','/decision.css','/decision.js','/decision-core.js','/capital.js','/capital-ui.js','/capital.css'])assert.equal((await request(f)).status,200)
 const good=await request(path,'POST',{'x-vector-lab':'1'})
 assert.equal(good.status,200)
 assert.equal(JSON.parse(good.body).count,bars.length-1)
})
