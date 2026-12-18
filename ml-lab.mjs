// Local experiment only. Direction is defined on closed Bid prices six bars apart.
import './dist/engine.js'
import './dist/structure.js'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const H=6,WARM=90
const bounded=x=>Math.max(-6,Math.min(6,x))
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
const sigmoid=z=>1/(1+Math.exp(-Math.max(-35,Math.min(35,z))))
const dims=['EMA gap / ATR','price - EMA9 / ATR','RSI','momentum 4','return 1 / ATR','return 12 / ATR','candle body / ATR','range / ATR','close location','ATR / price','z score','distance from high 20 / ATR','distance from low 20 / ATR']
export function featureVector(bars,indicators,states,i){
  const b=bars[i]
  const q=indicators[i],a=q.atr,range=bars.slice(i-19,i+1)
  const x=[...q.x.slice(0,4),(b.c-bars[i-1].c)/a,(b.c-bars[i-12].c)/a,(b.c-b.o)/a,(b.h-b.l)/a,(b.c-b.l)/Math.max(1,b.h-b.l),1000*a/b.c,q.z,(b.c-Math.max(...range.map(v=>v.h)))/a,(b.c-Math.min(...range.map(v=>v.l)))/a].map(bounded)
  const extra=Structure.features(states[i],a).map(bounded)
  if(!x.every(Number.isFinite)||!extra.every(Number.isFinite))throw Error('INVALID_FEATURE')
  return {x,extra}
}
export function prepare(snapshot,m){
 if(![1,5,15,60].includes(m))throw Error('TIMEFRAME')
 const step=m*60000,cutoff=Math.floor(snapshot.asof/step)*step
 // Reject partial buckets and gaps rather than labelling a weekend as a 6-minute return.
 const input=snapshot.bars.filter(b=>b.t<cutoff)
 if(!input.length)throw Error('TOO_SHORT')
 const counts=new Map()
 for(const b of input){
  const t=Math.floor(b.t/step)*step
  counts.set(t,(counts.get(t)||0)+1)
 }
 const bars=V.aggregate(input,m).filter(b=>counts.get(b.t)===m)
 if(bars.length<WARM+H+1)throw Error('TOO_SHORT')
 const indicators=V.indicators(bars),states=Structure.scan(bars,step),rows=[]
 for(let i=WARM;i<bars.length-H;i++){
  const b=bars[i],end=bars[i+H],next=bars[i+1]
  if(end.t-b.t!==H*step||b.t-bars[i-20].t!==20*step)continue
  const {x,extra}=featureVector(bars,indicators,states,i)
  rows.push({i,t:b.t,end:end.t,x,extra,y:Number(end.c>b.c),delta:end.c-next.o})
 }
 return {bars,indicators,rows,step}
}
export function folds(rows){
 const n=rows.length
 if(n<320)throw Error('TOO_SHORT')
 const boundaries=[.50,.65,.80,1].map(v=>Math.floor(n*v))
 function purge(start){
  let stop=start
  while(stop&&rows[stop-1].end>=rows[start].t)stop--
  return stop
 }
 return boundaries.slice(0,3).map((start,i)=>{
  // Purge scoring tails as well. Selection must never use a holdout price as a label.
  const stop=purge(start),until=i===2?n:purge(boundaries[i+1])
  const train=rows.slice(0,stop),test=rows.slice(start,until)
  if(new Set(train.map(r=>r.y)).size!==2)throw Error('ONE_CLASS')
  return {train,test,stop,start,until}
 })
}
// Fixed L2-regularized logistic regression. Scaling is learned within each fold.
export function logistic(train,test){
 const means=train[0].x.map((_,j)=>mean(train.map(row=>row.x[j])))
 const sd=means.map((v,j)=>Math.sqrt(mean(train.map(row=>(row.x[j]-v)**2)))||1)
 const transform=r=>[1,...r.x.map((x,i)=>bounded((x-means[i])/sd[i]))]
 const x=train.map(transform),w=Array(means.length+1).fill(0)
 const predict=a=>{let z=0;for(let j=0;j<w.length;j++)z+=w[j]*a[j];return sigmoid(z)}
 for(let iter=0;iter<90;iter++){
  const g=w.map(()=>0)
  for(let i=0;i<x.length;i++){
   const err=predict(x[i])-train[i].y
   for(let j=0;j<w.length;j++)g[j]+=err*x[i][j]
  }
  for(let j=0;j<w.length;j++)w[j]-=.18*(g[j]/train.length+(j ? .035*w[j] : 0))
 }
 return test.map(r=>predict(transform(r)))
}
// Reuse the production k-NN neighbourhood: 31 nearest known six-bar outcomes.
function knn(dataset,rows){
 const {bars,indicators}=dataset
 return rows.map(r=>{
  const p=V.plan(bars.slice(0,r.i+1),50,2,false,indicators)
  return p.up/p.count
 })
}
export function evaluate(rows,prob,spread,step){
 if(rows.length!==prob.length||!rows.length||prob.some(p=>!Number.isFinite(p)||p<0||p>1))throw Error('INVALID_PROBABILITIES')
 let minUp=1,maxUp=0,longSignals=0,shortSignals=0
 let brier=0,hits=0,positive=0,tp=0,tn=0,trades=0,net=0,lifts=0,peak=0,drawdown=0,next=-Infinity
 for(let i=0;i<rows.length;i++){
  const p=prob[i],r=rows[i],prediction=Number(p>=.5)
  brier+=(p-r.y)**2;hits+=prediction===r.y?1:0;positive+=r.y
  if(r.y&&prediction)tp++
  if(!r.y&&!prediction)tn++
  minUp=Math.min(minUp,p);maxUp=Math.max(maxUp,p)
  if(p>=.6)longSignals++
  else if(p<=.4)shortSignals++
  else continue
  if(r.t<next)continue
  // Next Bid open to sixth Bid close, applying the fixed bid/ask spread once per ounce.
  const gain=(p>=.6?1:-1)*r.delta-spread
  next=r.end;trades++;net+=gain;lifts+=gain>0?1:0
  peak=Math.max(net,peak);drawdown=Math.max(drawdown,peak-net)
 }
 const n=rows.length
 return {n,minUp,maxUp,longSignals,shortSignals,brier:brier/n,accuracy:hits/n,balanced:positive&&positive<n?(tp/positive+tn/(n-positive))/2:null,base:positive/n,trades,winRate:trades?lifts/trades:null,net:trades?net/100:null,drawdown:trades?drawdown/100:null,start:rows[0].t+step,end:rows.at(-1).end+step}
}
const python=fileURLToPath(new URL(process.platform==='win32'?'./.venv-ml/Scripts/python.exe':'./.venv-ml/bin/python',import.meta.url))
const trainer=fileURLToPath(new URL('./ml-train.py',import.meta.url))
export function nativeModels(rows,splits,executable=python,structureOnly=false){
 if(!existsSync(executable))return Promise.resolve({status:'NOT_INSTALLED'})
 return new Promise(resolve=>{
  const child=spawn(executable,['-I',trainer],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'}})
  let stdout='',done=false
  const timer=setTimeout(()=>{child.kill();finish({status:'TIMEOUT'})},60000)
  function finish(result){if(!done){done=true;clearTimeout(timer);resolve(result)}}
  child.stdout.on('data',chunk=>{stdout+=chunk;if(stdout.length>(structureOnly?8500000:1500000)){child.kill();finish({status:'FAILED'})}})
  child.stderr.resume()
  child.stdin.on('error',()=>{})
  child.on('error',()=>finish({status:'FAILED'}))
  child.on('close',code=>{
   try{
    const out=JSON.parse(stdout)
    if(code!==0||!out.models)throw Error()
    finish({status:'READY',...out})
   }catch{finish({status:'FAILED'})}
  })
  child.stdin.end(JSON.stringify({structureOnly,x:rows.map(r=>r.x),y:rows.map(r=>structureOnly&&r.y===null?-1:r.y),folds:splits.map(({stop,start,until})=>[stop,start,until])}))
 })
}
export async function experiment(snapshot,m,trainNative=nativeModels){
 if(!Number.isSafeInteger(snapshot.spread)||snapshot.spread<0||snapshot.spread>5000)throw Error('SPREAD')
 const ds=prepare(snapshot,m),{rows,step}=ds,splits=folds(rows)
 const expanded=rows.map(r=>({...r,x:r.x.concat(r.extra)}))
 const task=trainNative(expanded,splits)
 const paired=name=>name+' + Structure'
 const candidates={
  'Base rate':splits.map(({train,test})=>Array(test.length).fill(mean(train.map(r=>r.y)))),
  'k-NN':splits.map(({test})=>knn(ds,test)),
  'Logistic Regression':splits.map(({train,test})=>logistic(train,test)),
  [paired('Logistic Regression')]:splits.map(({stop,start,until})=>logistic(expanded.slice(0,stop),expanded.slice(start,until)))
 }
 const native=await task
 if(native.status==='READY'){
  for(const name of ['XGBoost','LightGBM'].flatMap(n=>[n,paired(n)])){
   const arr=native.models[name]
   if(!Array.isArray(arr)||arr.length!==3)throw Error('INVALID_PROBABILITIES')
   candidates[name]=arr
  }
 }
 const score=(fold,i)=>evaluate(splits[i].test,fold,snapshot.spread,step)
 const results=Object.entries(candidates).map(([name,p])=>{
  const [v1,v2,holdout]=p.map(score)
  return {name,v1,v2,holdout,validation:(v1.brier*v1.n+v2.brier*v2.n)/(v1.n+v2.n)}
 })
 for(const model of results){
  const plain=results.find(x=>paired(x.name)===model.name)
  if(plain)model.change={validation:model.validation-plain.validation,holdout:model.holdout.brier-plain.holdout.brier}
 }
 const selected=results.filter(r=>r.name!=='Base rate').sort((a,b)=>a.validation-b.validation)[0]
 const reference=results[0],baseline=results[1]
 const better=selected.name!=='k-NN'&&selected.validation<reference.validation&&selected.holdout.brier<Math.min(reference.holdout.brier,baseline.holdout.brier)
 return {version:2,structureFeatures:Structure.names.length,minutes:m,asof:snapshot.asof,spread:snapshot.spread/100,closed:ds.bars.length,samples:rows.length,horizon:H,features:dims.length,
  native:native.status,versions:native.versions||{},results,selected:selected.name,better,
  splits:splits.map(f=>({train:f.train.length,scored:f.test.length,excluded:f.start-f.stop,trainEnd:f.train.at(-1).end+step,scoreStart:f.test[0].t+step}))}
}
