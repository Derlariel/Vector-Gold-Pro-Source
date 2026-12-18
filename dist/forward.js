/* Read-only forward testing. Each timeframe has an independent simulator.
   No access to the main paper account, the terminal or the network. */
(function(root){
'use strict'
const symbol=V.gold, capital=2500000,limit=2000
const clock=t=>new Date(t).toISOString()
const interval=(t,m)=>Math.floor(t/(m*60000))*m*60000
function start(t,spec,bps,rr,tf=[1,5,15,60]){
 if(!Number.isSafeInteger(t)||t<=0||!X.config(spec)||!Number.isInteger(bps)||bps<1||bps>200||!Number.isFinite(rr)||rr<.5||rr>5)throw Error('ตรวจสอบค่าเริ่มต้น')
 return {version:1,started:t,last:t,ticks:0,ended:null,why:'',spec:{...spec},bps,rr,capital,rows:[],count:0,
  tracks:tf.map(m=>({m,ac:V.account(),bucket:interval(t,m),peak:capital,equity:capital,dd:0,trades:0,wins:0,checks:0,lastAction:'รอแท่งปิด'}))}
}
function log(run,tr,t,mid,spread,action,reason,q=null,fill=null){
 const {bid,ask}=X.quote(mid,spread)
 const row={t,m:tr.m,bar:q?.asOf,action,reason,signal:q?.side,bid,ask,spread,rsi:q?.rsi,atr:q?.atr,edge:q?.edge,
  up:q?.up,down:q?.down,pattern:q?.pat?.name,price:fill?.p,sl:fill?.sl,tp:fill?.tp,lots:fill?X.lots(fill):null,net:fill?.pnl}
 run.rows.unshift(row);run.count++;tr.lastAction=action
 if(run.rows.length>limit)run.rows.length=limit
}
function mark(tr,mid){
 tr.equity=X.state(tr.ac,mid).equity
 tr.peak=Math.max(tr.peak,tr.equity)
 tr.dd=Math.max(tr.dd,1-tr.equity/tr.peak)
}
function recordExit(run,tr,frame,reason,q){
 const trade=tr.ac.log[0]
 tr.trades++
 if(trade.pnl>0)tr.wins++
 log(run,tr,frame.t,frame.mid,frame.spread,trade.type,reason,q,trade)
}
function explain(q,ctx){
 if(!q)return 'ประวัติน้อยกว่า 90 แท่งปิด'
 if(q.guard){
  if(ctx.lock)return 'พักช่วงประกาศ '+ctx.lock.type
  if(ctx.result?.incomplete)return 'ยังไม่มีค่าจริงหรือค่าคาดการณ์'
  if(ctx.result?.conflict)return 'ตัวเลขข่าวขัดกัน'
  return 'ทิศทางสวนกับผลข่าว'
 }
 if(q.shock)return 'ราคาเปลี่ยนผิดปกติ'
 const up=q.f>q.s, reasons=[]
 if(up?q.mid<=q.s:q.mid>=q.s)reasons.push('ราคาสวน EMA')
 if(up?q.rsi>=78:q.rsi<=22)reasons.push('RSI เกินเกณฑ์')
 if((up?q.up:q.down)<17)reasons.push('ตัวอย่างทิศเดียวกันน้อยกว่า 17/31')
 if(up?q.edge<=.0002:q.edge>=-.0002)reasons.push('ผลตอบแทนเฉลี่ยไม่ผ่านเกณฑ์')
 if(up?q.pat.dir<0:q.pat.dir>0)reasons.push('รูปแบบกราฟสวนทาง')
 return reasons.join(' · ')||'แนวโน้มยังไม่ชัด'
}
function step(run,tr,frame,bars,ctx){
 const {mid,t,spread}=frame,c={...run.spec,spread},ac=tr.ac
 const next=interval(t,tr.m),changed=next>tr.bucket,prior=tr.bucket
 tr.bucket=next
 const pos=ac.positions[symbol],before=ac.log[0]
 if(pos){
  pos.spread=spread
  X.tick(ac,mid,t)
  if(ac.log[0]!==before){
   recordExit(run,tr,frame,({TP:'ถึงเป้ากำไร',SL:'แตะจุดตัดขาดทุน','STOP OUT':'ระดับ Margin ต่ำ'})[ac.log[0].type]||'ปิดสถานะ')
   mark(tr,mid);return
  }
 }
 if(!changed){mark(tr,mid);return}
 tr.checks++
 const closed=V.aggregate(bars,tr.m).filter(b=>b.t<next).slice(-720)
 if(next-prior!==tr.m*60000||closed.at(-1)?.t!==prior){
  log(run,tr,t,mid,spread,'SKIP','ขาดแท่งต่อเนื่อง ไม่จำลองย้อนหลัง');mark(tr,mid);return
 }
 const q=closed.length<90?null:X.plan(closed,mid,c,run.bps,run.rr,ctx)
 let reason,action='WAIT',fill=null
 if(!q||q.side==='WAIT')reason=explain(q,ctx)
 else if(t-next>90000)reason='ได้รับราคาหลังปิดแท่งช้าเกิน 90 วินาที'
 else if(Math.abs(mid-q.mid)>q.atr)reason='ราคาห่างเกิน 1 ATR'
 else if(pos?.dir===q.dir){action='HOLD';reason='มีสถานะทิศเดียวกันแล้ว'}
 else {
  X.decide(ac,q,mid,c,run.bps,run.rr,t)
  if(before!==ac.log[0]){
   fill=ac.log[0]
   if(fill.pnl!=null){
    recordExit(run,tr,frame,'สัญญาณกลับทิศ',q);mark(tr,mid);return
   }
   action=fill.type
   reason='EMA และ RSI ผ่าน · '+(q.dir===1?q.up:q.down)+'/31 ตัวอย่างไปทางเดียวกัน'
  }else reason='ขนาดขั้นต่ำเกินงบเสี่ยงหรือ Margin'
 }
 log(run,tr,t,mid,spread,action,reason,q,fill)
 mark(tr,mid)
}
function sample(run,frame,bars,ctx={}){
 if(!run||run.ended||frame.t<=run.last)return false
 if(!Number.isSafeInteger(frame.t)||!Number.isSafeInteger(frame.mid)||!Number.isInteger(frame.spread)||frame.spread<0||frame.spread>5000||frame.mid<=frame.spread/2)return false
 if(frame.t-run.last>90000){stop(run,'ขาดราคาเกิน 90 วินาที');return false}
 run.last=frame.t;run.ticks++;run.lastMid=frame.mid
 for(const track of run.tracks)step(run,track,frame,bars,ctx)
 return true
}
function stop(run,reason='หยุดโดยผู้ใช้'){
 if(!run||run.ended)return
 run.ended=run.last;run.why=reason
 // Freeze any open position at its last mark. No fabricated fill or closed trade.
}
function summary(tr){
 return {net:tr.equity-capital,realized:tr.ac.cash-capital,open:tr.equity-tr.ac.cash,rate:tr.trades?tr.wins/tr.trades:null,dd:tr.dd}
}
function csv(run,replay=false){
 const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"'
 const usd=v=>v==null?'':(v/100).toFixed(2)
 const rows=[['session_utc','feed','minutes','observed_utc','bar_open_utc','model','action','reason','bid','ask','spread_usd','rsi','atr_usd','mean_return_pct','up','down','pattern','fill','lot','sl','tp','realized_usd','oz_per_lot','leverage','risk_pct','reward_risk','row_type','open_pnl_usd','net_usd']]
 for(const row of run.rows.slice().reverse())rows.push([clock(run.started),replay?'MT5_DEMO_REPLAY':'MT5_DEMO',row.m,clock(row.t),row.bar?clock(row.bar):'',row.signal,row.action,row.reason,usd(row.bid),usd(row.ask),usd(row.spread),row.rsi?.toFixed(2),usd(row.atr),row.edge==null?'':(100*row.edge).toFixed(4),row.up,row.down,row.pattern,usd(row.price),row.lots,usd(row.sl),usd(row.tp),usd(row.net),run.spec.contract,run.spec.leverage,run.bps/100,run.rr,'decision','',''])
 for(const track of run.tracks){
  const o=track.ac.positions[symbol],out=summary(track)
  const q=run.lastMid&&o?X.quote(run.lastMid,o.spread):null
  rows.push([clock(run.started),replay?'MT5_DEMO_REPLAY':'MT5_DEMO',track.m,clock(run.last),'','',o?(o.dir===1?'OPEN LONG':'OPEN SHORT'):'FLAT',run.why,q?usd(q.bid):'',q?usd(q.ask):'',o?usd(o.spread):'','','','','','','',o?usd(o.e):'',o?X.lots(o):'',o?usd(o.sl):'',o?usd(o.tp):'',usd(out.realized),run.spec.contract,run.spec.leverage,run.bps/100,run.rr,'summary',usd(out.open),usd(out.net)])
 }
 return '\uFEFF'+rows.map(row=>row.map(escape).join(',')).join('\r\n')
}
root.Forward={start,sample,stop,summary,csv,limit}
})(globalThis)
