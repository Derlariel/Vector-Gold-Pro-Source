import {test} from 'node:test'
import assert from 'node:assert/strict'
import {releases,newsStudy,evidence,protection,replay,research} from './adaptive.mjs'
import {archive} from './strategy-data.mjs'
import {walk} from './robustness.mjs'
import {runStrategy} from './strategy-service.mjs'
const H=3600000,cfg={zone:'NY7',contract:1,leverage:100,fx:340600,bps:100}
const cost={spread:15,slip:2,fee:0}
const t=Date.UTC(2024,0,1)
test('historical releases use ET including DST and emergency Fed statements',()=>{
 const events=releases('UTC')
 assert.equal(events.length,319)
 assert.equal(new Set(events.map(e=>e.type+e.date)).size,319)
 const lookup=(date,type)=>events.find(e=>e.date===date&&e.type===type).instant
 assert.equal(lookup('2024-01-05','NFP'),Date.UTC(2024,0,5,13,30))
 assert.equal(lookup('2024-07-11','CPI'),Date.UTC(2024,6,11,12,30))
 assert.equal(lookup('2020-03-03','FOMC'),Date.UTC(2020,2,3,15))
 assert.equal(lookup('2020-03-15','FOMC'),Date.UTC(2020,2,15,21))
 assert.equal(releases('NY7').find(e=>e.type==='NFP'&&e.date==='2024-01-05').at,Date.UTC(2024,0,5,15,30))
})
test('release reactions never use a mixed pre-release candle and gaps stay missing',()=>{
 const start=Date.UTC(2024,0,5,13)
 const bars=[1,2,3,4].map((v,i)=>({t:start+i*H,o:100,c:i===0?500:100+v}))
 const r=newsStudy(bars,'UTC')
 assert.equal(r.blocked.has(start),false)
 assert(r.blocked.has(start+H)&&r.blocked.has(start+2*H))
 assert.equal(r.blocked.has(start+3*H),false)
 assert(Math.abs(r.reactions[0].change-4)<1e-9)
 assert.equal(newsStudy(bars.slice(0,3),'UTC').reactions[0].change,null)
})
test('volatility tiers include shock and undefined data locks',()=>{
 assert.equal(protection(.79).atr,1.3)
 assert.equal(protection(.8).rr,2)
 assert.equal(protection(1.3).rr,1.5)
 assert.equal(protection(2),null)
 assert.equal(protection(NaN),null)
})
test('insufficient, negative or noisy observations cannot authorize entry',()=>{
 assert(!evidence(Array(9).fill(10)).pass)
 assert(!evidence(Array(12).fill(-10)).pass)
 assert(!evidence([...Array(10).fill(-10),150]).pass)
 assert(evidence(Array(10).fill(25)).pass)
})
test('300 THB clips to budget including fees, refuses oversized contracts and reports gap loss',()=>{
 const tr={t,closed:t+H,entry:200000,dir:1,sl:199122,pnl:-880}
 const [a]=replay([tr],cfg,cost)
 assert.equal(a.log[0].lots,.01)
 assert.equal(a.log[0].risk,3)
 assert.equal(a.balance,297)
 assert.equal(replay([tr],cfg,{...cost,fee:1})[0].denied.RISK,1)
 assert.equal(replay([tr],{...cfg,contract:100},cost)[0].denied.BOTH,1)
 assert.equal(replay([{...tr,pnl:-2000}],cfg,cost)[0].exceeded,1)
})
test('non-overlap and Thai-day loss pause survive a fold boundary',()=>{
 const trades=[0,0,1,2,3,25].map(i=>({t:t+i*H,closed:t+(i+1)*H,entry:200000,dir:-1,sl:200500,pnl:-500}))
 const [a]=replay(trades,cfg,cost)
 assert.equal(a.n,4)
 assert.equal(a.denied.STREAK,1)
 assert.equal(a.balance,293.16)
})
test('only settled past observations can unlock one side of a specific model',()=>{
 const bars=Array.from({length:180},(_,i)=>({t:t+i*H,o:200000,h:200500,l:199990,c:200000,v:0}))
 const lab=research(bars,cfg,{threshold:55},cost)
 const signals=(k,n)=>Array.from({length:n},(_,i)=>({k:k+i,t:bars[k+i].t,p:.7,vote:1,regime:1,atr:100}))
 lab.fold({A:signals(95,12)},null,bars[95].t,bars[110].t)
 lab.fold({A:signals(110,2)},'A',bars[110].t,bars[120].t)
 lab.fold({B:signals(120,2)},'B',bars[120].t,bars[130].t)
 const r=lab.report()
 assert(r.folds[0].long.pass&&!r.folds[0].short.pass)
 assert(!r.folds[1].long.pass)
 assert.equal(r.accounts[0].n,2)
 assert(r.accounts[0].net>0)
})
test('historical HTTP worker validates settings before using a simulation',async()=>{
 const params=new URLSearchParams({mode:'walk',source:'archive',months:60,adaptive:1,...cfg,...cost,zone:'unknown'})
 assert.equal((await runStrategy({headers:{}},params)).error,'SETTINGS')
})
test('archive portfolio remains separate from the Phase 10 fixed-size result',async()=>{
 const r=await walk(await archive(),{mode:'walk',months:60,threshold:55,adaptive:cfg,...cost})
 assert.equal(r.stats.trades,77)
 const a=r.adaptive
 assert.deepEqual(a.accounts.map(v=>v.seed),[300,500,1000,3000])
 assert.equal(a.baseline[0].n,24)
 assert.equal(a.baseline[0].net,-3.21)
 assert.equal(a.news.length,3)
 assert.equal(a.accounts[0].n,0)
 assert.equal(a.accounts[0].balance,300)
})
