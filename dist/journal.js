/* The simulator has no control over the existing Auto Trade switch. */
let journal=read('forward-v1',null),filterMinutes=0,lastSave=0
if(journal?.version!==1)journal=null
const running=()=>journal&&!journal.ended
function saveJournal(){if(journal){save('forward-v1',journal);lastSave=Date.now()}}
function endJournal(why){
 if(!running())return
 Forward.stop(journal,why);saveJournal();showJournal()
}
if(running())endJournal('หน้าเว็บรอบก่อนปิดลง')
function onQuote(q){
 if(!running())return
 const before=journal.count
 const ctx=macroAt(q.t)
 const changed=Forward.sample(journal,{t:q.t,mid:q.mid,spread:q.ask-q.bid},data[GOLD],{...ctx,block:ctx.block||!!Safety.reason(true,true)})
 if(changed||journal.ended){
  if(before!==journal.count||Date.now()-lastSave>15000||journal.ended)saveJournal()
  showJournal()
 }
}
const quoteReady=()=>goldMode&&online&&ready(GOLD)&&lastQuote&&price(GOLD)>0
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const shortTime=t=>new Date(t+7*3600000).toISOString().slice(11,19)
function showJournal(){
 const button=$('trialGo'),active=running(),r=journal
 button.textContent=active?'หยุดทดสอบ':!quoteReady()?'เชื่อม MT5 Demo':r?'เริ่มรอบใหม่':'เริ่มทดสอบสด'
 button.classList.toggle('pause',!!active)
 $('trialCSV').disabled=!r?.rows.length
 $('trialInfo').textContent=r?((active?'กำลังทดสอบ':'สิ้นสุด · '+r.why)+'  ·  '+stamp(r.started)+' – '+shortTime(r.last)+' ICT  ·  '+r.ticks.toLocaleString()+' ราคา  ·  เสี่ยง '+r.bps/100+'%  ·  1 : '+r.rr+'  ·  '+r.spec.contract+' oz/lot  ·  Leverage 1:'+r.spec.leverage):'เปรียบเทียบ 1m, 5m, 15m และ 1h จากราคา MT5 Demo ด้วยพอร์ตจำลองแยกกัน พอร์ตละ $25,000'
 $('trials').hidden=!r
 if(!r)return
 $('trialStats').innerHTML=r.tracks.map(tr=>{
  const out=Forward.summary(tr),position=tr.ac.positions[GOLD]
  const label=tr.m===60?'1h':tr.m+'m'
  return '<div class="trialCard"><div class="split"><b>'+label+'</b><span>'+(position?(position.dir>0?'Long':'Short')+' · '+X.lots(position).toFixed(2)+' lot':esc(tr.lastAction))+'</span></div><strong class="'+color(out.net)+'">'+signed(out.net)+'</strong><div class="split"><span>ปิดแล้ว '+tr.trades+' ครั้ง</span><span>ชนะ '+(tr.trades?(out.rate*100).toFixed(1)+'%':'—')+'</span></div><div class="split"><span>Max DD '+(out.dd*100).toFixed(2)+'%</span><span>'+tr.checks+' รอบ</span></div><div class="split"><span>ปิดแล้ว '+signed(out.realized)+'</span><span>ค้าง '+signed(out.open)+'</span></div></div>'
 }).join('')
 const rows=r.rows.filter(row=>!filterMinutes||row.m===filterMinutes).slice(0,30)
 const html=rows.length?'<table><thead><tr>'+['เวลาไทย','กรอบ','ผล','เหตุผล','Bid / Ask','Lot','SL / TP','P/L ปิด'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+[shortTime(row.t),row.m===60?'1h':row.m+'m',esc(row.action),esc(row.reason),num(row.bid)+' / '+num(row.ask),row.lots!=null?row.lots.toFixed(2):'—',row.sl?num(row.sl)+' / '+num(row.tp):'—',row.net==null?'—':signed(row.net)].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<div class="no">'+(active?'รอแท่งถัดไปปิด · ไม่มีการเปิดคำสั่งย้อนหลัง':'ยังไม่มีการตัดสินใจในกรอบนี้')+'</div>'
 if($('trialTable').innerHTML!==html)$('trialTable').innerHTML=html
 $('trialCount').textContent='แสดงล่าสุด '+rows.length+' แถว · CSV เก็บ '+r.rows.length+' จาก '+r.count+' แถว'
}
$('trialFilter').onchange=()=>{filterMinutes=+$('trialFilter').value;showJournal()}
$('trialGo').onclick=()=>{
 if(running()){endJournal('หยุดด้วยตนเอง');return}
 if(Safety.general())return toast(Safety.message[Safety.general()])
 if(!quoteReady())return mtDialog()
 const cfg=configOnly()
 modal('ทดสอบสด XAU/USD',stat('เงินจำลองต่อกรอบเวลา','$25,000')+stat('งบเสี่ยงต่อคำสั่ง',bps/100+'%')+stat('เป้ากำไรต่อความเสี่ยง',rr+' เท่า')+stat('ขนาดและเลเวอเรจ',cfg.contract+' oz/lot · 1:'+cfg.leverage)+'<p>เริ่มตัดสินใจเมื่อมีแท่งใหม่ ใช้ Bid/Ask ของ MT5 Demo และตัวกรองข่าว แต่ละกรอบเวลาใช้บัญชีทดสอบของตัวเอง ไม่มีการส่งออเดอร์ไป MT5 หรือเปลี่ยนพอร์ตหลัก</p><p>เปิดหน้าเว็บค้างไว้ เมื่อหยุดหรือฟีดขาด ผลจะค้างที่ราคาล่าสุด สถานะที่ยังเปิดจะไม่ถูกนับเป็นเทรดที่ปิดแล้ว</p>'+(journal?'<p class="red">เริ่มรอบใหม่จะแทนที่บันทึกรอบก่อน โปรดดาวน์โหลด CSV ก่อนหากต้องการเก็บไว้</p>':'')+'<button class="primary" id="trialConfirm">เริ่มรอบทดสอบ</button>')
 $('trialConfirm').onclick=()=>{
  $('modal').close()
  if(!quoteReady())return toast('รอราคาสดจาก MT5 Demo')
  journal=Forward.start(lastQuote.t,cfg,bps,rr);filterMinutes=0;$('trialFilter').value='0'
  saveJournal();showJournal()
 }
}
$('trialCSV').onclick=()=>{
 if(!journal?.rows.length)return
 const url=URL.createObjectURL(new Blob([Forward.csv(journal)],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Vector-XAUUSD-forward-'+journal.started+'.csv';a.click()
 setTimeout(()=>URL.revokeObjectURL(url),2000)
}
window.addEventListener('pagehide',()=>endJournal('ปิดหน้าเว็บ'))
showJournal()
