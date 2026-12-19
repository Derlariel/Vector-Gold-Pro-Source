// Panel reads quotes and logs hypothetical results only. No order callbacks.
;(()=>{
 const el=k=>document.getElementById('ai'+k)
 const rules={...Safety.message,RECOVERED:'รอแท่งถัดไปหลังกู้สถานะ',SCORE:'คะแนนยังไม่ถึงเกณฑ์ 60% หรือ 40%',LATE:'เชื่อมต่อช้าเกิน 90 วินาทีหลังแท่งปิด รอรอบถัดไป',
  VOTE:'คะแนนส่วนใหญ่ไม่ตรงทิศ',SIDEWAYS:'กรอบใหญ่แกว่งตัว',CONTEXT:'กรอบใหญ่ยังไม่มีแท่งปิดที่ใกล้พอ',
  TREND:'แนวโน้มกรอบใหญ่สวนกับสัญญาณ',NEWS:'พักตามปฏิทินข่าว',NEWS_DIR:'ทิศทางข่าวขัดกับโมเดล',
  SPREAD:'ระยะ SL ไม่เพียงพอหลังรวม Spread',OPEN:'กำลังติดตามรายการก่อนหน้า',PASS:'คะแนนและแนวโน้มกรอบใหญ่ยืนยันตรงกัน',
  STREAK:'พักเพราะแพ้ติดกัน 3 ครั้ง',DAILY:'พักเพราะขาดทุนสุทธิถึง $25 วันนี้'}
 const errors={PENDING:'รอ MT5 ส่งแท่งที่ปิดครบ',GAP:'แท่งล่าสุดขาดช่วง รอแท่งใหม่',TOO_SHORT:'ประวัติไม่พอ ลองกรอบที่เล็กลง',
  NOT_INSTALLED:'เปิด Setup-ML.cmd เพื่อติดตั้งโมเดลก่อน',MODEL_FAILED:'โมเดลไม่พร้อม ตรวจด้วย node ml-smoke.mjs',
  BUSY:'กำลังประมวลผล',NO_FEED:'ไม่ได้รับข้อมูลจาก MT5 Demo',STALE:'ราคาเก่าเกินกำหนด',TIMEOUT:'หมดเวลาฝึกโมเดล'}
 const ledger=Safety.journals()?.live||read('decision-v1',null)
 const b=ledger?.version===1&&Array.isArray(ledger.rows)?ledger:Decision.book()
 const persistBook=()=>Safety.checkpoint()
 if(Decision.interrupt(b))persistBook()
 const mode=()=>Number(el('TF').value)||5
 const pct=v=>(v*100).toFixed(1)+'%'
 const thb=v=>'฿'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
 const params=['THB','FX','Risk']
 const example={ask:365000,bid:364985,contract:100,leverage:100}
 const saved=read('thb-v1',{})
 for(const key of params){
  if(saved[key])el(key).value=saved[key]
  el(key).oninput=()=>{if(budget())save('thb-v1',Object.fromEntries(params.map(k=>[k,el(k).value])))}
 }
 let enabled=true,quote=null,active=null,pending=false,epochId=0,retry=0,candle=0,historyTime=0
 function budget(){
  const q=quote||example,gap=active?.gap||500
  const [baht,rate,risk]=params.map(k=>Number(el(k).value))
  const v=Decision.budget({baht,rate,risk,gap,...q})
  const valid=v&&params.every(k=>el(k).checkValidity())
  el('Funds').innerHTML=''
  el('Basis').textContent=''
  if(!valid){el('Check').textContent='ตรวจงบ อัตราแลกเปลี่ยน และข้อมูลสัญญา';return false}
  el('Funds').innerHTML=[['มาร์จินโดยประมาณ',v.margin],['ต้นทุน Spread',v.spread],['งบเสี่ยงต่อครั้ง',v.allowance],['ขาดทุนถึง SL โดยประมาณ',v.loss]].map(([label,value])=>'<div><span>'+label+'</span><b>'+thb(value)+'</b></div>').join('')
  el('Check').textContent=({MARGIN:'งบไม่พอสำหรับมาร์จินรวม Spread',RISK:'ความเสี่ยงถึง SL เกินงบ',STOP:'ระยะ SL ต้องมากกว่า Spread',CHECK:'ผ่านเงื่อนไขจำลอง ตรวจสเปกโบรกเกอร์ก่อน'})[v.reason]
  el('Check').className=v.reason==='CHECK'?'green':''
  el('Basis').textContent=(quote?'MT5 Demo':'ตัวอย่างออฟไลน์')+' · Ask '+money(q.ask)+' · '+v.oz+' oz · 1:'+q.leverage+' · ทุน $'+v.usd.toFixed(2)+' · ระยะ SL '+money(gap)+(active?' ตาม ATR':' สมมติ')
  return true
 }
 function history(){
  const open=b.rows.find(r=>r.outcome==='OPEN')
  el('Summary').textContent='Forward 1 oz · ปิดแล้ว '+b.closed+' ครั้ง · กู้สถานะ '+(b.recovered||0)+' ครั้ง · สุทธิรวมประมาณการ '+signed(b.net)+(open?.recovering?' · รอกู้สถานะ '+open.symbol:open?' · ติดตาม '+open.action+' ที่ '+money(open.entry):' · ไม่มีรายการค้าง')
  el('Export').disabled=!b.rows.length
  el('LogTitle').textContent='บันทึก Forward Test · '+b.total+' สัญญาณ'
  el('History').innerHTML=b.rows.length?'<table><thead><tr><th>เวลา ICT</th><th>กรอบ</th><th>คำตอบ</th><th>คะแนนขึ้น</th><th>เหตุผล</th><th>ผล</th><th>สุทธิ / oz</th></tr></thead><tbody>'+b.rows.slice(0,20).map(r=>'<tr>'+[stamp(r.at),r.m+'m',r.action,pct(r.p),rules[r.reason],r.outcome,r.pnl==null?'—':signed(r.pnl)].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':''
 }
 function paint(row,msg){
  active=row
  window.SafetyPanel?.signal(row)
  el('Go').textContent=!quote?'เชื่อม MT5 Demo':enabled?'พักติดตาม':'เริ่มติดตาม'
  el('Side').textContent=row?.action||'WAIT'
  el('Side').className=row?.dir>0?'green':row?.dir<0?'red':''
  el('Status').textContent=msg
  const trend=row?.regime==null?'ข้อมูลไม่พอ':row.regime===0?'Sideways':row.regime>0?'ขาขึ้น':'ขาลง'
  el('Reason').textContent=row?rules[row.reason]+' · '+row.higher+'m '+trend+' · ฝึก '+row.train.toLocaleString()+' ตัวอย่าง':'เมื่อเชื่อมฟีด ระบบจะตรวจแท่งปิดและบันทึกผลจำลองในหน้านี้'
  ;['LR','XGB','LGB','Avg'].forEach((id,i)=>el(id).textContent=row?pct(i===3?row.p:row.scores[i]):'—')
  const open=b.rows.find(v=>v.outcome==='OPEN')
  for(const [key,id] of [['entry','Entry'],['sl','SL'],['tp','TP']])el(id).textContent=open?money(open[key]):'—'
  budget();history()
 }
 function stop(msg){
  epochId++;pending=false;waiting=null;retry=0;candle=0;historyTime=0
  if(!quote&&Decision.interrupt(b))persistBook()
  window.CapitalPanel?.status(quote,enabled)
  paint(null,msg)
 }
 function offline(){
  const first=!!quote
  quote=null
  if(first||pending)stop('ฟีดหยุด · รอข้อมูลใหม่')
 }
 function current(){
  if(active&&active.outcome!=='OPEN'&&active.dir){
   paint(null,'ปิดรายการแล้ว · รอแท่งถัดไป')
  }else paint(active,active?'แท่งปิด '+stamp(active.t)+' ICT · '+active.m+'m':'รอแท่งปิดจาก MT5 Demo')
 }
 async function update(q){
  const first=!quote
  quote=q
  if(q.bars?.length)historyTime=q.bars.at(-1).t
  if(first)paint(null,enabled?'รอข้อมูลแท่งปิด':'พักการติดตาม')
  if(Decision.tick(b,q)){persistBook();current()}
  if(!enabled){budget();return}
  const m=mode(),step=m*60000,close=Math.floor(q.t/step)*step
  if(active&&active.t!==close)paint(null,'รอแท่งปิดจาก MT5 Demo')
  if(Date.now()-q.t>15000){paint(null,'รอราคาใหม่ · หยุดแสดงสัญญาณเก่า');return}
  budget()
  if(pending||candle===close||Date.now()<retry)return
  if(b.last[q.symbol+'-'+m]>=close){
   candle=close
   if(!active)paint(null,'บันทึกแท่งนี้แล้ว · รอแท่งถัดไป')
   return
  }
  if(historyTime<close)return
  const epoch=epochId
  pending=true;paint(null,'กำลังคำนวณ 3 โมเดล · '+m+'m')
  try{
   const res=await fetch('/decision?minutes='+m,{method:'POST',cache:'no-store',headers:{'X-Vector-Lab':'1'},signal:AbortSignal.timeout(70000)})
   const signal=await res.json()
   if(epoch!==epochId||!quote||!enabled)return
   if(signal.error)throw Error(signal.error)
   if(signal.m!==m||signal.t!==close||signal.session!==quote.session||signal.symbol!==quote.symbol)throw Error('PENDING')
   // Use the first new quote after inference, never the earlier candle's opening price.
   waiting={signal,at:Math.max(quote.t,signal.asof),epoch}
   paint(null,'คำนวณแล้ว · รอราคาถัดไป')
  }catch(e){
   if(epoch!==epochId)return
   retry=Date.now()+(['BUSY','PENDING'].includes(e.message)?2500:30000)
   paint(null,errors[e.message]||'คำนวณไม่สำเร็จ · พักสัญญาณ')
  }finally{if(epoch===epochId)pending=false}
 }
 let waiting=null
 function receive(q){
  window.CapitalPanel?.onQuote(q,enabled)
  if(waiting&&waiting.epoch===epochId){
   const {signal:s,at}=waiting
   if(Math.floor(q.t/(s.m*60000))*s.m*60000!==s.t){waiting=null}
   else if(q.t<=at){
    quote=q
    if(q.bars?.length)historyTime=q.bars.at(-1).t
    return
   }else{
    waiting=null;quote=q
    if(Decision.tick(b,q))persistBook()
    const row=Decision.record(b,s,q,{...macroAt(q.t),safety:Safety.reason(true,true)})
    if(row){candle=s.t;active=row;window.CapitalPanel?.onSignal(row,q);persistBook();current()}
   }
  }
  return update(q)
 }
 el('Go').onclick=()=>{
  if(!quote)return mtDialog()
  enabled=!enabled
  stop(enabled?'รอแท่งใหม่':'พักการติดตาม')
 }
 el('TF').onchange=()=>{
  const open=b.rows.find(v=>v.outcome==='OPEN')
  if(open){el('TF').value=open.m;toast('รอให้ปิดสถานะก่อนเปลี่ยนกรอบ');return}
  stop(quote?'รอตรวจกรอบใหม่':'รอฟีด MT5 Demo')
 }
 el('Export').onclick=()=>{
  if(!b.rows.length)return
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([Decision.csv(b)],{type:'text/csv'}))
  a.href=url;a.download='Vector-Decision-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
 }
 window.addEventListener('pagehide',offline)
 window.DecisionPanel={state:()=>b,quote:receive,offline,freeze:()=>stop('หยุดรับสัญญาณใหม่ · คงการติดตามไม้เดิม')}
 paint(null,'รอฟีด MT5 Demo')
})()
