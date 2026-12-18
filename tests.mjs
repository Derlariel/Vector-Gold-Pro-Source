import test from 'node:test'
import assert from 'node:assert/strict'
import './dist/engine.js'
import './dist/data.js'
const a=V.aggregate(D.demo('NVDA',Date.UTC(2026,0,2,10),1),5).slice(0,-1)
const buy={s:'ABC',e:10000,sl:9700,tp:10600,qty:40}
test('integer risk budget and buying power',()=>{
 const ac=V.account()
 assert.equal(V.size(ac,10000,9700,50),41)
 assert.equal(V.size(ac,10000,9999,50),250)
 assert.equal(V.size(ac,10000,10000,50),0)
 for(let e=101;e<30000;e+=97)for(let q=1;q<=200;q+=11){
  let sl=Math.round(e*.97),n=V.size(ac,e,sl,q)
  assert(n*e<=ac.cash&&n*(e-sl)<=ac.cash*q/10000)
 }
})
test('invalid SL/TP, over-risk and malformed quantities are refused',()=>{
 const ac=V.account()
 for(const change of [{sl:10000},{tp:9900},{qty:42},{qty:-1},{qty:1.5},{e:NaN},{s:'bad'},{limit:true},{qty:2e9}]){
  assert(V.submit(ac,{...buy,...change},10000,1,50));assert.equal(ac.cash,2500000)
 }
})
test('one position and one exit even on repeated ticks',()=>{
 const ac=V.account()
 assert.equal(V.submit(ac,buy,10000,1,50),'')
 assert(V.submit(ac,buy,10000,1,50))
 V.tick(ac,'ABC',10700,2);V.tick(ac,'ABC',10900,3)
 assert.equal(ac.cash,2524000);assert.equal(ac.log.length,2);assert.equal(ac.log[0].type,'TP')
})
test('stop fills at observed price on gap through SL',()=>{
 let ac=V.account();V.submit(ac,buy,10000,1,50);V.tick(ac,'ABC',9400,2)
 assert.equal(ac.cash,2476000);assert.equal(ac.log[0].type,'SL')
})
test('pending order reserves cash and price improvement is applied once',()=>{
 let ac=V.account();V.submit(ac,{...buy,limit:true},10100,1,50)
 assert.equal(V.free(ac),2100000);V.tick(ac,'ABC',9980,2)
 assert.equal(ac.positions.ABC.e,9980);assert.equal(V.free(ac),2100800)
})
test('limit is cancelled if first price crosses stop',()=>{
 let ac=V.account();V.submit(ac,{...buy,limit:true},10100,1,50);V.tick(ac,'ABC',9400,2)
 assert.equal(ac.log[0].type,'CANCEL');assert.equal(V.free(ac),2500000)
})
test('aggregation preserves OHLCV',()=>{
 assert.deepEqual(V.aggregate([{t:0,o:10,c:12,h:13,l:10,v:30},{t:60000,o:12,c:9,h:12,l:8,v:7}],5),[{t:0,o:10,c:9,h:13,l:8,v:37}])
})
test('plan has causal features and six-bar outcome labels',()=>{
 const prefix=a.slice(0,600)
 assert.deepEqual(V.plan(prefix),V.plan(prefix,50,2,false,V.indicators(a)))
 assert.equal(V.plan(a.slice(0,89)),null);assert.equal(V.plan(a).count,31)
})
test('event lock overrides otherwise valid entry',()=>{
 assert.equal(V.plan(a).side,'BUY');assert.equal(V.plan(a,50,2,true).side,'WAIT')
 const b=structuredClone(a);b.at(-1).v*=100
 assert.equal(V.plan(b).side,'WAIT')
})
test('walk-forward reconciles all cash after forced liquidation',()=>{
 let r=V.backtest(a,50,2);assert(r.trades.length>0)
 assert.equal(V.sum(r.trades.map(o=>o.pnl)),r.net)
 assert.equal(r.curve.at(-1),2500000+r.net);assert(r.dd>=0&&r.dd<=1)
})
test('CSV loader rejects duplicate time and invalid OHLC',()=>{
 const csv='time,open,high,low,close,volume\n'+a.slice(0,120).map(b=>[new Date(b.t).toISOString(),b.o/100,b.h/100,b.l/100,b.c/100,b.v].join(',')).join('\n')
 assert.deepEqual(V.parseCSV(csv),a.slice(0,120))
 assert.throws(()=>V.parseCSV(csv+'\n'+csv.split('\n')[1]))
 assert.throws(()=>V.parseCSV(csv+'\n2030-01-01T10:00:00Z,12,1,5,12,390'))
})
test('confirmed reversal patterns use two pivots and a neckline break',()=>{
 const base=Array.from({length:30},(_,i)=>150-i)
 const closes=base.concat([119,115,111,105,100,102,108,111,108,104,100,102,105,109,113])
 const bars=closes.map(c=>({c,h:c+1,l:c-1}))
 assert.equal(V.pattern(bars,3).name,'Double Bottom')
 assert.equal(V.pattern(bars.map(({c})=>({c:300-c,h:301-c,l:299-c})),3).name,'Double Top')
 bars.at(-1).c=110
 assert.notEqual(V.pattern(bars,3).name,'Double Bottom')
})
test('flat sequence stays finite and does not trigger purchases',()=>{
 const bars=Array.from({length:120},(_,i)=>({t:i*60000,o:10000,l:10000,h:10000,c:10000,v:0}))
 const q=V.plan(bars)
 assert.equal(q.side,'WAIT');assert.equal(q.rsi,50);assert.equal(q.z,0)
 assert.equal(V.backtest(bars,50,2).trades.length,0)
})

