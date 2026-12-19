/* Paper data only. Never call a broker trading endpoint. */
let socket=null,credentials=null,epoch=0,proxy=false,newsTimer,why='',lastPaint=0
const local=location.hostname==='127.0.0.1'||location.hostname==='localhost'
function resetFeed(useLive,useGold=false){
 Safety.feed(null);window.SafetyPanel?.update()
 window.DecisionPanel?.offline()
 endJournal('เปลี่ยนแหล่งราคา')
 persist();epoch++;clearInterval(newsTimer);socket?.close();socket=null;online=false;bot=null
 goldMode=useLive&&useGold;lastQuote=null;$('mtHint').hidden=true
 real=useLive;ac=read(real?(goldMode?'mt5paper':'paper'):'sim',V.account())
 if(Safety.general())Safety.cancelPending(ac)
 symbols=[...new Set([...symbols,...Object.keys(ac.positions),...Object.keys(ac.pending)])].filter(x=>/^[A-Z][A-Z0-9.]{0,7}$/.test(x))
 for(const obj of [data,fresh,news,seenTick])for(const k of Object.keys(obj))delete obj[k]
 if(!real){symbols.forEach(initDemo);credentials=null;why=''}
 $('feed').classList.remove('live');$('status').textContent=real?'กำลังเชื่อมต่อ':'ข้อมูลจำลอง'
 choose(sym);showJournal()
}
async function query(s,type){
 const url=type==='bars'?'/v2/stocks/'+s+'/bars?timeframe=1Min&feed=iex&sort=desc&limit=8500&start='+new Date(Date.now()-50*86400000).toISOString():'/v1beta1/news?symbols='+s+'&sort=desc&limit=8&start='+new Date(Date.now()-3*86400000).toISOString()
 const res=await fetch(proxy?'/data/'+type+'/'+s:'https://data.alpaca.markets'+url,{headers:proxy?{}:{'APCA-API-KEY-ID':credentials.key,'APCA-API-SECRET-KEY':credentials.secret},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 return res.json()
}
async function getNews(s){
 const id=epoch
 try{
  const json=await query(s,'news')
  if(id!==epoch||!symbols.includes(s))return
  news[s]=(json.news||[]).map(n=>({headline:n.headline,source:n.source,t:Date.parse(n.created_at),critical:/\b(earnings|offering|merger|bankruptcy|investigation|halt|recall|guidance|lawsuit|acquisition|downgrade)\b/i.test(n.headline)}))
 }catch{if(id===epoch)delete news[s]}
}
async function loadStock(s){
 const id=epoch
 try{
  const json=await query(s,'bars')
  if(id!==epoch||!symbols.includes(s))return
  const a=(json.bars||[]).reverse().map(b=>({t:Date.parse(b.t),o:Math.round(100*b.o),h:Math.round(100*b.h),l:Math.round(100*b.l),c:Math.round(100*b.c),v:b.v})).filter(b=>b.l>=1&&b.v>=0&&Number.isFinite(b.t)&&b.t<=Date.now())
  if(!a.length)throw Error()
  data[s]=a
  if(s===sym)render(true)
 }catch{if(id===epoch){why='โหลดแท่งราคาไม่สำเร็จบางตัว ตรวจสอบชื่อหุ้นและสิทธิ์ หรือเปิดผ่านเซิร์ฟเวอร์ในชุดโปรเจกต์';$('status').textContent='ตรวจสอบ IEX'}}
}
function subscribe(s){
 if(s===GOLD||goldMode)return
 if(!online)return
 if(proxy){connect(true);return}
 socket.send(JSON.stringify({action:'subscribe',trades:[s]}));loadStock(s);getNews(s)
}
function unsubscribe(s){
 if(s===GOLD||goldMode)return
 if(proxy){connect(true);return}
 if(online)socket.send(JSON.stringify({action:'unsubscribe',trades:[s]}))
 delete data[s];delete fresh[s]
}
function connect(useProxy){
 if(!symbols.some(s=>s!==GOLD))return toast('เพิ่มหุ้นใน Watchlist ก่อนเชื่อมต่อ IEX')
 if(sym===GOLD)sym=symbols.find(s=>s!==GOLD)
 resetFeed(true);why='';proxy=useProxy
 const id=epoch
 function fail(message){
  if(epoch!==id)return
  why=message;online=false;bot=null;$('feed').classList.remove('live');$('status').textContent='IEX ออฟไลน์';clearInterval(newsTimer);render()
 }
 function start(){
  online=true;$('status').textContent='IEX · Paper';$('feed').classList.add('live')
  for(const s of symbols)if(s!==GOLD){loadStock(s);getNews(s)}
  newsTimer=setInterval(()=>symbols.filter(s=>s!==GOLD).forEach(getNews),120000)
 }
 function receive(m){
  if(id!==epoch)return
  if(m.T==='success'&&m.msg==='authenticated'&&!proxy)socket.send(JSON.stringify({action:'subscribe',trades:symbols.filter(s=>s!==GOLD)}))
  if(m.T==='subscription'&&!online)start()
  if(m.T==='error'){fail('เชื่อมต่อไม่ได้ ตรวจสอบสิทธิ์ Paper API และจำนวนการเชื่อมต่อ');socket.close();return}
  if(m.T==='t'&&m.S!==GOLD&&symbols.includes(m.S)&&data[m.S]?.length&&online){
   const s=m.S,t=Date.parse(m.t),p=Math.round(m.p*100)
   if(!Number.isFinite(t)||Date.now()-t>90000||t>Date.now()+5000||t<(fresh[s]||0)||t<data[s].at(-1).t||p<1||!Number.isSafeInteger(p))return
   const first=!fresh[s];fresh[s]=t;processTick(s,p,t,m.s)
   if(first||performance.now()-lastPaint>450){render(first&&s===sym);lastPaint=performance.now()}
  }
 }
 if(proxy){
  socket=new EventSource('/stream?symbols='+symbols.filter(s=>s!==GOLD).join(','))
  socket.onmessage=e=>JSON.parse(e.data).forEach(receive)
  socket.onerror=()=>{if(id===epoch){socket.close();fail('ตรวจสอบคีย์ในเซิร์ฟเวอร์หรือเชื่อมต่ออีกครั้ง')}}
 }else{
  const ws=socket=new WebSocket('wss://stream.data.alpaca.markets/v2/iex')
  ws.onopen=()=>{if(epoch===id)ws.send(JSON.stringify({action:'auth',...credentials}))}
  ws.onmessage=e=>{if(epoch===id)JSON.parse(e.data).forEach(receive)}
  ws.onclose=()=>fail('สตรีมถูกตัด โปรดตรวจสอบคีย์และเชื่อมต่อใหม่')
  ws.onerror=()=>fail('เชื่อมต่อสตรีมไม่ได้')
 }
 setTimeout(()=>{if(epoch===id&&!online){socket.close();fail('ยังเชื่อมต่อไม่ได้ ตรวจสอบคีย์และเครือข่าย')}},20000)
}
$('feed').onclick=()=>{
 modal('แหล่งข้อมูลตลาด','<p>'+(real?(why||'รอรายการซื้อขายจริงจาก IEX หากตลาดปิดหรือราคาเก่ากว่า 90 วินาที ระบบจะพักคำสั่ง'):'กำลังใช้ข้อมูลจำลองที่สร้างจากตัวเลขสุ่ม เวลาเดินเร็วขึ้น 2.5 เท่า')+'</p><p class="mini">เปอร์เซ็นต์ใน Watchlist เทียบกับ 390 แท่งนาทีล่าสุด เว้นช่วงที่ไม่มีการซื้อขาย ราคา IEX มาจากตลาดเดียว บัญชีทดลองแยกตามแหล่งข้อมูล การเปลี่ยนฟีดจะพักคำสั่งเดิม</p>'+(real?'<button class="primary" id="demo">กลับไปข้อมูลจำลอง</button>':'')+'<h3>Alpaca IEX · หุ้นสหรัฐ</h3>'+(local?'<p>ใช้คีย์ Paper ที่ตั้งในเครื่องผ่านเซิร์ฟเวอร์ Node.js</p><button class="primary" id="localFeed">เชื่อมต่อผ่านเครื่องนี้</button>':'<p>ใช้เฉพาะคีย์ Paper ที่ขึ้นต้นด้วย PK บนเครื่องส่วนตัว คีย์อยู่ในหน่วยความจำของแท็บนี้และส่งตรงไปยัง Alpaca เท่านั้น หากเบราว์เซอร์จำกัดการดึงข้อมูลให้ใช้ชุดโปรเจกต์บนเครื่อง</p><label>Paper Key ID</label><input type="password" autocomplete="off" id="key"><label>Paper Secret</label><input type="password" autocomplete="off" id="secret"><div class="error" id="authError"></div><button class="primary" id="connect">เชื่อมต่อข้อมูล IEX</button>')+'<p class="mini">ไม่มีการส่งคำสั่งซื้อขายไปยังโบรกเกอร์</p>')
 if(real)$('demo').onclick=()=>{resetFeed(false);$('modal').close()}
 if(local)$('localFeed').onclick=()=>{credentials=null;connect(true);$('modal').close()}
 else $('connect').onclick=()=>{
  const key=$('key').value.trim(),secret=$('secret').value.trim()
  if(!/^PK[A-Z0-9]{8,}$/i.test(key)||secret.length<12)return $('authError').textContent='ใช้คีย์ Paper เท่านั้น'
  $('key').value='';$('secret').value='';credentials={key,secret};connect(false);$('modal').close()
 }
}
