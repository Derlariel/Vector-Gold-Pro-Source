// Realized P&L in cents. Once triggered, a pause lasts through the source day.
;((root)=>{
 const day=(t,offset=0)=>Math.floor((t+offset*60000)/86400000)
 const defaults={loss:25000,streak:3}
 function state(previous,t,limits,offset=0){
  const key=day(t,offset)
  const s=previous&&previous.day===key?{...previous}:{day:key,net:0,losses:0,reason:''}
  if(!s.reason){
   if(s.net<=-limits.loss)s.reason='DAILY'
   else if(s.losses>=limits.streak)s.reason='STREAK'
  }
  return s
 }
 function settle(previous,t,pnl,limits,offset=0){
  const s=state(previous,t,limits,offset)
  s.net+=pnl;s.losses=pnl<0?s.losses+1:0
  return state(s,t,limits,offset)
 }
 // Separate paper portfolios keep their own latch, including across page reloads.
 function account(ac,t){
  const limits=ac.autoLimits||defaults
  if(!ac.autoLoss){
   for(const o of [...ac.log].reverse()){
    if(o.auto&&Number.isSafeInteger(o.pnl)&&day(o.t,420)===day(t,420))
     ac.autoLoss=settle(ac.autoLoss,o.t,o.pnl,limits,420)
   }
  }
  ac.autoLoss=state(ac.autoLoss,t,limits,420)
  return ac.autoLoss
 }
 function record(ac,o,pnl,t){
  if(!o.auto||!Number.isSafeInteger(pnl))return
  ac.autoLoss=settle(account(ac,t),t,pnl,ac.autoLimits||defaults,420)
 }
 root.LossGuard={state,settle,account,record,defaults}
})(globalThis)
