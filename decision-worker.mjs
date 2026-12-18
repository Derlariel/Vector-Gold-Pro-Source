import {workerData,parentPort} from 'node:worker_threads'
import {predict} from './decision.mjs'
try{
 parentPort.postMessage(await predict(workerData.q,workerData.m))
}catch(e){
 const known=['PENDING','STALE','GAP','TOO_SHORT','NOT_INSTALLED','MODEL_FAILED','INVALID_MODELS']
 parentPort.postMessage({error:known.includes(e.message)?e.message:'FAILED'})
}
