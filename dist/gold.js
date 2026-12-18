/* XAU/USD • read-only Twelve Data adapter. Stock and metal accounts stay isolated. */
function goldBars(rows,step){
 const sorted=new Map()
 for(const r of rows||[]){
  const t=Date.parse(r.datetime.replace(' ','T')+'Z')
  const [o,h,l,c]=[r.open,r.high,r.low,r.close].map(x=>Math.round(Number(x)*100))
  if(!Number.isFinite(t)||t%step||t>Date.now()||![o,h,l,c].every(x=>Number.isSafeInteger(x)&&x>0&&x<=1e9)||l>Math.min(o,c)||h<Math.max(o,c))continue
  sorted.set(t,{t,o,h,l,c,v:0})
 }
 return [...sorted.values()].sort((a,b)=>a.t-b.t)
}
async function connectGold(key){
 if(!symbols.includes(GOLD))symbols.unshift(GOLD)
 sym=GOLD;resetFeed(true,true);credentials=null;why=''
 const id=epoch,valid=()=>epoch===id
 $('status').textContent='XAU · กำลังเชื่อมต่อ'
 async function history(interval){
  const min=interval==='min'
  const url=local?'/gold/'+interval:'https://api.twelvedata.com/time_series?symbol=XAU%2FUSD&timezone=UTC&'+(min?'interval=1min&outputsize=5000':'interval=1h&outputsize=240')+'&apikey='+encodeURIComponent(key)
  const res=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)})
  if(!res.ok)throw Error()
  const rows=goldBars((await res.json()).values,min?60000:3600000)
  if(!rows.length)throw Error()
  return rows
 }
 function fail(){
  if(!valid())return
  epoch++;online=false;bot=null;clearInterval(newsTimer);socket?.close();socket=null
  why='ไม่สามารถรับราคาทองได้ ตรวจสอบการเชื่อมต่อ คีย์ และสิทธิ์ XAU/USD ทั้งประวัติราคาและ WebSocket'
  $('feed').classList.remove('live');$('status').textContent='XAU ออฟไลน์';render();toast(why)
 }
 try{
  const [minutes,hours]=await Promise.all([history('min'),history('hour').catch(()=>[])])
  if(!valid())return
  data[GOLD]=minutes;data.goldHours=hours
  $('status').textContent='XAU · รอราคา';render(true)
  const ws=socket=local?new EventSource('/gold/stream'):new WebSocket('wss://ws.twelvedata.com/v1/quotes/price?apikey='+encodeURIComponent(key))
  if(!local){
   ws.onopen=()=>{if(valid())ws.send(JSON.stringify({action:'subscribe',params:{symbols:'XAU/USD'}}))}
   newsTimer=setInterval(()=>{if(valid()&&ws.readyState===1)ws.send('{"action":"heartbeat"}')},10000)
  }
  ws.onclose=ws.onerror=fail
  ws.onmessage=e=>{
   if(!valid())return
   let m
   try{m=JSON.parse(e.data)}catch{return fail()}
   if(m.event==='subscribe-status'&&m.status==='error')return fail()
   if(m.event!=='price'||m.symbol!=='XAU/USD'||!symbols.includes(GOLD))return
   const t=Number(m.timestamp)*1000,p=Math.round(Number(m.price)*100)
   if(!Number.isFinite(t)||Date.now()-t>90000||t>Date.now()+5000||t<(fresh[GOLD]||0)||t<data[GOLD].at(-1).t||!Number.isSafeInteger(p)||p<1||p>1e9)return
   const first=!online
   online=true;fresh[GOLD]=t
   processTick(GOLD,p,t,0)
   if(first||performance.now()-lastPaint>450){render(first&&sym===GOLD);lastPaint=performance.now()}
  }
 }catch{fail()}
}
const stockDialog=$('feed').onclick
$('feed').onclick=()=>{
 stockDialog()
 $('body').insertAdjacentHTML('afterbegin','<div class="metal"><h3>'+logo(GOLD)+' ทองคำสปอต · XAU/USD</h3><p>ราคาเป็น USD ต่อทรอยออนซ์ บัญชีทองแยกจากฟีดหุ้นและข้อมูลจำลอง การสลับฟีดจะพักบอตและ SL/TP ของบัญชีก่อนหน้า</p>'+(local?'<p>ใช้ TWELVE_DATA_API_KEY จากเซิร์ฟเวอร์ในเครื่อง</p>':'<label for="tdkey">Twelve Data API Key</label><input id="tdkey" type="password" autocomplete="off"><p class="mini">ส่งคีย์ตรงไปยัง Twelve Data เมื่อเชื่อมต่อ แอปไม่บันทึกคีย์ในเครื่อง</p>')+'<button class="primary" id="goldConnect">เชื่อมต่อราคาทอง</button><p class="mini">ต้องมีสิทธิ์ทั้ง time_series และ WebSocket สำหรับ XAU/USD ใช้ราคาเพื่อจำลองคำสั่งเท่านั้น</p></div>')
 if(goldMode)$('body').querySelector('.metal + p').textContent=why||'กำลังใช้ Twelve Data · เมื่อราคาขาดเกิน 90 วินาที ระบบจะพักคำสั่งจนมีราคาใหม่'
 $('goldConnect').onclick=()=>{
  const key=local?'':$('tdkey').value.trim()
  if(!local&&!key){$('tdkey').focus();return}
  if(!local)$('tdkey').value=''
  $('modal').close()
  connectGold(key)
 }
}
