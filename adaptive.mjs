// Phase 11 is an independent historical replay. It never mutates any browser account.
import {readFileSync} from 'node:fs'
import './dist/macro.js'
import './dist/capital.js'
import {simulate,metrics} from './strategy.mjs'

const H=3600000,offsets={UTC:0,UTC2:2,UTC3:3,ICT:7}
const dates=readFileSync(new URL('./history/releases.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1)
function utc(t,zone){
 if(zone!=='NY7')return t-offsets[zone]*H
 const ny=new Date(t-7*H).toISOString()
 return Macro.eastern(ny.slice(0,10),ny.slice(11,16))
}
export function releases(zone){
 return dates.map(line=>{
  const [date,type,time]=line.split(',')
  const instant=Macro.eastern(date,time)
  const at=zone==='NY7'?Date.parse(date+'T'+time+'Z')+7*H:instant+offsets[zone]*H
  return {date,type,at,instant}
 })
}
export function newsStudy(bars,zone){
 const prices=new Map(bars.map(b=>[b.t,b]))
 const events=releases(zone),blocked=new Set(),reactions=[]
 for(const e of events){
  // No advance knowledge of surprise announcements. Only decisions at or after release are locked.
  for(let t=Math.ceil(e.at/H)*H;t<e.at+2*H;t+=H)blocked.add(t)
  // Use three complete H1 candles starting no earlier than publication (not the mixed release candle).
  const start=Math.ceil(e.at/H)*H
  if(e.at<bars[0].t||e.at>=bars.at(-1).t+H)continue
  const window=[0,1,2].map(i=>prices.get(start+i*H))
  const change=window.every(Boolean)?100*(window[2].c/window[0].o-1):null
  reactions.push({...e,start,change})
 }
 const summary=Macro.types.map(type=>{
  const group=reactions.filter(e=>e.type===type)
  const values=group.map(e=>e.change).filter(Number.isFinite)
  const avg=f=>values.length?values.reduce((sum,x)=>sum+f(x),0)/values.length:null
  return {type,total:group.length,n:values.length,mean:avg(x=>x),absolute:avg(Math.abs),up:avg(x=>Number(x>0))}
 })
 return {blocked,reactions,summary}
}
// H4 trend is supplied by attach(), using only closed higher-timeframe candles.
export function protection(ratio){
 if(!Number.isFinite(ratio)||ratio<=0||ratio>=2)return null
 if(ratio>=1.3)return {bucket:'HIGH',atr:2,rr:1.5}
 if(ratio<.8)return {bucket:'LOW',atr:1.3,rr:1.8}
 return {bucket:'NORMAL',atr:1.6,rr:2}
}
// Diagnostic only. Use disjoint settled shadow trades through the PREVIOUS fold, per model and side.
export function evidence(sample){
 const n=sample.length
 if(!n)return {n,mean:null,se:null,pass:false}
 const mean=sample.reduce((a,b)=>a+b,0)/n
 const se=n>1?Math.sqrt(sample.reduce((s,x)=>s+(x-mean)**2,0)/(n*(n-1))):null
 return {n,mean:mean/100,se:se===null?null:se/100,pass:n>=10&&mean>se}
}
export function replay(trades,cfg,cost){
 const accounts=Capital.create(cfg).accounts
 return accounts.map(a=>{
  let peak=a.cash,draw=0,available=0,wins=0,exceeded=0
  const denied={},log=[]
  for(const r of trades){
   if(r.t<available)continue
   const t=utc(r.t,cfg.zone),closed=utc(r.closed,cfg.zone)
   // Effective entry already includes spread and adverse entry slippage.
   const ask=r.entry+(r.dir<0?cost.spread+cost.slip:0)
   const bid=r.entry-(r.dir>0?cost.spread+cost.slip:0)
   const gap=Math.abs(r.entry-r.sl)+cost.slip+cost.fee
   const p=Capital.plan(a,cfg,{bid,ask,t},r.dir,gap)
   if(!p.steps){denied[p.reason]=(denied[p.reason]||0)+1;continue}
   const pnl=-Capital.amount(-r.pnl,p.steps,cfg)
   const {guard,limits}=Capital.daily(a,closed)
   a.guard=LossGuard.settle(guard,closed,pnl,limits,420)
   a.limit=limits.loss
   a.cash+=pnl
   if(pnl>0)wins++
   if(-pnl>p.budget)exceeded++
   peak=Math.max(peak,a.cash)
   draw=Math.max(draw,peak-a.cash)
   available=r.closed
   log.push({t:r.t,closed:r.closed,lots:p.steps/100,margin:p.margin/100,budget:p.budget/100,
    risk:p.risk/100,pnl:pnl/100,balance:a.cash/100})
  }
  return {seed:a.seed,balance:a.cash/100,net:(a.cash-a.seed*100)/100,draw:draw/100,wins,exceeded,
   n:log.length,denied,log}
 })
}
function disjoint(list){
 const out=[]
 for(const r of list)if(!out.length||r.t>=out.at(-1).closed)out.push(r)
 return out
}
export function research(bars,cfg,rule,cost){
 if(!Capital.valid(cfg)||!['NY7','UTC','UTC2','UTC3','ICT'].includes(cfg.zone))throw Error('SETTINGS')
 const {blocked,summary,reactions}=newsStudy(bars,cfg.zone)
 const indicators=V.indicators(bars),history=new Map(),folds=[],accepted=[],shadow=[],beforeRisk=[]
 const counts={UP:0,DOWN:0,FLAT:0,UNKNOWN:0}
 const denied={NEWS:0,CALENDAR:0,SHOCK:0,TREND:0,SAMPLE:0,EDGE:0,STOP:0}
 function fold(candidates,chosen,from,to){
  for(const [name,signals] of Object.entries(candidates)){
   const current=name===chosen
   const past=history.get(name)??{1:[],[-1]:[]}
   const gates={1:evidence(past[1]),[-1]:evidence(past[-1])}
   const eligible=[],allowed=[]
   const reject=k=>{if(current)denied[k]++}
   for(const s of signals){
    if(bars[s.k]?.t!==s.t)continue
    if(current)counts[s.regime===1?'UP':s.regime===-1?'DOWN':s.regime===0?'FLAT':'UNKNOWN']++
    const dir=s.p>=rule.threshold/100?1:s.p<=(100-rule.threshold)/100?-1:0
    if(!dir)continue
    if(s.t<Date.UTC(2017,0,1)||s.t>=Date.UTC(2027,0,1)){reject('CALENDAR');continue}
    if(blocked.has(s.t)){reject('NEWS');continue}
    if(s.regime!==dir||s.vote!==dir){reject('TREND');continue}
    const prior=indicators.slice(s.k-73,s.k-1)
    const ratio=s.atr/(prior.reduce((sum,b)=>sum+b.atr,0)/prior.length)
    const plan=protection(ratio)
    if(!plan){reject('SHOCK');continue}
    const trade=simulate(bars,[s],H,H,to,{...rule,...plan},cost).trades[0]
    if(!trade){reject('STOP');continue}
    Object.assign(trade,{bucket:plan.bucket,ratio,model:name,passed:gates[dir].pass})
    eligible.push(trade)
    if(!gates[dir].pass){reject(gates[dir].n<10?'SAMPLE':'EDGE');continue}
    allowed.push(trade)
   }
   const batch=disjoint(eligible)
   if(current){
    beforeRisk.push(...eligible)
    shadow.push(...batch)
    accepted.push(...allowed)
    folds.push({from,to,model:name,long:gates[1],short:gates[-1],before:batch.length,after:disjoint(allowed).length})
   }
   for(const r of batch)past[r.dir].push(r.pnl)
   history.set(name,past)
  }
 }
 function report(){
  const trades=disjoint(accepted)
  return {cfg,counts,denied,folds,news:summary,reactions,shadow:metrics(shadow),stats:metrics(trades),trades,
   signals:beforeRisk,baseline:replay(beforeRisk,cfg,cost),accounts:replay(accepted,cfg,cost)}
 }
 return {fold,report}
}
