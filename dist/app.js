'use strict'
const GOLD=V.gold
const qtyLabel=o=>o.cf?X.lots(o).toFixed(2)+' lot · '+(o.qty/100).toFixed(2)+' oz':String(o.qty)
let goldMode=false
const marketName=()=>real?(goldMode?'XAU/USD · MT5 Demo':'IEX'):'ข้อมูลจำลอง'
function read(k,d){try{return JSON.parse(localStorage.getItem('vectorFree1.'+k))??d}catch{return d}}
function save(k,v){if(!Safety.owner())return;try{localStorage.setItem('vectorFree1.'+k,JSON.stringify(v))}catch{Safety.markFault();toast('บันทึกในเบราว์เซอร์ไม่ได้')}}
let symbols=read('list',Object.keys(D.universe).slice(0,9)).filter(s=>/^[A-Z][A-Z0-9.]{0,7}$/.test(s)),sym=symbols[0],tf=5,tab='positions',selling=false
let demoStart=read('start',Date.now()),session=read('progress',{}),simTime=session.t||Math.floor(demoStart/300000)*300000+120000
let bps=read('bps',50),rr=read('rr',2),real=false,online=false,ac=read('sim',V.account()),bot=null,followPlan=true
const data={},fresh={},news={},seenTick={}
function initDemo(s){let a=D.demo(s,demoStart,s==='NVDA'?1:0),tail=session[s]
 if(tail?.length)a=a.filter(b=>b.t<tail[0].t).concat(tail)
 data[s]=a
}
symbols.forEach(initDemo)
function persist(){save(real?(goldMode?'mt5paper':'paper'):'sim',ac);save('list',symbols);save('bps',bps);save('rr',rr)
 if(!real){save('start',demoStart);session={t:simTime};for(const s of symbols)session[s]=data[s].slice(-Math.min(1200,Math.ceil((simTime-Math.floor(demoStart/300000)*300000)/60000)+1));save('progress',session)}
}
const now=()=>real?Date.now():simTime,price=s=>data[s]?.at(-1)?.c||0,ready=s=>!real||((s===GOLD)===goldMode&&online&&Date.now()-(fresh[s]||0)<90000),hold=s=>news[s]?.some(n=>n.critical&&Date.now()-n.t<30*60000&&Date.now()>=n.t)
const action=q=>q?.side==='SHORT'?'ขาย • SHORT':q?.side==='BUY'?'ซื้อ • BUY':q?.side==='EXIT'?'ขาย • EXIT':'รอ • WAIT'
function analyze(s,m){const a=V.aggregate(data[s]||[],m)
 if(m===60&&s===GOLD&&goldMode&&a.length&&data.goldHours?.length){
  const cutoff=a[0].t
  const older=data.goldHours.filter(b=>b.t<=cutoff)
  if(older.at(-1)?.t===cutoff&&a.length>1)a.shift()
  a.unshift(...older.filter(b=>b.t<a[0].t))
 }
 const closed=a.slice(0,-1).slice(-720)
 return [a,closed.length>=90?(s===GOLD?X.plan(closed,price(GOLD),configOnly(),bps,rr,macroAt(now())):V.plan(closed,bps,rr,hold(s))):null]}
