;(()=>{
 const id=name=>document.getElementById('safe'+name)
 let signal=null
 id('Max').value=(Safety.config.spread/100).toFixed(2)
 function update(){
  const q=Safety.current(),spec=q?.spec
  const reason=Safety.reason(goldMode,goldMode,0)
  id('State').textContent=reason?Safety.message[reason]:q?'MT5 Demo · Spread '+money(q.ask-q.bid)+' / เพดาน '+money(Safety.config.spread):'รอ MT5 Demo · เพดาน Spread '+money(Safety.config.spread)
  id('State').className=reason?'red':''
  id('Kill').textContent=Safety.config.halt?'ตรวจสอบและปลดล็อก':'หยุดฉุกเฉิน'
  id('Kill').className=Safety.config.halt?'halted':''
  id('Spec').textContent=!q?'เชื่อม MT5 Demo เพื่อดูสัญญา':!spec?'EA เดิมไม่ส่ง Lot ขั้นต่ำและมาร์จิน ให้ใช้ VectorSafetyFeed สำหรับตรวจสอบ':!spec.ok?'สเปกไม่ครบ · พักเปิดใหม่':
   q.symbol+' · '+q.contract+' oz/lot · ขั้นต่ำ '+spec.min+' lot · ขั้นละ '+spec.step+' · สูงสุด '+spec.max+' · Tick '+spec.tick+' · Stop ขั้นต่ำ '+spec.stop
  const valid=q&&!Safety.market(q)&&spec?.ok
  const check=spec?.check
  const match=valid&&check&&signal&&signal.session===q.session&&signal.t===check.t&&signal.m===check.m&&signal.gap===check.gap&&q.t<check.t+check.m*60000
  id('Price').textContent=valid?'บัญชี Demo · มาร์จินที่ Lot ต่ำสุด Buy / Sell '+spec.buy.toFixed(2)+' / '+spec.sell.toFixed(2)+' '+spec.currency+
   (match?' · ขาดทุนประมาณที่ SL ระยะ '+money(check.gap)+' Buy / Sell '+check.buyLoss.toFixed(2)+' / '+check.sellLoss.toFixed(2)+' '+spec.currency:' · ยังไม่มีผลตรวจ SL ของแท่งนี้'):'ยังไม่มีราคาและสเปกที่ยืนยันได้'
 }
 function scores(accounts){
  id('Scores').innerHTML=accounts.map(a=>{
   const e=Safety.progress(a)
   const status=a.pos?.recovering?'รอกู้สถานะ':e.mixed?'เปลี่ยนกฎ · แยกรอบทดสอบ':e.missing?'มีผลกู้คืน '+e.missing+' ไม้ · ตรวจสอบก่อน':e.review?'ครบเกณฑ์เบื้องต้น · ต้องประเมินต่อ':'อยู่ระหว่างทดสอบ'
   return '<div><strong>฿'+a.seed.toLocaleString('en-US')+'</strong><span>'+e.days+'/60 วัน · '+e.trades+'/200 ไม้</span><span>PF '+(e.factor==null?'—':e.factor.toFixed(2))+' · DD '+(100*e.dd).toFixed(2)+'%</span><span>เฉลี่ย '+(e.mean==null?'—':(e.mean/100).toFixed(2)+' บาท')+'</span><b>'+status+'</b></div>'
  }).join('')
 }
 function emergency(){
  Safety.halt(true);bot=null
  const current=real?(goldMode?'mt5paper':'paper'):'sim'
  for(const name of ['sim','paper','mt5paper']){
   const portfolio=name===current?ac:read(name,null)
   if(!portfolio?.pending)continue
   Safety.cancelPending(portfolio)
   save(name,portfolio)
  }
  window.DecisionPanel?.freeze()
  update();render()
  toast('พักเปิดใหม่ทุกพอร์ต · คงสถานะเดิมและการตรวจ SL/TP')
 }
 id('Kill').onclick=()=>{
  if(!Safety.config.halt)return emergency()
  modal('ปลดล็อกระบบจำลอง','<p>อนุญาตให้เปิดสถานะจำลองได้อีกครั้ง Live AI และ Small Capital ที่เปิดไว้จะรับสัญญาณต่อ Auto Trade ต้องเปิดใหม่เอง</p><button class="primary" id="safeResume">ยืนยันปลดล็อก</button>')
  id('Resume').onclick=()=>{Safety.halt(false);$('modal').close();update();render()}
 }
 id('Save').onclick=()=>{
  const field=id('Max')
  if(!field.value||!field.checkValidity()||!Safety.setSpread(Math.round(100*Number(field.value))))return toast('ระบุเพดาน $0.01–50')
  update();render()
 }
 window.SafetyPanel={update,scores,signal:row=>{signal=row;update()}}
 update()
 setInterval(update,1000)
})()
