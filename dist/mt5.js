/* Local quote reader. No order or account management API exists in this bridge. */
let lastQuote=null,mtState=''
const diagnosis={
 JUMP:Safety.message.JUMP,
 NO_BRIDGE:'ยังไม่พบข้อมูลใหม่ เปิดบัญชี MT5 Demo แล้วลาก VectorDemoFeed ไปวางบนกราฟทอง',
 HISTORY:'กำลังรอกราฟ M1 จาก MT5 ตรวจว่าโหลดประวัติได้อย่างน้อย 100 แท่ง',
 CLOCK:'เวลาราคาคลาดเคลื่อน ตรวจนาฬิกาของ Windows และเวลาของเซิร์ฟเวอร์',
 INVALID:'ข้อมูลราคาหรือชื่อสัญลักษณ์ไม่ถูกต้อง ระบบพักคำสั่ง',
 STALE:'ยังไม่มีราคาใหม่ใน 90 วินาที ตลาดอาจปิดอยู่',
 OFFLINE:'เซิร์ฟเวอร์ในเครื่องไม่ตอบ โปรดเปิด Start-Vector.cmd ค้างไว้',
 SESSION:'แหล่งข้อมูลเปลี่ยนแล้ว กรุณาตรวจบัญชี Demo และกดเชื่อมต่อใหม่'
}
function statusMT(code){
 mtState=code;why=diagnosis[code]||''
 if(code){Safety.feed(null,code==='JUMP');window.SafetyPanel?.update();window.DecisionPanel?.offline();online=false;bot=null;endJournal(why);showJournal();$('status').textContent='MT5 · รอราคา';$('feed').classList.remove('live')}
 $('mtHint').hidden=false
 $('mtHint').textContent=why||('MT5 Demo · '+lastQuote.symbol+' · Bid '+num(lastQuote.bid)+' / Ask '+num(lastQuote.ask)+' · '+time(lastQuote.t)+' ICT · สัญญา Demo '+lastQuote.contract+' oz/lot · ส่งคำสั่งจำลองใน Vector เท่านั้น')
}
function applyMT(q){
 if(q.error){statusMT(q.error);render();return false}
 if(lastQuote&&(q.session!==lastQuote.session||q.symbol!==lastQuote.symbol)){socket?.close();statusMT('SESSION');render();return false}
 if(!q.symbol||!Number.isSafeInteger(q.t)||!Number.isSafeInteger(q.bid)||!Number.isSafeInteger(q.ask)||q.ask<q.bid||q.bid<=0||q.mid!==q.bid+Math.floor((q.ask-q.bid)/2)){statusMT('INVALID');render();return false}
 if(lastQuote&&q.t<lastQuote.t){
  if(Date.now()-lastQuote.t>=90000){statusMT('STALE');render()}
  return false
 }
 if(!q.stale&&!Safety.check(q,lastQuote)){
  statusMT('JUMP');render();return false
 }
 const first=!online,previousBar=data[GOLD]?.at(-1)?.t
 const spread=q.ask-q.bid
 if(q.bars?.length){
  const half=Math.floor(spread/2)
  // Terminal M1 bars use Bid. Convert to approximate mids for indicators.
  data[GOLD]=q.bars.map(b=>({t:b.t,o:b.o+half,h:b.h+half,l:b.l+half,c:b.c+half,v:0}))
 }
 if(!data[GOLD]?.length||data[GOLD].at(-1).t>q.t){statusMT('HISTORY');render();return false}
 const {bars,...meta}=q
 lastQuote=meta
 if(q.stale||Date.now()-q.t>=90000||q.t>Date.now()+5000){statusMT('STALE');render();return false}
 Safety.feed(q);window.SafetyPanel?.update()
 online=true;fresh[GOLD]=q.t
 if(ac.pending[GOLD]&&q.spec)ac.pending[GOLD].broker={...q.spec,contract:q.contract}
 for(const open of [ac.positions[GOLD],ac.pending[GOLD]])if(open)open.spread=spread
 statusMT('')
 processTick(GOLD,q.mid,q.t,0,previousBar)
 onQuote(q)
 window.DecisionPanel?.quote(q)
 if(first)showJournal()
 render(first&&sym===GOLD)
 return true
}
async function connectGold(){
 if(!Safety.owner())return toast(Safety.message.BUSY)
 if(!local){toast('เปิด Start-Vector.cmd แล้วเชื่อมต่อที่ 127.0.0.1:4147');return}
 if(!symbols.includes(GOLD))symbols.unshift(GOLD)
 sym=GOLD;resetFeed(true,true);credentials=null;lastQuote=null
 statusMT('NO_BRIDGE')
 const id=epoch
 let stopped=false,timer
 socket={close(){stopped=true;clearTimeout(timer)}}
 async function poll(){
  if(stopped||id!==epoch)return
  try{
   const res=await fetch('/mt5?version='+encodeURIComponent(lastQuote?.version||''),{cache:'no-store',signal:AbortSignal.timeout(3500)})
   const q=await res.json()
   if(stopped||id!==epoch)return
   applyMT(q)
  }catch{if(!stopped&&id===epoch){statusMT('OFFLINE');render()}}
  if(!stopped&&id===epoch)timer=setTimeout(poll,1000)
 }
 await poll()
}
function mtDialog(){
 modal('เชื่อมต่อ MT5 Demo','<div class="metal"><h3>'+logo(GOLD)+' XAU/USD · ไม่ใช้ API Key</h3><p>1. เข้า MT5 บน Windows ด้วยบัญชี Demo และเปิดกราฟ XAUUSD หรือ GOLD ที่อ้างอิง USD</p><p>2. เลือก File → Open Data Folder แล้วคัดลอก VectorSafetyFeed.ex5 หรือ VectorDemoFeed.ex5 เข้า MQL5 / Experts</p><p>3. กด Ctrl+N แล้วคลิกขวา Expert Advisors → Refresh ลาก EA ของ Vector ลงกราฟเพียงตัวเดียว ไม่ต้องเปิด Algo Trading หรือ DLL</p><p>4. เมื่อกราฟขึ้น DEMO DATA ONLY ให้เชื่อมต่อด้านล่าง</p><button id="mtStart" class="primary">รับราคา MT5 Demo</button><p class="mini">คำสั่งทั้งหมดจำลองใน Vector ไม่มีการส่งคำสั่งหรือรหัสผ่านไปยัง MT5</p></div>'+(real?'<button class="primary" id="toSim">กลับไปข้อมูลจำลอง</button>':''))
 if(!local){$('mtStart').disabled=true;$('mtStart').textContent='เปิดผ่าน Start-Vector.cmd เพื่อเชื่อมต่อ'}
 $('mtStart').onclick=()=>{$('modal').close();connectGold()}
 if(real)$('toSim').onclick=()=>{resetFeed(false);$('modal').close()}
}
$('mtDemo').onclick=mtDialog
const oldFeed=$('feed').onclick
$('feed').onclick=()=>{
 oldFeed()
 $('body').insertAdjacentHTML('afterbegin','<button id="mtSelect" class="primary">ทอง · MT5 Demo ไม่ต้องใช้คีย์</button>')
 $('mtSelect').onclick=mtDialog
 if(goldMode)$('body').querySelector('#mtSelect + p').textContent=why||'กำลังอ่านราคาจาก MT5 Demo · เทรดจำลองเฉพาะใน Vector'
}
