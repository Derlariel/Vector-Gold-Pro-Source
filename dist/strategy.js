// Local research only. This panel has no account or order callbacks.
;(()=>{
 const get=id=>document.getElementById('st'+id)
 const fmt=v=>v==null?'—':(v<0?'−':'')+'$'+Math.abs(v).toFixed(2)
 const tf=m=>m>=60?m/60+'h':m+'m'
 const date=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
 const settings=['Mode','Loss','Streak','Source','Period','Spread','Slip','Fee','File']
 const errors={
  NOT_INSTALLED:'ยังไม่มีโมเดลเสริม เปิด Setup-ML.cmd หรือลองเลือก Phase 5',
  MODEL_FAILED:'ฝึก XGBoost และ LightGBM ไม่สำเร็จ ตรวจด้วย node ml-smoke.mjs',
  INVALID_MODELS:'คะแนนโมเดลไม่ครบหรืออยู่นอกช่วง ไม่มีการใช้โมเดลทดแทน',
  NO_CACHE:'ไม่พบแคช MetaQuotes-Demo ชุดเดียวที่มี M5 และ M1 ลองนำเข้า CSV จาก MT5',
  INVALID_HISTORY:'ข้อมูลไม่ตรงรูปแบบ ตรวจไฟล์ M5 หรือส่งออก CSV ใหม่จาก MT5',
  CACHE_BUSY:'MT5 กำลังอัปเดตแคช ลองใหม่อีกครั้ง',
  NO_OVERLAP:'M1 กับ M5 ซ้อนกันไม่ถึง 100 แท่ง กรุณานำเข้า CSV',
  CACHE_MISMATCH:'ราคาในแคช M1 และ M5 ไม่ตรงกัน กรุณานำเข้า CSV',
  SETTINGS:'ตรวจช่วงเวลาและค่าใช้จ่าย 0 ถึง 50 ดอลลาร์ ทศนิยมไม่เกินสองตำแหน่ง',
  NO_FEED:'เปิด MT5 Demo พร้อม VectorDemoFeed หรือเลือกแคช M5',
  STALE:'ฟีด MT5 เก่าเกิน 90 วินาที',TOO_SHORT:'มีข้อมูลไม่พอสำหรับแยกช่วงฝึกและทดสอบ ลองเพิ่มช่วงเวลา',
  TOO_LARGE:'ไฟล์ใหญ่เกิน 16 MB',BUSY:'กำลังทดสอบอยู่ ลองอีกครั้งหลังเสร็จ',TIMEOUT:'หมดเวลา ลองลดช่วงทดสอบ'
 }
 let report
 function reset(){
  report=null;get('Results').hidden=true;get('Export').disabled=true
  const src=get('Source').value
  get('LossField').hidden=get('StreakField').hidden=get('Mode').value!=='ensemble'
  get('Period').disabled=src==='feed'
  get('File').hidden=src!=='csv'
  get('Status').textContent=src==='feed'?'ใช้แท่ง M1 ที่ปิดแล้วจากฟีด MT5 Demo สูงสุด 7,200 แท่ง · เวลาสากล UTC':src==='cache'?'อ่านแคช M5 ในเครื่อง นับย้อนหลังจากแท่งสุดท้ายในไฟล์ · ใช้เพื่อทดสอบเท่านั้น':'เลือกไฟล์ XAUUSD M5 จาก MT5 · เวลาอิงตามไฟล์ ตัดแท่งสุดท้ายออก'
 }
 function plot(){
  const a=report.results.find(r=>r.m===Number(get('View').value))
  get('Compare').hidden=!a.latest
  if(a.latest){
   const {regime,confirmed,scores,t,p}=a.latest
   const label=regime===null?'รอข้อมูล':regime>0?'ขาขึ้น':regime<0?'ขาลง':'Sideways'
   get('Regime').textContent=tf(a.m)+' → '+tf(a.higher)+' · '+label
   get('Moment').textContent='คะแนนขึ้นท้ายชุดทดสอบ '+date(t)+(confirmed?' · แท่งใหญ่ปิด '+date(confirmed):'')
   get('Scores').innerHTML=''
   const names=['Logistic','XGBoost','LightGBM','Ensemble']
   ;[...scores,p].forEach((value,i)=>{
    const tile=document.createElement('div'),name=document.createElement('span'),score=document.createElement('b')
    name.textContent=names[i];score.textContent=(value*100).toFixed(1)+'%'
    tile.append(name,score);get('Scores').appendChild(tile)
   })
   get('Filters').textContent='ช่วงทดสอบ · ไม่ผ่านเสียงข้างมากหรือกรอบใหญ่ '+a.filtered+' สัญญาณ · พัก '+a.pausedDays+' วัน · ระงับ '+a.blocked+' สัญญาณ · ส่วนต่างจาก Phase 5 '+fmt(a.holdout.net-a.reference.net)
  }
  const trades=a.trades,points=[0]
  for(const v of trades)points.push(points.at(-1)+v.pnl/100)
  get('Detail').textContent='ชุด Phase 5 ที่ครบจำนวนเทรด '+a.eligible+' / '+report.grid+' · '+trades.length+' เทรด · สุทธิ '+fmt(a.holdout.net)+(trades.length<10?' · จำนวนเทรดน้อยกว่า 10':'')
  const el=get('Plot')
  el.innerHTML=''
  get('Latest').textContent='ไม่มีการเปิดสถานะในชุดทดสอบ'
  if(!trades.length)return
  const hi=Math.max(...points),lo=Math.min(...points)
  const y=v=>10+120*(hi-v)/(hi-lo||1)
  const line=points.map((v,i)=>(i*1000/trades.length).toFixed(2)+','+y(v).toFixed(2)).join(' ')
  const color=points.at(-1)>=0?'#42d8b0':'#fa7380'
  el.innerHTML='<svg role="img" aria-label="กำไรสะสมเรียงตามลำดับเทรด เส้นประคือศูนย์" viewBox="0 0 1000 143" preserveAspectRatio="none"><path d="M0 '+y(0)+' H1000" stroke="#778799" stroke-dasharray="5 5"/><polyline points="'+line+'" fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>'
  for(const [value,key] of [[hi,'peak'],[lo,'floor']]){
   const tag=document.createElement('span')
   tag.textContent=fmt(value);tag.className=key;el.appendChild(tag)
  }
  const t=trades.at(-1)
  get('Latest').textContent='เทรดจำลองล่าสุดของชุดทดสอบ · '+date(t.t)+' · '+(t.dir>0?'Long':'Short')+' '+fmt(t.entry/100)+' · SL '+fmt(t.sl/100)+' · TP '+fmt(t.tp/100)+' · ปิด '+fmt(t.exit/100)+' ('+t.reason+') · สุทธิ '+fmt(t.pnl/100)
 }
 function show(r){
  report=r
  const valid=r.results.filter(v=>v.holdout)
  if(!valid.length)throw Error('TOO_SHORT')
  const time=r.source==='feed'?'UTC':'เวลาต้นทาง'
  const omitted=[...r.skipped,...r.results.filter(x=>x.unavailable).map(x=>x.m)]
  get('Status').textContent=(r.short?'ประวัติสั้นกว่าช่วงที่ขอ · ':'')+tf(r.base)+' · '+r.count.toLocaleString()+' แท่ง · '+date(r.start)+' ถึง '+date(r.end)+' ('+time+') · ทดสอบตั้งแต่ '+date(r.edges[2])+' · ขาดช่วงรวมเวลาปิดตลาด '+r.gaps+' จุด'+(r.checked?' · เทียบ M1 ตรง '+r.checked.toLocaleString()+' แท่งในแคช':'')+(omitted.length?' · ข้อมูลไม่พอ '+omitted.map(tf).join(', '):'')
  if(r.base===5&&Date.now()-r.end>7*86400000)get('Status').textContent+=' · ประวัติสิ้นสุดเกิน 7 วันแล้ว'
  get('Reference').textContent=r.mode==='ensemble'?'Phase 5 สุทธิ':'กฎตั้งต้น'
  const winner=valid.find(x=>x.m===r.selected)
  get('Decision').className=winner&&winner.holdout.net>0?'':'caution'
  get('Decision').textContent=(!r.selected?'ไม่มีกรอบที่ผ่านเกณฑ์ทั้งสองช่วงตรวจสอบ':!winner?'ข้อมูลทดสอบของกรอบที่เลือกไม่พอ':'เลือก '+tf(winner.m)+' จากช่วงตรวจสอบ · ชุดทดสอบ '+winner.holdout.trades+' เทรด สุทธิ '+fmt(winner.holdout.net))+' · ผลจำลองต่อ 1 oz ไม่มีการเปลี่ยน Auto Trade'
  get('Body').innerHTML='';get('View').innerHTML=''
  for(const a of valid){
   const {m,rule,holdout:h,validation:v}=a
   const tr=document.createElement('tr')
   if(m===r.selected)tr.className='labChoice'
   const option=document.createElement('option')
   option.value=m;option.textContent=tf(m);option.selected=m===r.selected;get('View').appendChild(option)
   for(const value of [tf(m)+(a.positive?' ✓':''),rule.threshold+' / '+(100-rule.threshold),rule.atr,rule.rr,...v.map(s=>fmt(s.net)+' ('+s.trades+')'),h.long+' / '+h.short,h.trades?(h.winRate*100).toFixed(1)+'%':'—',h.noLoss?'ไม่มีขาดทุน':h.factor?.toFixed(2)??'—',fmt(h.expectancy),fmt(h.drawdown),fmt(h.net),fmt(a.reference.net)]){
    const cell=document.createElement('td');cell.textContent=value;tr.appendChild(cell)
   }
   get('Body').appendChild(tr)
  }
  get('Results').hidden=false;get('Export').disabled=false;plot()
 }
 get('View').onchange=plot
 for(const id of settings)get(id).oninput=reset
 get('Run').onclick=async()=>{
  reset()
  const source=get('Source').value,file=get('File').files[0]
  if(source==='csv'&&!file){get('Status').textContent='เลือกไฟล์ XAUUSD M5 ก่อน';return}
  if(source==='csv'&&file.size>16777216){get('Status').textContent=errors.TOO_LARGE;return}
  const mode=get('Mode').value
  const params=new URLSearchParams({source,months:get('Period').value,mode})
  if(mode==='ensemble'){
   if(['Loss','Streak'].some(k=>!get(k).value||!get(k).checkValidity())){get('Status').textContent='ตั้งยอดพัก $0.01–10,000 และจำนวนครั้ง 1–20';return}
   params.set('loss',Math.round(Number(get('Loss').value)*100))
   params.set('streak',get('Streak').value)
  }
  for(const key of ['Spread','Slip','Fee']){
   const field=get(key)
   if(!field.value||!field.checkValidity()){get('Status').textContent=errors.SETTINGS;return}
   params.set(key.toLowerCase(),Math.round(100*Number(field.value)))
  }
  get('Status').textContent=mode==='ensemble'?'กำลังเทียบ 3 โมเดลและยืนยันกรอบใหญ่บนเครื่องนี้…':'กำลังฝึกและทดสอบ 18 ชุดต่อกรอบเวลาในเครื่อง…'
  for(const id of [...settings,'Run'])get(id).disabled=true
  try{
   let body
   if(source==='csv'){
    const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer)
    body=new TextDecoder(bytes[0]===255&&bytes[1]===254?'utf-16le':'utf-8').decode(buffer)
   }
   const res=await fetch('/strategy-lab?'+params,{method:'POST',headers:{'X-Vector-Lab':'1'},body,signal:AbortSignal.timeout(130000)})
   const r=await res.json()
   if(r.error)throw Error(r.error)
   show(r)
  }catch(e){get('Status').textContent=errors[e.message]||'ทดสอบไม่สำเร็จ ตรวจว่าเปิด Start-Vector.cmd รุ่นล่าสุดแล้ว'}
  finally{
   for(const id of [...settings,'Run'])get(id).disabled=false
   get('Period').disabled=source==='feed'
  }
 }
 get('Export').onclick=()=>{
  const r=report
  if(!r)return
  const rows=['source,months,time_basis,from,to,test_from,minutes,selected,threshold_pct,atr_multiple,reward_risk,spread_usd,slippage_side_usd,fee_usd,v1_net,v2_net,test_net,reference_net,factor,expectancy,drawdown,entry_time,exit_bar_end,side,score_up,entry,sl,tp,exit,reason,pnl_usd']
  const ensemble=r.mode==='ensemble'
  if(ensemble)rows[0]+=',phase,confirm_minutes,daily_limit_usd,loss_streak,filtered,paused_days,blocked,logistic,xgboost,lightgbm,higher_close,regime,pause_after_exit'
  for(const a of r.results.filter(v=>v.holdout)){
   const info=[r.source,r.months,r.base===1?'UTC':'broker',date(r.start),date(r.end),date(r.edges[2]),a.m,a.m===r.selected,a.rule.threshold,a.rule.atr,a.rule.rr,r.cost.spread/100,r.cost.slip/100,r.cost.fee/100,...a.validation.map(v=>v.net),a.holdout.net,a.reference.net,a.holdout.factor,a.holdout.expectancy,a.holdout.drawdown]
   const meta=ensemble?[6,a.higher,r.limits.loss/100,r.limits.streak,a.filtered,a.pausedDays,a.blocked]:[]
   if(!a.trades.length)rows.push(info.concat(Array(10).fill(''),meta,ensemble?Array(6).fill(''):[]).join(','))
   for(const t of a.trades)rows.push(info.concat([date(t.t),date(t.closed),t.dir>0?'Long':'Short',t.p,t.entry/100,t.sl/100,t.tp/100,t.exit/100,t.reason,t.pnl/100],meta,ensemble?[...t.scores,date(t.confirmed),t.regime,t.pause]:[]).join(','))
  }
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'}))
  link.href=url;link.download=(ensemble?'Vector-Ensemble-':'Vector-Strategy-')+r.source+'-'+r.end+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 reset()
})()
