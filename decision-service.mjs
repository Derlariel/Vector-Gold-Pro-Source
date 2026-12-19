import {Worker} from 'node:worker_threads'
import {mt5Snapshot,requestCheck} from './free-data.mjs'
let busy=false,last=null
export async function decision(m,source=mt5Snapshot){
 if(![1,5,15].includes(m))return {error:'TIMEFRAME'}
 if(busy)return {error:'BUSY'}
 busy=true
 try{
  const q=await source('')
  if(q.stale||!q.bars?.length||q.bars.at(-1).t>q.t)return {error:'STALE'}
  const close=Math.floor(q.t/(m*60000))*m*60000
  if(q.bars.at(-1).t<close)return {error:'PENDING'}
  if(last&&last.session===q.session&&last.symbol===q.symbol&&last.m===m&&last.t===close)return last
  const worker=new Worker(new URL('./decision-worker.mjs',import.meta.url),{workerData:{q,m},execArgv:[]})
  const result=await new Promise(resolve=>{
   const timer=setTimeout(()=>{finish({error:'TIMEOUT'});worker.terminate()},65000)
   function finish(x){clearTimeout(timer);resolve(x)}
   worker.once('message',finish)
   worker.once('error',()=>finish({error:'FAILED'}))
   worker.once('exit',()=>finish({error:'FAILED'}))
  })
  if(result.t===close&&!result.error){
   last=result
   if(source===mt5Snapshot&&q.spec?.ok)await requestCheck(result)
  }
  return result
 }catch{return {error:'NO_FEED'}}
 finally{busy=false}
}
