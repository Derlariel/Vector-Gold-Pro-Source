// Local shadow portfolios. Only DecisionPanel can supply an executable paper signal.
;(()=>{
 const get=k=>document.getElementById('cap'+k)
 const cached=Safety.journals()?.small||read('small-capital-v1',null)
 const restore=cached?.version===1&&Capital.valid(cached.cfg)&&Array.isArray(cached.log)&&
  cached.accounts?.length===4&&cached.accounts.every((a,i)=>a.seed===Capital.seeds[i]&&Number.isSafeInteger(a.cash))
 let book=restore?cached:Capital.create(),quote=null,tracking=true,latest=null
 Safety.bind(window.DecisionPanel.state,()=>book)
 const persist=()=>Safety.checkpoint()
 if(Capital.tick(book,null))persist()
 const thb=n=>n==null?'—':(n<0?'−':'')+'฿'+(Math.abs(n)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
 const lots=n=>n?(n/100).toFixed(2):'—'
 const priceUSD=v=>v?money(v):'—'
 const reasons={RECOVERY:'ปิดประมาณการหลังขาดช่วง',RECOVERED:'รอแท่งใหม่',...Safety.message,PASS:'ผ่านงบ',RISK:'เสี่ยงเกินงบ',MARGIN:'มาร์จินรวม Spread ไม่พอ',BOTH:'เกินทั้งงบเสี่ยงและมาร์จิน',
  OPEN:'มีสถานะค้าง',EMPTY:'ยอดเงินหมด',DAILY:'พักตามวงเงินรายวัน',STREAK:'แพ้ติดกัน 3 ครั้ง',STOP:'ระยะ SL ใช้ไม่ได้',INVALID:'ข้อมูลไม่ถูกต้อง',
  SCORE:'คะแนนไม่ถึงเกณฑ์',SIDEWAYS:'กรอบใหญ่แกว่งตัว',VOTE:'โมเดลไม่ยืนยัน',NEWS:'พักตามข่าว',NEWS_DIR:'ทิศขัดกับข่าว',
  TREND:'แนวโน้มไม่ยืนยัน',CONTEXT:'รอกรอบใหญ่',SPREAD:'Spread สูงเกินไป',LATE:'เลยเวลาสัญญาณ',FEED:'หยุดติดตาม',TIME:'ครบ 6 แท่ง',STOP_OUT:'Stop out'}
 const events={WAIT:'รอ',ENTRY:'เปิด',EXIT:'ปิด',REJECT:'ปฏิเสธ',INTERRUPTED:'ไม่นับผล'}
 const label=r=>r.event==='WAIT'?'Live AI · '+(reasons[r.reason]||r.reason):(reasons[r.reason]||r.reason)
 function table(head,rows,check=false){
  return '<table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(row=>'<tr>'+row.map((v,i)=>'<td'+(check&&i===1?' class="'+(v==='ผ่านงบ'?'capOk':'capNo')+'"':'')+'>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 }
 const inputs=['Contract','Lev','FX','Risk']
 function fields(){
  const [contract,leverage,rate,pct]=inputs.map(k=>Number(get(k).value))
  const cfg={contract,leverage,fx:Math.round(rate*10000),bps:Math.round(pct*100)}
  return inputs.every(k=>get(k).checkValidity())&&Capital.valid(cfg)?cfg:null
 }
 function loadConfig(){
  const c=book.cfg
  inputs.forEach((k,i)=>get(k).value=[c.contract,c.leverage,c.fx/10000,c.bps/100][i])
 }
 function preview(){
  const c=fields(),dir=Number(get('Dir').value),gap=Math.round(Number(get('Gap').value)*100)
  const q=quote||{ask:365000,bid:364985,t:Date.now()}
  const changed=JSON.stringify(book.cfg)!==JSON.stringify(c)
  get('Apply').disabled=!c||!changed
  get('Config').textContent='ใช้งานอยู่ · '+book.cfg.contract+' oz/lot · 1:'+book.cfg.leverage+' · '+book.cfg.fx/10000+' บาท/USD · เสี่ยง '+book.cfg.bps/100+'%'+
   (!c?' · ตรวจค่าให้ครบ กำหนดความเสี่ยง 0.01–2%':changed?' · การเปลี่ยนแปลงยังไม่บันทึก':'')
  get('ATR').disabled=!latest
  if(!c||!gap||!get('Gap').checkValidity()||![-1,1].includes(dir)){
   get('Basis').textContent='ตรวจค่าที่กรอก';get('Table').innerHTML='';return
  }
  get('Basis').textContent=(quote?'MT5 Demo':'ราคาออฟไลน์สมมติ')+' · '+(dir===1?'Ask '+money(q.ask):'Bid '+money(q.bid))+
   ' · Spread '+money(q.ask-q.bid)+' · ขั้นต่ำ 0.01 lot = '+(c.contract/100).toFixed(2)+' oz'+(changed?' · ใช้ค่าที่กำลังแก้ไข':'')
  get('Table').innerHTML=table(['ทุนเริ่มต้น','ผลตรวจ','Lot ที่ผ่าน','งบเสี่ยง','เสี่ยงที่ SL','เสี่ยงขั้นต่ำ','มาร์จิน + Spread ขั้นต่ำ'],book.accounts.map(a=>{
   const p=Capital.plan(a,c,q,dir,gap)
   return [thb(a.seed*100),(['PASS','OPEN'].includes(p.reason)?'':'ปฏิเสธ · ')+reasons[p.reason],lots(p.steps),
    thb(p.budget),thb(p.risk),thb(p.minRisk),thb(p.minMargin+p.minSpread)]
  }),true)
 }
 function accounts(){
  const now=quote?.t||Date.now()
  get('Status').textContent=(!book.enabled?'พักเปิดใหม่':!tracking?'พักตาม Live AI':!quote?'รอเชื่อม MT5 Demo':Date.now()-now>15000?'รอราคาปัจจุบัน':'ติดตาม Live AI · '+stamp(now)+' ICT')+
   (quote?' · สัญญาในฟีด '+quote.contract+' oz/lot':'')+' · แยกจากพอร์ตหลัก'
  get('Toggle').textContent=book.enabled?'พักเปิดใหม่':'รับสัญญาณ'
  get('Reset').disabled=book.accounts.some(a=>a.pos)
  window.SafetyPanel?.scores(book.accounts)
  get('Accounts').innerHTML=book.accounts.map(a=>{
   const p=a.pos,last=book.log.find(r=>r.seed===a.seed),guard=Capital.daily(a,now)
   const floating=p&&!p.recovering&&quote?Capital.floating(p,quote):0
   const net=a.cash+floating-a.seed*100
   const state=p?.recovering?'รอกู้สถานะ':p?p.side+' '+lots(p.steps)+' lot':guard.guard.reason?'พักวันนี้':last?.event==='REJECT'?'ปฏิเสธ':last?.event==='EXIT'?label(last):'รอสัญญาณ'
   const desc=p?'เข้า '+money(p.entry)+' · SL '+money(p.sl)+' · TP '+money(p.tp):
    guard.guard.reason?reasons[guard.guard.reason]:last?.event==='EXIT'?'ปิดล่าสุด '+thb(last.pnl):last?.event==='REJECT'&&last.minRisk?label(last)+' · ขั้นต่ำเสี่ยง '+thb(last.minRisk):last?label(last):'ยังไม่ได้รับสัญญาณ'
   const budget=Capital.allowance(a,book.cfg,now)
   const pair=(name,value)=>'<div><span>'+name+'</span><b>'+value+'</b></div>'
   return '<article><div class="capHead"><b>ทุน ฿'+a.seed.toLocaleString('en-US')+'</b><span class="'+(p?'green':guard.guard.reason||last?.event==='REJECT'?'red':'')+'">'+esc(state)+'</span></div>'+
    '<strong>'+thb(a.cash+floating)+'</strong> <small class="'+(net<0?'red':net>0?'green':'')+'">สุทธิ '+(net>0?'+':'')+thb(net)+'</small>'+
    pair('ยอดปิด',thb(a.cash))+pair(p?'เสี่ยงที่ SL':'งบต่อไม้',thb(p?p.risk:budget))+
    pair(p?'มาร์จิน':'วงเงินวันนี้คงเหลือ',thb(p?p.margin:guard.left))+
    pair('ปิด / ปฏิเสธ',a.closed+' / '+a.denied)+'<p>'+esc(desc)+'</p></article>'
  }).join('')
 }
 function history(){
  get('CSV').disabled=!book.log.length
  get('Count').textContent='ประวัติพอร์ตทุนเล็ก · '+book.total+' รายการ · CSV เก็บล่าสุด '+book.log.length
  get('Log').innerHTML=!book.log.length?'<p>ยังไม่มีรายการ</p>':table(
   ['เวลา ICT','ทุน','ผล','ฝั่ง','เหตุผล','Lot','งบ','เสี่ยงที่ SL','ราคาเข้า','SL','TP','ราคาปิด','กำไร / ขาดทุน'],
   book.log.slice(0,32).map(r=>[stamp(r.t),thb(r.seed*100),events[r.event],r.side,label(r),lots(r.steps),thb(r.budget),
    thb(r.risk??r.minRisk),priceUSD(r.entry),priceUSD(r.sl),priceUSD(r.tp),priceUSD(r.exit),thb(r.pnl)]))
 }
 function update(){persist();accounts();history();preview()}
 function status(q,enabled){
  quote=q;tracking=enabled;latest=null
  if(!q&&Capital.tick(book,null))update()
  else{accounts();preview()}
 }
 function onQuote(q,enabled){
  tracking=enabled
  const changed=Date.now()-q.t>15000||quote?.bid!==q.bid||quote?.ask!==q.ask||quote?.contract!==q.contract||quote?.t!==q.t
  quote=q
  if(latest&&q.t>=latest.t+latest.m*60000){latest=null;get('ATR').disabled=true}
  if(Capital.tick(book,q))update()
  else if(changed){accounts();if(get('Preview').open)preview()}
 }
 function onSignal(row,q){
  if(!tracking)return
  latest=row
  if(Capital.accept(book,row,q))update()
  else preview()
 }
 for(const k of [...inputs,'Gap','Dir'])get(k).oninput=preview
 get('Preview').ontoggle=preview
 get('ATR').onclick=()=>{if(latest){get('Gap').value=(latest.gap/100).toFixed(2);preview()}}
 get('Apply').onclick=()=>{
  const c=fields()
  if(!c)return
  book.cfg=c;update();toast('บันทึกค่าพอร์ตทุนเล็กสำหรับไม้ถัดไปแล้ว')
 }
 get('Toggle').onclick=()=>{book.enabled=!book.enabled;update()}
 get('Reset').onclick=()=>{
  if(book.accounts.some(a=>a.pos))return
  modal('เริ่มรอบจำลองใหม่','<p>ตั้งยอดทั้งสี่พอร์ตกลับเป็นทุนเริ่มต้นและลบประวัติพอร์ตทุนเล็กในเบราว์เซอร์นี้ หากต้องการเก็บผล กรุณาส่งออก CSV ก่อนเริ่มใหม่</p><button class="primary" id="capConfirm">ยืนยันเริ่มรอบใหม่</button>')
  $('capConfirm').onclick=()=>{
   $('modal').close()
   if(book.accounts.some(a=>a.pos))return toast('รอให้ปิดสถานะก่อน')
   const next=Capital.create(book.cfg)
   next.last=book.last;next.enabled=book.enabled;book=next;update()
  }
 }
 get('CSV').onclick=()=>{
  if(!book.log.length)return
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([Capital.csv(book)],{type:'text/csv'}))
  a.href=url;a.download='Vector-Capital-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
 }
 window.CapitalPanel={onQuote,onSignal,status}
 loadConfig();accounts();history();preview()
})()
