// Separate THB paper portfolios. USD prices are cents, THB amounts are satang.
// Volume is in 0.01 lot steps. FX is baht per dollar scaled by 10,000.
;((root)=>{
 const seeds=[300,500,1000,3000]
 const defaults={contract:1,leverage:100,fx:340600,bps:100}
 const valid=c=>!!c&&[1,10,100].includes(c.contract)&&[1,2,5,10,20,50,100].includes(c.leverage)&&
  Number.isInteger(c.fx)&&c.fx>=100&&c.fx<=10000000&&Number.isInteger(c.bps)&&c.bps>=1&&c.bps<=200
 const day=t=>Math.floor((t+420*60000)/86400000)
 const fraction=(value,bps)=>Number(BigInt(value)*BigInt(bps)/10000n)
 function create(cfg=defaults){
  if(!valid(cfg))throw Error('SETTINGS')
  return {version:1,enabled:true,cfg:{...cfg},last:{},log:[],total:0,
   accounts:seeds.map(seed=>({seed,cash:seed*100,pos:null,closed:0,denied:0,guard:null,limit:0}))}
 }
 // Round requirements and losses up; round gains down. Never round a small size up.
 function amount(cents,steps,c,divisor=1){
  const numerator=BigInt(cents)*BigInt(steps)*BigInt(c.contract)*BigInt(c.fx)
  const denominator=1000000n*BigInt(divisor)
  return Number(numerator>=0n?(numerator+denominator-1n)/denominator:numerator/denominator)
 }
 function daily(a,t){
  const same=a.guard?.day===day(t)
  const loss=same?a.limit:Math.max(1,fraction(Math.max(0,a.cash),300))
  const limits={loss,streak:3}
  const guard=LossGuard.state(a.guard,t,limits,420)
  return {guard,limits,left:Math.max(0,loss+Math.min(0,guard.net))}
 }
 function allowance(a,c,t){
  const d=daily(a,t)
  return d.guard.reason?0:Math.min(fraction(Math.max(0,a.cash),c.bps),d.left)
 }
 function plan(a,c,q,dir,gap){
  if(!valid(c)||![-1,1].includes(dir)||!Number.isSafeInteger(a.cash)||!Number.isSafeInteger(q?.t)||
   ![q.ask,q.bid,gap].every(x=>Number.isSafeInteger(x)&&x>0&&x<1e9)||q.ask<q.bid)return {reason:'INVALID',steps:0}
  const entry=dir>0?q.ask:q.bid,spread=q.ask-q.bid
  const d=daily(a,q.t),budget=allowance(a,c,q.t)
  const details={entry,sl:entry-dir*gap,tp:entry+dir*2*gap,budget,dayLeft:d.left,
   minRisk:amount(gap,1,c),minMargin:amount(entry,1,c,c.leverage),minSpread:amount(spread,1,c)}
  const deny=reason=>({...details,reason,steps:0})
  if(a.pos)return deny('OPEN')
  if(a.cash<=0)return deny('EMPTY')
  if(d.guard.reason)return deny(d.guard.reason)
  if(gap<=spread||Math.min(details.sl,details.tp)<=0)return deny('STOP')
  const riskFail=details.minRisk>budget,marginFail=details.minMargin+details.minSpread>a.cash
  if(riskFail||marginFail)return deny(riskFail&&marginFail?'BOTH':riskFail?'RISK':'MARGIN')
  let low=1,high=10000
  while(low<high){
   const n=Math.ceil((low+high)/2)
   if(amount(gap,n,c)<=budget&&amount(entry,n,c,c.leverage)+amount(spread,n,c)<=a.cash)low=n
   else high=n-1
  }
  return {...details,reason:'PASS',steps:low,risk:amount(gap,low,c),
   margin:amount(entry,low,c,c.leverage),spread:amount(spread,low,c)}
 }
 function record(b,a,row){
  b.log.unshift({...row,seed:a.seed,balance:a.cash})
  b.total++
  if(b.log.length>800)b.log.length=800
 }
 function accept(b,row,q,now=Date.now()){
  if(!b.enabled||!row||!q||!valid(b.cfg)||q.stale||q.session!==row.session||q.symbol!==row.symbol||
    q.t!==row.at||q.t<now-15000||q.t>now+5000||q.bid!==row.bid||q.ask!==row.ask||
    ![1,5,15].includes(row.m)||!Number.isSafeInteger(row.t)||Math.floor(q.t/(row.m*60000))*row.m*60000!==row.t)return false
  const key=row.symbol+'-'+row.m
  if(b.last[key]>=row.t)return false
  b.last[key]=row.t
  const live=row.t>(b.resumeAfter||0)&&row.reason==='PASS'&&row.outcome==='OPEN'&&((row.dir===1&&row.action==='BUY')||(row.dir===-1&&row.action==='SELL'))&&
    row.until===row.t+row.m*360000&&row.until>q.t&&q.t-row.t<=90000
  for(const a of b.accounts){
   if(root.Safety&&!['HALT','STALE','SPEC','STORAGE','BUSY','RECOVERED','LATE'].includes(row.reason))
    root.Safety.observe(a,q.t,[row.m,b.cfg.contract,b.cfg.leverage,b.cfg.bps,b.cfg.fx,root.Safety.config.spread].join('/'))
   const base={t:q.t,bar:row.t,m:row.m,side:row.action,score:row.p,...b.cfg}
   if(!live){
    record(b,a,{...base,event:'WAIT',reason:row.reason==='PASS'?'INVALID':row.reason})
    continue
   }
   const p=plan(a,b.cfg,q,row.dir,row.gap)
   if(p.reason==='PASS'&&(p.entry!==row.entry||p.sl!==row.sl||p.tp!==row.tp)){p.steps=0;p.reason='INVALID'}
   if(!p.steps){
    a.denied++
    record(b,a,{...base,...p,event:'REJECT'})
    continue
   }
   const pos={...base,...p,dir:row.dir,until:row.until}
   a.pos={...pos,session:q.session,symbol:q.symbol,last:q.t}
   record(b,a,{...pos,event:'ENTRY'})
  }
  return true
 }
 function floating(p,q){
  const price=p.dir>0?q.bid:q.ask
  return -amount((p.entry-price)*p.dir,p.steps,p)
 }
 function finish(b,a,t,reason,exit){
  const {session,symbol,last,...p}=a.pos
  a.pos=null
  const pnl=-amount((p.entry-exit)*p.dir,p.steps,p)
  const {guard,limits}=daily(a,t)
  a.guard=LossGuard.settle(guard,t,pnl,limits,420);a.limit=limits.loss
  a.cash+=pnl
  if(reason==='RECOVERY')a.recovered=(a.recovered||0)+1
  else a.closed++
  root.Safety?.settle(a,pnl,reason==='RECOVERY')
  record(b,a,{...p,t,event:'EXIT',reason,exit,pnl})
 }
 function tick(b,q){
  let changed=false
  for(const a of b.accounts){
   const p=a.pos
   if(!p)continue
   if(!q||p.symbol!==q.symbol||q.stale||!Number.isSafeInteger(q.t)||
      ![q.bid,q.ask].every(x=>Number.isSafeInteger(x)&&x>0&&x<1e9)||q.bid>q.ask){
    if(!p.recovering){p.recovering=true;changed=true}
    continue
   }
   if(q.t<=p.last)continue
   const recovery=p.recovering||q.t-p.last>90000||p.session!==q.session
   p.last=q.t
   const px=p.dir>0?q.bid:q.ask
   if(recovery){
    finish(b,a,q.t,'RECOVERY',p.dir>0?Math.min(px,p.tp):Math.max(px,p.tp))
    b.resumeAfter=q.t;changed=true;continue
   }
   const reason=(px-p.sl)*p.dir<=0?'SL':(px-p.tp)*p.dir>=0?'TP':
     (a.cash+floating(p,q))*2<=p.margin?'STOP_OUT':q.t>=p.until?'TIME':''
   if(reason){finish(b,a,q.t,reason,reason==='TP'?p.tp:px);changed=true}
   else root.Safety?.equity(a,a.cash+floating(p,q))
  }
  return changed
 }
 function csv(b){
  const lines=['time_utc,bar_close_utc,minutes,seed_thb,event,side,reason,score_up,contract_oz,leverage,thb_per_usd,risk_pct,budget_thb,min_risk_thb,min_margin_thb,min_spread_thb,lots,margin_thb,spread_thb,risk_thb,entry,sl,tp,exit,pnl_thb,balance_thb']
  const money=x=>x==null?'':(x/100).toFixed(2)
  for(const r of [...b.log].reverse()){
   lines.push([new Date(r.t).toISOString(),new Date(r.bar).toISOString(),r.m,r.seed,r.event,r.side,r.reason,r.score,r.contract,r.leverage,r.fx/10000,r.bps/100,
    ...[r.budget,r.minRisk,r.minMargin,r.minSpread,r.steps,r.margin,r.spread,r.risk,r.entry,r.sl,r.tp,r.exit,r.pnl,r.balance].map(money)].join(','))
  }
  return lines.join('\r\n')
 }
 root.Capital={seeds,defaults,valid,create,amount,plan,daily,allowance,accept,tick,floating,csv}
})(globalThis)
