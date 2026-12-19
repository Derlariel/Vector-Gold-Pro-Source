/* Gold ticket, margin and event controls */
let spec=read('contract',X.defaults),direction=1
if(!X.config(spec))spec={...X.defaults}
let overrides=read('events',[]),fetched=read('calendar-feed',[]),liveEvents=Macro.merge(Macro.merge(Macro.schedule,fetched),overrides)
const asset=()=>sym===GOLD
const goldSettings=()=>ac.positions[GOLD]||ac.pending[GOLD]||spec
const configOnly=()=>{const {contract,leverage,spread}=goldSettings();return {contract,leverage,spread:goldMode&&lastQuote?lastQuote.ask-lastQuote.bid:spread,...(goldMode&&lastQuote?.spec?{broker:{...lastQuote.spec,contract:lastQuote.contract}}:{})}}
const macroAt=t=>Macro.context(liveEvents,t)
function displayMoney(x){return Number.isFinite(x)?money(x):'—'}
function parseGold(){
 const limit=$('kind').value==='limit',c=configOnly(),dir=direction,mid=price(GOLD)
 const cents=id=>Math.round(100*Number($(id).value))
 return {s:GOLD,cf:true,...c,dir,limit,e:limit?cents('limit'):X.entry({...c,dir},mid),sl:cents('sl'),tp:cents('tp'),qty:V.units(GOLD,+$('qty').value)*c.contract}
}
function showSide(d){
 direction=d;selling=false
 $('buy').classList.toggle('on',d===1);$('sell').classList.toggle('on',d===-1)
 $('send').classList.toggle('sale',d===-1)
}
function fillGold(useLimit=false){
 followPlan=true;showSide(direction)
 const mid=price(GOLD),limit=$('kind').value==='limit'
 const o=X.draft(ac,currentPlan,mid,configOnly(),bps,rr,direction,limit,useLimit&&limit&&+$('limit').value>0?Math.round(100*+$('limit').value):null)
 $('limitgroup').hidden=!limit
 for(const [key,v] of [['limit',o.e],['sl',o.sl],['tp',o.tp]])$(key).value=mid?(v/100).toFixed(2):''
 $('qty').value=mid?X.lots(o).toFixed(2):''
 goldTicket()
}
const pair=(key,value,cls='')=>'<div class="split"><span>'+key+'</span><b class="'+cls+'">'+value+'</b></div>'
function goldTicket(){
 const mid=price(GOLD),o=parseGold(),quote=X.quote(mid,o.spread),p=ac.positions[GOLD],wait=ac.pending[GOLD],ctx=macroAt(now())
 const active=p||wait,ok=ready(GOLD)&&mid>0
 $('qtyLabel').textContent='Lot · '+o.contract+' oz / lot'
 $('buy').innerHTML='Buy · Long <b>'+(mid?num(quote.ask):'—')+'</b>'
 $('sell').innerHTML='Sell · Short <b>'+(mid?num(quote.bid):'—')+'</b>'
 $('buyform').hidden=!!active;$('sellform').hidden=!active
 $('leverage').value=o.leverage;$('contract').value=o.contract
 if(document.activeElement!==$('spread'))$('spread').value=(o.spread/100).toFixed(2)
 for(const k of ['leverage','contract','spread'])$(k).disabled=!!active||(goldMode&&k==='spread')
 $('buy').disabled=$('sell').disabled=!!active
 if(active)showSide(active.dir)
 let err=!ok?'รอราคาทองล่าสุด':X.check(ac,o,mid,bps,!!ctx.lock)
 if(['sl','tp',...(o.limit?['limit']:[])].some(id=>$(id).validity.stepMismatch))err='กรอกราคาไม่เกินสองตำแหน่ง'
 if(active){
  const x=X.exit(active,mid),profit=X.pnl(active,x)
  $('sellform').innerHTML='<h3>'+(wait?'Limit รอจับคู่':'สถานะเปิด')+' · '+(active.dir>0?'Long':'Short')+'</h3>'+stat('ขนาด',qtyLabel(active))+stat('ราคาเข้า',money(active.e))+stat('SL / TP',num(active.sl)+' / '+num(active.tp))+stat('Margin',money(X.margin(active)))+(p?stat(p.dir>0?'ปิดที่ Bid':'ปิดที่ Ask',mid?money(x):'—')+stat('P/L',mid?signed(profit):'—',color(profit)):'')
  $('send').textContent=wait?'ยกเลิก Limit':'ปิด '+(p.dir>0?'Long':'Short')+' · จำลอง'
  $('send').disabled=!!p&&!ok;$('error').textContent=p&&!ok?'รอราคาสดเพื่อปิดสถานะ':''
  return
 }
 const risk=-X.pnl(o,o.sl),reward=X.pnl(o,o.tp)
 $('ozInfo').textContent=(o.qty/100).toFixed(2)+' oz · Spread รวม '+money(Math.abs(X.pnl(o,o.e-o.dir*o.spread)))
 if(!o.qty&&mid&&followPlan&&!ctx.lock&&ok)err='งบเสี่ยงหรือ Margin ไม่พอสำหรับ 0.01 Lot'
 $('costs').innerHTML=pair('มูลค่าสัญญา',displayMoney(X.notional(o)))+pair('Margin ที่ใช้',displayMoney(X.margin(o)))+pair('เสี่ยงที่ SL',risk>0?money(risk):'—','red')+pair('กำไรที่ TP',reward>0?money(reward):'—','green')+pair('Risk / Reward',risk>0&&reward>0?'1 : '+(reward/risk).toFixed(2):'—')
 const blocked=Safety.reason(true,goldMode,o.spread)
 if(blocked)err=Safety.message[blocked]
 $('error').textContent=err;$('send').disabled=!!err
 $('send').textContent=(o.dir===1?'เปิด Long':'เปิด Short')+(o.limit?' Limit':'')+' · จำลอง'
}
function sendGold(){
 const mid=price(GOLD),t=now()
 if(ac.pending[GOLD]){V.cancel(ac,GOLD,t);tab='log'}
 else if(!ready(GOLD)||!mid)return goldTicket()
 else if(ac.positions[GOLD]){X.close(ac,mid,t);tab='log'}
 else{
  goldTicket();if($('send').disabled)return
  const o=parseGold(),err=X.submit(ac,o,mid,t,bps,!!macroAt(t).lock)
  if(err)return toast(err)
  tab=o.limit?'pending':'positions'
 }
 persist();render(true);toast('XAU/USD · '+ac.log[0].type+' · จำลอง')
}
function setupSpec(){
 const next={leverage:+$('leverage').value,contract:+$('contract').value,spread:Math.round(100*+$('spread').value)}
 if(!X.config(next)||$('spread').value===''||$('spread').validity.stepMismatch){toast('ระบุ Spread $0–50 ต่อ oz ทีละ $0.01');$('spread').value=(spec.spread/100).toFixed(2);return}
 if(ac.pending[GOLD]||ac.positions[GOLD])return
 if(goldMode)next.spread=spec.spread;spec=next;save('contract',spec);if(bot?.s===GOLD)bot=null
 render(true)
}
for(const k of ['leverage','contract','spread'])$(k).onchange=setupSpec
function marginPanel(){
 const m=X.state(ac,price(GOLD))
 $('marginPanel').hidden=!asset()&&!ac.positions[GOLD]&&!ac.pending[GOLD]
 const stale=ac.positions[GOLD]&&!ready(GOLD)
 $('marginPanel').innerHTML=[['หลักประกันสุทธิ',stale?'รอราคา':money(m.equity)],['Used / Reserved',money(m.used+m.held)],['Free Margin',stale?'—':money(m.free)],['Margin Level',stale||m.level===null?'—':(m.level<=100?'เตือน · ':'')+m.level.toFixed(1)+'%']].map(([a,b])=>'<div><span>'+a+'</span><b>'+b+'</b></div>').join('')
 $('marginPanel').classList.toggle('danger',m.level!==null&&m.level<=100)
}
function expiry(t){return t>Date.parse('2027-12-31T23:59:59Z')}
function calendarPanel(){
 const t=now(),ctx=macroAt(t)
 $('calendar').hidden=!asset()
 if(!asset())return
 $('eventState').textContent=ctx.lock?'พักเปิด '+ctx.lock.type:ctx.result?ctx.last.type+' · '+ctx.result.text:expiry(t)?'อัปเดตปฏิทิน':'เวลาไทย · ICT'
 $('eventRows').innerHTML=Macro.types.map(type=>{
  const event=liveEvents.find(e=>e.type===type&&e.t>t-180*60000)
  const info=event?(event.t>t?'อีก '+Math.ceil((event.t-t)/60000/(event.t-t>86400000?1440:1))+(event.t-t>86400000?' วัน':' นาที'):Macro.assess(event).text):'เพิ่มกำหนดการ'
  return '<button data-event="'+type+'"><b>'+type+'</b><span>'+(event?eventTime(event.t):'—')+'</span><em>'+info+'</em></button>'
 }).join('')
}
function eventTime(t){return new Date(t).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'})}
function localInput(t){return new Date(t+7*3600000).toISOString().slice(0,16)}
function review(type='CPI',selected){
 const t=now(),events=liveEvents.filter(e=>e.type===type)
 const e=events.find(x=>x.t===selected)||events.find(x=>x.t>=t-10800000)||events.at(-1)
 const titles={CPI:'เงินเฟ้อทั่วไปและพื้นฐาน',NFP:'ตลาดแรงงานสหรัฐฯ',FOMC:'ดอกเบี้ยและท่าทีของ Fed'}
 const help={CPI:'ตัวเลขสูงกว่าคาดอาจเพิ่มความคาดหวังดอกเบี้ยสูงและกดดันทอง ให้น้ำหนัก Core CPI มากกว่า CPI ทั่วไป',NFP:'งานและค่าจ้างที่สูงกว่าคาดอาจกดดันทอง ส่วนอัตราว่างงานที่สูงกว่าคาดให้ทิศตรงข้าม ใช้หน่วยพันตำแหน่ง เช่น 150 คือ 150,000',FOMC:'เปรียบเทียบขอบบนของกรอบดอกเบี้ยเป็น % ท่าทีเข้มงวดกว่าคาดอาจกดดันทอง ระบุท่าทีเองหลังอ่านแถลงการณ์และฟังช่วงแถลงข่าว'}
 const links={CPI:'https://www.bls.gov/schedule/news_release/cpi.htm',NFP:'https://www.bls.gov/schedule/news_release/empsit.htm',FOMC:'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'}
 let html='<div class="econTabs">'+Macro.types.map(k=>'<button data-econ="'+k+'" class="'+(type===k?'chosen':'')+'">'+k+'</button>').join('')+'</div><h3>'+titles[type]+'</h3><label>รอบประกาศ · เวลาไทย</label><select id="release">'+events.map(x=>'<option value="'+x.t+'" '+(x.t===e.t?'selected':'')+'>'+eventTime(x.t)+' · '+({BLS:'BLS',Fed:'Fed',calendar:'ปฏิทิน',manual:'กรอกเอง'}[x.source]||'')+'</option>').join('')+'</select><label>เวลาประกาศ หรือแก้เพื่อเพิ่มรอบ</label><input type="datetime-local" id="when" value="'+localInput(e.t)+'">'
 html+=Macro.labels[type].map((label,i)=>'<label>'+label+'</label><div class="dual"><input type="number" step="any" id="estimate'+i+'" placeholder="คาดการณ์" value="'+(e.values?.[i]?.[0]??'')+'"><input type="number" step="any" id="reported'+i+'" placeholder="ประกาศจริง" value="'+(e.values?.[i]?.[1]??'')+'"></div>').join('')
 if(type==='FOMC')html+='<label>ท่าทีเทียบคาด</label><select id="tone"><option value="0">ไม่ระบุ / ตามคาด</option><option value="1">เข้มงวดขึ้น · Hawkish</option><option value="-1">ผ่อนคลายขึ้น · Dovish</option></select>'
 html+='<div id="impact"></div><p>'+help[type]+'</p><div id="macroError" class="error"></div><button class="primary" id="commitNews">บันทึกรอบประกาศ</button><button id="undoNews">ลบค่าที่กรอกเองของรอบนี้</button><p class="mini">ลองใส่ตัวเลขเพื่อดูสถานการณ์ได้ทันที ระบบใช้เฉพาะค่าที่บันทึกแล้ว ห้ามบันทึกค่าจริงล่วงหน้า เมื่อตัวเลขขัดกันหรือยังไม่ครบคู่หลัก AI จะพักเปิด 3 ชั่วโมง ผลวิเคราะห์เป็นสมมติฐาน ไม่คาดการณ์ราคาแน่นอน</p><p class="mini">ช่วงพักเปิดทั้ง Manual และ AI ก่อนและหลังข่าว '+(type==='FOMC'?'30 / 90':'15 / 30')+' นาที ยกเลิก Limit ที่รอเมื่อได้รับราคาช่วงพัก คง SL/TP และปิดมือได้</p><p><a target="_blank" rel="noopener" href="'+links[type]+'">ปฏิทินทางการ</a> · ฉบับ 18 ธ.ค. 2026 ถึงสิ้นปี 2027</p><button id="syncNews">ดึงค่าจริงล่าสุดจาก BLS / Fed</button><div class="mini" id="syncStatus">ดึงเฉพาะค่าจริง กรอกค่าคาดการณ์เอง หากไม่มีข้อมูลจะไม่เดาตัวเลข</div>'
 const reaction=goldMode&&e.t<t?Macro.reaction(data[GOLD]||[],e.t,t):[]
 if(reaction.some(x=>x!==null)){
  html+='<h3>การเปลี่ยนแปลงของ XAU/USD</h3><p class="mini">เทียบราคาปิดก่อนประกาศกับราคาหลังประกาศจากฟีดทอง เหตุการณ์อื่นอาจส่งผลในช่วงเดียวกัน</p>'
  html+=reaction.map((r,i)=>stat('หลังประกาศ '+[5,15,60][i]+' นาที',r===null?'ไม่มีข้อมูล':pct(r),r===null?'muted':color(r))).join('')
 }
 modal('วิเคราะห์ข่าวสหรัฐฯ',html)
 if(type==='FOMC')$('tone').value=e.tone||0
 all('[data-econ]').forEach(b=>b.onclick=()=>review(b.dataset.econ))
 $('release').onchange=()=>review(type,+$('release').value)
 function collect(){
  const value=id=>$(id).value.trim()===''?null:Number($(id).value)
  return {type,t:Date.parse($('when').value+':00+07:00'),source:'manual',known:now(),tone:type==='FOMC'?+$('tone').value:0,values:Macro.labels[type].map((_,i)=>[value('estimate'+i),value('reported'+i)])}
 }
 const preview=()=>{
  const x=collect(),r=Macro.assess(x)
  $('impact').innerHTML=stat(x.t>now()?'จำลองผลกระทบ':'ผลตามกฎ',r.text,r.dir>0?'green':r.dir<0?'red':'muted')+r.deltas.map((d,i)=>d===null?'':stat('จริง − คาด · '+(i+1),(d>0?'+':'')+(type==='FOMC'?+(d*100).toFixed(2)+' bp':d+(type==='NFP'&&!i?' พัน':' จุด %')))).join('')
 }
 for(let i=0;i<Macro.labels[type].length;i++)for(const k of ['estimate','reported'])$(k+i).oninput=preview
 if(type==='FOMC')$('tone').onchange=preview
 $('when').onchange=preview;preview()
 function saveEvents(){save('events',overrides);liveEvents=Macro.merge(Macro.merge(Macro.schedule,fetched),overrides);$('modal').close();render();toast('อัปเดตปฏิทินแล้ว')}
 $('commitNews').onclick=()=>{
  const x=collect()
  if(!Number.isFinite(x.t)||x.values.flat().some(n=>n!==null&&(!Number.isFinite(n)||Math.abs(n)>100000)))return $('macroError').textContent='ตรวจสอบวันเวลาและตัวเลข'
  if(x.t>now()&&(x.values.some(p=>p[1]!==null)||x.tone))return $('macroError').textContent='ยังไม่ถึงเวลาประกาศ บันทึกได้เฉพาะค่าคาดการณ์'
  overrides=Macro.merge(overrides,[x]);saveEvents()
 }
 $('undoNews').hidden=e.source!=='manual'
 $('undoNews').onclick=()=>{overrides=overrides.filter(x=>x.type!==type||x.t!==e.t);saveEvents()}
 $('syncNews').onclick=async()=>{const msg=$('syncStatus');msg.textContent='กำลังตรวจข้อมูล';const rows=await syncMacro();const event=rows?.find?.(x=>x.type===type)
 if(!msg.isConnected)return
 if(!event){msg.textContent='ยังดึงค่ารอบนี้ไม่ได้ เปิดผ่าน Start-Vector.cmd หรือกรอกค่าจริงเอง';return}
 if(event.t!==e.t){msg.textContent='มีผลล่าสุดวันที่ '+eventTime(event.t)+' · เลือกรอบดังกล่าวในรายการเพื่อดูข้อมูล';return}
 for(let i=0;i<event.values.length;i++)if(event.values[i][1]!==null&&$('reported'+i).value==='')$('reported'+i).value=event.values[i][1]
 preview();msg.textContent='ดึงข้อมูล '+event.source+' สำเร็จ · '+eventTime(event.t)+' · รักษาค่าที่กรอกเองไว้'}
}
async function syncMacro(){
 if(!local)return false
 try{
  const res=await fetch('/macro',{cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!res.ok)return false
  const rows=(await res.json()).filter(e=>['BLS','Fed'].includes(e.source)&&Macro.types.includes(e.type)&&e.t<=Date.now()&&Array.isArray(e.values))
  if(!rows.length)return false
  fetched=Macro.merge(fetched,rows);save('calendar-feed',fetched)
  liveEvents=Macro.merge(Macro.merge(Macro.schedule,fetched),overrides)
  render();return rows
 }catch{return false}
}
$('eventRows').onclick=e=>{const k=e.target.closest('[data-event]')?.dataset.event;if(k)review(k)}
$('openNews').onclick=()=>review()
if(local)syncMacro()
setInterval(()=>{if(goldMode&&online&&liveEvents.some(e=>Math.abs(e.t-Date.now())<10800000))syncMacro()},120000)


render(true)
