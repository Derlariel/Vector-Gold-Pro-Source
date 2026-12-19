import {readFile,stat,writeFile,rename,unlink} from 'node:fs/promises'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import './dist/macro.js'
const folder=path.join(process.env.APPDATA||'', 'MetaQuotes','Terminal','Common','Files','VectorFree')
function requireData(cond,err){if(!cond)throw new Error(err)}
function specification(extra,t){
 if(!extra.length)return null
 const [version,currency,...values]=extra
 if(version!=='V2'||!/^[A-Z0-9]{3,8}$/.test(currency)||values.length!==12||
    !values.every(x=>/^\d+(\.\d+)?$/.test(x)&&Number.isFinite(+x)))return {ok:false}
 const [min,max,step,tick,stop,buy,sell,bar,m,gap,buyLoss,sellLoss]=values.map(Number)
 if(!(min>0&&max>=min&&step>0&&tick>0&&buy>0&&sell>0&&max<=1e9))return {ok:false}
 const priced=[1,5,15].includes(m)&&bar*1000===Math.floor(t/(m*60000))*m*60000&&Number.isSafeInteger(gap)&&gap>0&&buyLoss>0&&sellLoss>0
 return {ok:true,currency,min,max,step,tick,stop,buy,sell,check:priced?{t:bar*1000,m,gap,buyLoss,sellLoss}:null}
}
export async function requestCheck(s,dir=folder){
 if(!/^\d+_\d+$/.test(s.session)||!/^[a-z\d._#-]{1,72}$/i.test(s.symbol)||![1,5,15].includes(s.m)||
  !Number.isSafeInteger(s.t)||s.t<=0||s.t%(s.m*60000)||!Number.isSafeInteger(s.gap)||s.gap<=0||s.gap>=1e8)return false
 const tmp=path.join(dir,'check-'+randomUUID()+'.tmp')
 try{
  await writeFile(tmp,[s.session,s.symbol,s.t/1000,s.m,s.gap].join(';'),{flag:'wx'})
  await rename(tmp,path.join(dir,'check.csv'))
  return true
 }catch{await unlink(tmp).catch(()=>{});return false}
}
export function quoteOf(text,now){
 const [mode,session,symbol,heartbeat,stamp,b,a,size,lev,...extra]=text.trim().split(';')
 const bid=Math.round(+b*100),ask=Math.round(+a*100),t=+stamp
 requireData(mode==='DEMO'&&/^\d+_\d+$/.test(session)&&/^[a-z\d._#-]{0,32}(?:XAUUSD|GOLD)[a-z\d._#-]{0,32}$/i.test(symbol),'INVALID')
 requireData(Number.isSafeInteger(+heartbeat)&&Math.abs(now-1000*+heartbeat)<=6000,'NO_BRIDGE')
 requireData(Number.isSafeInteger(t)&&t>0&&t<=now+5000,'CLOCK')
 requireData(Number.isSafeInteger(ask)&&Number.isSafeInteger(bid)&&bid>0&&ask>=bid&&ask<1e9&&ask-bid<=5000,'INVALID')
 requireData(Number.isFinite(+size)&&+size>0&&+size<=1e9&&Number.isSafeInteger(+lev)&&+lev>0,'INVALID')
 return {symbol,session,bid,ask,t,spec:specification(extra,t),mid:bid+Math.floor((ask-bid)/2),contract:+size,leverage:+lev,stale:now-t>=90000}
}
export function historyOf(text,q,now){
 const [id,...lines]=text.trim().split(/\r?\n/)
 requireData(id===q.session+';'+q.symbol&&lines.length>=100&&lines.length<=7200,'HISTORY')
 const bars=[]
 for(const line of lines){
  const [time,...price]=line.split(';')
  const t=+time*1000
  const [o,h,l,c]=price.map(v=>Math.round(Number(v)*100))
  requireData(price.length===4&&Number.isSafeInteger(t)&&t%60000===0&&t>(bars.at(-1)?.t||0)&&t<=now+5000&&[o,h,l,c].every(v=>Number.isSafeInteger(v)&&v>0&&v<1e9)&&l<=Math.min(o,c)&&h>=Math.max(o,c),'HISTORY')
  bars.push({t,o,h,l,c,v:0})
 }
 return bars
}
export async function mt5Snapshot(prior,now=Date.now(),dir=folder){
 const file=path.join(dir,'minute.csv')
 const q=quoteOf(await readFile(path.join(dir,'quote.csv'),'utf8'),now)
 const meta=await stat(file)
 requireData(meta.size<=1300000&&Math.abs(meta.mtimeMs-now)<100000,'HISTORY')
 q.version=q.session+'_'+Math.trunc(meta.mtimeMs)
 if(prior!==q.version)q.bars=historyOf(await readFile(file,'utf8'),q,now)
 return q
}
const textOf=html=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;|&#8239;/gi,' ').replace(/&#8211;|&ndash;|−|–/g,'-').replace(/\s+/g,' ').trim()
const negative=/decreas|fell|declin|dropped|down|lost/i
function change(text){
 const m=text?.match(/\b(increased|decreased|rose|fell|declined|advanced|climbed|dropped|was up|was down)\s+(?:by )?(\d+(?:\.\d+)?) percent/i)
 if(m)return (negative.test(m[1])?-1:1)*Number(m[2])
 return /\b(?:was unchanged|did not change|was flat)\b/i.test(text||'')?0:null
}
function nfpChange(text){
 const part=text.match(/total nonfarm payroll employment (.{1,145}?)(?:, and the unemployment|\. |; )/i)?.[1]
 if(!part)return null
 const p=part.match(/\(([-+]?\d[\d,]*)\)/)
 if(p)return Number(p[1].replaceAll(',',''))/1000
 const m=part.match(/(increased|rose|grew|declined|decreased|fell|dropped|expanded|edged up|edged down|was up|was down) (?:by )?([+-]?\d[\d,]*)/i)
 if(!m)return null
 return (negative.test(m[1])?-1:1)*Math.abs(Number(m[2].replaceAll(',','')))/1000
}
function fedUpper(text){
 const line=text.match(/target range for the federal funds rate [^.]{0,110}?\bto\s+(\d+(?:\.\d+)?(?:[- ]\d+\/\d+)?|\d+\/\d+)\s+percent\b/i)
 if(!line)return null
 const str=line[1]
 if(!str.includes('/'))return Number(str)
 const parts=str.split(/[- ]/),[a,b]=parts.pop().split('/').map(Number)
 return Number(parts[0]||0)+a/b
}
export function parseRelease(type,html,now){
 const text=textOf(html)
 const date=type==='FOMC'?text.match(/([A-Z][a-z]+ \d{1,2}, 20\d\d)[\s#]+Federal Reserve issues FOMC statement/i):text.match(/embargoed until.{0,110}?(?:Monday|Tuesday|Wednesday|Thursday|Friday),\s+([A-Z][a-z]+ \d{1,2}, 20\d\d)/i)
 if(!date)return null
 const ms=Date.parse(date[1]+' 00:00 UTC')
 if(!Number.isFinite(ms))return null
 const d=new Date(ms).toISOString().slice(0,10),t=Macro.eastern(d,type==='FOMC'?'14:00':'08:30')
 if(t>now||now-t>105*86400000)return null
 const content=text.slice(date.index,date.index+14000)
 let actual
 if(type==='CPI'){
  const headline=content.match(/Consumer Price Index for All Urban Consumers \(CPI-U\) (.{1,145})/i)?.[1]
  const core=content.match(/index for all items less food and energy (.{1,120})/i)?.[1]
  actual=[headline&&/seasonally adjusted/i.test(headline)?change(headline):null,core&&!/over the (?:last|past) 12 months/i.test(core.slice(0,58))?change(core):null]
 }else if(type==='NFP'){
  const unemployment=content.match(/unemployment rate [^%]{0,70}?(?:at|to|was|of) (\d+(?:\.\d+)?) percent/i)
  const earnings=content.match(/average hourly earnings for all employees on private nonfarm payrolls (.{1,90}?)(?:, or |by )(\d+(?:\.\d+)?) percent/i)
  actual=[nfpChange(content),unemployment?+unemployment[1]:null,earnings?(negative.test(earnings[1])?-1:1)*Number(earnings[2]):null]
 }else if(type==='FOMC')actual=[fedUpper(content)]
 else return null
 if(!Number.isFinite(actual[0])||Math.abs(actual[0])>(type==='NFP'?30000:50))return null
 return {type,t,source:type==='FOMC'?'Fed':'BLS',known:now,values:actual.map(v=>[null,Number.isFinite(v)?v:null])}
}
export function sourceURLs(now){
 const recent=Macro.schedule.filter(e=>e.type==='FOMC'&&e.t<=now).at(-1)
 const d=recent?new Date(recent.t).toISOString().slice(0,10).replaceAll('-',''):''
 return {CPI:'https://www.bls.gov/news.release/cpi.nr0.htm',NFP:'https://www.bls.gov/news.release/empsit.nr0.htm',...(d?{FOMC:'https://www.federalreserve.gov/newsevents/pressreleases/monetary'+d+'a.htm'}:{})}
}
let cache=null
export async function releases(now=Date.now(),get=fetch){
 if(cache&&now-cache.at<120000)return cache.data
 const task=Promise.all(Object.entries(sourceURLs(now)).map(async([type,url])=>{
  try{
   const r=await get(url,{signal:AbortSignal.timeout(10000),redirect:'error',headers:{Accept:'text/html','User-Agent':'VectorLocal/1.0 (personal economic release reader)'}})
   if(!r.ok)return null
   return parseRelease(type,await r.text(),now)
  }catch{return null}
 })).then(results=>results.filter(Boolean))
 cache={at:now,data:task}
 return task
}
