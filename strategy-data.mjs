// Only the local XAUUSD / MetaQuotes-Demo history is eligible for auto-discovery.
// Cache 502 is an observed layout, not a public API. Fail closed on any mismatch.
import {readdir,stat,readFile} from 'node:fs/promises'
import path from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import './dist/engine.js'
const minute=60000
function check(ok,code='INVALID_HISTORY'){if(!ok)throw Error(code)}
function validate(bars,step){
 let last=0
 for(const {t,o,h,l,c} of bars){
  check(Number.isSafeInteger(t)&&t>last&&t%step===0&&t>=Date.UTC(2000,0,1)&&t<Date.now()+86400000)
  check([o,h,l,c].every(x=>Number.isSafeInteger(x)&&x>0&&x<1e9)&&l<=Math.min(o,c)&&h>=Math.max(o,c))
  last=t
 }
 return bars
}
export function decodeCache(b,m){
 check([1,5,60].includes(m)&&b.length>=432&&b.readUInt16LE(0)===502&&b.toString('utf16le',132,156)==='HistoryCache')
 const n=b.readUInt32LE(428),stride=n*8+4
 check(n>=100&&n<=1000000&&b.length>=428+n*60+32)
 for(let k=0;k<=6;k++)check(b.readUInt32LE(428+stride*k)===n)
 check(b.readUInt32LE(428+stride*6+4+n*4)===n)
 const bars=[]
 // The final observation may have been open when MT5 saved its cache.
 for(let i=0;i<n-1;i++){
  const pos=432+8*i,price=k=>Math.round(b.readDoubleLE(pos+stride*k)*100)
  bars.push({t:Number(b.readBigUInt64LE(pos))*1000,o:price(1),h:price(2),l:price(3),c:price(4),v:0})
 }
 return validate(bars,m*minute)
}
export function complete(bars,base,m){
 if(m===base)return bars
 check(m>base&&m%base===0)
 const count=new Map(),step=m*minute
 for(const b of bars){
  const key=Math.floor(b.t/step)*step
  count.set(key,(count.get(key)||0)+1)
 }
 return V.aggregate(bars,m).filter(b=>count.get(b.t)===m/base)
}
export function verifyOverlap(one,five,m=5){
 const byTime=new Map(five.map(b=>[b.t,b]))
 let checked=0
 for(const v of complete(one,1,m)){
  const match=byTime.get(v.t)
  if(!match)continue
  check(['o','h','l','c'].every(k=>v[k]===match[k]),'CACHE_MISMATCH')
  checked++
 }
 check(checked>=100,'NO_OVERLAP')
 return checked
}
export async function demoHistory(root=path.join(process.env.APPDATA||'','MetaQuotes','Terminal'),m=5){
 check(m===5||m===60)
 const filename=tf=>tf===60?'H1.hc':'M'+tf+'.hc'
 const entries=await readdir(root,{withFileTypes:true}).catch(()=>[])
 const dirs=entries.filter(x=>x.isDirectory()&&/^[a-f0-9]{32}$/i.test(x.name))
 const candidates=[]
 for(const dir of dirs){
  const base=path.join(root,dir.name,'bases','MetaQuotes-Demo','history','XAUUSD','cache')
  if((await stat(path.join(base,filename(m))).catch(()=>null))?.isFile())candidates.push(base)
 }
 check(candidates.length===1,'NO_CACHE')
 async function read(m){
  const f=path.join(candidates[0],filename(m))
  const info=await stat(f).catch(()=>null)
  check(info?.isFile()&&info.size<64000000,'NO_CACHE')
  const buf=await readFile(f)
  check((await stat(f)).mtimeMs===info.mtimeMs,'CACHE_BUSY')
  return decodeCache(buf,m)
 }
 const [one,bars]=await Promise.all([read(1),read(m)])
 return {source:'cache',base:m,bars,checked:verifyOverlap(one,bars,m)}
}
// MT5 Symbols > Bars tab export. Timestamps stay on the broker's wall clock.
export async function archive(){
 const buf=await readFile(new URL('./history/XAUUSD-H1.csv.gz',import.meta.url))
 const csv=gunzipSync(buf,{maxOutputLength:2000000})
 check(createHash('sha256').update(csv).digest('hex')==='beb3f30266fcc0aa547aa498ff5f843d7a639868c2f884cb641a337f7a224de2')
 return {...fromCSV(csv.toString('utf8'),60),source:'archive'}
}
export function fromCSV(text,m=5){
 check(m===5||m===60)
 const lines=text.trim().split(/\r?\n/)
 check(lines.length>=102&&lines.length<=180001)
 const header=lines.shift().toUpperCase().replace(/[<>"]/g,'').split(/[\t,;]/)
 check(header.slice(0,6).join(',')==='DATE,TIME,OPEN,HIGH,LOW,CLOSE')
 const bars=lines.map(line=>{
  const [date,time,...prices]=line.replaceAll('"','').split(/[\t,;]/)
  const d=date.replaceAll('.','-')+'T'+time
  const t=Date.parse(d+'Z')
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00$/.test(d)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,19)===d)
  const [o,h,l,c]=prices.slice(0,4).map(p=>Math.round(Number(p)*100))
  return {t,o,h,l,c,v:0}
 })
 validate(bars,m*minute)
 check(bars.filter((b,i)=>i&&b.t-bars[i-1].t===m*minute).length>bars.length*.75)
 bars.pop()
 return {source:'csv',base:m,bars}
}
export function monthsBack(t,n){
 const d=new Date(t),day=d.getUTCDate()
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-n)
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()
 d.setUTCDate(Math.min(day,last))
 return d.getTime()
}
export function windowOf(input,months){
 const {bars,base}=input
 check(bars.length>0&&[3,6,12].includes(months))
 const end=bars.at(-1).t+base*minute,start=monthsBack(end,months)
 const slice=bars.filter(b=>b.t>=start)
 const gaps=slice.reduce((n,b,i)=>n+Number(i>0&&b.t-slice[i-1].t!==base*minute),0)
 return {...input,bars:slice,end,start:slice[0].t,gaps,months:base===1?null:months,short:base>1&&slice[0].t>start+4*86400000}
}
