// Read-only signal journal. It never submits an order or changes a trading account.
;((root)=>{
 const minute=60000
 const limits={loss:2500,streak:3}
 const book=()=>({version:1,rows:[],total:0,closed:0,net:0,guard:null,last:{}})
 function budget({baht,rate,ask,bid,contract,leverage,gap,risk}){
  if(![baht,rate,ask,bid,contract,leverage,gap,risk].every(v=>Number.isFinite(v)&&v>0)||ask<bid||risk>100)return null
  // Model a 0.01 lot Buy. Broker-specific margin overrides and fees are not in this quote.
  const oz=contract*.01
  const margin=ask*oz*rate/(100*leverage),spread=(ask-bid)*oz*rate/100
  const loss=gap*oz*rate/100,allowance=baht*risk/100
  const required=Math.max(margin+spread,loss*100/risk)
  const reason=gap<=ask-bid?'STOP':baht<margin+spread?'MARGIN':loss>allowance?'RISK':'CHECK'
  return {oz,usd:baht/rate,margin,spread,loss,allowance,required,reason}
 }
 function interrupt(b){
  const row=b.rows.find(x=>x.outcome==='OPEN')
  if(row?.outcome!=='OPEN')return false
  if(row.recovering)return false
  row.recovering=true
  return true
 }
 function tick(b,q){
  const r=b.rows.find(x=>x.outcome==='OPEN')
  if(r?.outcome!=='OPEN')return false
  if(!q||q.symbol!==r.symbol||q.stale||!Number.isSafeInteger(q.t)||![q.bid,q.ask].every(p=>Number.isSafeInteger(p)&&p>0)||q.ask<q.bid)return interrupt(b)
  if(q.t<=r.last)return false
  const recovery=r.recovering||q.session!==r.session||q.t-r.last>90000
  r.last=q.t
  const px=r.dir>0?q.bid:q.ask
  const stop=(px-r.sl)*r.dir<=0,target=(px-r.tp)*r.dir>=0
  if(!recovery&&!stop&&!target&&q.t<r.until)return false
  r.outcome=recovery?'RECOVERY':stop?'SL':target?'TP':'TIME'
  r.exit=target?r.tp:px
  r.pnl=(r.exit-r.entry)*r.dir
  r.closed=q.t;b.net+=r.pnl
  if(recovery){
   b.recovered=(b.recovered||0)+1;b.recoveryNet=(b.recoveryNet||0)+r.pnl
   b.resumeAfter=q.t;r.recovering=false
  }else b.closed++
  b.guard=LossGuard.settle(b.guard,q.t,r.pnl,limits,420)
  return true
 }
 function record(b,s,q,macro={},now=Date.now()){
  const step=s.m*minute
  if(![1,5,15].includes(s.m)||q.session!==s.session||q.symbol!==s.symbol||
    q.stale||q.t<s.asof||now-q.t>15000||q.t>now+5000||Math.floor(q.t/step)*step!==s.t||
    !Number.isInteger(s.gap)||s.gap<=0||!Array.isArray(s.scores)||s.scores.length!==3||
    ![...s.scores,s.p].every(p=>Number.isFinite(p)&&p>=0&&p<=1))return null
  const key=s.symbol+'-'+s.m
  if(b.last[key]>=s.t)return null
  const open=b.rows.some(x=>x.outcome==='OPEN')
  const dir=s.p>=.60?1:s.p<=.40?-1:0
  const guard=LossGuard.state(b.guard,q.t,limits,420)
  const entry=dir>0?q.ask:q.bid
  const reason=open?'OPEN':guard.reason||macro.safety||(s.t<=(b.resumeAfter||0)?'RECOVERED':'')||(
   q.t-s.t>90000?'LATE':macro.block||macro.lock?'NEWS':
   !dir?'SCORE':s.vote!==dir?'VOTE':s.regime==null?'CONTEXT':
   s.regime===0?'SIDEWAYS':s.regime!==dir?'TREND':
   macro.dir&&macro.dir!==dir?'NEWS_DIR':
   s.gap<=q.ask-q.bid||entry<=2*s.gap?'SPREAD':'PASS')
  const active=reason==='PASS'
  const row={...s,at:q.t,bid:q.bid,ask:q.ask,reason,dir:active?dir:0,
   action:active?(dir>0?'BUY':'SELL'):'WAIT',outcome:active?'OPEN':'SKIP'}
  if(active)Object.assign(row,{entry,sl:entry-dir*s.gap,tp:entry+dir*s.gap*2,last:q.t,until:s.t+step*6})
  b.last[key]=s.t;b.total++
  b.rows.unshift(row);b.rows.length=Math.min(500,b.rows.length)
  return row
 }
 function csv(b){
  const lines=['decision_utc,bar_close_utc,minutes,symbol,action,reason,train_rows,logistic,xgboost,lightgbm,ensemble,higher_minutes,higher_close_utc,trend,bid,ask,entry,sl,tp,outcome,exit_utc,exit,pnl_usd_per_oz']
  const iso=t=>t?new Date(t).toISOString():'',usd=v=>v==null?'':(v/100).toFixed(2)
  for(const r of [...b.rows].reverse()){
   lines.push([iso(r.at),iso(r.t),r.m,r.symbol,r.action,r.reason,r.train,...r.scores,r.p,r.higher,iso(r.confirmed),
    r.regime,usd(r.bid),usd(r.ask),usd(r.entry),usd(r.sl),usd(r.tp),r.outcome,iso(r.closed),usd(r.exit),usd(r.pnl)].join(','))
  }
  return lines.join('\r\n')
 }
 root.Decision={book,budget,record,tick,interrupt,csv}
})(globalThis)
