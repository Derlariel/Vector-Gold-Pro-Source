import {Worker} from 'node:worker_threads'
let busy=false
const limit=16*1024*1024
export async function runStrategy(req,query){
 if(busy)return {error:'BUSY'}
 const source=query.get('source')
 if(!['cache','feed','csv'].includes(source))return {error:'SETTINGS'}
 const options={source}
 for(const key of ['months','spread','slip','fee']){
  if(!/^\d{1,4}$/.test(query.get(key)))return {error:'SETTINGS'}
  options[key]=Number(query.get(key))
 }
 if(![3,6,12].includes(options.months)||Math.max(options.spread,options.slip,options.fee)>5000)return {error:'SETTINGS'}
 if(Number(req.headers['content-length'])>limit)return {error:'TOO_LARGE'}
 busy=true
 try{
  if(source==='csv'){
   const chunks=[]
   let total=0
   for await(const chunk of req){
    total+=chunk.length
    if(total>limit)return {error:'TOO_LARGE'}
    chunks.push(chunk)
   }
   options.text=Buffer.concat(chunks).toString('utf8')
  }
  const worker=new Worker(new URL('./strategy-worker.mjs',import.meta.url),{workerData:options,execArgv:[]})
  return await new Promise(resolve=>{
   const timer=setTimeout(()=>{finish({error:'TIMEOUT'});worker.terminate()},120000)
   function finish(result){clearTimeout(timer);resolve(result)}
   worker.once('message',finish)
   worker.once('error',()=>finish({error:'FAILED'}))
   worker.once('exit',()=>finish({error:'FAILED'}))
  })
 }catch{return {error:'FAILED'}}
 finally{busy=false}
}