test('XAU/USD quantity increments never apply to equities',()=>{
 assert.equal(V.units(V.gold,0.01),1)
 assert.equal(V.units(V.gold,0.29),29)
 assert.equal(V.units(V.gold,1.005),0)
 assert.equal(V.units('NVDA',1.05),0)
 assert.equal(V.units('NVDA',1),1)
})
test('gold cash, TP and P/L agree at a fractional troy ounce',()=>{
 const ac=V.account(),s=V.gold
 assert.equal(V.submit(ac,{s,e:360000,qty:25,sl:359000,tp:362000},360000,2,50),'')
 assert.equal(ac.cash,2410000)
 assert.equal(V.profit(ac.positions[s],359000),-250)
 V.tick(ac,s,362500,3)
 assert.equal(ac.cash,2500500)
 assert.equal(ac.log[0].pnl,500)
})
test('gold and stocks reserve the same cash using different units',()=>{
 const ac=V.account(),s=V.gold
 assert.equal(V.submit(ac,{s,e:350000,sl:349000,tp:352000,qty:155,limit:true},351000,1,50),'')
 assert.equal(V.free(ac),1957500)
 V.submit(ac,buy,10000,2,100)
 assert.equal(V.free(ac),1557500)
 V.tick(ac,s,349999,3)
 V.tick(ac,s,348000,4)
 assert.equal(ac.log[0].type,'SL')
 assert.equal(ac.cash-2100000,ac.log[0].pnl)
 assert.equal(ac.log[0].pnl,-3098)
})
test('gold risk and notional caps across varied weights and prices',()=>{
 const ac=V.account(),s=V.gold
 for(let p=200000;p<600000;p+=431)for(let d=30;d<5000;d+=312){
  const n=V.size(ac,p,p-d,50,s)
  assert(V.cost(s,p,n)<=ac.cash)
  assert(-V.profit({s,e:p,qty:n},p-d)<=12500)
  assert(V.validate(ac,{s,e:p,qty:n+1,sl:p-d,tp:p+2*d},p,50))
 }
})
test('gold walk-forward uses fractional sizes and reconciles every cent',()=>{
 const bars=V.aggregate(D.demo(V.gold,Date.UTC(2026,2,1)),5).slice(0,-1)
 const result=V.backtest(bars,50,2,V.gold)
 assert(result.trades.some(o=>o.qty%100!==0))
 assert.equal(V.sum(result.trades.map(o=>o.pnl)),result.net)
 assert(result.curve.every(Number.isSafeInteger))
})

