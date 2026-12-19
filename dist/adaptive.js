// Read-only historical portfolios. Never reuse paper balances or change account settings.
;(()=>{
 const el=id=>document.getElementById('wf'+id)
 const date=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
 const pct=n=>n==null?'—':n.toFixed(3)+'%'
 const money=n=>n==null?'—':n.toFixed(2)
 const add=(id,cells,highlight=false)=>{
  const row=document.createElement('tr')
  if(highlight)row.className='labChoice'
  for(const value of cells){
   const cell=document.createElement('td')
   cell.textContent=value
   row.append(cell)
  }
  el(id).append(row)
 }
 let result
 function clear(){
  result=null
  el('Adaptive').hidden=true
  el('Portfolio').disabled=true
  el('State').textContent='กดจำลองเพื่อประเมินด้วยค่าที่เลือก'
 }
 function settings(query){
  for(const [name,key] of [['zone','Zone'],['contract','Contract'],['leverage','Leverage']])query.set(name,el(key).value)
  query.set('bps',Math.round(el('Risk').valueAsNumber*100))
  query.set('fx',Math.round(el('FX').valueAsNumber*10000))
  query.set('adaptive','1')
 }
 function render(report){
  const a=report.adaptive
  result=report
  const {counts:c,denied:d}=a
  for(const id of ['Accounts','Trend','News','Gates'])el(id).replaceChildren()
  el('State').textContent=el('Source').selectedOptions[0].textContent+' · '+date(report.edges[1]).slice(0,10)+' ถึง '+date(report.info.end-3600000).slice(0,10)+' · เกณฑ์ '+report.rule.threshold+'/'+(100-report.rule.threshold)
  const small=a.accounts[0]
  el('Verdict').textContent=!a.stats.trades?
   (a.shadow.trades?'งดเทรดทุกพอร์ต · หลักฐานจากรอบก่อนยังไม่ผ่านเกณฑ์':'งดเทรดทุกพอร์ต · ไม่มีสัญญาณผ่านกฎก่อนกรอง') :
   small.n?'ทุน 300 บาท · ปิด '+small.n+' รายการ เหลือ '+money(small.balance)+' บาท':'ทุน 300 บาท · ไม่ผ่านข้อกำหนดขนาดสัญญาหรืองบ'
  for(const [i,b] of a.accounts.entries()){
   const base=a.baseline[i],rejected=Object.values(b.denied).reduce((s,n)=>s+n,0)
   const pause=(b.denied.DAILY||0)+(b.denied.STREAK||0)
   add('Accounts',[b.seed,base.n,base.n?money(base.net):'—',b.n,(rejected-pause)+' / '+pause,b.n?money(b.net):'—',money(b.balance),b.n?money(b.draw):'—',b.exceeded],i===0)
  }
  for(const [label,n] of [['ขาขึ้น',c.UP],['ขาลง',c.DOWN],['แกว่งตัว',c.FLAT],['ขาดข้อมูล H4',c.UNKNOWN]]){
   const span=document.createElement('span')
   span.textContent=label+' · '+n.toLocaleString('en-US')
   el('Trend').append(span)
  }
  el('Rejected').textContent='จำนวนสัญญาณที่งดก่อนตัดรายการซ้อน · หลังข่าว '+d.NEWS+' · นอกปฏิทิน '+d.CALENDAR+' · แนวโน้มหรือคะแนนไม่ยืนยัน '+d.TREND+' · ผันผวนมาก '+d.SHOCK+' · ระยะ SL '+d.STOP+' · ตัวอย่างน้อย '+d.SAMPLE+' · ผลตอบแทนไม่ผ่าน '+d.EDGE
  for(const e of a.news)add('News',[e.type,e.n+' / '+e.total,pct(e.mean),pct(e.absolute),pct(e.up===null?null:e.up*100)])
  const gate=g=>g.n+' / '+money(g.mean)+(g.pass?' · ผ่าน':' · รอ')
  for(const f of a.folds)add('Gates',[date(f.from).slice(0,10),f.model,gate(f.long),gate(f.short),f.before+' / '+f.after])
  el('Adaptive').hidden=false
  el('Portfolio').disabled=false
 }
 el('Portfolio').onclick=()=>{
  if(!result)return
  const {adaptive:a,info,rule,cost,mode}=result
  const {cfg}=a
  const rows=[['source','mode','months','threshold','clock','oz_per_lot','leverage','fx','risk_pct','spread','slip','fee'],
   [info.source,mode,info.months,rule.threshold,cfg.zone,cfg.contract,cfg.leverage,cfg.fx/10000,cfg.bps/100,cost.spread/100,cost.slip/100,cost.fee/100],
   [],['filter','seed_thb','closed','wins','net_thb','balance_thb','dd_thb','over_budget','risk','margin','both','day','streak']]
  const sets=[['before',a.baseline],['after',a.accounts]]
  for(const [name,list] of sets)for(const b of list)rows.push([name,b.seed,b.n,b.wins,b.net,b.balance,b.draw,b.exceeded,...['RISK','MARGIN','BOTH','DAILY','STREAK'].map(k=>b.denied[k]||0)])
  rows.push([],['filter','seed_thb','entry_time','exit_time','lots','margin_thb','budget_thb','risk_thb','pnl_thb','balance_thb'])
  for(const [name,list] of sets)for(const b of list)for(const t of b.log)rows.push([name,b.seed,date(t.t),date(t.closed),t.lots,t.margin,t.budget,t.risk,t.pnl,t.balance])
  rows.push([],['signal_time','model','side','atr_ratio','volatility','passed_edge','entry','sl','tp','exit','reason','shadow_usd_per_oz'])
  for(const t of a.signals)rows.push([date(t.t),t.model,t.dir===1?'Long':'Short',t.ratio,t.bucket,t.passed,t.entry/100,t.sl/100,t.tp/100,t.exit/100,t.reason,t.pnl/100])
  rows.push([],['fold','model','side','prior_trades','avg_usd','se_usd','pass'])
  for(const f of a.folds)for(const k of ['long','short'])rows.push([date(f.from),f.model,k,f[k].n,f[k].mean,f[k].se,f[k].pass])
  rows.push([],['event','utc','source_time','window_start','return_3h_pct'])
  for(const e of a.reactions)rows.push([e.type,date(e.instant),date(e.at),date(e.start),e.change])
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv'}))
  link.download='Vector-Replay-'+info.source+'-'+rule.threshold+'-'+info.months+'m.csv'
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
 }
 window.HistoryPortfolio={settings,render,clear}
})()
