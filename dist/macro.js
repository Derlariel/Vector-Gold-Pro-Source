/* US release calendar. ET converted with IANA rules. All persisted instants are UTC milliseconds. */
(function(root){
const types=['CPI','NFP','FOMC']
const labels={
 CPI:['CPI รายเดือน (%)','Core CPI รายเดือน (%)'],
 NFP:['การจ้างงานนอกภาคเกษตร (พันตำแหน่ง)','อัตราว่างงาน (%)','ค่าจ้างรายชั่วโมง MoM (%)'],
 FOMC:['ขอบบนดอกเบี้ย Fed (%)']
}
function eastern(date,hm){
 const zero=Date.parse(date+'T'+hm+':00Z')
 const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(zero)
 return zero+(+hm.slice(0,2)-Number(ny))*3600000
}
const schedule=[]
function add(type,dates){
 for(const d of dates.split(' ')){
  const date=d.length===5?'2027-'+d:d
  schedule.push({type,t:eastern(date,type==='FOMC'?'14:00':'08:30'),source:'calendar'})
 }
}
add('CPI','2026-11-10 2026-12-10 01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10')
add('NFP','2026-11-06 2026-12-04 01-08 02-05 03-05 04-02 05-07 06-04 07-02 08-06 09-03 10-08 11-05 12-03')
add('FOMC','2026-12-09 01-27 03-17 04-28 06-09 07-28 09-15 11-17')
schedule.sort((a,b)=>a.t-b.t)
const has=x=>typeof x==='number'&&Number.isFinite(x)
function assess(e){
 const weights={CPI:[.4,.6],NFP:[.55,-.25,.2],FOMC:[1]}[e.type]
 const scales={CPI:[.1,.1],NFP:[50,.1,.1],FOMC:[.25]}[e.type]
 const deltas=weights.map((_,i)=>{const p=e.values?.[i];return has(p?.[0])&&has(p?.[1])?+(p[1]-p[0]).toFixed(4):null})
 let score=0,weight=0,pos=false,neg=false
 for(const [i,d] of deltas.entries()){
  if(d===null)continue
  const impact=-weights[i]*Math.max(-2,Math.min(2,d/scales[i]))
  pos||=impact>0;neg||=impact<0;score+=impact;weight+=Math.abs(weights[i])
 }
 if(e.type==='FOMC'&&[-1,1].includes(e.tone)){score-=.5*e.tone;weight+=.5;pos||=e.tone<0;neg||=e.tone>0}
 const incomplete=deltas[0]===null
 const conflict=pos&&neg
 const dir=incomplete||conflict||Math.abs(score)<.15*weight?0:Math.sign(score)
 return {deltas,conflict,incomplete,dir,text:incomplete?'รอค่าคาดการณ์และค่าจริง':conflict?'ตัวเลขขัดกัน':dir>0?'อาจหนุนทอง':dir<0?'อาจกดดันทอง':'ใกล้เคียงคาด'}
}
function context(events,t){
 let lock=null,last=null
 for(const e of events){
  const age=(t-e.t)/60000
  const fed=e.type==='FOMC'
  if(age>=-(fed?30:15)&&age<(fed?90:30))lock=e
  if(age>=0&&age<180&&(!e.known||e.known<=t)&&(!last||last.t<e.t))last=e
 }
 const result=last?assess(last):null
 return {lock,last,result,block:!!lock||!!result&&(result.incomplete||result.conflict),dir:result?.dir||0}
}
function number(raw,jobs){
 if(raw==null)return null
 const s=String(raw).trim().replaceAll(',','').replace('−','-').toUpperCase()
 const m=s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*([KM%]?)$/)
 if(!m)return null
 if(!jobs)return 'KM'.includes(m[2])&&m[2]?null:Number(m[1])
 if(m[2]==='%')return null
 return Number(m[1])*(m[2]==='K'?1:m[2]==='M'?1000:.001)
}
function decode(rows,now){
 const events=new Map()
 const map={'inflation rate mom':['CPI',0],'core inflation rate mom':['CPI',1],'non farm payrolls':['NFP',0],'unemployment rate':['NFP',1],'average hourly earnings mom':['NFP',2],'fed interest rate decision':['FOMC',0]}
 for(const r of rows){
  if(r.Country!=='United States')continue
  const k=String(r.Event||'').toLowerCase().trim()
  if(!Object.hasOwn(map,k))continue
  const [type,i]=map[k],str=String(r.Date),t=Date.parse(str+(/Z$|[+-]\d\d:\d\d$/.test(str)?'':'Z'))
  if(!Number.isFinite(t))continue
  const id=type+t,e=events.get(id)||{type,t,values:[],source:'TE',known:now}
  const jobs=type==='NFP'&&i===0
  e.values[i]=[number(r.Forecast,jobs),t<=now?number(r.Actual,jobs):null]
  events.set(id,e)
 }
 return [...events.values()].filter(e=>e.values[0])
}
function merge(base,extra){
 let out=base.slice()
 for(const e of extra){
  if(!types.includes(e.type)||!has(e.t))continue
  out=out.filter(x=>x.type!==e.type||Math.abs(x.t-e.t)>4*86400000)
  const original=base.find(x=>x.type===e.type&&x.t===e.t&&x.source==='TE')
  if(original&&e.source==='manual'){
   const values=labels[e.type].map((_,i)=>[0,1].map(j=>e.values?.[i]?.[j]??original.values?.[i]?.[j]??null))
   out.push({...e,values,known:Math.max(e.known,original.known)})
  }else out.push(e)
 }
 return out.sort((a,b)=>a.t-b.t)
}
function reaction(bars,t,asOf){
 // Require a close near each boundary. Don't substitute prices across a session gap.
 const closeAt=end=>{
  if(end>asOf)return null
  const b=bars.findLast(b=>b.t+60000<=end)
  return b&&end-(b.t+60000)<120000?b.c:null
 }
 const ref=closeAt(t)
 return [5,15,60].map(minutes=>{
  const price=closeAt(t+minutes*60000)
  return ref&&price?price/ref-1:null
 })
}
root.Macro={schedule,types,labels,eastern,assess,context,decode,merge,reaction}
})(globalThis)
