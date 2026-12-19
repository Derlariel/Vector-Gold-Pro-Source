// Paper controls shared by the terminal, Live AI and the small portfolios.
;((root)=>{
 const day=t=>Math.floor((t+420*60000)/86400000)
 const key='vectorFree1.safety-v1'
 const config={halt:false,spread:50}
 let owner=typeof document==='undefined',fault=false,haltTime=0,quote=null,suspect=null
 const message={
  BUSY:'เปิด Vector ซ้ำ · ใช้แท็บแรกแล้วปิดแท็บนี้',STORAGE:'บันทึกสถานะไม่ได้ · พักการเปิดใหม่',
  HALT:'หยุดฉุกเฉิน · ระงับการเปิดใหม่',WIDE:'Spread เกินเพดาน',STALE:'ราคาเก่าหรือฟีดขาด',
  JUMP:'ราคากระโดดเกิน 1% · รอยืนยัน',HISTORY:'รอประวัติ M1 ที่ต่อเนื่อง',SPEC:'ข้อมูลสัญญาไม่ถูกต้อง'
 }
 function markFault(){fault=true}
 function store(){
  if(!owner)return
  try{localStorage.setItem(key,JSON.stringify({...config,haltTime}))}catch{markFault()}
 }
 // Both shadow journals use one atomic localStorage write for each checkpoint.
 let snapshot,writer
 function journals(){
  if(snapshot===undefined){
   try{
    snapshot=JSON.parse(localStorage.getItem('vectorFree1.paper-v9')||'null')
    if(snapshot&&(!Array.isArray(snapshot.live?.rows)||!Array.isArray(snapshot.small?.accounts)||snapshot.small.accounts.length!==4))throw Error()
   }catch{snapshot=null;markFault()}
  }
  return snapshot
 }
 function bind(live,small){writer=()=>({live:live(),small:small()})}
 function checkpoint(){
  if(!writer||!owner||fault)return
  try{localStorage.setItem('vectorFree1.paper-v9',JSON.stringify(writer()))}catch{markFault()}
 }
 function begin(){
  if(typeof document==='undefined')return
  try{
   const saved=JSON.parse(localStorage.getItem(key)||'null')
   if(saved){
    if(typeof saved.halt!=='boolean'||!Number.isInteger(saved.spread)||saved.spread<1||saved.spread>5000)throw Error()
    config.halt=saved.halt;config.spread=saved.spread;haltTime=saved.haltTime||0
   }
  }catch{markFault()}
  if(typeof navigator==='undefined'){owner=true;return}
  const lock=()=>{document.body.inert=true;document.getElementById('safeOther').hidden=false}
  if(!navigator.locks){lock();return}
  navigator.locks.request('vector-paper-writer-v1',{ifAvailable:true},held=>{
   if(!held){lock();return}
   owner=true
   return new Promise(resolve=>window.addEventListener('pagehide',()=>{owner=false;resolve()},{once:true}))
  }).catch(lock)
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 }
 function halt(value){
  if(!owner)return
  config.halt=value
  if(value)haltTime=Date.now()
  store()
 }
 function setSpread(value){
  if(!owner||!Number.isInteger(value)||value<1||value>5000)return false
  config.spread=value;store();return true
 }
 function general(){return !owner?'BUSY':fault?'STORAGE':config.halt?'HALT':''}
 function market(q,now=Date.now()){
  if(!q||q.stale||!Number.isSafeInteger(q.t)||q.t>now+5000||now-q.t>15000)return 'STALE'
  if(!Number.isSafeInteger(q.bid)||!Number.isSafeInteger(q.ask)||q.bid<1||q.ask<q.bid||q.ask>=1e9)return 'SPEC'
  if(q.ask-q.bid>config.spread)return 'WIDE'
  if(q.spec&&(!q.spec.ok||q.contract<=0||q.leverage<=0))return 'SPEC'
  return ''
 }
 function check(q,prev){
  if(!prev||q.symbol!==prev.symbol||q.session!==prev.session||Math.abs(q.bid-prev.bid)<=prev.bid*.01){
   suspect=null;return true
  }
  if(suspect&&q.t>suspect.t&&q.t-suspect.t<=15000&&Math.abs(q.bid-suspect.bid)<=suspect.bid*.001){
   suspect=null;return true
  }
  if(!suspect||q.t>suspect.t)suspect={t:q.t,bid:q.bid}
  return false
 }
 function feed(q,keep=false){quote=q;if(!q&&!keep)suspect=null}
 function reason(gold,mt5,spread){
  return general()||(gold&&(mt5?market(quote):spread>config.spread?'WIDE':''))||''
 }
 function cancelPending(account){
  if(!account?.pending)return
  for(const symbol of Object.keys(account.pending))V.cancel(account,symbol,Date.now())
 }
 function claim(ac,s,m,bar){
  const id=s+'-'+m
  ac.autoBars??={}
  if(!Number.isSafeInteger(bar)||ac.autoBars[id]>=bar)return false
  ac.autoBars[id]=bar
  return true
 }
 function evidence(a){
  a.evidence??={days:0,lastDay:-1,trades:0,positive:0,negative:0,peak:a.cash,dd:0,missing:0}
  return a.evidence
 }
 function observe(a,t,configId){
  const e=evidence(a)
  if(e.config&&e.config!==configId)e.mixed=true
  e.config=configId
  if(day(t)>e.lastDay){e.days++;e.lastDay=day(t)}
 }
 function equity(a,value){
  const e=evidence(a)
  e.peak=Math.max(e.peak,value)
  if(e.peak>0)e.dd=Math.max(e.dd,1-value/e.peak)
 }
 function settle(a,pnl,gap){
  const e=evidence(a)
  if(gap)e.missing++
  else{
   e.trades++;e.positive+=Math.max(0,pnl);e.negative+=Math.max(0,-pnl)
  }
  equity(a,a.cash)
 }
 function progress(a){
  const e=evidence(a)
  const factor=e.negative?e.positive/e.negative:null
  const mean=e.trades?(e.positive-e.negative)/e.trades:null
  const review=e.days>=60&&e.trades>=200&&factor!==null&&factor>=1.3&&mean>0&&e.dd<=.1&&
    !e.mixed&&!e.missing&&!a.pos
  return {...e,factor,mean,review}
 }
 root.Safety={config,journals,bind,checkpoint,begin,market,reason,feed,claim,cancelPending,check,halt,setSpread,markFault,store,
  general,message,observe,equity,settle,progress,owner:()=>owner,haltTime:()=>haltTime,current:()=>quote}
 begin()
})(globalThis)
