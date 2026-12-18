import {Worker} from 'node:worker_threads'
import {mt5Snapshot} from './free-data.mjs'
let busy=false
export async function requestLab(minutes,source=mt5Snapshot){
 if(![1,5,15,60].includes(minutes))return {error:'TIMEFRAME'}
 if(busy)return {error:'BUSY'}
 busy=true
 try{
  const q=await source('')
  if(q.stale||!q.bars?.length)return {error:'STALE'}
  const snapshot={asof:q.t,spread:q.ask-q.bid,bars:q.bars}
  const worker=new Worker(new URL('./ml-worker.mjs',import.meta.url),{workerData:{minutes,snapshot},execArgv:[]})
  return await new Promise(resolve=>{
   const timer=setTimeout(()=>{resolve({error:'TIMEOUT'});worker.terminate()},80000)
   function finish(x){clearTimeout(timer);resolve(x)}
   worker.once('message',finish)
   worker.once('error',()=>finish({error:'TRAINING_FAILED'}))
   worker.once('exit',()=>finish({error:'TRAINING_FAILED'}))
  })
 }catch{return {error:'NO_FEED'}}
 finally{busy=false}
}
