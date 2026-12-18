import {workerData,parentPort} from 'node:worker_threads'
import {experiment} from './ml-lab.mjs'
try{
 const result=await experiment(workerData.snapshot,workerData.minutes)
 parentPort.postMessage(result)
}catch(e){
 parentPort.postMessage({error:['TOO_SHORT','ONE_CLASS','INVALID_PROBABILITIES'].includes(e.message)?e.message:'TRAINING_FAILED'})
}