function change(s){const a=data[s],ref=a?.at(-391)?.c||a?.[0]?.o;return ref?price(s)-ref:0}
function renderWatch(){
 $('nw').textContent=symbols.length
 const rows=symbols.map(s=>{
  const p=price(s),d=change(s),c=color(d)
  return '<button class="stock '+(s===sym?'active':'')+'" data-stock="'+s+'">'+logo(s)+'<span><b>'+s+'</b><em>'+(real&&!ready(s)?((s===GOLD)!==goldMode?'เปลี่ยนฟีด':'รอราคา'):(D.universe[s]?.[0].split(/[ .,]/)[0]||'US Stock'))+'</em></span>'+(p?spark(data[s],d>=0?'#36d6a6':'#ff6476'):'<span></span>')+'<span class="'+c+'"><b>'+(p?num(p):'—')+'</b><em>'+(p?pct(d/(p-d)):'—')+'</em></span></button>'
 }).join('')
 $('list').innerHTML=rows
}
$('list').onclick=e=>{const s=e.target.closest('[data-stock]')?.dataset.stock;if(s&&s!==sym)choose(s)}
function choose(s){direction=1;sym=s;visible=76;selling=false;$('kind').value='market';render(true)}
function render(reset=false){
 if(goldMode&&online){
  $('status').textContent=ready(GOLD)?'MT5 · Paper':'MT5 · รอราคา'
  $('feed').classList.toggle('live',ready(GOLD))
 }
 renderWatch()
 const p=price(sym),d=change(sym)
 $('sym').textContent=sym===GOLD?'XAU/USD':sym;$('company').textContent=D.universe[sym]?.[0]||'US Stock';$('badge').innerHTML=logo(sym)
 $('qtyLabel').textContent=sym===GOLD?'ทองคำ (troy oz)':'จำนวนหุ้น'
 $('qty').step=$('qty').min=sym===GOLD?'0.01':'1'
 $('ozInfo').hidden=$('spec').hidden=sym!==GOLD
 if(!asset()){
  $('buy').disabled=$('sell').disabled=false
  $('buy').textContent='ซื้อ / Buy';$('sell').textContent='ขาย / Sell'
 }
 $('price').textContent=p?money(p):'—';$('chg').className=color(d);$('chg').textContent=p?(d>0?'+':'')+num(d)+' ('+pct(d/(p-d))+')':''
 ;[currentBars,currentPlan]=analyze(sym,tf)
 const q=currentPlan,ok=ready(sym),gap=q?Math.abs(q.entry-q.sl):0
 $('signal').className=ok&&q?q.side:'WAIT';$('signal').textContent=ok?action(q):'รอราคา'
 $('levels').innerHTML=[['ราคาเข้า',q?money(q.entry):'—',''],['Stop Loss',q?money(q.sl):'—','red'],['Take Profit',q?money(q.tp):'—','green'],['Risk / Reward',q?'1 : '+(Math.abs(q.tp-q.entry)/gap).toFixed(2):'—','']].map(([k,v,c])=>'<div><span>'+k+'</span><strong class="'+c+'">'+v+'</strong></div>').join('')
 $('reason').innerHTML=!ok?((sym===GOLD)!==goldMode?'เลือกแหล่งข้อมูลด้านบนเพื่อเปลี่ยนฟีด • พักคำสั่ง':'ข้อมูลไม่สด • พักการส่งคำสั่ง'):!q?'ต้องมีอย่างน้อย 90 แท่งปิดเพื่อประเมิน':(q.guard?'พักเปิดตามเงื่อนไขข่าว':q.event?'ข่าวสำคัญใน 30 นาทีล่าสุด • พักการซื้อ':q.shock?'ราคา หรือปริมาณผิดปกติ • พักการซื้อ':(q.pat.name?'<b>'+q.pat.name+'</b> · ':'')+'EMA 9 '+(q.f>q.s?'สูงกว่า':'ต่ำกว่า')+' EMA 21 &nbsp;·&nbsp; RSI '+q.rsi.toFixed(1)+' &nbsp;·&nbsp; ราคาขึ้นใน '+q.up+'/'+q.count+' ตัวอย่าง')+(q.side==='WAIT'||q.side==='EXIT'?' · ระดับสมมติ':'')
 const guard=checkAutoPause()
 const limits=ac.autoLimits||LossGuard.defaults
 $('lossStatus').textContent=(guard.reason?'พักถึงวันถัดไป · '+(guard.reason==='DAILY'?'ขาดทุนถึงเกณฑ์':'แพ้ติดกันถึงเกณฑ์')+' · ':'')+'Auto วันนี้ (ICT) '+signed(guard.net)+' · แพ้ติดกัน '+guard.losses+'/'+limits.streak+' · พักที่ −'+money(limits.loss)
 $('lossStatus').className='mini'+(guard.reason?' red':'')
 $('auto').setAttribute('aria-checked',!!bot)
 $('botdesc').textContent=bot?'กำลังเทรดจำลอง '+bot.s+' ทุกแท่งปิด '+bot.m+' นาที':'ให้ AI ซื้อขายอัตโนมัติในพอร์ตจำลอง'
 $('riskval').textContent=(bps/100).toFixed(2)+'%'
 if(reset||followPlan&&!selling&&p&&$('kind').value==='market'&&!$('buyform').contains(document.activeElement))fill()
 updateTicket();ledger();marginPanel();calendarPanel();draw()
}
function setSide(side){
 if(asset()){showSide(side?-1:1);fillGold();return}
 selling=side
 $('buy').classList.toggle('on',!side);$('sell').classList.toggle('on',side)
 $('buyform').hidden=side;$('sellform').hidden=!side;$('send').classList.toggle('sale',side);updateTicket()
}
$('buy').onclick=()=>setSide(false);$('sell').onclick=()=>setSide(true)
function fill(){
 if(asset())return fillGold()
 followPlan=true
 const q=currentPlan,p=price(sym)
 $('limitgroup').hidden=$('kind').value==='market'
 const e=$('limitgroup').hidden?p:Math.floor(p*.998),dist=q?q.entry-q.sl:Math.ceil(p*.01)
 const sl=Math.max(1,e-dist),tp=e+Math.round((e-sl)*rr)
 $('limit').value=(e/100).toFixed(2);$('sl').value=(sl/100).toFixed(2);$('tp').value=(tp/100).toFixed(2)
 $('qty').value=V.size(ac,e,sl,bps,sym)/V.scale(sym)
 setSide(selling)
}
function order(){
 const limit=$('kind').value==='limit',cents=id=>Math.round(Number($(id).value)*100)
 return {s:sym,limit,e:limit?cents('limit'):price(sym),sl:cents('sl'),tp:cents('tp'),qty:V.units(sym,+$('qty').value)}
}
function updateTicket(){
 if(asset())return goldTicket()
 const o=order(),p=price(sym),pos=ac.positions[sym],r=o.e-o.sl
 let error=!ready(sym)||!p?'พักคำสั่งจนกว่าจะได้ราคาล่าสุด':selling?(pos?'':'ยังไม่มี '+sym+' ในพอร์ต'):V.validate(ac,o,p,bps)
 if(!selling&&['sl','tp',...(o.limit?['limit']:[])].some(id=>$(id).validity.stepMismatch))error='ราคาต้องไม่เกิน 2 ตำแหน่งทศนิยม'
 $('costs').innerHTML=[['มูลค่าคำสั่ง',money(V.cost(sym,o.e,o.qty)),''],['ความเสี่ยงที่ SL',r>0&&o.qty>0?money(-V.profit(o,o.sl)):'—','red'],['กำไรที่ TP',o.tp>o.e&&o.qty>0?money(V.profit(o,o.tp)):'—','green'],['Risk / Reward',r>0&&o.tp>o.e?'1 : '+((o.tp-o.e)/r).toFixed(2):'—','']].map(([k,v,c])=>'<div class="split"><span>'+k+'</span><b class="'+c+'">'+v+'</b></div>').join('')
 $('sellform').innerHTML=pos?stat('ขายทั้งหมด',qtyLabel(pos)+(sym===GOLD?'':' หุ้น'))+stat('ราคาเฉลี่ย',money(pos.e))+stat('ราคาล่าสุด',money(p))+stat('กำไร / ขาดทุน',signed(V.profit(pos,p)),color(p-pos.e)):''
 if(!selling&&Safety.general())error=Safety.message[Safety.general()]
 $('error').textContent=error;$('send').disabled=!!error;$('send').textContent=(selling?'ขาย ':'ซื้อ ')+sym+' · จำลอง'
}
for(const id of ['qty','tp','sl','limit'])$(id).oninput=()=>{followPlan=false;updateTicket()}
$('kind').onchange=fill;$('use').onclick=()=>{if(asset()){showSide(currentPlan?.dir||direction);fillGold(true);return toast('ปรับตามแผนทองแล้ว')}fill();toast('ใช้ระยะ SL/TP ตามแผนกับราคาเข้าในฟอร์มแล้ว')}
for(const id of ['plus','minus'])$(id).onclick=()=>{followPlan=false;$('qty').value=Math.max(1,Math.round(+$('qty').value*V.scale(sym))+(id==='plus'?1:-1))/V.scale(sym);updateTicket()}
$('send').onclick=()=>{
 if(asset())return sendGold()
 if(!ready(sym)||(!selling&&Safety.general()))return updateTicket()
 if(selling){V.close(ac,sym,price(sym),now());tab='log';toast('ขายจำลองแล้ว')}
 else{const o=order(),err=V.submit(ac,o,price(sym),now(),bps);if(err)return toast(err);tab=o.limit?'pending':'positions';toast(o.limit?'บันทึกคำสั่ง Limit แล้ว':'ซื้อจำลอง '+qtyLabel(o)+(sym===GOLD?'':' หุ้น')+' แล้ว')}
 persist();selling=false;render(true)
}
function ledger(){
 const positions=Object.values(ac.positions),pend=Object.values(ac.pending),equity=ac.cash+V.sum(positions.map(o=>o.cf?X.floating(o,price(o.s)):V.cost(o.s,price(o.s)||o.e,o.qty)))
 $('cash').textContent=money(V.free(ac));$('equity').textContent=money(equity);$('pnl').textContent=signed(equity-2500000);$('pnl').className=color(equity-2500000)
 $('np').textContent=positions.length;$('nl').textContent=pend.length
 all('[data-tab]').forEach(el=>el.classList.toggle('active',el.dataset.tab===tab))
 const hist=tab==='log',pending=tab==='pending',items=hist?ac.log:pending?pend:positions
 const cells=hist?['สินทรัพย์','เวลา ICT','คำสั่ง','จำนวน','ราคา','ที่มา','P/L']:['สินทรัพย์','จำนวน',pending?'Limit':'ต้นทุน','ราคาล่าสุด','SL','TP','P/L','']
 const rows=items.map(o=>{
  const p=o.cf&&price(o.s)?X.exit(o,price(o.s)):price(o.s),pnl=hist?o.pnl:pending||!p?null:o.cf?X.pnl(o,p):V.profit(o,p),profit=pnl==null?'—':'<span class="'+color(pnl)+'">'+signed(pnl)+'</span>'
  const symbol=o.s+(o.cf?(o.dir===1?' Long':' Short'):'')
  const fields=hist?[symbol,stamp(o.t),o.type,qtyLabel(o),money(o.p),o.auto?'AI':'Manual',profit]:[symbol,qtyLabel(o),money(o.e),p?money(p):'—',money(o.sl),money(o.tp),profit,'<button data-act="'+o.s+'">'+(pending?'ยกเลิก':'ปิดสถานะ')+'</button>']
  return '<tr>'+fields.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
 }).join('')
 const html='<table><thead><tr>'+cells.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>'+(items.length?'':'<div class="no">'+(hist?'ยังไม่มีประวัติคำสั่ง':pending?'ไม่มีคำสั่งรอจับคู่':'ยังไม่มีสถานะเปิด')+'</div>')
 if($('table').innerHTML!==html)$('table').innerHTML=html
}
$('table').onclick=e=>{
 const s=e.target.dataset.act;if(!s)return
 if(tab==='pending'){V.cancel(ac,s,now());persist();render()}
 else{choose(s);if(!asset())setSide(true);$('send').scrollIntoView({block:'center',behavior:'smooth'})}
}
$('tabs').onclick=e=>{const el=e.target.closest('[data-tab]');if(el){tab=el.dataset.tab;ledger()}}
$('home').onclick=()=>window.scrollTo({top:0,behavior:'smooth'})
$('history').onclick=()=>{tab='log';ledger();document.querySelector('.ledger').scrollIntoView({behavior:'smooth'})}
$('export').onclick=()=>{
 const a=document.createElement('a'),csv=['time,symbol,action,direction,lots,leverage,spread,qty,unit,price,sl,tp,pnl,source,feed',...ac.log.map(o=>[new Date(o.t).toISOString(),o.s,o.type,o.dir===-1?'SHORT':'LONG',o.cf?X.lots(o):'',o.leverage||'',o.cf?o.spread/100:'',o.qty/V.scale(o.s),o.s===GOLD?'troy_oz':'share',o.p/100,o.sl/100,o.tp/100,o.pnl==null?'':o.pnl/100,o.auto?'AI':'Manual',real?(goldMode?'MT5 Demo':'IEX'):'SIM'].join(','))].join('\r\n')
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='Vector-paper.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
all('[data-m]').forEach(el=>el.onclick=()=>{tf=+el.dataset.m;all('[data-m]').forEach(x=>x.classList.toggle('selected',x===el));visible=76;render(true)})
function manage(){
 modal('จัดการ Watchlist','<input id="search" placeholder="ค้นหาทองคำหรือหุ้นสหรัฐ" autocomplete="off" maxlength="25"><div id="matches"></div><p class="mini">กด + เพื่อเพิ่มสินทรัพย์ หรือกด × เพื่อลบออกจากรายการ</p>')
 function show(){
  const raw=$('search').value.trim().toUpperCase(),term=['ทอง','ทองคำ','XAU','XAU/USD','GOLD SPOT'].includes(raw)?GOLD:raw,list=[...new Set([...symbols,...Object.keys(D.universe)])].filter(s=>s.includes(term)||D.universe[s]?.[0].toUpperCase().includes(term))
  if(/^[A-Z][A-Z0-9.]{0,7}$/.test(term)&&!list.includes(term))list.unshift(term)
  $('matches').innerHTML=list.map(s=>'<button data-pick="'+s+'" class="pick">'+logo(s)+'<span>'+s+'<em>'+(D.universe[s]?.[0]||'US Stock')+'</em></span><span class="muted">'+icon(symbols.includes(s)?'x':'plus')+'</span></button>').join('')||'<p>ใช้ตัวอักษร A–Z และจุด</p>'
 }
 $('matches').onclick=e=>{
  const s=e.target.closest('[data-pick]')?.dataset.pick;if(!s)return
  if(symbols.includes(s)){
   if(s===GOLD&&goldMode){$('modal').close();return toast('เปลี่ยนฟีดก่อนนำทองออกจากรายการ')}
   if(symbols.length===1||ac.positions[s]||ac.pending[s]||bot?.s===s){$('search').placeholder='เก็บหุ้นที่ใช้งานอยู่หรือหุ้นสุดท้ายไว้';$('search').value='';return}
   symbols=symbols.filter(x=>x!==s);if(s===sym)choose(symbols[0]);if(real)unsubscribe(s)
  }else{
   if(s!==GOLD&&symbols.filter(x=>x!==GOLD).length>=20){$('modal').close();return toast('ติดตามได้สูงสุด 20 หุ้นและทองคำ')}
   symbols.push(s);if(!real)initDemo(s);else subscribe(s)
   choose(s);$('modal').close()
  }
  persist();render();show()
 }
 $('search').oninput=show;show();$('search').focus()
}
$('add').onclick=manage
$('settings').onclick=$('risk').onclick=()=>{
 const limits=ac.autoLimits||LossGuard.defaults
 modal('ตั้งค่าความเสี่ยง','<label>ความเสี่ยงต่อคำสั่ง (% ของเงินสดที่ใช้ได้)</label><input type="number" id="bps" min=".01" max="2" step=".01" value="'+bps/100+'"><label>เป้ากำไรต่อความเสี่ยง 1 ส่วน</label><input id="rr" type="number" min=".5" max="5" step=".1" value="'+rr+'"><label>พัก Auto เมื่อขาดทุนสุทธิรายวัน ($)</label><input id="autoDaily" type="number" min=".01" max="1000000" step=".01" value="'+limits.loss/100+'"><label>หรือแพ้ติดกันในวันเดียวกัน (ครั้ง)</label><input id="autoStreak" type="number" min="1" max="20" step="1" value="'+limits.streak+'"><p>นับเฉพาะสถานะจำลองที่ Auto เปิดและปิดแล้ว รวมทุกสัญลักษณ์ในพอร์ตนี้ หากถึงเกณฑ์จะหยุดเปิดใหม่จนเปลี่ยนวันตามเวลาไทย จากนั้นต้องเปิด Auto อีกครั้งเอง SL/TP เดิมยังทำงานเมื่อหน้านี้เปิดและมีราคา</p><p>หุ้นใช้หน่วยเต็ม ทองใช้ขั้นละ 0.01 Lot ใช้เงินสดเป็นหลักประกัน ไม่รวมมูลค่าหุ้น เตือนเมื่อ Margin Level ≤ 100% และปิดอัตโนมัติเมื่อ ≤ 50% คำสั่งเดิมจะคง SL และ TP ที่ตั้งไว้ ราคาที่กระโดดข้าม SL อาจทำให้เสียมากกว่างบ</p><div class="error" id="warn"></div><button class="primary" id="apply">บันทึก</button>')
 $('apply').onclick=()=>{
  const a=+$('bps').value,b=+$('rr').value
  if(a<.01||a>2||b<.5||b>5||!$('bps').checkValidity()||!$('rr').checkValidity())return $('warn').textContent='ความเสี่ยง 0.01–2% และเป้ากำไร 0.5–5 เท่า'
  const loss=Math.round(Number($('autoDaily').value)*100),streak=Number($('autoStreak').value)
  if(!Number.isSafeInteger(loss)||loss<1||loss>100000000||!Number.isInteger(streak)||streak<1||streak>20||!$('autoDaily').checkValidity())return $('warn').textContent='ระบุยอดขาดทุน $0.01–1,000,000 และแพ้ติดกัน 1–20 ครั้ง'
  ac.autoLimits={loss,streak}
  bps=Math.round(a*100);rr=b;bot=null;checkAutoPause();persist();render(true);$('modal').close()
 }
}
$('details').onclick=()=>{
 const q=currentPlan
 let html='<p>'+sym+' · '+tf+' นาที · '+marketName()+'</p>'
 if(q)html+=stat('แท่งปิดล่าสุด เริ่มเวลา',stamp(q.asOf)+' ICT')+stat('ผลประเมิน',ready(sym)?action(q):'รอราคา')+stat('รูปแบบกราฟ',q.pat.name||'ยังไม่ยืนยัน')+stat('EMA 9 / EMA 21',num(q.f)+' / '+num(q.s))+stat('ATR 14 / RSI 14',num(q.atr)+' / '+q.rsi.toFixed(1))+stat('ราคาเปลี่ยนเทียบปกติ',q.z.toFixed(2)+' σ')+stat('ปริมาณเทียบ 20 แท่ง',sym===GOLD?'ไม่มีข้อมูลปริมาณ':q.vol.toFixed(2)+' เท่า')+stat('ราคาขึ้นใน 6 แท่งถัดไป',q.up+' จาก '+q.count+' ตัวอย่าง')+stat('ผลตอบแทนเฉลี่ยของตัวอย่าง',pct(q.edge))+'<p>k-NN เทียบแนวโน้ม โมเมนตัม RSI และปริมาณกับอดีต ซื้อเมื่อราคาสูงกว่า EMA 21, EMA 9 อยู่เหนือ EMA 21, RSI ต่ำกว่า 78, ตัวอย่างบวกอย่างน้อย 17/31 และค่าเฉลี่ยเกิน 0.02% โดยไม่มีรูปแบบขาลงหรือเหตุการณ์เสี่ยง</p><p>SL ใช้ระยะที่มากกว่าระหว่าง 1.6 ATR กับระยะถึงจุดต่ำสุด 6 แท่งบวก 0.15 ATR ส่วน TP ใช้ '+rr+' เท่าของระยะ SL สัดส่วนตัวอย่างไม่ใช่โอกาสชนะที่รับประกัน</p>'
 html+='<h3>เหตุการณ์และข่าว</h3><p>พักซื้ออัตโนมัติเมื่อ |Z| ≥ 3 หรือปริมาณ ≥ 3.5 เท่า และเมื่อพบคำสำคัญในพาดหัวข่าวช่วง 30 นาที เช่น earnings, merger, offering หรือ halt ใช้คำค้นภาษาอังกฤษ ไม่มีการตีความเจตนาของข่าว</p><div id="headlines"></div>'
 if(sym===GOLD)html=html.split('<h3>เหตุการณ์และข่าว</h3>')[0].replace('RSI และปริมาณ','และ RSI')+'<h3>ความผันผวนของทองคำ</h3><p>ระบบพักซื้อเมื่อ |Z| ≥ 3 โดยใช้ราคา ทองเปิด Short เมื่อ EMA 9 และราคาต่ำกว่า EMA 21, RSI มากกว่า 22, ตัวอย่างลงอย่างน้อย 17/31 และค่าเฉลี่ยต่ำกว่า −0.02% โดยไม่มีรูปแบบขาขึ้น SL ฝั่ง Short ใช้จุดสูงสุดแทนจุดต่ำสุด ระบบพักรอบประกาศ CPI, NFP และ FOMC และกรองสัญญาณที่สวนผลข่าวภายใน 3 ชั่วโมง ดูแผงข่าวเพื่อระบุค่าจริงและค่าคาดการณ์</p><div id="headlines"></div>'
 modal('การวิเคราะห์ของ AI',html)
 if(sym===GOLD)return
 $('headlines').textContent=!real?'โหมดจำลองวัดเฉพาะเหตุการณ์จากราคาและปริมาณ':!news[sym]?'ยังไม่ได้รับข้อมูลข่าว':news[sym].length?'':'ไม่พบข่าวในช่วงที่เรียกดู'
 for(const n of real?news[sym]||[]:[]){let p=document.createElement('p');p.textContent=stamp(n.t)+' · '+n.source+' · '+n.headline;$('headlines').append(p)}
}
$('test').onclick=()=>{
 const selected=sym,minutes=tf
 modal('ทดสอบย้อนหลัง','<p id="dataset"></p><label>นำเข้า CSV ของสินทรัพย์เดียว (ถ้ามี)</label><input id="csv" type="file" accept=".csv"><p class="mini">time,open,high,low,close,volume<br>เวลา ISO 8601 เรียงจากเก่าไปใหม่ 100–3,000 แท่ง</p><button id="run" class="primary">เริ่มทดสอบ</button><div id="result"></div><p class="mini">เริ่มที่ $25,000 ใช้แท่งปิดแล้วเข้าที่ราคาเปิดถัดไป หุ้นหักต้นทุนข้างละ $0.01 ทองใช้ Spread คงที่ ณ ตอนเริ่มทดสอบ ถ้าแตะทั้ง SL และ TP ให้นับ SL ก่อน ปิดสถานะที่เหลือเมื่อจบชุดข้อมูล ทองพักตามเวลาข่าวในปฏิทินที่มี ไม่ใช้ผลข่าวย้อนหลัง</p>')
 const a=currentBars.slice(0,-1).slice(-1500),demo=!real,testSpec=configOnly()
 $('dataset').textContent=selected+' · '+minutes+'m · '+a.length+' แท่ง · '+(demo?'ข้อมูลจำลอง':marketName())+' · เสี่ยง '+bps/100+'% · 1 : '+rr
 $('run').onclick=async()=>{
  const file=$('csv').files[0],result=$('result')
  try{
   if(file?.size>1500000)throw Error('ไฟล์ใหญ่เกิน 1.5 MB')
   const b=file?V.parseCSV(await file.text()):a
   if(b.length<100)throw Error('มีข้อมูลไม่ถึง 100 แท่ง')
   const r=selected===GOLD?X.backtest(b.map(x=>({...x,v:0})),bps,rr,testSpec,liveEvents.map(e=>({...e,known:Infinity}))):V.backtest(b,bps,rr,selected),n=r.trades.length
   result.innerHTML='<h3>'+(file?'CSV ที่นำเข้า':demo?'ผลจากข้อมูลจำลอง':'ผลจาก '+marketName())+' · '+b.length+' แท่ง</h3>'+stat('กำไรสุทธิ',signed(r.net),color(r.net))+stat('จำนวนการซื้อขาย',n)+(selected===GOLD?stat('Long / Short',r.trades.filter(o=>o.dir===1).length+' / '+r.trades.filter(o=>o.dir===-1).length)+stat('แท่งพักช่วงข่าว',r.skipped)+stat('Spread / Leverage',money(testSpec.spread)+' / 1:'+testSpec.leverage):'')+stat('สัดส่วนที่กำไร',n?(100*r.wins/n).toFixed(1)+'%':'—')+stat('ขาดทุนสูงสุดจากจุดสูงสุด',(100*r.dd).toFixed(2)+'%')+'<p>ผลในอดีตไม่ยืนยันผลในอนาคต</p>'
  }catch(e){result.textContent=e.message}
 }
}
function checkAutoPause(){
 const guard=LossGuard.account(ac,now())
 if(bot&&guard.reason){
  bot=null
  toast('ถึงเกณฑ์ขาดทุน พัก Auto Trade วันนี้ · คง SL/TP เดิม')
 }
 return guard
}
function runBot(s){
 if(!bot||bot.s!==s||!ready(s)||checkAutoPause().reason||Safety.reason(s===GOLD,goldMode,s===GOLD?configOnly().spread:0))return
 const [,q]=analyze(s,bot.m)
 if(!q||q.asOf===bot.checked)return
 bot.checked=q.asOf
 if(!Safety.claim(ac,s,bot.m,q.asOf))return
 save(real?(goldMode?'mt5paper':'paper'):'sim',ac)
 if(Safety.general())return
 const before=ac.log[0],p=price(s)
 if(s===GOLD){
  if(!real||Date.now()-q.asOf<=bot.m*60000+90000)X.decide(ac,q,p,configOnly(),bps,rr,now())
  if(before!==ac.log[0]){toast('AI · '+ac.log[0].type+' '+s);persist()}
  return
 }
 if(q.side==='EXIT'&&ac.positions[s]?.auto)V.close(ac,s,p,now(),'EXIT')
 if(q.side==='BUY'&&!ac.positions[s]&&!ac.pending[s]&&Math.abs(p-q.entry)<=q.atr&&(!real||Date.now()-q.asOf<=bot.m*60000+90000)){
  const sl=p-(q.entry-q.sl),tp=p+(q.tp-q.entry),qty=V.size(ac,p,sl,bps,s)
  if(qty)V.submit(ac,{s,e:p,sl,tp,qty,auto:true},p,now(),bps)
 }
 if(before!==ac.log[0]){toast('AI · '+ac.log[0].type+' '+s);persist()}
}
$('auto').onclick=()=>{
 if(bot){bot=null;render();return toast('หยุด Auto Trade แล้ว • คง SL/TP เดิม')}
 const block=Safety.reason(sym===GOLD,goldMode,sym===GOLD?configOnly().spread:0)
 if(block)return toast(Safety.message[block])
 if(checkAutoPause().reason)return toast('พัก Auto Trade จนถึงวันถัดไปตามเวลาไทย')
 if(!currentPlan||!ready(sym))return toast('รอข้อมูลสดและแท่งปิดอย่างน้อย 90 แท่ง')
 modal('เปิด Auto Trade จำลอง',stat('สินทรัพย์และกรอบเวลา',sym+' · '+tf+' นาที')+stat('งบเสี่ยงต่อออเดอร์',bps/100+'%')+stat('แผนล่าสุด',action(currentPlan))+'<p>สำหรับทอง คุณสามารถใช้แผงทดสอบสดด้านล่างเพื่อบันทึกสัญญาณโดยไม่เปลี่ยนพอร์ตหลักได้</p><p>AI อาจเปิด Long หรือ Short ทองทันที หรือซื้อหุ้นและประเมินอีกครั้งเมื่อแท่งปิด ระบบขายตามสัญญาณเฉพาะสถานะที่ AI เปิด ทำงานตอนเปิดหน้านี้และได้รับข้อมูลเท่านั้น การปิดหน้านี้จะหยุดการเฝ้า SL/TP ด้วย</p><button id="enable" class="primary">เปิดใช้งานจำลอง</button>')
 $('enable').onclick=()=>{if(Safety.general()||checkAutoPause().reason||!ready(sym))return $('modal').close();bot={s:sym,m:tf};runBot(sym);render();$('modal').close()}
}
function processTick(s,p,t,v,previousBar){
 if(!data[s]?.length||t<(seenTick[s]||0)||!Number.isSafeInteger(p)||p<1)return
 seenTick[s]=t
 const old=previousBar??data[s].at(-1).t,before=ac.log[0]
 D.update(data[s],p,t,v)
 if(!Safety.owner())return
 if(ready(s)){
  if(Safety.general()&&ac.pending[s])V.cancel(ac,s,t)
  if(s===GOLD)X.tick(ac,p,t,!!macroAt(now()).lock||!!Safety.reason(true,goldMode,configOnly().spread))
  else V.tick(ac,s,p,t)
 }
 if(ac.log[0]!==before){checkAutoPause();persist();toast(s+' · '+ac.log[0].type+' '+money(ac.log[0].p))}
 if(ac.log[0]===before&&data[s].at(-1).t!==old)runBot(s)
}
let cycle=0
setInterval(()=>{
 if(real){render();return}
 simTime+=5000
 for(const s of symbols){const p=price(s),v=s===GOLD?0:Math.round(Math.random()*1200+50)
 processTick(s,Math.max(1,p+Math.round(p*(Math.random()-.5)*.00069)),simTime,v)}
 if(++cycle%10===0)persist()
 render()
},2000)
window.addEventListener('pagehide',persist)
