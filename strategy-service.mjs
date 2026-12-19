import {Worker} from 'node:worker_threads'
import {createHash} from 'node:crypto'
let busy=false
const previews=new Map()
const limit=16*1024*1024
// The user explicitly selects this source. No credentials, uploads, or user-supplied URLs.
const url='https://raw.githubusercontent.com/FeziweMelvin/XAUUSD-Gold-Price/310bc3cdd7e55bc338c1f55738abab92aa745d0a/XAU_1h_data.csv'
let cached
export async function publicHistory(download=fetch){
 const res=await download(url,{redirect:'error',signal:AbortSignal.timeout(25000)})
 if(!res.ok||Number(res.headers.get('content-length'))>limit)throw Error('DOWNLOAD')
 let n=0
 const chunks=[]
 for await(const bytes of res.body){
  n+=bytes.length
  if(n>limit)throw Error('DOWNLOAD')
  chunks.push(bytes)
 }
 const records=Buffer.concat(chunks).toString('utf8').trim().split(/\r?\n/).filter(v=>/^20\d\d\./.test(v)&&v>='2020.06.06')
 const csv='DATE,TIME,OPEN,HIGH,LOW,CLOSE\n'+records.map(v=>{
  const [stamp,o,h,l,c]=v.split(';')
  return [stamp.replace(' ',',')+':00',o,h,l,c].join(',')
 }).join('\n')
 if(createHash('sha256').update(csv).digest('hex')!=='451e06e6d1258d73d3c97254b9220f1864bfded76ac762b090212fab088a7025')throw Error('DOWNLOAD')
 return csv
}
export async function runStrategy(req,query){
 const source=query.get('source')
 const options={source,mode:query.get('mode')??'single'}
 const historical=['preview','walk','trees'].includes(options.mode)
 if(!historical&&!['single','ensemble'].includes(options.mode))return {error:'SETTINGS'}
 if(!(historical?['cache','csv','archive','public']:['cache','csv','feed']).includes(source))return {error:'SETTINGS'}
 if(historical){
  if(query.has('adaptive')){
   if(query.get('adaptive')!=='1')return {error:'SETTINGS'}
   const cfg={zone:query.get('zone')}
   if(!['NY7','UTC','UTC2','UTC3','ICT'].includes(cfg.zone))return {error:'SETTINGS'}
   for(const name of ['contract','fx','bps','leverage']){
    if(!/^[1-9]\d{0,7}$/.test(query.get(name)))return {error:'SETTINGS'}
    cfg[name]=Number(query.get(name))
   }
   options.adaptive=cfg
  }
  options.threshold=Number(query.get('threshold')??60)
  if(![55,60].includes(options.threshold))return {error:'SETTINGS'}
 }
 if(options.mode==='ensemble'){
  for(const key of ['loss','streak']){
   if(!/^[1-9]\d{0,6}$/.test(query.get(key)))return {error:'SETTINGS'}
   options[key]=Number(query.get(key))
  }
  if(options.loss>1000000||options.streak>20)return {error:'SETTINGS'}
 }
 for(const key of ['months','spread','slip','fee']){
  if(!/^\d{1,4}$/.test(query.get(key)))return {error:'SETTINGS'}
  options[key]=Number(query.get(key))
 }
 if(!(historical?[36,48,60]:[3,6,12]).includes(options.months)||Math.max(options.spread,options.slip,options.fee)>5000)return {error:'SETTINGS'}
 if(Number(req.headers['content-length'])>limit)return {error:'TOO_LARGE'}
 // A reload or a second tab can request the same immutable preview while the first one loads.
 if(source==='archive'&&options.mode==='preview'){
  if(!previews.has(options.months)){
   const task=runWorker(options).catch(()=>({error:'FAILED'}))
   previews.set(options.months,task)
   task.then(report=>{if(report.error)previews.delete(options.months)})
  }
  return previews.get(options.months)
 }
 if(busy)return {error:'BUSY'}
 busy=true
 try{
  if(source==='public'){
   try{options.text=cached??=await publicHistory()}catch{return {error:'DOWNLOAD'}}
  }
  if(source==='csv'){
   const chunks=[]
   let total=0
   for await(const chunk of req){
    total+=chunk.length
    if(total>limit)return {error:'TOO_LARGE'}
    chunks.push(chunk)
   }
   const bytes=Buffer.concat(chunks)
   options.text=bytes.toString(bytes[0]===255&&bytes[1]===254?'utf16le':'utf8')
  }
  return await runWorker(options)
 }catch{return {error:'FAILED'}}
 finally{busy=false}
}
async function runWorker(options){
  const worker=new Worker(new URL('./strategy-worker.mjs',import.meta.url),{workerData:options,execArgv:[]})
  return await new Promise(resolve=>{
   const timer=setTimeout(()=>{finish({error:'TIMEOUT'});worker.terminate()},120000)
   function finish(result){clearTimeout(timer);resolve(result)}
   worker.once('message',finish)
   worker.once('error',()=>finish({error:'FAILED'}))
   worker.once('exit',()=>finish({error:'FAILED'}))
  })
}
