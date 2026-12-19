// Paired comparison. Phase 5 chooses thresholds and ATR settings from validation only.
import {nativeModels} from './ml-lab.mjs'
import {complete,windowOf} from './strategy-data.mjs'
import {optimize,simulate} from './strategy.mjs'
const minute=60000
export const higher={1:5,5:15,15:60,60:240}
export function regimes(bars,base,m){
 const tf=higher[m],large=complete(bars,base,tf)
 if(!large.length)return []
 const indicators=V.indicators(large)
 return large.slice(20).map((v,j)=>{
  const {f,s,atr}=indicators[j+20]
  const gap=(f-s)/atr
  const dir=gap>=.25&&v.c>f?1:gap<=-.25&&v.c<f?-1:0
  return {t:v.t+tf*minute,dir}
 })
}
export function attach(signals,context,m,xgb,lgb){
 if(![xgb,lgb].every(arr=>Array.isArray(arr)&&arr.length===signals.length))throw Error('INVALID_MODELS')
 let j=-1
 return signals.map((s,i)=>{
  while(j+1<context.length&&context[j+1].t<=s.t)j++
  const higherBar=context[j]
  const ready=higherBar&&s.t-higherBar.t<higher[m]*minute
  const scores=[s.p,xgb[i],lgb[i]]
  if(!scores.every(p=>Number.isFinite(p)&&p>=0&&p<=1))throw Error('INVALID_MODELS')
  const p=scores.reduce((a,b)=>a+b,0)/3
  const vote=scores.filter(n=>n>.5).length>=2?1:scores.filter(n=>n<.5).length>=2?-1:0
  return {...s,p,scores,vote,regime:ready?higherBar.dir:null,confirmed:ready?higherBar.t:null}
 })
}
export function splitIndexes(rows,edges){
 // Training labels must be known at the boundary. A separate mask removes gap labels.
 const first=predicate=>{const i=rows.findIndex(predicate);return i<0?rows.length:i}
 return edges.slice(0,-1).map((from,i)=>({
  stop:first(r=>r.end>from),start:first(r=>r.t>=from),until:first(r=>r.t>=edges[i+1])
 }))
}
export async function compareEnsemble(input,options,trainer=nativeModels){
 const {loss,streak}=options
 if(!Number.isSafeInteger(loss)||loss<1||loss>1000000||!Number.isSafeInteger(streak)||streak<1||streak>20)throw Error('SETTINGS')
 const limits={loss,streak}
 const cache=new Map(),phase5=optimize(input,options,cache)
 const {edges,base,cost}=phase5
 const {bars}=windowOf(input,options.months)
 const results=[]
 let versions
 for(const previous of phase5.results){
  if(!previous.holdout){results.push(previous);continue}
  const {m,rule}=previous,{rows,folds}=cache.get(m)
  const context=regimes(bars,base,m)
  if(!context.length){results.push({m,unavailable:true});continue}
  const native=await trainer(rows,splitIndexes(rows,edges),undefined,true)
  if(native.status!=='READY')throw Error(native.status==='NOT_INSTALLED'?'NOT_INSTALLED':'MODEL_FAILED')
  versions=native.versions
  const x=native.models?.['XGBoost + Structure'],l=native.models?.['LightGBM + Structure']
  const runs=folds.map((fold,i)=>{
   const signals=attach(fold.signals,context,m,x?.[i],l?.[i])
   const run=simulate(bars,signals,m*minute,base*minute,edges[i+1],rule,cost,limits)
   const latest=signals.at(-1)
   return {...run,latest:{t:latest.t,regime:latest.regime,confirmed:latest.confirmed,scores:latest.scores,p:latest.p,vote:latest.vote}}
  })
  const validation=runs.slice(0,2).map(r=>r.stats)
  const {stats:holdout,trades,blocked,filtered,pausedDays,latest}=runs[2]
  const positive=validation.every(s=>s.trades>=10&&s.net>0)
  results.push({m,rule,validation,holdout,trades,positive,latest,blocked,filtered,pausedDays,higher:higher[m],
   training:previous.training,eligible:previous.eligible,reference:previous.holdout,phase5Validation:previous.validation})
  cache.delete(m)
 }
 const worst=a=>Math.min(...a.validation.map(v=>v.net))
 const selected=results.filter(a=>a.positive).sort((a,b)=>worst(b)-worst(a))[0]?.m??null
 return {...phase5,version:2,mode:'ensemble',limits,versions,selected,results}
}
