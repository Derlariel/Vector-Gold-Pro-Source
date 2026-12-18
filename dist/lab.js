/* Display only. No trading handler or account reference. */
;(()=>{
 const get=id=>document.getElementById(id)
 const percent=n=>n==null?'—':(100*n).toFixed(1)+'%'
 const dollars=n=>n==null?'—':(n<0?'−':'')+'$'+Math.abs(n).toFixed(2)
 const format=t=>new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})
 const label=name=>name==='Base rate'?'สัดส่วนขึ้นในชุดฝึก':name
 const errors={BUSY:'มีการฝึกอยู่แล้ว ลองอีกครั้งเมื่อเสร็จ',TIMEOUT:'หมดเวลาฝึก ลองอีกครั้ง',TOO_SHORT:'ข้อมูลไม่ถึง 320 ตัวอย่างหลังคัดแท่งที่ขาดช่วง ลอง 1m หรือ 5m',NO_FEED:'เปิด MT5 Demo และติดตั้ง VectorDemoFeed บนกราฟทองก่อน',STALE:'ข้อมูลราคาเก่าเกิน 90 วินาที รอราคาจาก MT5',ONE_CLASS:'ชุดฝึกต้องมีทั้งแท่งที่ขึ้นและไม่ขึ้น',INVALID_PROBABILITIES:'ผลลัพธ์จากโมเดลไม่ผ่านการตรวจสอบ'}
 let report=null
 function show(r){
  report=r
  get('labExport').disabled=false
  get('labSummary').hidden=false
  const test=r.results[0].holdout
  get('labWindow').textContent=r.minutes+'m · '+r.samples.toLocaleString()+' ตัวอย่าง · ทดสอบ '+test.n+' ครั้ง · '+format(test.start)+' ถึง '+format(test.end)+' ICT · Spread $'+r.spread.toFixed(2)+'/oz'
  get('labModels').textContent=r.native==='READY'?'XGBoost '+r.versions.XGBoost+' · LightGBM '+r.versions.LightGBM:r.native==='NOT_INSTALLED'?'ใช้โมเดลในตัว · เปิด Setup-ML.cmd ครั้งเดียวเพื่อเพิ่ม XGBoost และ LightGBM':'โมเดล Python ไม่พร้อม ('+r.native+') · แสดงเฉพาะโมเดลในตัว'
  const row=r.results.find(x=>x.name===r.selected)
  get('labWinner').textContent=label(row.name)
  get('labBrier').textContent=row.holdout.brier.toFixed(4)
  get('labAccuracy').textContent=percent(row.holdout.balanced)
  const h=row.holdout
  get('labRange').textContent='คะแนนขึ้นของรุ่นที่เลือกในชุดทดสอบ '+percent(h.minUp)+' – '+percent(h.maxUp)+(h.trades?' · จำลอง '+h.trades+' ครั้งหลังตัดสัญญาณซ้อน':' · ไม่มีเทรด เพราะคะแนนไม่ถึง 60% และไม่ลงถึง 40%')
  get('labNote').textContent=r.better?'โมเดลที่เลือกมี Brier ต่ำกว่าเกณฑ์อ้างอิงและ k-NN ในชุดทดสอบ ผลนี้ยังไม่ยืนยันกำไรหรือเปลี่ยน Auto Trade':'ยังไม่มีโมเดลใหม่ที่ผ่านเกณฑ์เปรียบเทียบทั้งสองช่วง ระบบเทรดจำลองยังใช้กฎเดิม'
  const table=get('labBody')
  table.innerHTML=''
  for(const item of r.results){
   const tr=document.createElement('tr'),x=item.holdout
   if(item.name===r.selected)tr.className='labChoice'
   for(const value of [label(item.name),item.validation.toFixed(4),x.brier.toFixed(4),item.change?(item.change.holdout>0?'+':'')+item.change.holdout.toFixed(5):'—',percent(x.accuracy),percent(x.balanced),x.longSignals+' / '+x.shortSignals,x.trades,dollars(x.net),dollars(x.drawdown)]){
    const td=document.createElement('td');td.textContent=value;tr.appendChild(td)
   }
   table.appendChild(tr)
  }
  get('foldInfo').textContent=r.splits.map((x,i)=>(i===2?'ทดสอบ':'ตรวจ '+(i+1))+' ฝึก '+x.train+' · เว้น '+x.excluded+' · วัด '+x.scored).join('  /  ')
 }
 get('labRun').onclick=async()=>{
  const status=get('labStatus')
  if(!local||!goldMode||!ready(GOLD)){status.textContent='เชื่อม MT5 Demo ด้วยปุ่มด้านบนก่อนทดสอบ';return}
  const m=+get('labTF').value
  get('labRun').disabled=get('labTF').disabled=get('labExport').disabled=true
  get('labSummary').hidden=true;report=null
  status.textContent='กำลังฝึกแบบเดินหน้า บนเครื่องนี้…'
  try{
   const res=await fetch('/model-lab?minutes='+m,{method:'POST',headers:{'X-Vector-Lab':'1'},cache:'no-store',signal:AbortSignal.timeout(90000)})
   const result=await res.json()
   if(result.error){status.textContent=errors[result.error]||'ฝึกไม่สำเร็จ ตรวจสอบเซิร์ฟเวอร์แล้วลองใหม่';return}
   show(result);status.textContent='ประเมินเสร็จแล้ว · ข้อมูลถึง '+format(result.asof)+' ICT'
  }catch{status.textContent='เชื่อมต่อ Model Lab ไม่สำเร็จ ตรวจว่าเปิดเซิร์ฟเวอร์เวอร์ชันล่าสุดแล้ว'}
  finally{get('labRun').disabled=get('labTF').disabled=false}
 }
 get('labTF').onchange=()=>{get('labSummary').hidden=true;report=null;get('labExport').disabled=true;get('labStatus').textContent='เลือกกรอบเวลาแล้วกดเริ่มเปรียบเทียบ'}
 get('labExport').onclick=()=>{
  if(!report)return
  const lines=['asof_utc,minutes,horizon,model,stage,n,brier,accuracy,balanced_accuracy,trades,net_usd_per_oz,drawdown_usd_per_oz,spread_usd,window_start_utc,window_end_utc,min_up,max_up,long_signals,short_signals,delta_brier_vs_plain,selected_by_validation']
  for(const model of report.results)for(const stage of ['v1','v2','holdout']){
   const x=model[stage]
   lines.push([new Date(report.asof).toISOString(),report.minutes,report.horizon,model.name,stage,x.n,x.brier,x.accuracy,x.balanced,x.trades,x.net,x.drawdown,report.spread,new Date(x.start).toISOString(),new Date(x.end).toISOString(),x.minUp,x.maxUp,x.longSignals,x.shortSignals,model.change?x.brier-report.results.find(v=>v.name+' + Structure'===model.name)[stage].brier:null,model.name===report.selected].join(','))
  }
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}))
  a.href=url;a.download='Vector-ML-'+report.minutes+'m-'+report.asof+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
 }
})()
