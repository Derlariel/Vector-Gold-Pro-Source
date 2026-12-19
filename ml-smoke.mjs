// Runs on synthetic data and the included public price history, including in CI. No MetaTrader account or network needed.
import './dist/data.js'
import {archive} from './strategy-data.mjs'
import {walk} from './robustness.mjs'
import {compareEnsemble} from './ensemble.mjs'
import {predict} from './decision.mjs'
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
const ensemble=await compareEnsemble({source:'feed',base:1,bars},{months:12,spread:15,slip:2,fee:0,loss:2500,streak:3})
assert(ensemble.results.some(x=>x.latest?.scores.length===3))
console.log('Ensemble with chronological folds and higher-timeframe confirmation OK')
const decision=await predict({bars,t:bars.at(-1).t,session:'synthetic',symbol:'XAUUSD'},1)
assert(decision.scores.length===3&&decision.confirmed<=decision.t&&decision.trainEnd<=decision.t)
console.log('Live AI synthetic closed-bar prediction OK')
const research=await walk(await archive(),{months:60,mode:'trees',threshold:55,spread:15,slip:2,fee:0,
 adaptive:{zone:'NY7',contract:1,leverage:100,fx:340600,bps:100}})
assert.equal(research.folds.length,7)
assert.equal(research.adaptive.folds.length,7)
assert.equal(research.adaptive.accounts.length,4)
console.log('Phase 11 H1 archive ensemble',research.adaptive.accounts.map(a=>[a.seed,a.n,a.net]))
assert(research.versions.XGBoost&&research.versions.LightGBM)
assert(research.folds.every(f=>Number.isFinite(f.brier)))
console.log('H1 walk-forward with XGBoost and LightGBM OK',JSON.stringify({stats:research.stats,holdout:research.folds.at(-1).stats}))
