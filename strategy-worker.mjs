import {parentPort,workerData} from 'node:worker_threads'
import {walk} from './robustness.mjs'
import {archive,demoHistory,fromCSV} from './strategy-data.mjs'
import {mt5Snapshot} from './free-data.mjs'
import {compareEnsemble} from './ensemble.mjs'
import {optimize} from './strategy.mjs'
const historical=['preview','walk','trees'].includes(workerData.mode)
async function read({source,text}){
 if(historical){
  if(source==='public')return {...fromCSV(text,60),source}
  if(source==='archive')return archive()
  if(source==='cache')return demoHistory(undefined,60)
  if(source==='csv')return fromCSV(text,60)
  throw Error('SETTINGS')
 }
 if(source==='cache')return demoHistory()
 if(source==='csv')return fromCSV(text)
 if(source!=='feed')throw Error('SETTINGS')
 const q=await mt5Snapshot('').catch(()=>{throw Error('NO_FEED')})
 if(q.stale)throw Error('STALE')
 return {source,base:1,bars:q.bars.filter(b=>b.t+60000<=q.t)}
}
try{
 const history=await read(workerData)
 parentPort.postMessage(historical?await walk(history,workerData):workerData.mode==='ensemble'?await compareEnsemble(history,workerData):optimize(history,workerData))
}catch(e){
 const known=['INVALID_HISTORY','NO_CACHE','CACHE_BUSY','CACHE_MISMATCH','NO_OVERLAP','NO_FEED','STALE','TOO_SHORT','SETTINGS','NOT_INSTALLED','INVALID_MODELS','MODEL_FAILED']
 parentPort.postMessage({error:known.includes(e.message)?e.message:'FAILED'})
}
