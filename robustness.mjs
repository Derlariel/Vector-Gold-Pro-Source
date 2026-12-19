// Phase 10. Source timestamps are wall-clock times. Every range is [from, to).
import {research} from './adaptive.mjs'
import {monthsBack} from './strategy-data.mjs'
import {dataset,forecast,simulate,control,metrics,trainingSet} from './strategy.mjs'
import {regimes,attach,splitIndexes} from './ensemble.mjs'
import {nativeModels} from './ml-lab.mjs'
const hour=3600000,day=24*hour
function check(x,error='TOO_SHORT'){if(!x)throw Error(error)}
export function historyWindow(input,months){
 check(input.base===60&&[36,48,60].includes(months),'SETTINGS')
 const end=input.bars.at(-1).t+hour,target=monthsBack(end,months)
 const bars=input.bars.filter(b=>b.t>=target),start=bars[0].t
 let gaps=0,longest=0
 const days=new Map()
 for(const [i,b] of bars.entries()){
  if(i&&b.t-bars[i-1].t>hour){
   gaps++
   longest=Math.max(longest,(b.t-bars[i-1].t)/hour-1)
  }
  days.set(Math.floor(b.t/day),[b.t,b.c/100])
 }
 const edges=[end]
 // At least twelve months of initial training, allowing four days for closed sessions.
 for(let n=6;n<=months-12;n+=6){
  if(monthsBack(end,n+12)+4*day<start)break
  edges.unshift(monthsBack(end,n))
 }
 const ready=edges.length>=4&&longest<=168
 return {bars,edges,info:{source:input.source,checked:input.checked,months,start,end,short:start>target+4*day,
  gaps,longest,count:bars.length,ready,days:[...days.values()]}}
}
// Circular block bootstrap of realized net trades. Preserve short losing streaks.
export function monteCarlo(trades){
 const n=trades.length
 if(n<10)return null
 const runs=5000,block=5,net=[],dd=[]
 let state=20261219,loss=0
 const draw=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(n*state/4294967296)}
 for(let i=0;i<runs;i++){
  let total=0,high=0,worst=0,k=0
  for(let j=0;j<n;j++){
   if(j%block===0)k=draw()
   total+=trades[k].pnl
   high=Math.max(high,total)
   worst=Math.max(worst,high-total)
   k=(k+1)%n
  }
  if(total<0)loss++
  net.push(total);dd.push(worst)
 }
 for(const a of [net,dd])a.sort((x,y)=>x-y)
 const quantile=(a,p)=>a[Math.ceil(p*runs)-1]/100
 return {runs,n,block,loss:loss/runs,p05:quantile(net,.05),median:quantile(net,.5),p95:quantile(net,.95),dd95:quantile(dd,.95)}
}
function score(signals,test,to,rate){
 let n=0,sum=0,base=0
 for(const [i,r] of test.entries()){
  if(r.y===null||r.end>to)continue
  n++
  sum+=(signals[i].p-r.y)**2
  base+=(rate-r.y)**2
 }
 check(n>=500)
 return {n,brier:sum/n,base:base/n}
}
export async function walk(input,options,trainer=nativeModels){
 const {mode,months,spread,slip,fee}=options
 const {bars,edges,info}=historyWindow(input,months)
 if(mode==='preview')return {info}
 check(info.ready)
 check(['walk','trees'].includes(mode)&&[spread,slip,fee].every(c=>Number.isInteger(c)&&c>=0&&c<=5000),'SETTINGS')
 const rule={...control,threshold:options.threshold??60}
 check([55,60].includes(rule.threshold),'SETTINGS')
 const cost={spread,slip,fee},limits={loss:2500,streak:3}
 const rows=dataset(bars,60,60),context=regimes(bars,60,60)
 const splits=splitIndexes(rows,edges)
 check(splits.every(s=>s.until-s.start>=1200&&s.stop>=3000))
 let native
 if(mode==='trees'){
  native=await trainer(rows,splits,undefined,true)
  check(native.status==='READY',native.status==='NOT_INSTALLED'?'NOT_INSTALLED':'MODEL_FAILED')
 }
 const lab=options.adaptive?research(bars,options.adaptive,rule,cost):null
 const folds=[],trades=[],stress=[]
 let previous
 for(const [i,split] of splits.entries()){
  const from=edges[i],to=edges[i+1]
  const train=trainingSet(rows,from),test=rows.slice(split.start,split.until)
  const rate=train.reduce((sum,r)=>sum+r.y,0)/train.length
  const prediction=forecast(rows,from,to)
  check(prediction)
  const signals=prediction.signals
  const probs=signals.map(s=>s.p)
  const baseline=attach(signals,context,60,probs,probs)
  const candidates={Logistic:baseline}
  if(native)candidates.Ensemble=attach(signals,context,60,native.models?.['XGBoost + Structure']?.[i],native.models?.['LightGBM + Structure']?.[i])
  // Shrink extreme probabilities toward the training prevalence. Select only on the prior fold.
  for(const [name,set] of Object.entries(candidates)){
   candidates[name+'-75']=set.map(s=>({...s,p:.75*s.p+.25*rate}))
  }
  const chosen=previous&&Object.keys(previous).sort((a,b)=>previous[a].brier-previous[b].brier)[0]
  const scores=Object.fromEntries(Object.entries(candidates).map(([key,s])=>[key,score(s,test,to,rate)]))
  if(chosen){
   const run=costs=>simulate(bars,candidates[chosen],hour,hour,to,rule,costs,limits).trades
   const batch=run(cost)
   trades.push(...batch)
   stress.push(...run({spread:2*spread,slip:2*slip,fee:2*fee}))
   const val=previous[chosen].brier,current=scores[chosen]
   folds.push({from,to,holdout:to===info.end,train:train.length,chosen,val,...current,delta:current.brier-val,
    logistic:scores.Logistic.brier,stats:metrics(batch)})
  }
  lab?.fold(candidates,chosen,from,to)
  previous=scores
 }
 const stats=metrics(trades),hold=folds.at(-1)
 const warnings=[]
 if(info.short)warnings.push('SHORT')
 if(stats.trades<100||hold.stats.trades<20)warnings.push('SMALL')
 if(hold.delta>0&&hold.brier>=hold.base)warnings.push('DRIFT')
 if(hold.brier>=hold.base)warnings.push('BASE')
 if(hold.stats.net<=0||stats.net<=0)warnings.push('NET')
 if(metrics(stress).net<=0)warnings.push('COST')
 return {adaptive:lab?.report(),info,mode,rule,versions:native?.versions,edges,cost,limits,folds,stats,stress:metrics(stress),mc:monteCarlo(trades),warnings,
  trades:trades.map(({t,closed,dir,entry,sl,tp,exit,reason,pnl})=>({t,closed,dir,entry,sl,tp,exit,reason,pnl}))}
}
