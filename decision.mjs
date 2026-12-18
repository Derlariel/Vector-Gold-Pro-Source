import {dataset,trainingSet} from './strategy.mjs'
import {nativeModels,logistic} from './ml-lab.mjs'
import {attach,regimes,higher} from './ensemble.mjs'

// q is a validated demo snapshot. The last M1 row is still mutable until its successor exists.
export async function predict(q,m,trainNative=nativeModels){
 if(![1,5,15].includes(m))throw Error('TIMEFRAME')
 if(q.stale||!q.bars?.length||q.bars.at(-1).t>q.t)throw Error('STALE')
 const step=m*60000,close=Math.floor(q.t/step)*step
 if(q.bars.at(-1).t<close)throw Error('PENDING')
 const bars=q.bars.filter(b=>b.t<close)
 const rows=dataset(bars,1,m),latest=rows.at(-1)
 if(!latest)throw Error('TOO_SHORT')
 if(latest.t!==close)throw Error('GAP')
 const train=trainingSet(rows,close),n=train.length
 if(n<100||new Set(train.map(r=>r.y)).size!==2)throw Error('TOO_SHORT')
 const splits=[{stop:n,start:n,until:n+1}]
 const result=await trainNative([...train,latest],splits,undefined,true)
 if(result.status!=='READY')throw Error(result.status==='NOT_INSTALLED'?'NOT_INSTALLED':'MODEL_FAILED')
 const p=logistic(train,[latest])[0]
 const series=regimes(bars,1,m)
 const [forecast]=attach([{t:close,p}],series,m,result.models?.['XGBoost + Structure']?.[0],result.models?.['LightGBM + Structure']?.[0])
 return {...forecast,m,higher:higher[m],gap:Math.ceil(latest.atr*1.6),train:n,
  session:q.session,symbol:q.symbol,asof:q.t,trainEnd:train.at(-1).end}
}
