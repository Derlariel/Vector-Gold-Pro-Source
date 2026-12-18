import './dist/guard.js'
import {featureVector,logistic} from './ml-lab.mjs'
import {complete,windowOf} from './strategy-data.mjs'
const H=6,minute=60000
export const control={threshold:60,atr:1.6,rr:2}
const grid=[55,60,65].flatMap(threshold=>[1.2,1.6,2].flatMap(atr=>[1.5,2].map(rr=>({threshold,atr,rr}))))
function check(ok,err){if(!ok)throw Error(err)}
export function metrics(trades){
 let grossWin=0,grossLoss=0,net=0,peak=0,draw=0,wins=0,long=0
 for(const {pnl,dir} of trades){
  if(dir>0)long++
  net+=pnl
  if(pnl>0){grossWin+=pnl;wins++}
  else grossLoss-=pnl
  peak=Math.max(net,peak);draw=Math.max(draw,peak-net)
 }
 const n=trades.length
 return {trades:n,long,short:n-long,net:net/100,winRate:n?wins/n:null,expectancy:n?net/n/100:null,
  factor:grossLoss?grossWin/grossLoss:null,noLoss:!grossLoss&&grossWin>0,drawdown:draw/100}
}
// Every price and cost is in cents per ounce. Stops and targets are executable side prices.
export function simulate(bars,signals,step,baseStep,until,rule,cost,limits=null){
 const {spread,slip,fee}=cost,trades=[]
 let available=0,guard=null,blocked=0,filtered=0,pausedDays=0
 for(const signal of signals){
  const {t,p,atr,k}=signal
  if(t<available||t>=until||bars[k]?.t!==t)continue
  const dir=p>=rule.threshold/100?1:p<=(100-rule.threshold)/100?-1:0
  if(!dir)continue
  if(limits){
   if(signal.regime!==dir||signal.vote!==dir){filtered++;continue}
   guard=LossGuard.state(guard,t,limits)
   if(guard.reason){blocked++;continue}
  }
  const risk=Math.max(1,Math.ceil(atr*rule.atr))
  const entry=bars[k].o+(dir>0?spread:0)+dir*slip
  const sl=entry-dir*risk,tp=entry+dir*Math.round(risk*rule.rr)
  if(risk<=spread+slip||Math.min(sl,tp)<=0)continue
  const deadline=Math.min(t+step*H,until)
  let exit,reason,closed
  for(let j=k;j<bars.length&&bars[j].t<until;j++){
   const b=bars[j],offset=dir<0?spread:0
   const open=b.o+offset,adverse=(dir>0?b.l:b.h)+offset,favourable=(dir>0?b.h:b.l)+offset
   // Price gaps can worsen a stop. A target gets no favourable price improvement.
   if(dir*(open-sl)<=0){exit=open;reason='SL'}
   else if(dir*(open-tp)>=0){exit=tp;reason='TP'}
   else if(j>k&&b.t!==bars[j-1].t+baseStep){exit=open;reason='GAP'}
   else if(dir*(adverse-sl)<=0){exit=sl;reason='SL'}
   else if(dir*(favourable-tp)>=0){exit=tp;reason='TP'}
   else if(b.t+baseStep>=deadline||j===bars.length-1||bars[j+1].t>=until){
    exit=b.c+offset
    reason=b.t+baseStep>=t+step*H?'TIME':'END'
   }else continue
   closed=b.t+baseStep
   break
  }
  check(Number.isSafeInteger(exit),'BAD_EXIT')
  exit-=dir*slip
  const pnl=dir*(exit-entry)-fee
  const trade={t,closed,p,dir,entry,sl,tp,exit,reason,pnl}
  if(limits){
   guard=LossGuard.settle(guard,closed,pnl,limits)
   if(guard.reason)pausedDays++
   Object.assign(trade,{scores:signal.scores,regime:signal.regime,confirmed:signal.confirmed,pause:guard.reason})
  }
  trades.push(trade)
  available=closed
 }
 return {stats:metrics(trades),trades,blocked,filtered,pausedDays}
}
export function trainingSet(rows,boundary){
 return rows.filter(r=>r.end<=boundary&&r.y!==null)
}
export function dataset(raw,base,m){
 const step=m*minute,bars=complete(raw,base,m)
 if(bars.length<190)return []
 const indicators=V.indicators(bars),states=Structure.scan(bars,step)
 const rows=[]
 let k=0
 for(let i=90;i<bars.length;i++){
  const b=bars[i],t=b.t+step
  while(k<raw.length&&raw[k].t<t)k++
  const {x,extra}=featureVector(bars,indicators,states,i)
  const target=bars[i+H],end=t+H*step
  const y=target&&target.t+step===end?Number(target.c>b.c):null
  rows.push({t,k,x:x.concat(extra),atr:indicators[i].atr,y,end})
 }
 return rows
}
export function forecast(rows,from,to){
 const train=trainingSet(rows,from)
 const test=rows.filter(r=>r.t>=from&&r.t<to)
 if(train.length<100||test.length<20||new Set(train.map(r=>r.y)).size<2)return null
 const probs=logistic(train,test)
 check(probs.every(p=>Number.isFinite(p)&&p>=0&&p<=1),'INVALID_PROBABILITIES')
 return {train:train.length,signals:test.map(({t,atr,k},i)=>({t,atr,k,p:probs[i]}))}
}
export function choose(candidates){
 const eligible=candidates.filter(c=>c.validation.every(s=>s.trades>=10))
 const score=c=>Math.min(...c.validation.map(s=>s.net))
 // Deterministic ties use lower worst-fold drawdown and then original grid order.
 const dd=c=>Math.max(...c.validation.map(s=>s.drawdown))
 eligible.sort((a,b)=>score(b)-score(a)||dd(a)-dd(b))
 const choice=eligible[0]||candidates.find(c=>c.rule===control)
 return {...choice,eligible:eligible.length,positive:!!eligible.length&&score(choice)>0}
}
export function optimize(input,options,capture=null){
 const {months,spread,slip,fee}=options
 check([3,6,12].includes(months)&&[spread,slip,fee].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=5000),'SETTINGS')
 const cost={spread,slip,fee}
 const {bars,start,end,base,gaps,source,short,checked}=windowOf(input,months)
 check(bars.length>=500,'TOO_SHORT')
 const edges=[.5,.65,.8].map(v=>bars[Math.floor(v*bars.length)].t).concat(end)
 const candidates=[],skipped=[]
 for(const m of (base===1?[1,5,15,60]:[5,15,60])){
  const rows=dataset(bars,base,m)
  const f1=forecast(rows,edges[0],edges[1]),f2=forecast(rows,edges[1],edges[2])
  if(!f1||!f2){skipped.push(m);continue}
  const run=(fold,until,rule)=>simulate(bars,fold.signals,m*minute,base*minute,until,rule,cost)
  const settings=grid.map(r=>{
   const rule=r.threshold===60&&r.atr===1.6&&r.rr===2?control:r
   return {rule,validation:[run(f1,edges[1],rule).stats,run(f2,edges[2],rule).stats]}
  })
  const pick=choose(settings)
  candidates.push({m,pick,rows,run,folds:capture?[f1,f2]:null,training:[f1.train,f2.train]})
 }
 check(candidates.length,'TOO_SHORT')
 // Freeze timeframe and parameters before fitting or scoring the last fifth.
 const ranked=candidates.filter(c=>c.pick.positive).sort((a,b)=>
  Math.min(...b.pick.validation.map(x=>x.net))-Math.min(...a.pick.validation.map(x=>x.net)))
 const selected=ranked[0]?.m??null
 const results=candidates.map(({m,pick,rows,run,training,folds})=>{
  const final=forecast(rows,edges[2],edges[3])
  if(!final)return {m,unavailable:true,...pick}
  if(capture)capture.set(m,{rows,folds:[...folds,final]})
  const trial=run(final,end,pick.rule),fixed=run(final,end,control)
  return {m,...pick,training:[...training,final.train],holdout:trial.stats,trades:trial.trades,reference:fixed.stats}
 })
 return {version:1,source,base,start,end,gaps,short,checked,count:bars.length,edges,cost,
  months:base===1?null:months,horizon:H,grid:grid.length,selected,results,skipped}
}
