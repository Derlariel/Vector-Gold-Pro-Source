// No access to trading state. CSV uploads go only to the local worker.
;(()=>{
 const el=id=>document.getElementById('wf'+id)
 const date=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
 const usd=n=>n==null?'—':(n<0?'−':'')+'$'+Math.abs(n).toFixed(2)
 const net=s=>s.trades?usd(s.net):'—'
 const controls=['Source','Period','Threshold','Mode','File','Spread','Slip','Fee','Refresh','Zone','Contract','Leverage','FX','Risk']
 const panel=window.HistoryPortfolio
 const errors={
  DOWNLOAD:'ดาวน์โหลดจาก GitHub ไม่สำเร็จหรือข้อมูลไม่ตรงกับต้นฉบับที่ตรวจไว้ ลองใช้ชุดที่แนบมาหรือ MT5',
  NO_CACHE:'ไม่พบแคช H1 และ M1 ของ MetaQuotes-Demo ชุดเดียว ลองใช้ CSV จาก MT5',
  NO_OVERLAP:'มีแท่ง H1 เทียบกับ M1 ได้ไม่ถึง 100 แท่ง ลองใช้ CSV',
  CACHE_BUSY:'MT5 กำลังเขียนข้อมูล ให้กดอ่านประวัติใหม่',
  CACHE_MISMATCH:'ราคา H1 ไม่ตรงกับ M1 หยุดการทดสอบแล้ว',
  INVALID_HISTORY:'ข้อมูลไม่ผ่านการตรวจ ตรวจว่าเป็นไฟล์ MT5 H1 ที่เรียงจากเก่าไปใหม่',
  TOO_SHORT:'ต้องมีอย่างน้อยประมาณ 30 เดือนและมีข้อมูลเพียงพอในแต่ละช่วง ห้ามขาดเกิน 7 วันติดกัน',
  TOO_LARGE:'ไฟล์ใหญ่เกิน 16 MB',
  NOT_INSTALLED:'ให้เปิด Setup-ML.cmd ก่อนใช้ Ensemble หรือเลือก Logistic',
  BUSY:'Strategy Lab กำลังทำงาน กรุณาลองใหม่เมื่อเสร็จ',
  SETTINGS:'ตรวจค่าพอร์ตและต้นทุน $0–50 ทศนิยมไม่เกิน 2 ตำแหน่ง',
  TIMEOUT:'ใช้เวลานานเกินกำหนด ลองลดจำนวนปี'
 }
 const warnings={SHORT:'ประวัติสั้นกว่าที่เลือก',SMALL:'ตัวอย่างน้อยกว่า 100 เทรดรวมหรือ 20 เทรดในช่วงสุดท้าย',
  DRIFT:'คะแนนแย่ลงและไม่ชนะค่าฐาน ระวัง Overfitting หรือตลาดเปลี่ยน',BASE:'ช่วงสุดท้ายยังไม่ชนะค่าฐาน',
  NET:'ผลรวมหรือช่วงสุดท้ายยังไม่มีกำไรสุทธิ',COST:'เมื่อต้นทุนเพิ่มเป็นสองเท่ายังไม่มีกำไรสุทธิ'}
 let report,ready=false
 function clear(){
  report=null
  panel.clear()
  el('Report').hidden=true
  el('Export').disabled=true
  el('Status').textContent=ready?'พร้อมทดสอบ · แยกจากการเทรดจำลอง':''
 }
 function chart(info){
  const {days,start,end,count,checked,source,gaps,longest,short}=info
  const name=source==='archive'?'ชุดย้อนหลัง ejtraderLabs':source==='public'?'GitHub · FeziweMelvin':source==='cache'?'MT5 Demo · ตรงกับ M1 จำนวน '+checked+' แท่ง':'CSV ในเครื่อง'
  el('History').textContent=[name,count.toLocaleString('en-US')+' แท่ง H1',date(start)+' ถึง '+date(end-3600000),
   'ขาดช่วง '+gaps+' ครั้ง รวมวันหยุด (นานสุด '+longest+' ชม.)',short?'ข้อมูลไม่ครบตามช่วงที่เลือก':''].filter(Boolean).join(' · ')
  const prices=days.map(v=>v[1]),low=Math.min(...prices),high=Math.max(...prices)
  const points=days.map(([t,v])=>((t-start)/(end-start)*1000).toFixed(1)+','+(96-92*(v-low)/(high-low||1)).toFixed(2)).join(' ')
  el('Chart').innerHTML='<svg role="img" aria-label="ราคาปิดรายวัน XAU/USD" viewBox="0 0 1000 100" preserveAspectRatio="none">'+
   '<path d="M0 25H1000M0 50H1000M0 75H1000" stroke="#252b35"/><polyline fill="none" stroke="#edbf67" stroke-width="1.45" vector-effect="non-scaling-stroke" points="'+points+'"/></svg>'+
   '<div><span>'+date(start).slice(0,10)+'</span><span>'+usd(low)+' – '+usd(high)+'</span><span>'+date(end-3600000).slice(0,10)+'</span></div>'
  el('Chart').hidden=false
  ready=info.ready
 }
 function render(r){
  report=r
  el('Net').textContent=net(r.stats)+' · '+r.stats.trades+' เทรด'
  el('DD').textContent=r.stats.trades?usd(r.stats.drawdown):'—'
  el('Stress').textContent=net(r.stress)
  const notes=r.warnings.filter(k=>k!=='BASE'||!r.warnings.includes('DRIFT')).map(k=>warnings[k])
  el('Note').textContent=notes.join(' · ')||'ยังต้องประเมินกับข้อมูลใหม่และทดสอบแบบ Forward ก่อนสรุป'
  el('Body').replaceChildren()
  for(const f of r.folds){
   const tr=document.createElement('tr'),s=f.stats
   if(f.holdout)tr.className='labChoice'
   for(const v of [date(f.from).slice(0,10)+(f.holdout?' · กันไว้':''),f.chosen,f.train+' / '+f.n,
    f.val.toFixed(5),f.brier.toFixed(5),(f.delta>0?'+':'')+f.delta.toFixed(5),f.base.toFixed(5),
    s.long+' / '+s.short,net(s),s.trades?usd(s.drawdown):'—']){
    const td=document.createElement('td');td.textContent=v;tr.append(td)
   }
   el('Body').append(tr)
  }
  const m=r.mc
  el('MC').textContent=m?['จบขาดทุน '+(m.loss*100).toFixed(1)+'% ของรอบจำลอง','สุทธิ P5 / P50 / P95 '+[m.p05,m.median,m.p95].map(usd).join(' / '),
    'Drawdown P95 '+usd(m.dd95)].join(' · '):'มีไม่ถึง 10 รายการ จึงไม่ประเมินการกระจายของผลตอบแทน'
  panel.render(r)
  el('Report').hidden=false
  el('Export').disabled=false
 }
 async function request(preview){
  ready=false
  clear()
  el('History').textContent=''
  el('Chart').hidden=true
  el('Replay').disabled=true
  const source=el('Source').value,body=source==='csv'?el('File').files[0]:undefined
  if(source==='csv'&&!body){el('State').textContent=el('Status').textContent='เลือกไฟล์ CSV ทองคำ H1 จาก MT5';el('Run').disabled=true;return}
  if(body?.size>16777216){el('State').textContent=el('Status').textContent=errors.TOO_LARGE;el('Run').disabled=true;return}
  for(const key of [...controls,'Run'])el(key).disabled=true
  el('Status').textContent=preview?'กำลังตรวจแท่งราคา…':'กำลังฝึกและประเมินทีละช่วง…'
  el('State').textContent=preview?'กำลังตรวจแหล่งข้อมูล…':'กำลังจำลองพอร์ต…'
  try{
   const cents=k=>preview?0:Math.round(el(k).valueAsNumber*100)
   const q=new URLSearchParams({source,mode:preview?'preview':el('Mode').value,months:el('Period').value,
    threshold:el('Threshold').value,spread:cents('Spread'),fee:cents('Fee'),slip:cents('Slip')})
   if(!preview)panel.settings(q)
   const response=await fetch('/strategy-lab?'+q,{method:'POST',headers:{'x-vector-lab':'1'},body})
   const data=await response.json()
   if(data.error)throw Error(data.error)
   chart(data.info)
   if(preview)el('State').textContent=el('Status').textContent=ready?'พร้อมทดสอบ · ราคาย้อนหลังตามเวลาต้นทาง':errors.TOO_SHORT
   else{
    render(data)
    el('Status').textContent='ทดสอบแล้ว '+data.folds.length+' ช่วง · กัน 6 เดือนท้ายตั้งแต่ '+date(data.folds.at(-1).from)+' · หน่วย USD ต่อ 1 oz'
   }
  }catch(e){
   el('State').textContent=el('Status').textContent=errors[e.message]||'ประมวลผลไม่สำเร็จ ตรวจเซิร์ฟเวอร์และโมเดล แล้วกดอ่านประวัติใหม่'
   // Allow a retry with a different model or costs after a training failure.
   ready=!preview
  }finally{
   for(const key of controls)el(key).disabled=false
   el('Replay').disabled=el('Run').disabled=!ready
  }
 }
 el('Source').onchange=()=>{el('File').hidden=el('Source').value!=='csv';request(true)}
 el('Period').onchange=el('File').onchange=el('Refresh').onclick=()=>request(true)
 for(const k of ['Threshold','Mode','Spread','Slip','Fee','Zone','Contract','Leverage','FX','Risk'])el(k).oninput=clear
 el('Replay').onclick=el('Run').onclick=()=>{
  for(const k of ['Spread','Slip','Fee','FX','Risk'])if(!el(k).reportValidity())return
  request(false)
 }
 el('Export').onclick=()=>{
  if(!report)return
  const {info,mode,rule,cost,folds,mc,trades,stats,stress,warnings}=report
  const rows=[['source','first','until_exclusive','bars','mode','threshold','spread','slip','fee','net_usd','dd_usd','double_cost_net','warnings'],
   [info.source,date(info.start),date(info.end),info.count,mode,rule.threshold,cost.spread/100,cost.slip/100,cost.fee/100,stats.net,stats.drawdown,stress.net,warnings.join('|')],
   [],['from','until_exclusive','holdout','model','train','labels','validation_brier','test_brier','base_brier','raw_logistic_brier','delta','long','short','net_usd','max_dd_usd'],
   ...folds.map(f=>[date(f.from),date(f.to),f.holdout,f.chosen,f.train,f.n,f.val,f.brier,f.base,f.logistic,f.delta,f.stats.long,f.stats.short,f.stats.net,f.stats.drawdown])]
  if(mc)rows.push([],Object.keys(mc),Object.values(mc))
  rows.push([],['entry','closed','side','price','sl','tp','exit','reason','net_usd'],
   ...trades.map(t=>[date(t.t),date(t.closed),t.dir>0?'Long':'Short',t.entry/100,t.sl/100,t.tp/100,t.exit/100,t.reason,t.pnl/100]))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}))
  a.download='Vector-Walk-'+info.source+'-'+rule.threshold+'-'+info.months+'m.csv'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 if(typeof fetch==='function')request(true)
})()
