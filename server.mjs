import http from 'node:http'
import {decision} from './decision-service.mjs'
import {runStrategy} from './strategy-service.mjs'
import {requestLab} from './ml-service.mjs'
import {mt5Snapshot,releases} from './free-data.mjs'
import fs from 'node:fs'
const port=Number(process.env.PORT||4147),host='127.0.0.1',origin='http://'+host+':'+port
const key=process.env.APCA_API_KEY_ID,secret=process.env.APCA_API_SECRET_KEY
const enabled=key?.startsWith('PK')&&!!secret
const files=['index.html','desk.css','app.js','guard.js','structure.js','chart.js','ui.js','data.js','live.js','engine.js','mt5.js','contracts.js','macro.js','pro.js','forward.js','journal.js','journal.css','lab.js','lab.css','strategy.js','strategy.css','decision-core.js','decision.js','decision.css','capital.js','capital-ui.js','capital.css','safety.js','safety-ui.js','safety.css','robustness.js','adaptive.js']

const server=http.createServer(async(req,res)=>{
 const send=(code,body)=>{res.writeHead(code);res.end(body)}
 if(req.headers.host!==host+':'+port||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'||!req.url.startsWith('/'))return send(403,'Forbidden')
 const url=new URL(req.url,origin),path=url.pathname.slice(1)||'index.html'
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 if(path==='model-lab'||path==='strategy-lab'||path==='decision'){
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-vector-lab']!=='1')return send(403,'Forbidden')
  res.setHeader('Content-Type','application/json')
  const report=path==='decision'?await decision(Number(url.searchParams.get('minutes'))):path==='strategy-lab'?await runStrategy(req,url.searchParams):await requestLab(Number(url.searchParams.get('minutes')))
  return send(report.error?422:200,JSON.stringify(report))
 }
 if(req.method!=='GET')return send(405,'Method not allowed')
 if(files.includes(path)){
  res.setHeader('Content-Type',(path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8')
  return send(200,fs.readFileSync(new URL('./dist/'+path,import.meta.url)))
 }
 if(path==='mt5'){
  res.setHeader('Content-Type','application/json')
  try{return send(200,JSON.stringify(await mt5Snapshot(url.searchParams.get('version'))))}
  catch(error){
   const reason=['INVALID','CLOCK','HISTORY','NO_BRIDGE'].includes(error.message)?error.message:'NO_BRIDGE'
   return send(200,JSON.stringify({error:reason}))
  }
 }
 if(path==='macro'){
  res.setHeader('Content-Type','application/json')
  const rows=await releases()
  return send(200,JSON.stringify(rows))
 }
 if(!enabled)return send(503,'Paper API keys not configured')
 const match=/^data\/(bars|news)\/([A-Z][A-Z0-9.]{0,7})$/.exec(path)
 if(match){
  const [,type,s]=match
  const endpoint=type==='bars'?'/v2/stocks/'+s+'/bars?timeframe=1Min&feed=iex&sort=desc&limit=8500&start='+new Date(Date.now()-50*86400000).toISOString():'/v1beta1/news?symbols='+s+'&sort=desc&limit=8&start='+new Date(Date.now()-3*86400000).toISOString()
  try{
   const reply=await fetch('https://data.alpaca.markets'+endpoint,{headers:{'APCA-API-KEY-ID':key,'APCA-API-SECRET-KEY':secret},redirect:'error',signal:AbortSignal.timeout(15000)})
   res.setHeader('Content-Type','application/json')
   return send(reply.status,reply.ok?await reply.text():'{}')
  }catch{return send(502,'Market data unavailable')}
 }
 if(path!=='stream')return send(404,'Not found')
 const trades=(url.searchParams.get('symbols')||'').split(',')
 if(trades.length>20||trades.some(s=>!/^[A-Z][A-Z0-9.]{0,7}$/.test(s)))return send(400,'Invalid symbols')
 res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
 res.write(': ready\n\n')
 const ws=new WebSocket('wss://stream.data.alpaca.markets/v2/iex')
 ws.onopen=()=>ws.send(JSON.stringify({action:'auth',key,secret}))
 ws.onmessage=e=>{
  const messages=JSON.parse(e.data)
  if(messages.some(m=>m.msg==='authenticated'))ws.send(JSON.stringify({action:'subscribe',trades}))
  const safe=messages.filter(m=>m.T==='t'||m.T==='subscription'||m.T==='error')
  if(safe.length)res.write('data: '+JSON.stringify(safe)+'\n\n')
 }
 const timer=setInterval(()=>res.write(': ping\n\n'),15000)
 ws.onclose=ws.onerror=()=>res.end()
 res.on('close',()=>{clearInterval(timer);ws.close()})
})
server.listen(port,host,()=>console.log('Vector local '+origin+' · Free mode / optional IEX '+(enabled?'configured':'offline')))
