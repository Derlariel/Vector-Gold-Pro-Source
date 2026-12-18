// Runs on synthetic data only, including in CI. No MetaTrader account or network needed.
import './dist/data.js'
import {experiment} from './ml-lab.mjs'
import assert from 'node:assert/strict'
const bars=D.demo(V.gold,Date.UTC(2026,0,2,12)).slice(-1200)
const r=await experiment({bars,asof:bars.at(-1).t,spread:15},1)
assert.equal(r.native,'READY','XGBoost and LightGBM must both run. Check .venv-ml and the required CPU wheels.')
for(const base of ['XGBoost','LightGBM'])for(const name of [base,base+' + Structure']){
 const model=r.results.find(x=>x.name===name)
 for(const fold of [model.v1,model.v2,model.holdout])assert(fold.brier>=0&&fold.brier<=1)
 console.log(name,r.versions[base],'3 folds OK')
}
